import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { DraftEditor } from '../components/DraftEditor';
import { Icon } from '../components/Icon';
import { NodeView } from '../components/NodeView';
import { ErrorView, LoadingView } from '../components/PageState';
import { usePanelScroll, usePanelState } from '../components/ScrollKeeper';
import { usePreferences } from '../context/PreferencesContext';
import { useWheelChoice } from '../lib/useWheelStep';
import { useData } from '../context/DataContext';
import { createRelationGraph, Data, draftLibrary, draftText, readLocal, sourceKey, type DraftLibrary, type GraphView } from '../lib/draft';
import { draftFragments } from '../lib/library';
import type { AtlasData } from '../lib/types';
import '../styles/draft.css';

const views = ['edit', 'graph'] as const;
type View = typeof views[number];

const defaultSplit = 35;
const starters = ['君主技，', '锁定技，', '出牌阶段限一次，', '出牌阶段开始时，', '你摸一张牌', '回复一点体力'];

function Manuscript({ data, library, value, onChange, treePreview, onFocusSource, active }: {
  active: boolean;
  treePreview: ReactNode; onFocusSource: () => void;
  data: AtlasData; library: DraftLibrary; value: string; onChange: (text: string) => void;
}) {
  const { lang } = usePreferences();
  const tr = draftText(lang);
  const [source, setSource] = useState(value);
  const [split, setSplit] = usePanelState('split', defaultSplit);
  const resize = (ratio: number) => setSplit(Math.round(Math.min(70, Math.max(30, ratio))));
  const [copy, setCopy] = useState('');
  const paper = useRef<HTMLTextAreaElement>(null);
  const proof = useRef<HTMLDivElement>(null);
  const mirror = useRef<HTMLDivElement>(null);
  const inputRef = usePanelScroll('source', paper, active);
  const proofRef = usePanelScroll('sourcePreview', proof, active);
  const [caret] = usePanelState('caret', () => ({ start: 0, end: 0 }));
  useLayoutEffect(() => {
    if (!active) return;
    const input = paper.current!;
    input.setSelectionRange(caret.start, caret.end);
    mirror.current!.scrollTop = input.scrollTop;
    return () => { caret.start = input.selectionStart; caret.end = input.selectionEnd; };
  }, [caret, active]);
  const [hover, setHover] = useState('');
  const [start, end] = (!treePreview && value === source ? hover : '').split(':').map(Number);
  useEffect(() => {
    if (document.activeElement !== paper.current) { setSource(value); return; }
    const id = setTimeout(() => setSource(value), 200);
    return () => clearTimeout(id);
  }, [value]);
  useEffect(() => {
    if (!copy) return;
    const id = setTimeout(() => setCopy(''), 1600);
    return () => clearTimeout(id);
  }, [copy]);
  const preview = useMemo(() => {
    try {
      return data.resolveContent(draftFragments(source)).map((node, i) => <NodeView key={i} node={node} variant="draft" />);
    } catch { return null; }
  }, [data, source]);
  function point() {
    const input = paper.current!;
    const area = proof.current;
    if (!area) return;
    area.querySelector('.is-current')?.classList.remove('is-current');
    if (source !== value || document.activeElement !== input) return;
    // Later matching descendants are deeper than their parent, even for repeated terms.
    const tags = area.querySelectorAll<HTMLElement>('[data-source]');
    for (let i = tags.length - 1; i >= 0; i--) {
      const [from, to] = tags[i].dataset.source!.split(':').map(Number);
      if (from <= input.selectionStart && input.selectionStart < to && input.selectionEnd <= to) {
        const tag = tags[i];
        tag.classList.add('is-current');
        const box = tag.getBoundingClientRect();
        const viewport = area.getBoundingClientRect();
        if (box.top < viewport.top || box.bottom > viewport.bottom) area.scrollTop += box.top - viewport.top;
        break;
      }
    }
  }
  useLayoutEffect(point, [preview, value, treePreview]);
  function insert(key: string) {
    const input = paper.current!;
    // Standalone starters need the enclosing action, not just its body.
    const html = Data.getVariant(library.defaultElements[key], 1).join('');
    const snippet = Data.serializeNodes(library.parse(html), false);
    const cursor = input.selectionStart + snippet.length;
    const next = value.slice(0, input.selectionStart) + snippet + value.slice(input.selectionEnd);
    flushSync(() => { onChange(next); setSource(next); });
    input.setSelectionRange(cursor, cursor);
    input.focus({ preventScroll: true });
  }
  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopy('copied');
    } catch {
      paper.current?.select();
      setCopy('failed');
    }
  };
  return <div className="draft-writing" style={{ '--split': split / 100 } as CSSProperties}>
    <section className="draft-proof">
      <div className="draft-caption"><h2>{tr(treePreview ? 'treePreview' : 'sourcePreview')}</h2></div>
      {treePreview ?? (!value.trim() ? <div className="draft-type">
        {starters.map((key, i) => <button key={key} aria-label={key.replace('，', '')}
          style={{ '--i': i } as CSSProperties} onClick={() => insert(key)}>
          {Array.from(key.replace('，', ''), (char, n) => <span key={n}>{char}</span>)}
        </button>)}
      </div> : <div ref={proofRef} className="draft-preview" data-pronoun-scope tabIndex={0} aria-label={tr('sourcePreview')}
        onMouseOver={e => setHover((e.target as Element).closest<HTMLElement>('[data-source]')?.dataset.source ?? '')}
        onMouseLeave={() => setHover('')}>
        {preview ?? tr('invalid')}
      </div>)}
    </section>
    <div className="draft-fold" role="separator" aria-label={tr('split')} title={tr('split')} tabIndex={0}
      aria-valuemin={30} aria-valuemax={70} aria-valuenow={split} aria-controls="draft-source"
      aria-orientation="horizontal"
      onPointerDown={e => { if (e.button === 0) e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={e => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const handle = e.currentTarget;
        const above = handle.previousElementSibling!.getBoundingClientRect().height;
        const below = handle.nextElementSibling!.getBoundingClientRect().height;
        const bounds = handle.getBoundingClientRect();
        resize(100 * (above + e.clientY - bounds.top - bounds.height / 2) / (above + below));
      }}
      onDoubleClick={() => setSplit(defaultSplit)}
      onKeyDown={e => {
        const delta = { ArrowUp: -5, ArrowLeft: -5, ArrowDown: 5, ArrowRight: 5 }[e.key];
        if (delta) resize(split + delta);
        else if (e.key === 'Home') resize(30);
        else if (e.key === 'End') resize(70);
        else if (e.key === 'Enter') resize(defaultSplit);
        else return;
        e.preventDefault();
      }} />
    <section className="draft-original">
      <div className="draft-caption">
        <label htmlFor="draft-source">{tr('source')}</label>
        <small role="status">{copy ? tr(copy) : tr('count', { count: Array.from(value).length })}</small>
        <button className="tool-btn" disabled={!value} onClick={copyText} title={tr('copy')} aria-label={tr('copy')}>
          <Icon name={copy === 'copied' ? 'check' : 'copy'} size={16} />
        </button>
      </div>
      <div className="draft-input">
        <div aria-hidden="true" ref={mirror}>{end ? <>{value.slice(0, start)}<mark>{value.slice(start, end)}</mark>{value.slice(end)}</> : value}{'\n'}</div>
        <textarea ref={inputRef} id="draft-source" spellCheck={false} value={value} placeholder={tr('placeholder')}
          onSelect={point} onFocus={() => { onFocusSource(); point(); }} onBlur={point} onScroll={e => { mirror.current!.scrollTop = e.currentTarget.scrollTop; }}
          onChange={e => { onFocusSource(); setHover(''); onChange(e.target.value); }} />
      </div>
    </section>
  </div>;
}

