import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { NodeView, PlainNodes } from '../components/NodeView';
import { ErrorView, LoadingView } from '../components/PageState';
import { useData } from '../context/DataContext';
import { usePreferences } from '../context/PreferencesContext';
import { fold } from '../lib/library';
import type { Chapter } from '../lib/types';

interface OutlineRow {
  chapter: Chapter;
  index: number;
  count: number;
}

function descendantCount(chapters: Chapter[], index: number): number {
  const chapter = chapters[index];
  let count = 0;
  for (let cursor = index + 1; cursor < chapters.length; cursor += 1) {
    if (chapters[cursor].level <= chapter.level) break;
    if (chapters[cursor].level === chapter.level + 1) count += 1;
  }
  return count;
}

function jumpToChapter(chapter: Chapter, index: number): void {
  const id = `chapter-${chapter.srcId ?? index}`;
  const target = document.getElementById(id);
  if (!target) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
}

const IndexRail = memo(function IndexRail({
  chapters,
  open,
  onClose,
  initialQuery,
  targetId,
  activeId,
}: {
  chapters: Chapter[];
  open: boolean;
  onClose: () => void;
  initialQuery: string;
  targetId: string | null;
  activeId: string | null;
}) {
  const { t } = usePreferences();
  const [query, setQuery] = useState(initialQuery);
  const needle = fold(query);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  const rows = useMemo<OutlineRow[]>(() => {
    if (needle) {
      return chapters
        .map((chapter, index) => ({ chapter, index, count: 0 }))
        .filter((row) => row.chapter.index.includes(needle))
        .slice(0, 160);
    }
    return chapters
      .map((chapter, index) => ({ chapter, index, count: descendantCount(chapters, index) }))
      .filter((row) => row.chapter.level <= 2);
  }, [chapters, needle]);

  const choose = (row: OutlineRow) => {
    jumpToChapter(row.chapter, row.index);
    onClose();
  };

  return (
    <aside
      className={`index-rail${open ? ' is-open' : ''}`}
      id="manual-index"
      aria-label={t('rules.toc')}
      role={open ? 'dialog' : undefined}
      aria-modal={open ? true : undefined}
    >
      <div className="index-rail__head">
        <div>
          <p className="index-rail__kicker">{t('rules.toc')}</p>
          <p className="index-rail__title">{t('rules.tocSections')}</p>
        </div>
        <button type="button" className="icon-button index-rail__close" onClick={onClose} aria-label={t('rules.tocClose')}>
          <Icon name="x" size={18} />
        </button>
      </div>
      <label className="index-rail__search">
        <Icon name="search" size={16} />
        <input
          type="search"
          value={query}
          placeholder={t('rules.searchPlaceholder')}
          aria-label={t('rules.search')}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setQuery(event.target.value)}
        />
        {query ? (
          <button type="button" className="index-clear" onClick={() => setQuery('')} aria-label={t('roster.filter.clear')}>
            <Icon name="x" size={13} />
          </button>
        ) : null}
      </label>
      <nav className="index-rail__list" aria-label={t('rules.toc')}>
        {rows.length ? rows.map((row) => {
          const key = row.chapter.srcId ?? String(row.index);
          const current = targetId !== null ? String(targetId) === key : activeId === key;
          return (
            <button
              key={`toc-${key}`}
              type="button"
              className={`index-row index-row--level-${Math.min(4, row.chapter.level)}${current ? ' is-current' : ''}`}
              onClick={() => choose(row)}
            >
              <span className="index-row__number">{String(row.index + 1).padStart(3, '0')}</span>
              <span className="index-row__text">{row.chapter.text}</span>
              {row.count > 0 ? <span className="index-row__count">{String(row.count).padStart(2, '0')}</span> : null}
            </button>
          );
        }) : <p className="index-rail__empty">{t('rules.noResult')}</p>}
      </nav>
      <div className="index-rail__foot">
        <span>{t('rules.sectionCount', { count: chapters.length })}</span>
        <span>{t('rules.connected')}</span>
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
        const Heading = `h${Math.min(4, Math.max(2, chapter.level + 1))}` as 'h2' | 'h3' | 'h4';
        const isRootHeading = index === 0 && chapter.level === 1 && chapter.body.length === 0;
        return (
          <section
            key={idValue}
            id={`chapter-${idValue}`}
            className={`chapter chapter--level-${Math.min(4, chapter.level)}${isRootHeading ? ' chapter--root' : ''}${targetId !== null && String(targetId) === idValue ? ' is-targeted' : ''}`}
          >
            <div className="chapter__head">
              <span className="chapter__index">{String(index + 1).padStart(3, '0')}</span>
              <Heading className="chapter__title"><NodeView node={chapter.node} /></Heading>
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

export function ManualPage() {
  const { data, status, source, retry } = useData();
  const { t } = usePreferences();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const atParam = searchParams.get('at');
  const qParam = searchParams.get('q') ?? '';
  const [indexOpen, setIndexOpen] = useState(false);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    document.title = 'Document丨' + t('nav.term');
  }, [t]);

  useEffect(() => {
    if (!indexOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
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
    });
    return () => cancelAnimationFrame(frame);
  }, [indexOpen]);

  useEffect(() => {
    if (status !== 'ready' || !data || !atParam) return;
    const element = document.getElementById(`chapter-${atParam}`);
    if (!element) return;
    setTargetId(atParam);
    const definition = location.state?.definition;
    const target = typeof definition === 'string'
      ? element.querySelector<HTMLElement>(`[data-definition][data-term="${CSS.escape(definition)}"]`)
      : null;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const frame = requestAnimationFrame(() => {
      (target ?? element).scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: target ? 'center' : 'start' });
      target?.focus({ preventScroll: true });
    });
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setTargetId(null), 2200);
    return () => cancelAnimationFrame(frame);
  }, [status, data, atParam, location.key, location.state]);

  useEffect(() => {
    if (qParam && window.innerWidth <= 980) setIndexOpen(true);
  }, [qParam, location.key]);

  useEffect(() => {
    if (status !== 'ready' || !data) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const header = document.querySelector<HTMLElement>('.site-header')?.offsetHeight ?? 0;
      const threshold = header + 150;
      const sections = document.querySelectorAll<HTMLElement>(
        '.chapter--level-1:not(.chapter--root), .chapter--level-2',
      );
      let current: string | null = null;
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= threshold) current = section.id.replace(/^chapter-/, '');
        else break;
      }
      setActiveId((value) => (value === current ? value : current));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    update();
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [status, data]);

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
    <div className="page manual-page">
      <div className="frame">
        <header className="page-head manual-head">
          <div className="page-head__main">
            <h1 className="page-title">{t('nav.term')}</h1>
          </div>
          <div className="page-head__meta manual-head__meta">
            <span className={`source-tag${source === 'sample' ? ' is-offline' : ''}`}>
              {source === 'sample' ? t('source.sample') : t('source.connected')}
            </span>
            <p className="page-meta">{t('rules.sectionCount', { count: data.chapters.length })}</p>
          </div>
        </header>

        <button
          ref={toggleRef}
          type="button"
          className="index-toggle"
          aria-expanded={indexOpen}
          aria-controls="manual-index"
          onClick={() => setIndexOpen((value) => !value)}
        >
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
            chapters={data.chapters}
            open={indexOpen}
            onClose={closeIndex}
            initialQuery={qParam}
            targetId={targetId}
            activeId={activeId}
          />
          <ManualArticle chapters={data.chapters} targetId={targetId} />
        </div>
      </div>
    </div>
  );
}
