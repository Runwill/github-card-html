import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type PointerEvent as ReactPointer } from 'react';
import { NodeView } from './NodeView';
import type { AtlasData } from '../lib/types';
import { usePanel, usePanelScroll, usePanelState } from './ScrollKeeper';
import { usePreferences } from '../context/PreferencesContext';
import {
  canNest, Data, draftKeymap, draftText, loadTree, locate, nodeColor, place, Recommendations, treeKey,
  type DraftLibrary, type DraftNode, type DraftTree, type Entry, type Placement,
} from '../lib/draft';
import { Icon } from './Icon';
import { useWindows } from './WorkspaceWindows';

type Props = {
  library: DraftLibrary;
  resolveContent: AtlasData['resolveContent'];
  active: boolean;
  source: string;
  onOutput: (text: string) => void;
  onRefresh: () => Promise<void>;
  loading: boolean;
  children: (treePreview: ReactNode, onFocusSource: () => void) => ReactNode;
};
type Snapshot = { tree: DraftTree; id: string; last: string };
type Drop = { id: string; mode: Placement };

// The palette does not change when typing, selecting or dragging in the tree.
const Palette = memo(function Palette({ entries, variant, empty }: { entries: Entry[]; variant: string; empty: string }) {
  return entries.length ? entries.map(entry => <button key={entry.key} data-entry={entry.key}>
    {entry.key}{entry.hasVariant && <sup>{variant}</sup>}
  </button>) : <small>{empty}</small>;
});

