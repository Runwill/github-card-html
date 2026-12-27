import { type RefCallback, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useWheelChoice, useWheelStep } from '../lib/useWheelStep';
import { ChapterDial, scrollToHeading, type AdvanceChapter } from '../components/ChapterDial';
import { Icon } from '../components/Icon';
import { NodeView, PlainNodes } from '../components/NodeView';
import { SkillArticle, skillChapters } from '../components/SkillArticle';
import { ERA_KEYS } from '../lib/i18n';
import { ErrorView, LoadingView } from '../components/PageState';
import { useData } from '../context/DataContext';
import { usePanel, usePanelScroll, usePanelState } from '../components/ScrollKeeper';
import { usePreferences } from '../context/PreferencesContext';
import { fold } from '../lib/library';
import type { Chapter } from '../lib/types';

function jumpToChapter(chapter: Chapter, index: number): void {
  const id = `chapter-${chapter.srcId ?? index}`;
  const target = document.getElementById(id);
  if (!target) return;
  scrollToHeading(target);
}

interface SkillFilter {
  query: string;
  change: (query: string, faction?: string) => void;
  faction: string;
  factions: string[];
  entries: ReturnType<typeof skillChapters>;
}

function SkillSeals({ filter, onPreview }: { filter: SkillFilter; onPreview: (key: string) => void }) {
  const { t } = usePreferences();
  const { factions, faction, change, query } = filter;
  const choices = ['', ...factions];
  const sealWheel = useWheelChoice(choices, faction, key => {
    onPreview('');
    change(query, key);
  });
  const seals = usePanelScroll('seals', sealWheel);
  return <div ref={seals} className="skill-seals" role="group" aria-label={t('roster.faction')}>
    {choices.map(key => (
      <button key={key} type="button" aria-pressed={key === faction}
        onPointerEnter={e => { if (e.pointerType === 'mouse') onPreview(key); }}
        onPointerLeave={() => onPreview('')}
        onFocus={e => { if (e.target.matches(':focus-visible')) onPreview(key); }}
        onBlur={() => onPreview('')}
        onClick={() => change(query, key)}>
        {key || t('catalog.all')}
      </button>
    ))}
  </div>;
}

