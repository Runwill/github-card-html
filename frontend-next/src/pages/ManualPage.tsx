import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { ChapterDial } from '../components/ChapterDial';
import { Icon } from '../components/Icon';
import { NodeView, PlainNodes } from '../components/NodeView';
import { ErrorView, LoadingView } from '../components/PageState';
import { useData } from '../context/DataContext';
import { usePreferences } from '../context/PreferencesContext';
import { fold } from '../lib/library';
import type { Chapter } from '../lib/types';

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
  activeId,
  sample,
}: {
  chapters: Chapter[];
  open: boolean;
  onClose: () => void;
  initialQuery: string;
  activeId: string | null;
  sample: boolean;
}) {
  const { t } = usePreferences();
  const [query, setQuery] = useState(initialQuery);
  const needle = fold(query);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  const outline = useMemo(() => chapters.map((chapter, index) => ({
    chapter, index, key: chapter.srcId ?? String(index),
  })), [chapters]);
  const roots = outline.filter(row => row.chapter.level === 1);
  const position = outline.findIndex(row => row.key === activeId);
  const root = roots.filter(row => row.index <= position).at(-1) ?? roots[0];
  const nextRoot = roots.find(row => row.index > (root?.index ?? -1));
  const rows = needle
    ? outline.filter(row => row.chapter.index.includes(needle))
    : outline.filter(row => row.chapter.level === 2 && row.index > (root?.index ?? -1)
      && row.index < (nextRoot?.index ?? chapters.length));
  const choose = (row: typeof outline[number]) => {
    jumpToChapter(row.chapter, row.index);
    if (open) onClose();
  };

  return (
    <aside className={`index-rail${open ? ' is-open' : ''}`} id="manual-index"
      aria-label={t('rules.toc')} role={open ? 'dialog' : undefined} aria-modal={open || undefined}>
      <div className="index-rail__head">
        <div className="reading-tabs" role="group" aria-label={t('rules.tocSections')}>
          {roots.map(row => (
            <button type="button" key={row.key} aria-pressed={root === row} onClick={() => {
              setQuery('');
              choose(row);
            }}>{row.chapter.text}</button>
          ))}
        </div>
        <button type="button" className="icon-button index-rail__close" onClick={onClose} aria-label={t('rules.tocClose')}>
          <Icon name="x" size={18} />
        </button>
      </div>
      <nav className="index-rail__list" aria-label={t('rules.toc')}>
        {needle ? (
          <div className="index-results" key={needle}>
            {rows.map(row => (
              <button key={row.key} className="index-row" type="button" onClick={() => choose(row)}>
                {row.chapter.text}
                <Icon name="arrowUpRight" size={15} />
              </button>
            ))}
            {!rows.length && <p>{t('rules.noResult')}</p>}
          </div>
        ) : (
          <>
            {chapters.length > 0 && <ChapterDial chapters={chapters} count={rows.length} />}
            <div className="chapter-slips" key={root?.key}>
              {rows.map((row, i) => (
                <button key={row.key} className="index-row" type="button"
                  aria-current={row.key === activeId || (i === 0 && position <= (root?.index ?? -1)) ? 'location' : undefined}
                  onClick={() => choose(row)}>
                  <span>{row.chapter.text}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </nav>
      <label className="index-rail__search subject-search">
        <Icon name="search" size={15} />
        <input type="search" value={query} placeholder={t('rules.searchPlaceholder')}
          aria-label={t('rules.search')} autoComplete="off" spellCheck={false}
          onChange={event => setQuery(event.target.value)} />
        {query && <button type="button" className="subject-search__clear" onClick={() => setQuery('')} aria-label={t('roster.filter.clear')}>
          <Icon name="x" size={14} />
        </button>}
      </label>
      <div className="reading-meta">
        <span className={sample ? 'is-offline' : undefined}>{t(sample ? 'source.sample' : 'source.connected')}</span>
        <span>{!needle && <><span className="dial-number" /> / </>}{t('rules.sectionCount', { count: needle ? rows.length : chapters.length })}</span>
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
      if (event.key === 'Tab') {
        const controls = document.querySelectorAll<HTMLElement>('#manual-index :is(button,input,[role="slider"])');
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
      const threshold = header + 32 + (toggleRef.current?.offsetHeight ?? 0);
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
        <button
          ref={toggleRef}
          type="button"
          className="index-toggle"
          aria-expanded={indexOpen}
          aria-controls="manual-index"
          onClick={() => setIndexOpen((value) => !value)}
        >
          <span>{t('nav.term')}</span>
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
            sample={source === 'sample'}
            activeId={activeId}
          />
          <ManualArticle chapters={data.chapters} targetId={targetId} />
        </div>
      </div>
    </div>
  );
}
