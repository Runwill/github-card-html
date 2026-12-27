import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useSearchParams } from 'react-router-dom';
import { useWheelChoice, useWheelStep } from '../lib/useWheelStep';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { usePanelScroll, usePanelState } from '../components/ScrollKeeper';
import { usePreferences } from '../context/PreferencesContext';
import { Icon } from '../components/Icon';
import { ERA_KEYS } from '../lib/i18n';
import { collectionName } from '../lib/types';
import { tokenDetailUrl } from '../lib/tokenDetail';
import {
  fieldsOf, groups, indexPassages, labelOf, normalize, readCatalog, readField, readGroup, recordsFrom,
  searchText, withValue, writeField, type Catalog, type Citation, type Field, type Scalar,
} from '../lib/tokenCatalog';

type Draft = Field & { text: string; key: string };
const choices = ['all', ...groups] as const;
const hex = /^#[a-f0-9]{6}$/i;

const labels: Record<string, [string, string]> = {
  cn: ['中文名', 'Chinese'], name: ['名称', 'Name'], en: ['标识', 'Tag'], color: ['颜色', 'Colour'],
  part: ['分段', 'Part'], role: ['角色', 'Character'], epithet: ['别称', 'Alias'], title: ['称号', 'Title'],
  type: ['类别', 'Type'], replace: ['替换', 'Replace'], irreplaceable: ['不可替换', 'Fixed'],
  highlight: ['高亮', 'Highlight'], id: ['编号', 'ID'], health: ['体力', 'Health'], healthLimit: ['体力上限', 'Max health'],
  position: ['定位', 'Position'], dominator: ['君主', 'Sovereign'], content: ['正文', 'Text'],
  strength: ['纪元', 'Era'], skill_order: ['次序', 'Order'], lore: ['典故', 'Lore'], legend: ['传记', 'Legend'],
};

function Passage({ rows, item }: { rows: Citation[]; item: string }) {
  const { t } = usePreferences();
  const [cursor, setCursor] = usePanelState('citation:' + item, 0);
  const [step, setStep] = useState(0);
  function turn(by: number) {
    setStep(by);
    setCursor(current => (current + rows.length + by) % rows.length);
  }
  const pageWheel = useWheelStep(rows.length > 1 ? turn : null);
  const n = cursor % rows.length;
  const { at, title, text, start, end } = rows[n];
  const left = Math.max(0, start - 50);
  const right = Math.min(text.length, Math.max(left + 126, end + 18));
  return <aside className="catalog-source" aria-label={t('catalog.source')}>
    <div className="catalog-cite">
      <Link to={'/rules?at=' + encodeURIComponent(at)}><span>{t('nav.term')}</span>{title}<Icon name="arrowUpRight" size={15} /></Link>
      {rows.length > 1 && <div ref={pageWheel}>
        <button aria-label={t('catalog.prev')} title={t('catalog.prev')} onClick={() => turn(-1)}><Icon name="arrowLeft" /></button>
        <small>{n + 1} / {rows.length}</small>
        <button aria-label={t('catalog.next')} title={t('catalog.next')} onClick={() => turn(1)}><Icon name="arrowRight" /></button>
      </div>}
    </div>
    <p key={at} data-paging={step !== 0 || undefined} style={{ '--turn': step } as React.CSSProperties}>{left > 0 && '…'}{text.slice(left, start)}<mark>{text.slice(start, end)}</mark>{text.slice(end, right)}{right < text.length && '…'}</p>
  </aside>;
}