export function DraftEditor({ library, resolveContent, active, source, onOutput, onRefresh, loading, children }: Props) {
  const { lang } = usePreferences();
  const { ask } = useWindows();
  const tr = useMemo(() => draftText(lang), [lang]);
  const [current, setCurrent] = usePanelState<Snapshot>('current', () => ({ tree: loadTree(), id: '', last: '' }));
  const { tree, id, last } = current;
  const [showTree, setShowTree] = usePanelState('showTree', () => !source.trim() && tree.nodes.length > 0);
  const selected = locate(tree.nodes, id)?.node;
  const [edit, setEdit] = useState('');
  const [query, setQuery] = usePanelState('query', '');
  const [pinned, setPinned] = usePanelState('pinnedVariant', false);
  const [held, setHeld] = useState(false);
  const variant = pinned || held;
  const [both, setBoth] = usePanelState('both', true);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [logs, setLogs] = usePanelState<string[]>('logs', []);
  const [expanded, setExpanded] = usePanelState('expanded', false);
  const { returning } = usePanel();
  const resuming = useRef(returning);
  const [drop, setDrop] = useState<Drop>();
  const search = useRef<HTMLInputElement>(null);
  const outline = useRef<HTMLDivElement>(null);
  const proof = useRef<HTMLDivElement>(null);
  const entriesRef = usePanelScroll<HTMLDivElement>('entries', undefined, active);
  const treeRef = usePanelScroll('tree', outline, active);
  const previewRef = usePanelScroll('treePreview', proof, active);
  const inspector = usePanelScroll<HTMLDivElement>('inspector', undefined, active);
  const suggestions = usePanelScroll<HTMLDivElement>('suggestions', undefined, active);
  const [pending, setPending] = useState<DraftNode[]>();
  const preview = useMemo(() => {
    try {
      const doc = Data.documentFromNodes(pending ?? tree.nodes, tree.documentRootId);
      return resolveContent(doc.children).map(node => <NodeView key={node.srcId} node={node} variant="draft" />);
    } catch { return null; }
  }, [pending, tree, resolveContent]);
  useLayoutEffect(() => {
    const panel = proof.current;
    if (!panel || !active) return;
    panel.querySelector('.is-current')?.classList.remove('is-current');
    const target = id && panel.querySelector<HTMLElement>(`[data-source="${CSS.escape(id)}"]`);
    if (!target) return;
    target.classList.add('is-current');
    if (resuming.current) return;
    const box = target.getBoundingClientRect();
    const bounds = panel.getBoundingClientRect();
    if (box.top < bounds.top || box.bottom > bounds.bottom) panel.scrollTop += box.top - bounds.top;
  }, [id, active, preview, showTree]);
  const [history] = usePanelState('history', () => ({ past: [] as Snapshot[], future: [] as Snapshot[] }));
  const keys = useMemo(draftKeymap, []);
  const results = useMemo(() => Data.matchingEntries(library.entries, query), [library, query]);
  const related = useMemo(() => last
    ? Recommendations.getForKey(library.index, library.entries, last, both, 30) : [], [last, both, library]);
  const direction = tr(both ? 'editor.recommendation.modeBidirectional' : 'editor.recommendation.modeDirected');

  function log(line: string) {
    const stamp = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    setLogs(lines => [stamp + '  ' + line, ...lines].slice(0, 80));
  }
  useEffect(() => {
    if (!resuming.current) log(tr('editor.log.paletteReady', { count: library.entries.length, corpus: library.relationCorpus.length }));
  }, [library]);
  useEffect(() => {
    if (!resuming.current && last) log(tr(related.length ? 'editor.log.recommendations' : 'editor.log.noRecommendations',
      { count: related.length, mode: direction }));
  }, [related, last]);
  useEffect(() => {
    if (resuming.current) { resuming.current = false; return; }
    const panel = outline.current;
    const row = panel?.querySelector('[aria-selected=true]');
    if (!active || !panel || !row) return;
    const box = row.getBoundingClientRect();
    const bounds = panel.getBoundingClientRect();
    if (box.top < bounds.top) panel.scrollTop += box.top - bounds.top;
    else if (box.bottom > bounds.bottom) panel.scrollTop += box.bottom - bounds.bottom;
  }, [id, active]);

  function commit(next: Snapshot, record = true) {
    if (record) {
      history.past = [...history.past.slice(-79), current];
      history.future = [];
    }
    setEdit('');
    setMessage('');
    setShowTree(true);
    setCurrent(next);
    try { localStorage.setItem(treeKey, JSON.stringify(next.tree)); setFailed(false); } catch { setFailed(true); }
  }
  function undo(redo = false) {
    const next = (redo ? history.future : history.past).pop();
    if (!next) return;
    (redo ? history.past : history.future).push(current);
    commit(next, false);
    log(tr(redo ? 'editor.log.redone' : 'editor.log.undone'));
  }
  function select(nodeId: string, editing = false) {
    setShowTree(true);
    setEdit(editing ? nodeId : '');
    setMessage('');
    setCurrent(prev => ({ ...prev, id: nodeId }));
  }
  function modify(nodeId: string, change: (node: DraftNode) => void, previewOnly = false) {
    const next = structuredClone(current);
    const info = locate(next.tree.nodes, nodeId);
    if (!info) return;
    change(info.node);
    // In-progress input must not create undo steps or write to either stored draft.
    if (previewOnly) setPending(next.tree.nodes);
    else commit(next);
  }
  function remove() {
    const next = structuredClone(current);
    const info = locate(next.tree.nodes, id);
    if (!info) return;
    info.list.splice(info.at, 1);
    commit({ ...next, id: '' });
    log(tr('editor.log.deleted'));
  }
  function insert(item?: Entry | string, target = id, mode: Placement = 'child') {
    const next = structuredClone(current);
    const nodes = next.tree.nodes;
    let items: DraftNode[];
    if (typeof item === 'string') {
      const moving = locate(nodes, item);
      if (!moving) return;
      items = [moving.node];
    } else if (item) {
      items = library.parse(Data.getVariant(item.value, variant ? 1 : 0).join(''));
      next.last = item.key;
    } else items = [{ id: Data.makeId(), element: false, text: '', tag: '', attrs: {}, children: [] }];
    if (!place(nodes, items, target, mode, typeof item === 'string')) return;
    next.id = items[0].id;
    commit(next);
    if (!item) setEdit(next.id);
    else log(typeof item === 'string' ? tr('move') : tr('editor.log.inserted', { key: item.key }));
  }
  function expand(open: boolean) {
    const next = structuredClone(current);
    function visit(nodes: DraftNode[]) {
      for (const node of nodes) {
        if (node.element) node.expanded = open;
        visit(node.children);
      }
    }
    visit(next.tree.nodes);
    commit({ ...next, id: open ? id : '' });
  }
  function importSource() {
    if (!source.trim()) return;
    const accept = () => {
      const nodes = library.parse(source);
      commit({ tree: { ...tree, nodes }, id: nodes[0]?.id || '', last: '' });
      log(tr('editor.log.imported', { count: nodes.length }));
    };
    if (tree.nodes.length) ask({ title: tr('replaceTree'), action: tr('import'), accept });
    else accept();
  }
  function output() {
    const text = Data.serializeNodes(tree.nodes, tree.escapeQuotes);
    const accept = () => {
      setShowTree(false);
      onOutput(text);
      log(tr('editor.log.applied'));
    };
    if (source && source !== text) ask({ title: tr('replace'), action: tr('output'), accept });
    else accept();
  }
  function updateNode(node: DraftNode, value: string, element = node.element, previewOnly = false) {
    const tag = element ? value.trim() || 'span' : value;
    setPending(undefined);
    if (!previewOnly) setEdit('');
    if (element === node.element && tag === node.tag) return;
    if (element && !Data.isSafeTag(tag)) return !previewOnly && setMessage(tr('unsafe'));
    if (element && Data.isVoidTag(tag) && node.children.length) return !previewOnly && setMessage(tr('editor.node.voidChildren'));
    if (element && Object.entries(node.attrs).some(([k, v]) => !Data.isSafeAttribute(tag, k, v))) {
      return !previewOnly && setMessage(tr('editor.node.unsafeTagAttributes'));
    }
    modify(node.id, n => {
      n.element = element;
      n.tag = tag;
      n.text = element ? library.chineseMap[tag.toLowerCase()]?.label || tag : tag;
    }, previewOnly);
  }
  function changeAttribute(node: DraftNode, original: string, name: string, value: string, previewOnly = false) {
    setPending(undefined);
    if ((name !== original && Object.hasOwn(node.attrs, name)) || !Data.isSafeAttribute(node.tag, name, value)) {
      if (!previewOnly) setMessage(tr(name !== original ? 'editor.attributes.invalidName' : 'editor.attributes.unsafeValue'));
      return false;
    }
    modify(node.id, n => {
      if (name !== original) delete n.attrs[original];
      n.attrs[name] = value;
    }, previewOnly);
    return true;
  }

  useEffect(() => {
    if (!active) { setHeld(false); return; }
    const clear = () => setHeld(false);
    const up = (e: KeyboardEvent) => { if (e.key.toLowerCase() === keys.editor_variant_mode) clear(); };
    const down = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.altKey || document.querySelector('[data-modal-open="true"]')) return;
      if ((e.target as Element)?.closest?.('.draft-writing')) return;
      const key = e.key.toLowerCase();
      if (key === keys.editor_variant_mode && (key === 'control' || !(e.target as Element)?.closest?.('input,textarea'))) {
        setHeld(true);
        return;
      }
      if ((e.target as Element)?.closest?.('input,textarea,select,[contenteditable=true]')) return;
      if (e.metaKey || e.ctrlKey) {
        if (key !== 'z' && key !== 'y') return;
        e.preventDefault();
        undo(key === 'y' || e.shiftKey);
        return;
      }
      const commands: Record<string, () => void> = {
        editor_focus_search: () => search.current?.focus(),
        editor_clear_selection: () => select(''),
        editor_delete_selected: remove,
        editor_add_child: () => insert(),
        editor_add_sibling: () => insert(undefined, id, 'after'),
        editor_edit_selected: () => setEdit(id),
      };
      const action = Object.keys(commands).find(name => keys[name] === key);
      if (action) { e.preventDefault(); commands[action](); }
    };
    document.addEventListener('keydown', down);
    document.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    return () => {
      document.removeEventListener('keydown', down);
      document.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
    };
  });

  // Capture only after the drag threshold so uncomplicated clicks still select or edit.
  const drag = useRef<{ x: number; y: number; item: Entry | string; moving: boolean } | null>(null);
  const suppress = useRef(false);
  function start(e: ReactPointer, item: Entry | string) {
    if (e.button !== 0 || (e.target as Element).closest('input,.draft-toggle')) return;
    suppress.current = false;
    drag.current = { x: e.clientX, y: e.clientY, item, moving: false };
  }
  function move(e: ReactPointer) {
    const payload = drag.current;
    if (!payload || !(e.buttons & 1)) return;
    if (!payload.moving) {
      if (Math.hypot(e.clientX - payload.x, e.clientY - payload.y) < 6) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      payload.moving = true;
    }
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const panel = outline.current;
    if (!panel || !panel.contains(el)) return setDrop(undefined);
    const bounds = panel.getBoundingClientRect();
    if (e.clientY < bounds.top + 22) panel.scrollTop -= 12;
    if (e.clientY > bounds.bottom - 22) panel.scrollTop += 12;
    const row = el?.closest<HTMLElement>('.draft-node');
    if (!row) return setDrop({ id: '', mode: 'child' });
    const target = row.dataset.id!;
    const node = locate(tree.nodes, target)?.node;
    if (!node) return;
    const box = row.getBoundingClientRect();
    const y = (e.clientY - box.top) / box.height;
    const mode = canNest(node) && y > .25 && y < .75 ? 'child' : y < .5 ? 'before' : 'after';
    setDrop({ id: target, mode });
  }
  function end(e: ReactPointer) {
    const payload = drag.current;
    drag.current = null;
    setDrop(undefined);
    if (!payload?.moving || e.type === 'pointercancel') return;
    suppress.current = true;
    if (drop) insert(payload.item, drop.id, drop.mode);
  }
  function entryAt(target: EventTarget) {
    const key = (target as Element).closest<HTMLElement>('[data-entry]')?.dataset.entry;
    return key && library.entries.find(entry => entry.key === key);
  }
  function renderNodes(nodes: DraftNode[], depth = 0) {
    return nodes.map(node => {
      const open = node.expanded !== false;
      const meta = node.element ? library.chineseMap[node.tag.toLowerCase()] : undefined;
      const label = node.element ? meta?.label : tr('editor.node.text');
      const attrs = node.element && Object.entries(node.attrs)
        .filter(([k, v]) => !(v === '' && (k === 'class_name' || k === 'epithet')))
        .map(([k, v]) => v === true || !v ? k : k + '=' + v).join(' ');
      const pigment = node.element ? nodeColor(node.tag, meta?.color) : 'var(--ink-mute)';
      return <li key={node.id} style={{ '--depth': depth, '--pigment': pigment } as CSSProperties}>
        <div role="treeitem" className="draft-node" data-id={node.id} tabIndex={0} aria-selected={id === node.id}
          data-text={!node.element || undefined}
          aria-expanded={node.element && node.children.length ? open : undefined}
          data-drop={drop?.id === node.id ? drop.mode : undefined}
          onPointerDown={event => start(event, node.id)}
          onClick={event => {
            if (!suppress.current && !(event.target as Element).closest('button,input')) select(node.id, id === node.id);
          }}
          onKeyDown={event => {
            if (event.target !== event.currentTarget || event.key !== 'Enter') return;
            select(node.id, id === node.id);
          }}>
          {node.element && node.children.length > 0 && <button className="draft-toggle" aria-label={tr('editor.action.toggleNode')}
            onClick={() => modify(node.id, n => { n.expanded = !open; })}><Icon name="chevronDown" size={14} /></button>}
          {label && (!node.element || label !== node.tag) && <span>{label}</span>}
          <div className="draft-value">
            {edit === node.id ? <input autoFocus defaultValue={node.tag} aria-label={tr(node.element ? 'tag' : 'editor.node.text')}
              onChange={e => updateNode(node, e.target.value, node.element, true)}
              onFocus={e => e.currentTarget.select()} onBlur={e => updateNode(node, e.currentTarget.value)}
              onKeyDown={e => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'Escape') { e.currentTarget.value = node.tag; e.currentTarget.blur(); }
                if (e.key === 'Enter') e.currentTarget.blur();
              }} /> : <code>{node.tag || tr('editor.node.textEmpty')}</code>}
            {attrs && <small>{attrs}</small>}
          </div>
        </div>
        {node.element && open && node.children.length > 0 && <ul role="group">{renderNodes(node.children, depth + 1)}</ul>}
      </li>;
    });
  }

  return <div className="draft-editor" onPointerMove={move} onPointerUp={end} onPointerCancel={end}
    onPointerDownCapture={() => { suppress.current = false; drag.current = null; }}>
    <section className="draft-library"
      onPointerDown={event => { const entry = entryAt(event.target); if (entry) start(event, entry); }}
      onClick={event => { const entry = entryAt(event.target); if (entry && !suppress.current) insert(entry); }}>
      <div className="draft-caption">
        <h2>{tr('editor.palette.title')}</h2>
        <button aria-pressed={variant} onClick={() => setPinned(!pinned)}>{tr('editor.variant.short')}</button>
        <button className="tool-btn" title={tr('editor.action.reloadPalette')} aria-label={tr('editor.action.reloadPalette')}
          disabled={loading} onClick={onRefresh}><Icon name="rotateCcw" size={15} /></button>
      </div>
      <label className="draft-search"><Icon name="search" size={15} />
        <input type="search" ref={search} placeholder={tr('editor.search.placeholder')} aria-label={tr('search')}
          value={query} onChange={e => setQuery(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && results[0]) insert(results[0]); }} />
        <small>{results.length}</small>
        {query && <button aria-label={tr('editor.log.clear')} onClick={() => setQuery('')}><Icon name="x" size={14} /></button>}
      </label>
      <div className="draft-entries" ref={entriesRef}>
        <Palette entries={results} variant={tr('editor.variant.short')} empty={tr('none')} />
      </div>
      {last && <div className="draft-related">
        <div className="draft-actions"><h3>{tr('editor.recommendations.title')}</h3><small>{last}</small>
          <button aria-pressed={both} onClick={() => setBoth(!both)}>{direction}</button>
        </div>
        <div className="draft-suggestions" ref={suggestions}>{related.length ? related.map(({ entry, score, nested, adjacent }) =>
          <button key={entry.key} data-entry={entry.key}>{entry.key}{entry.hasVariant && <sup>{tr('editor.variant.short')}</sup>}
            <small>{tr('editor.recommendation.scoreDetail', { score, nested, adjacent })}</small>
          </button>) : <small>{tr('editor.graph.noRelated')}</small>}</div>
      </div>}
    </section>
    <section className="draft-tree" onFocus={e => {
      if (e.target.closest('.draft-node, .draft-inspector')) setShowTree(true);
    }}>
      <div className="draft-caption">
        <h2>{tr('editor.tree.title')}</h2>
        <button className="tool-btn" aria-label={tr('undo')} title={tr('undo')} disabled={!history.past.length} onClick={() => undo()}><Icon name="undo" /></button>
        <button className="tool-btn" aria-label={tr('redo')} title={tr('redo')} disabled={!history.future.length} onClick={() => undo(true)}><Icon name="undo" style={{ transform: 'scaleX(-1)' }} /></button>
        <button disabled={!source.trim()} onClick={importSource}>{tr('import')}</button>
        <button disabled={!tree.nodes.length} onClick={output}>{tr('output')}</button>
      </div>
      <div className="draft-actions">
        <button onClick={() => insert()}><Icon name="plus" size={14} />{tr(selected && canNest(selected) ? 'child' : 'addText')}</button>
        {selected && <button onClick={() => insert(undefined, id, 'after')}>{tr('sibling')}</button>}
        <button disabled={!tree.nodes.length} onClick={() => expand(true)}>{tr('editor.action.expandAll')}</button>
        <button disabled={!tree.nodes.length} onClick={() => expand(false)}>{tr('editor.action.collapseAll')}</button>
        <button disabled={!tree.nodes.length} onClick={() => ask({
          title: tr('editor.confirm.clear'), action: tr('editor.action.clearTree'),
          accept: () => {
            commit({ tree: { ...tree, nodes: [] }, id: '', last: '' });
            log(tr('editor.log.clearedTree'));
          },
        })}>{tr('editor.action.clearTree')}</button>
        <label><input type="checkbox" checked={tree.escapeQuotes}
          onChange={e => commit({ ...current, tree: { ...tree, escapeQuotes: e.target.checked } })} />{tr('editor.action.escapeQuotes')}</label>
      </div>
      <div className="draft-outline" ref={treeRef} data-root-drop={drop?.id === '' || undefined}
        onClick={e => { if (e.target === e.currentTarget && !suppress.current) select(''); }}>
        {tree.nodes.length ? <ul role="tree">{renderNodes(tree.nodes)}</ul> : <div className="draft-empty">
          <button onClick={() => source.trim() ? importSource() : insert()}><Icon name="plus" />{tr(source.trim() ? 'import' : 'addText')}</button>
        </div>}
      </div>
      {(message || failed) && <div role="alert">{failed ? tr('storage') : message}</div>}
      {selected && <div className="draft-inspector" ref={inspector}>
        <div className="draft-actions">
          <button onClick={() => setEdit(id)}>{tr('edit')}</button>
          <button onClick={() => updateNode(selected, selected.tag, !selected.element)}>
            {tr(selected.element ? 'editor.action.convertText' : 'editor.action.convertElement')}</button>
          {selected.element && <button onClick={() => {
            let name = 'class';
            for (let i = 1; Object.hasOwn(selected.attrs, name); i++) name = 'attr' + i;
            modify(id, n => { n.attrs[name] = ''; });
          }}><Icon name="plus" size={14} />{tr('attrs')}</button>}
          <button onClick={remove}>{tr('remove')}</button>
          <button title={tr('deselect')} aria-label={tr('deselect')} onClick={() => select('')}><Icon name="x" size={16} /></button>
        </div>
        {selected.element && Object.entries(selected.attrs).map(([key, v]) => {
          const value = v === true ? '' : String(v);
          return <div className="draft-attr" key={id + ':' + key + ':' + value} onKeyDown={e => {
            if (e.nativeEvent.isComposing || !(e.target instanceof HTMLInputElement)) return;
            if (e.key === 'Escape') e.target.value = e.target.defaultValue;
            if (e.key === 'Enter' || e.key === 'Escape') e.target.blur();
          }} onBlur={() => setPending(undefined)}>
            <input defaultValue={key} aria-label={tr('editor.attributes.name')}
              onChange={e => changeAttribute(selected, key, e.target.value.trim(), value, true)} onBlur={e => {
                const name = e.target.value.trim();
                if (name !== key && !changeAttribute(selected, key, name, value)) e.target.value = key;
              }} />
            <input defaultValue={value} aria-label={tr('editor.attributes.value')}
              onChange={e => changeAttribute(selected, key, key, e.target.value, true)} onBlur={e => {
                if (value !== e.target.value && !changeAttribute(selected, key, key, e.target.value)) e.target.value = value;
              }} />
            <button aria-label={tr('editor.attributes.remove')} onClick={() => modify(id, n => { delete n.attrs[key]; })}><Icon name="minus" size={15} /></button>
          </div>;
        })}
      </div>}
      <details className="draft-log" open={expanded} onToggle={e => setExpanded(e.currentTarget.open)}><summary>{tr('editor.log.title')}</summary>
        <button onClick={() => setLogs([])}>{tr('editor.log.clear')}</button>
        {logs.length ? logs.map((line, i) => <div key={i}>{line}</div>) : tr('editor.log.empty')}
      </details>
    </section>
    {children(showTree ? <div key="tree" className="draft-preview" ref={previewRef} data-pronoun-scope tabIndex={0} aria-label={tr('treePreview')}>
      {tree.nodes.length ? preview ?? tr('invalid') : <small>{tr('editor.tree.empty')}</small>}
    </div> : null, () => setShowTree(false))}
  </div>;
}