const IndexRail = memo(function IndexRail({
  chapters,
  open,
  onClose,
  initialQuery,
  sample,
  skillFilter,
}: {
  chapters: Chapter[];
  open: boolean;
  onClose: () => void;
  initialQuery: string;
  sample: boolean;
  skillFilter?: SkillFilter;
}) {
  const { t } = usePreferences();
  const skills = !!skillFilter;
  const { data, switchEra, switching } = useData();
  const [localQuery, setLocalQuery] = usePanelState('directory', initialQuery);
  const [preview, setPreview] = useState('');
  const { query, change: setQuery } = skillFilter ?? { query: localQuery, change: setLocalQuery };
  const needle = fold(query);
  const searching = !!needle && !skills;

  useLayoutEffect(() => {
    setPreview('');
    destination.current = null;
  }, [skills, initialQuery]);

  const outline = useMemo(() => chapters.map((chapter, index) => ({
    chapter, index, key: chapter.srcId ?? String(index),
  })), [chapters]);
  const roots = outline.filter(row => row.chapter.level === 1);
  const [reading, setReading] = usePanelState('reading', 0);
  const [resting, setResting] = usePanelState('resting', 0);
  const positions = skillFilter?.entries[resting]?.positions;
  const emblem = preview || skillFilter?.faction || (positions?.length === 1 ? positions[0] : '');
  let position = Math.min(reading, outline.length - 1);
  while (position > 0 && outline[position].chapter.level > 2) position--;
  const activeId = outline[position]?.key;
  const root = roots.filter(row => row.index <= position).at(-1) ?? roots[0];
  const nextRoot = roots.find(row => row.index > (root?.index ?? -1));
  const rows = skillFilter ? outline : needle
    ? outline.filter(row => row.chapter.index.includes(needle))
    : outline.filter(row => row.chapter.level === 2 && row.index > (root?.index ?? -1)
      && row.index < (nextRoot?.index ?? chapters.length));
  // During smooth travel, advance from the destination, not an intermediate heading.
  const destination = useRef<Chapter | null>(null);
  useEffect(() => {
    const release = () => { destination.current = null; };
    window.addEventListener('scrollend', release);
    return () => window.removeEventListener('scrollend', release);
  }, []);
  const choose = (row: typeof outline[number]) => {
    destination.current = row.chapter;
    jumpToChapter(row.chapter, row.index);
    if (open) onClose();
  };

  const chooseRoot = (row: typeof roots[number]) => {
    setQuery('');
    choose(row);
  };
  const rootWheel = useWheelStep(open || roots.length < 2 ? null : direction => {
    const current = roots.find(row => row.chapter === destination.current) ?? root;
    chooseRoot(roots[(roots.indexOf(current) + direction + roots.length) % roots.length]);
  });
  // Long directories and the mobile drawer scroll independently from the article.
  const longIndex = skills && rows.length > 10;
  const advance = useRef<AdvanceChapter | null>(null);
  const rowWheel = useWheelStep(open || searching || longIndex || rows.length < 2 ? null : direction => {
    const pending = rows.findIndex(row => row.chapter === destination.current);
    const current = pending >= 0 ? pending : Math.max(0, rows.findIndex(row => row.key === activeId));
    advance.current?.(rows.map(row => row.index), current, direction);
  }, 'browse');

  const { visit } = usePanel();
  const directory = usePanelScroll('chapters', rowWheel);
  const previousDirectory = useRef<typeof visit | null>(null);
  const results = usePanelScroll<HTMLDivElement>('results:' + needle);
  useEffect(() => {
    const entering = previousDirectory.current !== visit;
    previousDirectory.current = visit;
    if (entering && visit.offsets.has('chapters')) return;
    const current = rowWheel.current?.querySelector<HTMLElement>('[aria-current]');
    if (!current) return;
    const list = current.parentElement!;
    if (list.scrollHeight > list.clientHeight && (current.offsetTop < list.scrollTop || current.offsetTop + current.offsetHeight > list.scrollTop + list.clientHeight)) {
      const top = current.offsetTop;
      const bottom = top + current.offsetHeight - list.clientHeight;
      list.scrollTo({
        top: top < list.scrollTop ? top : bottom,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
    }
  }, [visit, skills, activeId, open, rowWheel, searching]);

  return (
    <aside className={`index-rail${open ? ' is-open' : ''}`} id="manual-index"
      aria-label={t('rules.toc')} role={open ? 'dialog' : undefined} aria-modal={open || undefined}>
      <div className="index-rail__head">
        {skillFilter && data ? (
          <div className="skill-heading">
            <h1 className="page-title">{t('nav.skill')}</h1>
            {sample ? <span>{t(ERA_KEYS[data.era])}</span> :
              <button type="button" className="era-button" disabled={switching} aria-label={t('roster.nextEra')}
                onClick={() => void switchEra((data.era + 1) % ERA_KEYS.length)}>{t(ERA_KEYS[data.era])}</button>}
          </div>
        ) : <div ref={rootWheel} className="reading-tabs" role="group" aria-label={t('rules.tocSections')}>
          {roots.map(row => (
            <button type="button" key={row.key} aria-pressed={root === row} onClick={() => chooseRoot(row)}>{row.chapter.text}</button>
          ))}
        </div>}
        <button type="button" className="icon-button index-rail__close" onClick={onClose} aria-label={t('rules.tocClose')}>
          <Icon name="x" size={18} />
        </button>
      </div>
      <nav className="index-rail__list" aria-label={t('rules.toc')} data-searching={searching}>
        {data && <ChapterDial searching={searching} chapters={chapters} scale={data.chapters} count={rows.length}
          skills={skills} emblem={emblem} advance={advance} onPosition={setReading} onRest={setResting} />}
        {skillFilter && <SkillSeals filter={skillFilter} onPreview={setPreview} />}
        {searching ? (
          <div className="index-results" ref={results} key={needle}>
            {rows.map(row => (
              <button key={row.key} className="index-row" type="button" onClick={() => choose(row)}>
                {row.chapter.text}
                <Icon name="arrowUpRight" size={15} />
              </button>
            ))}
            {!rows.length && <p>{t('rules.noResult')}</p>}
          </div>
        ) : (
          <div ref={directory} className={longIndex ? 'chapter-slips skill-scroll' : 'chapter-slips'} key={skills ? 'skills' : 'rules'}>
            {rows.map((row, i) => (
              <button key={row.key} className="index-row" type="button"
                style={{ '--order': Math.min(i, 6) } as React.CSSProperties}
                aria-current={row.key === activeId || (i === 0 && position <= (root?.index ?? -1)) ? 'location' : undefined}
                onClick={() => choose(row)}>
                <span>{row.chapter.text}</span>
              </button>
            ))}
            {!rows.length && <p role="status">{t('catalog.none')}</p>}
          </div>
        )}
      </nav>
      <label className="index-rail__search subject-search">
        <Icon name="search" size={15} />
        <input type="search" value={query} placeholder={t(skillFilter ? 'skills.search' : 'rules.searchPlaceholder')}
          aria-label={t(skillFilter ? 'skills.search' : 'rules.search')} autoComplete="off" spellCheck={false}
          onChange={event => setQuery(event.target.value)} />
        {query && <button type="button" className="subject-search__clear" onClick={() => setQuery('')} aria-label={t('roster.filter.clear')}>
          <Icon name="x" size={14} />
        </button>}
      </label>
      <div className="reading-meta">
        <span className={sample ? 'is-offline' : undefined}>{t(sample ? 'source.sample' : 'source.connected')}</span>
        <span>{chapters.length > 0 && !needle && !skills && <><span className="dial-number">{String(reading + 1).padStart(3, '0')}</span> / </>}
          {t(skillFilter ? 'skills.count' : 'rules.sectionCount', { count: needle ? rows.length : chapters.length })}</span>
      </div>
    </aside>
  );
});

const ManualArticle = memo(function ManualArticle({
  chapters,
  targetId,
}: {
  chapters: Chapter[];
  targetId: string | null;
}) {
  return (
    <article className="manual-article">
      {chapters.map((chapter, index) => {
        const idValue = chapter.srcId ?? String(index);
        const Heading = `h${Math.min(4, chapter.level)}` as 'h1' | 'h2' | 'h3' | 'h4';
        const isRootHeading = index === 0 && chapter.level === 1 && chapter.body.length === 0;
        return (
          <section
            key={idValue}
            id={`chapter-${idValue}`}
            className={`chapter chapter--level-${Math.min(4, chapter.level)}${isRootHeading ? ' chapter--root' : ''}${targetId !== null && String(targetId) === idValue ? ' is-targeted' : ''}`}
          >
            <div className="chapter__head">
              <Heading className="chapter__title" data-long={chapter.text.length > 6 || undefined}><NodeView node={chapter.node} /></Heading>
            </div>
            {chapter.body.length ? (
              <div className="chapter__body">
                <PlainNodes nodes={chapter.body} />
              </div>
            ) : null}
          </section>
        );
      })}
    </article>
  );
});

export function ManualPage({ skills = false, ref }: { skills?: boolean; ref: RefCallback<HTMLDivElement> }) {
  const { data, status, source, retry } = useData();
  const { t } = usePreferences();
  const location = useLocation();
  const { returning } = usePanel();
  const [searchParams, setSearchParams] = useSearchParams();
  const atParam = searchParams.get('at');
  const qParam = searchParams.get('q') ?? '';
  const entries = useMemo(() => skills && data ? skillChapters(data) : [], [skills, data]);
  const factions = useMemo(() => [...new Set(entries.flatMap(entry => entry.positions))], [entries]);
  const factionParam = searchParams.get('position') ?? '';
  const faction = factions.includes(factionParam) ? factionParam : '';
  const matches = useMemo(() => {
    const needle = fold(qParam);
    return entries.filter(entry => entry.index.includes(needle) && (!faction || entry.positions.includes(faction)));
  }, [entries, qParam, faction]);
  function filterSkills(value: string, position = faction) {
    setSearchParams({ ...(value && { q: value }), ...(position && { position }) }, { replace: true, flushSync: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  const [indexOpen, setIndexOpen] = useState(false);
  const [targetId, setTargetId] = useState<string | null>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    setIndexOpen(false);
    setTargetId(null);
  }, [skills]);

  useEffect(() => {
    document.title = 'Document丨' + t(skills ? 'nav.skill' : 'nav.term');
  }, [skills, t]);

  useEffect(() => {
    if (!indexOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab') {
        const controls = document.querySelectorAll<HTMLElement>('#manual-index :is(button,input,[role="slider"]):not([inert] *)');
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first || !event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }
      if (event.key === 'Escape') {
        setIndexOpen(false);
        toggleRef.current?.focus({ preventScroll: true });
      }
    };
    const onResize = () => {
      if (window.innerWidth > 980) setIndexOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [indexOpen]);

  useEffect(() => {
    if (!indexOpen) return;
    const frame = requestAnimationFrame(() => {
      const close = document.querySelector<HTMLElement>('.index-rail.is-open .index-rail__close');
      if (close && getComputedStyle(close).display !== 'none') close.focus();
      const current = document.querySelector<HTMLElement>('.index-rail.is-open .index-row[aria-current]');
      if (current && current.parentElement!.scrollHeight > current.parentElement!.clientHeight) {
        current.scrollIntoView({ block: 'center' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [indexOpen]);

  useEffect(() => {
    if (returning || status !== 'ready' || !data || !atParam) return;
    const element = document.getElementById(`chapter-${atParam}`);
    if (!element) return;
    setTargetId(atParam);
    const definition = location.state?.definition;
    const target = typeof definition === 'string'
      ? element.querySelector<HTMLElement>(`[data-definition][data-term="${CSS.escape(definition)}"]`)
      : null;
    const frame = requestAnimationFrame(() => scrollToHeading(element, target));
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setTargetId(null), 2200);
    return () => cancelAnimationFrame(frame);
  }, [returning, status, data, atParam, location.key, location.state]);

  useEffect(() => {
    if (!returning && !skills && qParam && window.innerWidth <= 980) setIndexOpen(true);
  }, [returning, skills, qParam, location.key]);

  useEffect(() => () => {
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
  }, []);

  const closeIndex = useCallback(() => {
    setIndexOpen(false);
    toggleRef.current?.focus({ preventScroll: true });
  }, []);

  if (status === 'loading') return <LoadingView />;
  if (status === 'error' || !data) return <ErrorView onRetry={() => { void retry(); }} />;

  return (
    <div ref={ref} data-camera={skills ? 'skills' : 'rules'} className={skills ? 'page manual-page skill-page' : 'page manual-page'}>
      <div className="frame">
        <button
          ref={toggleRef}
          type="button"
          className="index-toggle"
          aria-expanded={indexOpen}
          aria-controls="manual-index"
          onClick={() => setIndexOpen((value) => !value)}
        >
          <span>{t(skills ? 'nav.skill' : 'nav.term')}</span>
          <Icon name="menu" size={17} />
          {indexOpen ? t('rules.tocClose') : t('rules.tocOpen')}
        </button>
        <button
          type="button"
          className="index-scrim"
          data-modal-open={indexOpen}
          inert={!indexOpen}
          aria-label={t('rules.tocClose')}
          onClick={closeIndex}
        />
        <div className="manual-layout">
          <IndexRail
            chapters={skills ? matches : data.chapters}
            skillFilter={skills ? { query: qParam, change: filterSkills, factions, faction, entries: matches } : undefined}
            open={indexOpen}
            onClose={closeIndex}
            initialQuery={qParam}
            sample={source === 'sample'}
          />
          {skills ? <SkillArticle chapters={matches} targetId={targetId} /> :
            <ManualArticle chapters={data.chapters} targetId={targetId} />}
        </div>
      </div>
    </div>
  );
}