export function TokensPage() {
  const { mode, user } = useAuth();
  const { data, retry, status } = useData();
  const passages = useMemo(() => indexPassages(data?.chapters ?? []), [data]);
  const { t, theme, lang } = usePreferences();
  const preview = mode === 'preview';
  const allowed = preview || user?.role === 'admin';
  const [params, setParams] = useSearchParams();
  const filter = choices.find(c => c === params.get('type')) ?? 'all';
  const query = params.get('q') || '';
  const [sample, setSample] = usePanelState('sample', () => preview ? recordsFrom() : null);
  const [managed, setCatalog] = useState<Catalog | null>(null);
  const [revision, setRevision] = useState(0);
  const [pending, setLoading] = useState(!preview);
  const publicRecords = useMemo(() => !allowed && data ? recordsFrom(data.raw) : null, [allowed, data]);
  const catalog = preview ? sample : allowed ? managed : publicRecords;
  const loading = allowed ? pending : status === 'loading';
  const [direction, setDirection] = useState(1);
  const [failure, setFailure] = useState('');
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = usePanelState('limit', 80);
  const [arriving, setArriving] = useState(true);
  const [focused, setFocused] = usePanelState('focused', () => params.has('item'));
  const list = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLElement>(null);
  const resultsRef = usePanelScroll('results', list, !loading && !!catalog);
  const editorRef = usePanelScroll('editor', editor);
  const internalNavigation = useRef(false);
  const lastButton = useRef<HTMLButtonElement | null>(null);
  const dirty = !!draft && draft.text !== String(draft.value);
  const blocked = useBlocker(({ currentLocation, nextLocation }) =>
    !internalNavigation.current && (busy || dirty) && (currentLocation.pathname !== nextLocation.pathname ||
      currentLocation.search !== nextLocation.search));
  useEffect(() => {
    if (blocked.state !== 'blocked') return;
    if (!busy && window.confirm(t('catalog.dirty'))) {
      setDraft(undefined);
      setFailure('');
      blocked.proceed();
    } else blocked.reset();
  }, [blocked, t, busy]);
  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy]);
  useEffect(() => { document.title = t('nav.tokens'); }, [t]);
  useEffect(() => {
    if (!allowed || preview) return;
    const controller = new AbortController();
    setLoading(true);
    setFailure('');
    readCatalog(controller.signal).then(next => {
      if (!controller.signal.aborted) setCatalog(next);
    }).catch(() => {
      if (!controller.signal.aborted) {
        setCatalog(null);
        setFailure(t('catalog.fail'));
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [allowed, preview, revision]);

  const entries = useMemo(() => groups.flatMap(group => (catalog?.[group] ?? []).map(doc => ({
    group, doc, key: group + '/' + doc._id, label: labelOf(doc), text: searchText(doc),
  }))), [catalog]);
  const needle = normalize(query);
  const matches = useMemo(() => {
    if (!needle) return entries;
    const hits = entries.filter(item => item.text.includes(needle));
    const rank = (value: string) => value === needle ? 0 : value.startsWith(needle) ? 1 : 2;
    const score = (item: typeof entries[number]) =>
      Math.min(rank(normalize(item.label)), rank(normalize(item.doc.en)));
    return hits.sort((a, b) => score(a) - score(b));
  }, [entries, needle]);
  const results = filter === 'all' ? matches : matches.filter(item => item.group === filter);
  const selectedKey = params.get('item');
  const selection = results.findIndex(item => item.key === selectedKey);
  const active = results[Math.max(0, selection)];
  const visible = Math.max(selection + 1, limit);
  useEffect(() => {
    if (draft && draft.key !== active?.key) setDraft(undefined);
  }, [active?.key, draft]);
  const citations = active && (preview || !allowed || !data?.offline) ? passages.get(active.key) : undefined;
  const fields = active ? fieldsOf(active.doc) : [];
  const identity = fields.find(field => ['cn', 'name', 'epithet.0.cn', 'en'].includes(field.path) && field.value === active.label);
  const colorField = fields.find(field => field.path === 'color');
  const color = String(draft?.path === 'color' ? draft.text : active?.doc.color ?? '');
  const original = '/index.html?openPanel=panel_tokens&theme=' + theme;

  function navigateWithin(next: URLSearchParams) {
    // The caller has already confirmed discarding the draft, or verified the save.
    internalNavigation.current = true;
    try { setParams(next, { replace: true, flushSync: true }); }
    finally { internalNavigation.current = false; }
  }
  function leave() {
    if (busy || (dirty && !window.confirm(t('catalog.dirty')))) return false;
    setDraft(undefined);
    setFailure('');
    setNotice('');
    return true;
  }
  function choose(type: typeof filter, q: string, key?: string) {
    if (!leave()) return;
    setArriving(false);
    setDirection(key ? (results.findIndex(row => row.key === key) < results.indexOf(active) ? -1 : 1)
      : (choices.indexOf(type) < choices.indexOf(filter) ? -1 : 1));
    const next = new URLSearchParams();
    if (type !== 'all') next.set('type', type);
    if (q) next.set('q', q);
    if (key) next.set('item', key);
    navigateWithin(next);
    if (!key) {
      setLimit(80);
      list.current?.scrollTo(0, 0);
    }
    setFocused(!!key);
    editor.current?.scrollTo(0, 0);
    if (key && matchMedia('(max-width: 800px)').matches) {
      requestAnimationFrame(() => editor.current?.focus({ preventScroll: true }));
    }
  }
  const groupWheel = useWheelChoice(choices, filter, group => choose(group, query), busy);
  function edit(field: Field, text = String(field.value)) {
    if (!allowed || !active || busy || (draft?.path !== field.path && !leave())) return;
    setDraft({ ...field, text, key: active.key });
    setFailure('');
    setNotice('');
  }
  function finish() {
    setDraft(undefined);
    setFailure('');
    requestAnimationFrame(() => {
      const target = lastButton.current;
      const previous = Array.from(editor.current?.querySelectorAll<HTMLButtonElement>('[data-path]') ?? [])
        .find(button => button.dataset.path === draft?.path);
      (previous ?? (target?.isConnected ? target : null))?.focus({ preventScroll: true });
    });
  }
  async function save() {
    if (!draft || !catalog || !active || draft.key !== active.key || busy || !allowed) return;
    if (!dirty) return finish();
    const { doc, group } = active;
    const { path, text, value: before } = draft;
    let value: Scalar = text;
    if (typeof before === 'number') {
      value = Number(text);
      if (!text.trim() || !Number.isFinite(value)) return setFailure(t('catalog.num'));
    }
    if (typeof before === 'boolean') value = text === 'true';
    if (path === 'color' && hex.test(String(before)) && !hex.test(text)) return setFailure(t('catalog.invalid'));
    setBusy(true);
    setFailure('');
    let posted = false;
    try {
      let records;
      if (preview) {
        records = catalog[group].map(row => row === doc ? withValue(doc, path, value) : row);
      } else {
        await writeField(group, doc._id, path, value);
        posted = true;
        records = await readGroup(group);
        const saved = records.find(row => row._id === doc._id);
        if (!saved || readField(saved, path) !== value) throw new Error();
        void retry();
      }
      const nextCatalog = { ...catalog, [group]: records };
      if (preview) setSample(nextCatalog);
      else setCatalog(nextCatalog);
      const changed = records.find(row => row._id === doc._id)!;
      const lost = !searchText(changed).includes(needle);
      const next = new URLSearchParams(params);
      if (lost) next.delete('q');
      next.set('item', draft.key);
      navigateWithin(next);
      finish();
      requestAnimationFrame(() => list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }));
      setNotice(t(preview ? 'catalog.mock' : 'catalog.saved'));
    } catch (error) {
      setFailure(posted ? t('catalog.missing') : t('catalog.failed') + (error instanceof Error ? '：' + error.message : ''));
    } finally {
      setBusy(false);
    }
  }

  function activate(field: Field, button: HTMLButtonElement) {
    if (draft?.path === field.path) {
      editor.current?.querySelector<HTMLElement>('form input, form textarea')?.focus();
      return;
    }
    lastButton.current = button;
    edit(field);
  }
  function renderField(field: Field, order = 0) {
    const parts = field.path.split('.');
    const label = parts.map(key => /^\d+$/.test(key) ? String(Number(key) + 1) : labels[key]?.[lang === 'en' ? 1 : 0] ?? key).join(lang === 'en' ? ' ' : ' ');
    const editing = draft?.path === field.path;
    const swatch = field === colorField && hex.test(color);
    const long = field.path === 'content' || String(field.value).length > 65;
    const value = !allowed && field.path === 'content'
      ? data?.skills.find(skill => skill._id === active.doc._id)?.text ?? field.value
      : field.path === 'strength' && ERA_KEYS[Number(field.value)] ? t(ERA_KEYS[Number(field.value)]) : field.value;
    const display = String(value) || t('catalog.blank');
    return (
      <div className="catalog-field" key={field.path} data-active={editing} data-long={long}
        style={{ '--order': Math.min(order, 4) } as React.CSSProperties}>
        <span title={field.path}>{label}</span>
        <div className="catalog-value">
          {swatch && <label className="catalog-pigment" style={{ backgroundColor: color }} title={allowed ? t('catalog.pick') : color}>
            {allowed && <input type="color" aria-label={t('catalog.pick')} value={color} disabled={busy || (!!draft && !editing)}
              onChange={e => edit(field, e.target.value)} />}
          </label>}
          {editing ? (
            <form onSubmit={e => { e.preventDefault(); void save(); }} onKeyDown={e => {
              if (busy || e.nativeEvent.isComposing) return;
              if (e.key === 'Escape') finish();
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void save(); }
            }}>
              {typeof field.value === 'boolean' ?
                <input autoFocus type="checkbox" aria-label={field.path} checked={draft.text === 'true'} disabled={busy}
                  onChange={e => edit(field, String(e.target.checked))} /> :
                typeof field.value === 'string' && (field.value.length > 65 || field.path === 'content' || field.value.includes('\n')) ?
                <textarea autoFocus aria-label={field.path} value={draft.text} disabled={busy} rows={6} onChange={e => edit(field, e.target.value)} /> :
                <input autoFocus aria-label={field.path} value={draft.text} disabled={busy}
                  onChange={e => edit(field, e.target.value)} />}
              <div className="catalog-save">
                <button type="submit" disabled={busy || !dirty}>{t(busy ? 'catalog.write' : preview ? 'catalog.local' : 'catalog.save')}</button>
                <button type="button" disabled={busy} onClick={finish}>{t('catalog.cancel')}</button>
              </div>
              {failure && <small role="alert">{failure}</small>}
            </form>
          ) : allowed ? <button type="button" disabled={busy} data-path={field.path}
            title={t('catalog.edit') + ' · ' + field.path} aria-label={t('catalog.edit') + ' ' + field.path}
            onClick={e => activate(field, e.currentTarget)}>{display}</button> : <span>{display}</span>}
        </div>
      </div>
    );
  }

  return (
    <div className="frame catalog" lang={lang} data-focus={focused && !!active && !loading}
      style={{ '--turn': direction } as React.CSSProperties}>
      <section className="catalog-index">
        <div className="catalog-heading">
          <h1 className="page-title">{t('nav.tokens')}</h1>
          <div className="subject-search">
            <Icon name="search" />
            <input type="search" value={query} placeholder={t('catalog.find')} aria-label={t('catalog.find')}
              disabled={busy} onChange={e => choose(filter, e.target.value)}
              onKeyDown={e => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'Enter' && active) choose(filter, query, active.key);
                if (e.key === 'ArrowDown' || e.key === 'Enter') {
                  e.preventDefault();
                  list.current?.querySelector<HTMLButtonElement>('[aria-current]')?.focus();
                }
              }} />
            {query && <button aria-label={t('catalog.reset')} onClick={() => choose(filter, '')}><Icon name="x" /></button>}
          </div>
          <button className="catalog-refresh" title={t('catalog.refresh')} aria-label={t('catalog.refresh')}
            disabled={busy || loading} onClick={() => {
              if (!leave()) return;
              if (preview) setSample(recordsFrom());
              else if (allowed) setRevision(n => n + 1);
              else void retry();
            }}><Icon name="rotateCcw" /></button>
        </div>
        <div ref={groupWheel} className="catalog-leaves jade-group" role="group" aria-label={t('catalog.filter')} data-arriving={arriving || undefined}>
          {choices.map((group, i) => (
            <button key={group} aria-pressed={filter === group} disabled={busy}
              style={{ '--i': i } as React.CSSProperties}
              onClick={() => choose(filter === group ? 'all' : group, query)}>
              <span className="leaf-face">
                <span className="leaf-board" aria-hidden="true" />
                <b>{group === 'all' ? t('catalog.all') : collectionName(group, lang)}</b>
                <small>{loading ? '·' : group === 'all' ? matches.length : matches.filter(row => row.group === group).length}</small>
              </span>
            </button>
          ))}
        </div>
        <div className="catalog-results" ref={resultsRef} aria-busy={loading} onKeyDown={e => {
          const steps: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -2, ArrowDown: 2 };
          if (!(e.key in steps)) return;
          const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
          const target = buttons[buttons.indexOf(e.target as HTMLButtonElement) + steps[e.key]];
          if (target) { e.preventDefault(); target.focus(); }
        }}>
          {loading ? <p role="status">{t('common.loading')}</p> : !catalog ? <p role="alert">{failure || t('catalog.fail')}</p>
            : !results.length ? <p>{t('catalog.none')} <button onClick={() => choose('all', '')}>{t('catalog.reset')}</button></p>
            : <div className="catalog-list" key={filter}>
              {results.slice(0, visible).map((item, i) => (
                <button className="catalog-row" key={item.key} aria-current={item === active ? 'true' : undefined}
                  style={{ '--row': Math.min(Math.floor(i / 2), 4) } as React.CSSProperties}
                  onClick={() => choose(filter, query, item.key)} disabled={busy}>
                  <i style={{ backgroundColor: hex.test(String(item.doc.color)) ? String(item.doc.color) : undefined }} />
                  <span>{item.label}</span>
                  <small>{item.group === 'skill' && ERA_KEYS[Number(item.doc.strength)] ? t(ERA_KEYS[Number(item.doc.strength)]) :
                    String(item.doc.en !== item.label && item.doc.en || collectionName(item.group, lang))}</small>
                </button>
              ))}
              {results.length > visible && <button className="catalog-more" onClick={() => setLimit(visible + 80)}>{t('catalog.more')}<Icon name="chevronDown" /></button>}
            </div>}
        </div>
      </section>
      {active && !loading && <section ref={editorRef} tabIndex={-1} className="catalog-editor" aria-label={active.label}>
        <div className="catalog-tools">
          <button className="catalog-return" onClick={() => {
            if (!leave()) return;
            setFocused(false);
            requestAnimationFrame(() => {
              const row = list.current?.querySelector<HTMLButtonElement>('[aria-current]');
              row?.focus({ preventScroll: true });
              row?.scrollIntoView({ block: 'nearest' });
            });
          }}><Icon name="arrowLeft" />{t('catalog.back')}</button>
          <span>{collectionName(active.group, lang)}</span>
          {preview || !allowed ? <small>{t(preview ? 'catalog.sample' : data?.offline ? 'catalog.example' : 'catalog.read')}</small>
            : <a href={original} target="_blank" rel="noreferrer">{t('catalog.admin')}<Icon name="arrowUpRight" size={14} /></a>}
        </div>
        <div className="catalog-sheet" key={active.key}>
          <div className="catalog-word">
            <h2>{allowed && identity ? <button disabled={busy} data-path={identity.path} title={t('catalog.edit')}
              onClick={e => activate(identity, e.currentTarget)}>{active.label}</button> : active.label}</h2>
            <div className="catalog-actions">
              {allowed && fields.length > 0 && <button disabled={busy || !!draft}
                onClick={e => activate(identity ?? fields[0], e.currentTarget)}>{t('catalog.edit')}</button>}
              <Link to={tokenDetailUrl(active.group, active.doc._id)} viewTransition={!matchMedia('(prefers-reduced-motion: reduce)').matches}
                state={{ fromReader: true, sample: preview ? active.doc : undefined }}>{t('catalog.open')}<Icon name="arrowRight" size={15} /></Link>
            </div>
          </div>
          {notice && <small role="status"><Icon name="check" size={16} />{notice}</small>}
          {identity && draft?.path === identity.path && renderField(identity)}
          {fields.filter(field => field !== identity).map(renderField)}
          {citations && <Passage rows={citations} item={active.key} />}
        </div>
      </section>}
    </div>
  );
}
