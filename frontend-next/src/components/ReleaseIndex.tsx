import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { usePreferences } from '../context/PreferencesContext';
import { Icon } from './Icon';

type Change = string | { text?: string; title?: string; html?: string };
export type Release = { date: string; title: string; important?: boolean; changes: Change[] };
export type ReadingPosition = RefObject<{ query: string; top: number }>;
const kinds = ['added', 'improved', 'fixed', 'other'] as const;

function changeText(change: Change) {
  if (typeof change === 'string') return change;
  if (change?.html) return new DOMParser().parseFromString(change.html, 'text/html').body.textContent ?? '';
  return change?.text || change?.title || '';
}

// Match the legacy announcement categories, keeping unrecognized prefixes in the text.
function groupChanges(release: Release, query: string) {
  const groups: Record<typeof kinds[number], string[]> = { added: [], improved: [], fixed: [], other: [] };
  const all = !query || release.date.includes(query) || release.date.replaceAll('-', '.').includes(query)
    || release.title.toLowerCase().includes(query);
  for (const change of release.changes) {
    const line = changeText(change);
    if (!line || (!all && !line.toLowerCase().includes(query))) continue;
    const colon = line.indexOf('：');
    const label = line.slice(0, colon);
    const kind = colon < 0 ? 'other' : /^(新增|添加)$/.test(label) ? 'added' : label === '修复' ? 'fixed'
      : /^(优化|样式|交互|动画|名片|逻辑|性能|体验|结构|修改)$/.test(label) ? 'improved' : 'other';
    groups[kind].push(kind === 'other' ? line : line.slice(colon + 1));
  }
  return all || kinds.some(kind => groups[kind].length) ? groups : null;
}

export function ReleaseIndex({ releases, reading }: { releases: Release[]; reading: ReadingPosition }) {
  const { t } = usePreferences();
  const input = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState(reading.current.query);
  const needle = query.trim().toLowerCase();
  useLayoutEffect(() => { scroll.current!.scrollTop = reading.current.top; }, [reading]);
  function find(value: string) {
    reading.current = { query: value, top: 0 };
    scroll.current!.scrollTop = 0;
    setQuery(value);
  }
  const entries = releases.flatMap((release, i) => {
    const groups = groupChanges(release, needle);
    if (!groups) return [];
    const { date, title, important } = release;
    return <article className="menu-release" key={i} lang="zh-CN">
      <time dateTime={date}>{date.slice(0, 4)}<span>{date.slice(5).replace('-', '.')}</span></time>
      <h3>{important && <small>{t('news.important')}</small>}{title}</h3>
      {kinds.map(kind => groups[kind].length ? <section key={kind} data-kind={kind}>
        <h4>{t(`news.${kind}`)}</h4>
        <ul>{groups[kind].map((line, j) => <li key={j}>{line}</li>)}</ul>
      </section> : null)}
    </article>;
  });
  return <>
    <header className="news-head">
      <h2>{t('window.news')}</h2>
      <div className="subject-search">
        <Icon name="search" size={16} />
        <input ref={input} type="search" aria-label={t('news.find')} placeholder={t('news.find')} value={query}
          onChange={e => find(e.target.value)} onKeyDown={e => {
            if (e.key === 'Escape' && query && !e.nativeEvent.isComposing) { e.preventDefault(); find(''); }
          }} />
        {query && <button className="subject-search__clear" aria-label={t('catalog.reset')}
          onClick={() => { find(''); input.current?.focus(); }}><Icon name="x" size={14} /></button>}
      </div>
    </header>
    <div className="news-pages" ref={scroll} tabIndex={0} role="region" aria-label={t('window.news')}
      onScroll={e => { reading.current.top = e.currentTarget.scrollTop; }}>
      {entries.length ? entries : <p role="status">{t(query ? 'search.empty' : 'news.empty')}</p>}
    </div>
  </>;
}
