import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link, useLocation, useNavigate, useParams, useRevalidator, type LoaderFunctionArgs, useLoaderData } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { NodeView, PlainNodes } from '../components/NodeView';
import { LoadingView } from '../components/PageState';
import { usePanel, usePanelScroll, usePanelState } from '../components/ScrollKeeper';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { usePreferences } from '../context/PreferencesContext';
import { ApiError, getStoredToken, requestJson } from '../lib/api';
import { ERA_KEYS } from '../lib/i18n';
import { groups, indexPassages, type Group } from '../lib/tokenCatalog';
import { type Change, type Detail, identityNode, sampleDetail, sourceRoute, tokenDetailUrl } from '../lib/tokenDetail';
import { collectionName, type AtlasData, type RawSkill, type RawSkillRole } from '../lib/types';
import { useWheelChoice } from '../lib/useWheelStep';
import { cardReferences, readDeck } from './CardsPage';
import { HealthMarks } from './SubjectsPage';
import '../styles/token-detail.css';

const views = ['peers', 'related', 'logs'] as const;
type View = typeof views[number];

export async function loader({ params, request }: LoaderFunctionArgs) {
  const { collection, id } = params;
  if (!id || !groups.includes(collection as Group)) return { missing: true };
  if (!getStoredToken()) return null;
  try {
    const result = await requestJson<Detail>('/tokens/detail?' + new URLSearchParams({ collection: collection!, id }),
      { auth: true, signal: AbortSignal.any([request.signal, AbortSignal.timeout(12000)]) });
    if (result?.collection !== collection || result.id !== id || result.token?._id !== id ||
        !result.semantic || !Array.isArray(result.semantic.peers) || !result.related ||
        (result.related.matches !== undefined && (!Array.isArray(result.related.matches) ||
          result.related.matches.some(match => !Array.isArray(match?.nodes)))) ||
        !Array.isArray(result.logs?.token) || !Array.isArray(result.logs?.related)) return { failed: true };
    if (typeof result.semantic.label !== 'string' || !result.semantic.label) {
      result.semantic.label = String(result.token.cn || result.token.name || result.token.en || id);
    }
    return { result };
  } catch (error) {
    return error instanceof ApiError && [400, 404].includes(error.status) ? { missing: true } : { failed: true };
  }
}

function Notes({ role }: { role: RawSkillRole }) {
  const { t } = usePreferences();
  return role.lore || role.legend ? <div className="skill-record__sources" aria-label={t('detail.notes')}>
    {role.lore && <p className="skill-record__note">{role.lore}</p>}
    {role.legend && <p className="skill-record__note">{role.legend}</p>}
  </div> : null;
}

function Related({ data, detail }: { data: AtlasData; detail: Detail }) {
  const { t } = usePreferences();
  const { collection, id, token, related } = detail;
  if (collection === 'character') {
    const person = data.people.find(p => p._id === id);
    if (!person) return <p>{t('detail.missing')}</p>;
    const health = Number(person.health) || 0;
    return <>
      <div className="folio-origin">
        <NodeView node={person.titleTree} />
        <HealthMarks current={health} limit={Math.max(health, person.healthLimit ?? person.maxHp ?? health)}
          mark={data.healthMarkTree} lostMark={data.lostHealthMarkTree} label={t('roster.health')} />
      </div>
      {person.moves.map(move => <section className="skill-record" key={move.skill._id}>
        <h3><NodeView node={move.skill.nameTree} variant="bare" /></h3>
        <div className="skill-record__body">
          {move.dominatorTree && <><NodeView node={move.dominatorTree} variant="bare" />，</>}
          <NodeView node={move.skill.tree} />
        </div>
        <Notes role={move} />
      </section>)}
      {!person.moves.length && <p>{t('roster.noSkill')}</p>}
    </>;
  }
  if (collection === 'skill') {
    // Peers may have the same name in a different era. Read this document's own body.
    const skill = token as unknown as RawSkill;
    const roles = skill.role || [];
    const sovereign = roles.length > 0 && roles.every(role => role.dominator);
    const [mark] = data.resolveContent(['<dominatorSkill></dominatorSkill>']);
    return <section data-pronoun-scope className="skill-record">
      <div className="folio-origin">{roles.map((role, i) => {
        const owner = data.people.find(p => p.id === Number(role.id));
        return owner && <span key={i}><NodeView node={owner.nameTree} variant="bare" />
          {role.dominator && !sovereign && mark && <NodeView node={mark} />}</span>;
      })}</div>
      {sovereign && mark && <><NodeView node={mark} />，</>}
      <PlainNodes nodes={data.resolveContent([skill.content || ''])} />
      {roles.map((role, i) => <Notes key={i} role={role} />)}
    </section>;
  }
  if (collection === 'card') {
    const { cards } = readDeck(data);
    const card = cards.find(c => c._id === id);
    const references = cardReferences(cards, card);
    return <>
      <div className="folio-origin">{card?.kind ? <NodeView node={card.kind} /> : String(token.type || '')}</div>
      {card && <PlainNodes nodes={card.body} />}
      {references.map(({ other, lines }) => <section key={other._id} data-pronoun-scope>
        <div className="folio-origin">{t('cards.from')} <NodeView node={other.name} /></div>
        <PlainNodes nodes={lines} />
      </section>)}
      {!card?.body.length && !references.length && <p>{t('cards.noText')}</p>}
    </>;
  }
  const examples = indexPassages(data.chapters).get(collection + '/' + id) ?? [];
  const matches = related.matches ?? [];
  return <>
    {related.status === 'missing-panel' && <p role="status">{t('detail.missingPanel')}</p>}
    {matches.map(({ nodes, partKey }, i) => {
      const body = data.resolveContent(nodes);
      const chapter = data.chapters.find(c => c.srcId && c.srcId === body[0]?.srcId);
      const label = <><small>{String(i + 1).padStart(2, '0')}</small>{t('detail.definitions')}</>;
      return <section className="folio-passage" key={i} data-pronoun-scope>
        <div className="folio-origin">{chapter ? <Link to={'/rules?at=' + encodeURIComponent(chapter.srcId!)}>
          {label}<Icon name="arrowUpRight" size={16} /></Link> : label}
          {partKey && <small>{partKey}</small>}
        </div>
        <div className="chapter__body"><PlainNodes nodes={body} /></div>
      </section>;
    })}
    {examples.map(({ at, title, line }, i) => <section className="folio-passage" key={at} data-pronoun-scope>
      <div className="folio-origin">
        <Link to={'/rules?at=' + encodeURIComponent(at)}><small>{String(i + 1).padStart(2, '0')}</small>
          {t('detail.examples')} · {title}<Icon name="arrowUpRight" size={16} /></Link>
      </div>
      <div className="chapter__body"><NodeView node={line} block /></div>
    </section>)}
    {!matches.length && !examples.length && related.status !== 'missing-panel' && <p>{t('detail.noSource')}</p>}
  </>;
}