function DraftGraph({ library, active }: { library: DraftLibrary; active: boolean }) {
  const { lang, theme } = usePreferences();
  const tr = useMemo(() => draftText(lang), [lang]);
  const root = useRef<HTMLElement>(null);
  const [saved] = usePanelState<{ view?: GraphView }>('graph', {});
  const neighbours = usePanelScroll<HTMLDivElement>('neighbours', undefined, active);
  const graph = useRef<ReturnType<typeof createRelationGraph> | null>(null);
  useLayoutEffect(() => {
    const view = root.current!;
    const instance = createRelationGraph(tr);
    graph.current = instance;
    instance.update({ root: view, entries: library.entries, index: library.index, view: saved.view });
    const observer = new ResizeObserver(() => { if (view.clientWidth) instance.activate(); });
    observer.observe(view.querySelector('canvas')!.parentElement!);
    return () => {
      observer.disconnect();
      saved.view = instance.snapshot();
      instance.destroy();
      graph.current = null;
    };
  }, [library, tr, saved]);
  useLayoutEffect(() => { if (active) graph.current?.activate(); }, [active, theme]);
  return <section className="draft-graph" id="draft-relations-view" ref={root} key={lang}>
    {/* The shared graph only needs a positioning stage for its floating detail view. */}
    <div className="draft-map">
      <canvas id="relation-graph-canvas" data-space-labels="" aria-label={tr('editor.graph.canvas')} />
      <div id="relation-graph-empty" hidden>{tr('editor.graph.empty')}</div>
    </div>
    <div className="draft-legend">
      {['source.token', 'source.snippet', 'graph.isolated', 'graph.selected'].map(key =>
        <span key={key}>{tr('editor.' + key)}</span>)}
      <small id="relation-graph-status" /><small id="relation-graph-scale" />
    </div>
    <aside className="draft-graph-reading" aria-label={tr('editor.graph.title')}>
      <div className="draft-graph-tools">
        <label className="draft-search"><Icon name="search" size={16} />
          <input type="search" id="relation-graph-search" aria-label={tr('editor.graph.search')} placeholder={tr('editor.graph.search')} />
        </label>
        <button id="relation-graph-reset">{tr('editor.graph.reset')}</button>
      </div>
      <div className="draft-graph-tools">
        <button className="draft-graph-mode" id="relation-graph-mode" />
        <label>{tr('editor.graph.density')}
          <input type="range" min="10" max="100" step="10" defaultValue="50" id="relation-graph-density" />
          <output id="relation-graph-filter-value" htmlFor="relation-graph-density" />
        </label>
      </div>
      <div ref={neighbours} id="relation-graph-detail" className="draft-neighbours" aria-live="polite" hidden />
    </aside>
  </section>;
}

