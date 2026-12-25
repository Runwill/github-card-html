import { useEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import cardPanel from '../../../partials/panel_card.html?raw';
import { Icon } from '../components/Icon';
import { NodeView, PlainNodes } from '../components/NodeView';
import { ErrorView, LoadingView } from '../components/PageState';
import { useData } from '../context/DataContext';
import { usePreferences } from '../context/PreferencesContext';
import { plain } from '../lib/library';
import type { AtlasData, ResolvedNode } from '../lib/types';

function references(node: ResolvedNode, key: string): boolean {
  return node.token?.en === key || !!node.children?.some(child => references(child, key));
}

// Read the same rule fragments as the classic card panel. Keep each effect and its nested terms intact.
function readDeck(data: AtlasData) {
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
    return { ...card, name, kind: entry?.type, body: entry?.body ?? [] };
  });
  const order = Array.from(entries.keys());
  const rank = (key: string) => entries.has(key) ? order.indexOf(key) : order.length;
  return { group, cards: cards.sort((a, b) => rank(a.en) - rank(b.en)) };
}

export function CardsPage() {
  const { data, status, retry } = useData();
  const { t } = usePreferences();
  const [params, setParams] = useSearchParams();
  const { cards, group } = useMemo(() => data ? readDeck(data) : { cards: [], group: undefined }, [data]);
  const deck = useRef<HTMLDivElement>(null);
  const at = params.get('at');
  const current = Math.max(0, cards.findIndex(card => card.en === at || card._id === at));
  const card = cards[current];
  useEffect(() => { document.title = 'Document丨' + t('nav.card'); }, [t]);
  useEffect(() => {
    const strip = deck.current;
    const selected = strip?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (cards.length > 3 && strip && selected && strip.scrollWidth > strip.clientWidth) {
      strip.scrollLeft = selected.offsetLeft - (strip.clientWidth - selected.offsetWidth) / 2;
    }
  }, [current, cards]);
  if (status === 'loading') return <LoadingView />;
  if (status === 'error' || !data) return <ErrorView onRetry={() => void retry()} />;
  if (!card) return <div className="page frame">{t('cards.empty')}</div>;
  const related = card.body.length ? [] : cards.flatMap(other => {
    const lines = other.body.filter(line => references(line, card.en));
    return lines.length ? [{ other, lines }] : [];
  });
  function select(index: number, focus = false) {
    const next = (index + cards.length) % cards.length;
    if (next !== current) setParams({ at: cards[next].en }, { replace: true });
    if (focus) deck.current?.querySelectorAll('button')[next]?.focus({ preventScroll: true });
  }
  function onKey(event: KeyboardEvent) {
    const step: Record<string, number> = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: cards.length - 1 };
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
        <div className="hand-cards" ref={deck} onKeyDown={onKey}>
          {cards.map((item, i) => (
            <button key={item._id} type="button" aria-pressed={i === current} onClick={() => select(i)}
              style={{ '--slot': Math.min(i, 5) } as CSSProperties}>
              <span className="hand-deal">
                <span className="hand-face">
                  <span className="hand-title">{item.cn || item.en}</span>
                  <span className="hand-mark" aria-hidden="true" />
                </span>
              </span>
            </button>
          ))}
        </div>
        <div className="reading-meta">
          <span className={data.offline ? 'is-offline' : undefined}>{t(data.offline ? 'source.sample' : 'source.connected')}</span>
          <span>{String(current + 1).padStart(2, '0')} / {t('cards.count', { count: cards.length })}</span>
        </div>
      </section>
      <article className="card-reading" data-pronoun-scope>
        <div className="card-heading">
          <div key={card.en} className="card-name">
            <h2><NodeView node={card.name} variant="bare" /></h2>
            {card.kind ? <NodeView node={card.kind} variant="bare" /> : card.type}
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
              <button type="button" className="card-reference" onClick={() => select(cards.indexOf(other))}>
                {t('cards.from')}「{plain(other.name)}」<Icon name="arrowUpRight" size={16} />
              </button>
              <PlainNodes nodes={lines} />
            </div>
          ))}
          {!card.body.length && !related.length && <p>{t('cards.noText')}</p>}
        </div>
      </article>
    </div>
  );
}
