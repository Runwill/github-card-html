import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useWheelChoice, useWheelStep } from '../lib/useWheelStep';
import cardPanel from '../../../partials/panel_card.html?raw';
import { Icon } from '../components/Icon';
import { NodeView, PlainNodes } from '../components/NodeView';
import { ErrorView, LoadingView } from '../components/PageState';
import { useData } from '../context/DataContext';
import { usePreferences } from '../context/PreferencesContext';
import { fold, plain } from '../lib/library';
import type { AtlasData, ResolvedNode } from '../lib/types';

const handSize = 5;

function cardType(value = '') {
  return value.replace(/^(基本|锦囊|装备)牌$/, '$1');
}

function references(node: ResolvedNode, key: string): boolean {
  return node.token?.en === key || !!node.children?.some(child => references(child, key));
}

// Read the same rule fragments as the classic card panel. Keep each effect and its nested terms intact.
export function readDeck(data: AtlasData) {
  const entries = new Map<string, { name: ResolvedNode; type?: ResolvedNode; body: ResolvedNode[] }>();
  let group: ResolvedNode | undefined;
  let type: ResolvedNode | undefined;
  let body: ResolvedNode[] = [];
  function visit(node: ResolvedNode) {
    if (node.hidden || node.type === 'text') return;
    const heading = node.children?.find(child => child.token);
    if (node.tag === 'h1') group = heading;
    else if (node.tag === 'h2') type = heading;
    else if (node.tag === 'h3' && heading?.token) {
      body = [];
      entries.set(heading.token.en, { name: heading, type, body });
    } else if (node.attrs?.class === 'indent') body.push(node);
    else node.children?.forEach(visit);
  }
  data.resolveContent([cardPanel]).forEach(visit);
  const cards = data.cards.map(card => {
    const entry = entries.get(card.en);
    const name = entry?.name ?? data.resolveContent([{ kind: 'element', tag: card.en, attrs: {}, children: [] }])[0];
    const index = fold([card.cn, card.en, card.py, card.pyAbbr, card.pyLabel, card.pyLabelAbbr].join(' '));
    const type = cardType(card.type || (entry?.type && plain(entry.type)));
    return { ...card, type, name, kind: entry?.type, body: entry?.body ?? [], index };
  });
  const order = Array.from(entries.keys());
  const rank = (key: string) => entries.has(key) ? order.indexOf(key) : order.length;
  return { group, cards: cards.sort((a, b) => rank(a.en) - rank(b.en)) };
}

type DeckCard = ReturnType<typeof readDeck>['cards'][number];

export function cardReferences(all: DeckCard[], card?: DeckCard) {
  return !card || card.body.length ? [] : all.flatMap(other => {
    const lines = other.body.filter(line => references(line, card.en));
    return lines.length ? [{ other, lines }] : [];
  });
}

function spread(hand: DeckCard[], initial: boolean) {
  // Keep the fan centred and the pieces the same size on a partial last hand.
  const spacing = hand.length === 5 ? .92 : hand.length === 4 ? 1.04 : 1.22;
  return hand.map((item, index) => {
    const offset = index - (hand.length - 1) / 2;
    return { item, index, seat: offset * spacing, tilt: offset / Math.max(1, (hand.length - 1) / 2),
      deal: initial ? index : undefined, leaving: false };
  });
}