function Changes({ items, title }: { items: Change[]; title: string }) {
  const { t, lang } = usePreferences();
  return <section className="folio-changes">
    <h3>{title} <small>{items.length}</small></h3>
    {!items.length && <p>{t('detail.noLogs')}</p>}
    {items.map(({ type, username, createdAt, path, from, to, value }, i) => {
      const action = type === 'create' ? 'create' : type === 'delete-doc' ? 'remove' : type === 'delete-field' ? 'field' : 'update';
      return <article key={i}>
        <div className="folio-origin">{t(`detail.${action}`)} {username}
          {createdAt && <time dateTime={createdAt}>{new Date(createdAt).toLocaleString(lang)}</time>}
        </div>
        {path && <code>{path}</code>}
        {[from, value !== undefined ? value : to].map((v, index) => v !== undefined &&
          <div className="folio-diff" key={index}><small>{t(index ? 'detail.after' : 'detail.before')}</small>
            <pre>{typeof v === 'string' ? v : JSON.stringify(v, null, 2)}</pre></div>)}
      </article>;
    })}
  </section>;
}

function Reader({ data, detail }: { data: AtlasData; detail: Detail }) {
  const { collection, token, semantic, id, logs } = detail;
  const { t, lang } = usePreferences();
  const { user } = useAuth();
  const { returning } = usePanel();
  const [arrive] = useState(!returning);
  const [view, select] = usePanelState<View>('view', 'related');
  const wheel = useWheelChoice(views, view, select);
  const pane = usePanelScroll('body:' + view);
  const color = String(token.color ?? '').trim();
  const valid = !color || color.length <= 80 && !/(?:var|url|env)\(|^(?:transparent|currentcolor|inherit|initial|unset|revert(?:-layer)?)$/i.test(color)
    && CSS.supports('color', color);
  const peers = semantic.peers.filter(p => p.collection !== collection || p.id !== id);
  const era = ERA_KEYS[Number(token.strength)];
  const edit = user?.role === 'admin' || data.offline;
  const current = useMemo(() => identityNode(detail), [detail]);
  const content = useMemo(() => <Related data={data} detail={detail} />, [data, detail]);
  useEffect(() => { document.title = t('detail.help') + ' · ' + semantic.label; }, [semantic.label, t]);
  return <div className="folio" data-arrive={arrive || undefined} lang={lang}
    style={{ '--pigment': valid && color || 'var(--accent)' } as CSSProperties}>
    <div className="folio-fan jade-group" role="group" aria-label={t('detail.help')} ref={wheel}
      onKeyDown={event => {
        const step = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : 0;
        if (!step) return;
        event.preventDefault();
        const i = (views.indexOf(view) + step + views.length) % views.length;
        select(views[i]);
        event.currentTarget.querySelectorAll('button')[i].focus({ preventScroll: true });
      }}>
      {views.map((key, i) => <button key={key} type="button" aria-pressed={view === key} onClick={() => select(key)}
        aria-controls="folio-reading" style={{ '--i': i } as CSSProperties}>
        <span className="leaf-board" aria-hidden="true" />
        <b>{t(`detail.${key}`)}</b>
      </button>)}
    </div>
    <article className="folio-text">
      <header className="folio-id">
        <div className="folio-meta">
          <span>{collectionName(collection, lang)}</span>
          {era && <span>{t(era)}</span>}
          {data.offline && <small>{t('source.sample')}</small>}
          <Link to={'/tokens?' + new URLSearchParams({ type: collection, item: collection + '/' + id })}>
            {t(edit ? 'catalog.edit' : 'detail.catalog')}<Icon name="arrowUpRight" size={16} /></Link>
        </div>
        <h1 className={token.dominator ? 'is-dominator' : undefined} data-long={semantic.label.length > 6 || undefined}>
          <NodeView node={current} variant="bare" />
        </h1>
        {(color || !!token.en && token.en !== semantic.label) && <div className="folio-mark">
          {valid && color && <i aria-hidden="true" />}
          {!!token.en && token.en !== semantic.label && <span>{String(token.en)}</span>}
          {color && <span>{valid ? color : t('detail.invalid')}</span>}
        </div>}
      </header>
      <div id="folio-reading" className="folio-body" ref={pane} tabIndex={0} role="region" aria-label={t(`detail.${view}`)} key={id + view}>
        <div className="folio-sheet">
          {view === 'related' ? content : view === 'peers' ? <>
            {!peers.length && <p>{t('detail.noPeers')}</p>}
            {peers.map(p => <Link className="folio-peer" key={p.collection + p.id} to={tokenDetailUrl(p.collection, p.id)}
              state={{ fromReader: true }}>
              {typeof p.label === 'string' ? p.label : String(token.en || semantic.label)}
              <small>{collectionName(p.collection, lang)} {p.strength != null && ERA_KEYS[p.strength] && t(ERA_KEYS[p.strength])}</small>
              <Icon name="arrowUpRight" size={17} /></Link>)}
          </> : data.offline ? <p>{t('detail.sample')}</p> : <>
            <Changes items={logs.token} title={t('nav.tokens')} />
            <Changes items={logs.related} title={t('detail.related')} />
          </>}
        </div>
      </div>
    </article>
  </div>;
}

export function Component() {
  const { collection, id } = useParams();
  const result = useLoaderData<typeof loader>();
  const { data, retry } = useData();
  const { mode } = useAuth();
  const { t } = usePreferences();
  const { revalidate } = useRevalidator();
  const { state, search } = useLocation();
  const navigate = useNavigate();
  const [help, setHelp] = useState(false);
  const panel = new URLSearchParams(search).get('sourcePanel');
  const detail = useMemo(() => mode === 'preview' && data && !result?.missing
    ? sampleDetail(data, collection as Group, id!, state?.sample) : result?.result, [mode, data, result, id, collection, state]);
  const back = () => {
    if (state?.fromReader) return navigate(-1);
    const fallback = () => navigate(sourceRoute(panel || ''), { replace: true, state: { resumePanel: true } });
    const source: Window | null = window.opener;
    if (!panel || !source || source.closed) return fallback();
    try {
      if (source.location.origin !== location.origin) return fallback();
      source.focus();
      if (localStorage.getItem('card_token_detail_close_on_return') === 'true') return window.close();
      // Browser tab activation is asynchronous. Don't replace an otherwise live reader.
      const origin = location.href;
      window.setTimeout(() => {
        if (location.href !== origin || !document.hasFocus()) return;
        try {
          if (source.closed || !source.document.hasFocus()) void fallback();
        } catch { void fallback(); }
      }, 180);
    } catch { void fallback(); }
  };
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
          document.querySelector('[data-modal-open=true]') || (event.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]')) return;
      if (event.key === '?') setHelp(value => !value);
      if (event.key === 'Escape') help ? setHelp(false) : back();
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  });
  const failed = result?.failed || mode === 'signedIn' && data?.offline;
  return <div className="frame folio-page">
    <div className="folio-tools">
      <button onClick={back}><Icon name="arrowLeft" />{t('detail.back')}</button>
      {help && <p role="status">{t('detail.guide')}</p>}
    </div>
    {failed || result?.missing || (data && !detail) ? <div className="state-page" role="alert">
      <p>{t(failed ? 'catalog.fail' : 'detail.missing')}</p>
      {failed && <button onClick={() => { if (data?.offline) void retry(); void revalidate(); }}>{t('common.retry')}</button>}
    </div> : data && detail ? <Reader data={data} detail={detail} /> : <LoadingView />}
  </div>;
}