function Draft({ data }: { data: AtlasData }) {
  const { t, lang } = usePreferences();
  const { retry, status } = useData();
  const tr = draftText(lang);
  const [view, setView] = usePanelState<View>('view', 'edit');
  const [visitedGraph, setVisitedGraph] = useState(view === 'graph');
  const [value, setValue] = useState(() => readLocal(sourceKey));
  const [failed, setFailed] = useState(false);
  const library = useMemo(() => draftLibrary(data.raw), [data]);
  function show(next: View) {
    if (next === 'graph') setVisitedGraph(true);
    setView(next);
  }
  const viewWheel = useWheelChoice(views, view, show);
  function save(text: string) {
    setValue(text);
    try { localStorage.setItem(sourceKey, text); setFailed(false); } catch { setFailed(true); }
  }
  useEffect(() => { document.title = 'Document丨' + t('nav.draft'); }, [t]);
  return <div className="page frame draft" style={{ '--turn': view === 'graph' ? 1 : -1 } as CSSProperties}>
    <div className="draft-head">
      <h1 className="page-title">{t('nav.draft')}</h1>
      <div ref={viewWheel} className="reading-tabs draft-views" role="group" aria-label={t('nav.draft')}>
        {views.map(name => <button key={name} aria-pressed={view === name} onClick={() => show(name)}>{tr(name)}</button>)}
      </div>
      <small className="draft-status">{tr('local')}</small>
    </div>
    {failed && <div role="alert">{tr('storage')}</div>}
    <div className="draft-sheet" hidden={view !== 'edit'}>
      <DraftEditor library={library} resolveContent={data.resolveContent} active={view === 'edit'} source={value}
        onOutput={save} onRefresh={retry} loading={status === 'loading'}>
        {(treePreview, onFocusSource) => <Manuscript active={view === 'edit'} data={data} library={library} value={value}
          onChange={save} treePreview={treePreview} onFocusSource={onFocusSource} />}
      </DraftEditor>
    </div>
    {visitedGraph && <div className="draft-sheet" hidden={view !== 'graph'}>
      <DraftGraph library={library} active={view === 'graph'} />
    </div>}
  </div>;
}

export function Component() {
  const { data, status, retry } = useData();
  if (data) return <Draft data={data} />;
  return status === 'loading' ? <LoadingView /> : <ErrorView onRetry={retry} />;
}