export function CardsPage() {
  const { data, status, retry } = useData();
  const { t } = usePreferences();
  const [params, setParams] = useSearchParams();
  const { cards: all, group } = useMemo(() => data ? readDeck(data) : { cards: [], group: undefined }, [data]);
  const deck = useRef<HTMLDivElement>(null);
  const focusCard = useRef(false);
  const at = params.get('at');
  const query = params.get('q') ?? '';
  const needle = fold(query);
  const types = new Map([
    ['', t('catalog.all')], ['基本', t('cards.basic')], ['锦囊', t('cards.trick')], ['装备', t('cards.equipment')],
  ]);
  for (const item of all) {
    if (item.type && !types.has(item.type)) types.set(item.type, item.type);
  }
  const requested = cardType(params.get('type') ?? '');
  const type = types.has(requested) ? requested : '';
  const cards = useMemo(() => all.filter(item => (!type || item.type === type) && item.index.includes(needle)), [all, type, needle]);
  const current = Math.max(0, cards.findIndex(item => item.en === at || item._id === at));
  const start = current - current % handSize;
  const card = cards[current];
  const multi = cards.length > handSize;
  const hand = useMemo(() => cards.slice(start, start + handSize), [cards, start]);
  const [fan, setFan] = useState(() => ({ all, hand, slots: spread(hand, true) }));
  if (hand !== fan.hand) {
    // Keep each card in deck order, including during a reversal halfway through its exit.
    const slots = spread(hand, !fan.all.length);
    for (const old of fan.slots) {
      const kept = slots.find(slot => slot.item._id === old.item._id);
      if (kept) kept.deal = old.deal;
      else slots.push({ ...old, leaving: true });
    }
    slots.sort((a, b) => all.indexOf(a.item) - all.indexOf(b.item));
    setFan({ all, hand, slots });
  }
  useLayoutEffect(() => {
    const outgoing = deck.current?.querySelectorAll('button[inert]');
    if (!outgoing?.length) return;
    const exits = Array.from(outgoing).flatMap(el => el.getAnimations()
      .filter(a => a instanceof CSSTransition && a.transitionProperty === '--hand-show').map(a => a.finished));
    let cancelled = false;
    void Promise.allSettled(exits).then(() => {
      if (!cancelled) setFan(prev => ({ ...prev, slots: prev.slots.filter(slot => !slot.leaving) }));
    });
    return () => { cancelled = true; };
  }, [hand]);
  useEffect(() => { document.title = 'Document丨' + t('nav.card'); }, [t]);
  useLayoutEffect(() => {
    if (!focusCard.current) return;
    deck.current?.querySelector<HTMLElement>('[aria-pressed=true]')?.focus({ preventScroll: true });
    focusCard.current = false;
  }, [card]);
  const typeWheel = useWheelChoice([...types.keys()], type, key => filter(query, key));
  const handWheel = useWheelStep(cards.length > 1 ? direction => select(current + direction) : null);
  if (status === 'loading') return <LoadingView />;
  if (status === 'error' || !data) return <ErrorView onRetry={() => void retry()} />;
  if (!all.length) return <div className="page frame">{t('cards.empty')}</div>;
  const related = cardReferences(all, card);
  function filter(q: string, kind: string) {
    // A search keystroke can arrive before the router commits a preceding type change.
    setParams({ ...(q && { q }), ...(kind && { type: kind }) }, { replace: true, flushSync: true });
  }
  function select(index: number, focus = false) {
    const next = (index + cards.length) % cards.length;
    if (next === current) return;
    focusCard.current = focus;
    setParams(previous => {
      previous.set('at', cards[next].en);
      return previous;
    }, { replace: true, flushSync: true });
  }
  function turn(direction: number) {
    const hands = Math.ceil(cards.length / handSize);
    const page = (start / handSize + direction + hands) % hands;
    return Math.min(cards.length - 1, page * handSize + current % handSize);
  }
  function onKey(event: KeyboardEvent) {
    const step: Record<string, number> = {
      ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: cards.length - 1,
      PageUp: turn(-1), PageDown: turn(1),
    };
    if (Object.hasOwn(step, event.key)) {
      event.preventDefault();
      select(step[event.key], true);
    }
  }
  return (
    <div className="page frame manual-layout cards-page">
      <section className="hand" aria-label={t('nav.card')}>
        <div className="hand-heading">
          <h1 className="page-title">{t('nav.card')}</h1>
          {group && <NodeView node={group} variant="bare" />}
        </div>
        <div ref={handWheel} className="hand-stage">
          {multi && <button type="button" className="tool-btn" aria-label={t('cards.prevHand')} onClick={() => select(turn(-1))}><Icon name="arrowLeft" /></button>}
          <div className="hand-cards jade-group" ref={deck} onKeyDown={onKey} style={{ '--capacity': handSize } as CSSProperties}>
            {fan.slots.map(({ item, index, seat, tilt, deal, leaving }) => (
              <button key={item._id} type="button" inert={leaving} data-deal={deal}
                aria-pressed={item === card} onClick={leaving ? undefined : () => select(start + index)}
                style={{ '--slot': deal ?? index, '--hand-seat': seat, '--hand-tilt': tilt, '--i': all.indexOf(item) % 6,
                  '--letters': Array.from(item.cn || item.en).length } as CSSProperties}>
                <span className="hand-deal">
                  <span className="hand-face">
                    <span className="leaf-board is-plain" aria-hidden="true" />
                    <span className="hand-title">{item.cn || item.en}</span>
                  </span>
                </span>
              </button>
            ))}
          </div>
          {multi && <button type="button" className="tool-btn" aria-label={t('cards.nextHand')} onClick={() => select(turn(1))}><Icon name="arrowRight" /></button>}
          {!card && <p role="status">{t(needle ? 'catalog.none' : 'cards.empty')}</p>}
        </div>
        <div ref={typeWheel} className="hand-types" role="group" aria-label={t('cards.type')}>
          {Array.from(types, ([key, label]) => (
            <button key={key} type="button" aria-pressed={key === type}
              onClick={() => { if (key !== type) filter(query, key); }}>
              {label}
            </button>
          ))}
        </div>
        <div className="hand-find subject-search">
          <Icon name="search" size={15} />
          <input type="search" value={query} placeholder={t('cards.find')} aria-label={t('cards.find')}
            onChange={e => filter(e.target.value, type)} spellCheck={false} autoComplete="off" />
          {query && <button type="button" className="subject-search__clear" aria-label={t('roster.filter.clear')} onClick={() => filter('', type)}><Icon name="x" size={14} /></button>}
        </div>
        <div className="reading-meta">
          <span className={data.offline ? 'is-offline' : undefined}>{t(data.offline ? 'source.sample' : 'source.connected')}</span>
          <span>{String(card ? current + 1 : 0).padStart(2, '0')} / {t('cards.count', { count: cards.length })}</span>
        </div>
      </section>
      {card && <article className="card-reading" data-pronoun-scope>
        <div className="card-heading">
          <div key={card.en} className="card-name">
            <h2><NodeView node={card.name} variant="bare" /></h2>
            {card.kind ? <NodeView node={card.kind} variant="bare" /> : card.type ? types.get(card.type) : null}
          </div>
          <div className="rack-pager">
            <button type="button" className="tool-btn" disabled={cards.length < 2} aria-label={t('cards.previous')} onClick={() => select(current - 1)}><Icon name="arrowLeft" /></button>
            <button type="button" className="tool-btn" disabled={cards.length < 2} aria-label={t('cards.next')} onClick={() => select(current + 1)}><Icon name="arrowRight" /></button>
          </div>
        </div>
        <div key={card._id} className="card-clauses">
          <PlainNodes nodes={card.body} />
          {related.map(({ other, lines }) => (
            <div key={other.en}>
              <button type="button" className="card-reference" onClick={() => cards.includes(other) ? select(cards.indexOf(other)) : setParams({ at: other.en }, { replace: true, flushSync: true })}>
                {t('cards.from')}「{plain(other.name)}」<Icon name="arrowUpRight" size={16} />
              </button>
              <PlainNodes nodes={lines} />
            </div>
          ))}
          {!card.body.length && !related.length && <p>{t('cards.noText')}</p>}
        </div>
      </article>}
    </div>
  );
}
