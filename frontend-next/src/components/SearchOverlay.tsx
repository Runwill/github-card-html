import { useEffect, useLayoutEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { useData } from '../context/DataContext';
import { usePreferences } from '../context/PreferencesContext';
import { fold } from '../lib/library';
import { collectionName, type Chapter } from '../lib/types';
import { openDetailTab, tokenDetailUrl } from '../lib/tokenDetail';
import { Icon } from './Icon';

type GroupId = 'character' | 'chapter' | 'skill' | 'card' | 'term';

interface SearchEntry {
  id: string;
  group: GroupId;
  title: string;
  subtitle: string;
  keywords: string;
  to: string;
}

const GROUPS: GroupId[] = ['character', 'skill', 'card', 'chapter', 'term'];

function chapterParent(chapters: Chapter[], index: number, lang: 'zh' | 'en'): string {
  const chapter = chapters[index];
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    if (chapters[cursor].level < chapter.level) {
      return chapters[cursor].text;
    }
  }
  return lang === 'en' ? 'Rules' : '程序';
}

export function SearchOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [present, setPresent] = useState(false);
  const { data, status } = useData();
  const { lang, t } = usePreferences();
  const navigate = useNavigate();
  const location = useLocation();
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<Element | null>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const idBase = useId().replace(/:/g, '');

  const entries = useMemo<SearchEntry[]>(() => {
    if ((!open && !present) || !data) return [];
    const needle = fold(query);
    const groups = new Map<GroupId, SearchEntry[]>();
    GROUPS.forEach((group) => groups.set(group, []));
    const add = (entry: SearchEntry) => {
      if (needle && !fold(`${entry.title} ${entry.subtitle} ${entry.keywords}`).includes(needle)) return;
      groups.get(entry.group)!.push(entry);
    };

    data.people.forEach((person) => {
      add({
        id: `person-${person.id}`,
        group: 'character',
        title: person.displayName,
        subtitle: [person.title, person.position].filter(Boolean).join(' · '),
        keywords: `${person.index} ${person.name} ${person.title ?? ''}`,
        to: `/roster?character=${encodeURIComponent(String(person.id))}`,
      });
    });

    if (needle) {
      data.skills.forEach(skill => {
        const owners = skill.role?.map(role => data.people.find(p => p.id === Number(role.id))?.displayName);
        add({
          id: 'skill-' + skill._id, group: 'skill', title: skill.displayName || skill.name,
          subtitle: owners?.filter(Boolean).join(' · ') || '',
          keywords: [skill.name, skill.pyLabel, skill.pyLabelAbbr].join(' '),
          to: '/skills?at=' + encodeURIComponent(skill._id),
        });
      });
      data.cards.forEach(card => add({
        id: 'card-' + card._id, group: 'card', title: card.cn || card.en, subtitle: card.type || '',
        keywords: [card.en, card.pyLabel, card.pyAbbr, card.py].join(' '),
        to: '/cards?at=' + encodeURIComponent(card.en),
      }));
    }

    data.chapters.forEach((chapter, index) => {
      add({
        id: `chapter-${chapter.srcId ?? index}`,
        group: 'chapter',
        title: chapter.text || (lang === 'en' ? 'Untitled section' : '未命名章节'),
        subtitle: chapterParent(data.chapters, index, lang),
        keywords: `${chapter.index} ${chapter.text}`,
        to: `/rules?at=${encodeURIComponent(chapter.srcId ?? String(index))}`,
      });
    });

    data.terms.forEach((term) => {
      add({
        id: `term-${term.collection}-${term._id}`,
        group: 'term',
        title: term.cn || term.en,
        subtitle: `${collectionName(term.collection, lang)} · ${term.en}`,
        keywords: [term.cn, term.en, term.py, term.pyAbbr, term.pyLabel, term.pyLabelAbbr]
          .filter(Boolean)
          .join(' '),
        to: tokenDetailUrl(term.collection, term._id),
      });
    });

    if (!needle) {
      groups.set('character', (groups.get('character') ?? []).slice(0, 4));
      groups.set('chapter', (groups.get('chapter') ?? []).filter((entry) => {
        const chapter = data.chapters.find((item, index) => `chapter-${item.srcId ?? index}` === entry.id);
        return chapter ? chapter.level <= 2 : false;
      }).slice(0, 7));
      groups.set('term', (groups.get('term') ?? []).slice(0, 5));
    }

    return GROUPS.flatMap((group) => (groups.get(group) ?? []).slice(0, needle ? 40 : undefined));
  }, [open, present, data, query, lang]);

  useLayoutEffect(() => {
    if (!open) {
      const layer = dialogRef.current?.parentElement;
      if (!layer) return;
      let cancelled = false;
      const fade = layer.getAnimations().map(animation => animation.finished);
      void Promise.allSettled(fade).then(() => {
        if (!cancelled) setPresent(false);
      });
      return () => { cancelled = true; };
    }
    setPresent(true);
    setQuery('');
    setActive(0);
    previousFocus.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    inputRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      if (previousFocus.current instanceof HTMLElement) previousFocus.current.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const current = entries[active];
    if (!current) return;
    document.getElementById(`${idBase}-${current.id}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, entries, idBase]);

  if (!open && !present) return null;

  const go = (entry: SearchEntry | undefined) => {
    if (!entry) return;
    onClose();
    if (entry.group === 'term' && !location.pathname.startsWith('/tokens/')) openDetailTab(entry.to, location.pathname);
    else if (entry.group === 'term') navigate(entry.to, { state: { fromReader: true } });
    else navigate(entry.to);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => (entries.length ? (index + 1) % entries.length : 0));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => (entries.length ? (index - 1 + entries.length) % entries.length : 0));
      return;
    }
    if (event.key === 'Enter' && event.target === inputRef.current && !event.nativeEvent.isComposing) {
      event.preventDefault();
      go(entries[active]);
      return;
    }
    if (event.key === 'Tab') {
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'input, button, [href], [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable || focusable.length === 0) return;
      const list = Array.from(focusable);
      const first = list[0];
      const last = list[list.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  const groups = GROUPS.map((group) => ({
    group,
    rows: entries.map((entry, index) => ({ entry, index })).filter((row) => row.entry.group === group),
  })).filter((group) => group.rows.length > 0);

  const overlay = (
    <div
      className="query-layer"
      data-modal-open={open}
      inert={!open}
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div
        ref={dialogRef}
        className="query-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${idBase}-title`}
        onKeyDown={onKeyDown}
      >
        <header className="query-head">
          <div className="query-head__title">
            <span id={`${idBase}-title`}>{t('search.title')}</span>
          </div>
          <button type="button" className="query-close" onClick={onClose} aria-label={t('common.close')}>
            <Icon name="x" size={17} />
          </button>
        </header>

        <div className="query-body">
          <label className="query-field">
            <Icon name="search" size={22} />
            <input
              ref={inputRef}
              type="search"
              value={query}
              placeholder={t('search.placeholder')}
              aria-label={t('search.placeholder')}
              aria-controls={`${idBase}-results`}
              aria-activedescendant={entries[active] ? `${idBase}-${entries[active].id}` : undefined}
              onChange={(event) => setQuery(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
            {query ? (
              <button
                type="button"
                className="query-clear"
                onClick={() => { setQuery(''); inputRef.current?.focus(); }}
                aria-label={t('roster.filter.clear')}
              >
                <Icon name="x" size={15} />
              </button>
            ) : null}
          </label>

          <div id={`${idBase}-results`} className="query-results" role="listbox" aria-label={t('search.title')}>
            {status === 'loading' && !data ? (
              <p className="query-empty">{t('common.loading')}</p>
            ) : groups.length === 0 ? (
              <p className="query-empty">{t('search.empty')}</p>
            ) : (
              groups.map(({ group, rows }) => (
                <section key={group} className="query-group" role="group" aria-label={t(`search.group.${group}`)}>
                  <div className="query-group__label">
                    <span>{t(`search.group.${group}`)}</span>
                    <span>{String(rows.length).padStart(2, '0')}</span>
                  </div>
                  {rows.map(({ entry, index }) => (
                    <button
                      key={entry.id}
                      id={`${idBase}-${entry.id}`}
                      type="button"
                      role="option"
                      aria-selected={index === active}
                      className={`query-row${index === active ? ' is-active' : ''}`}
                      onMouseMove={() => setActive(index)}
                      onFocus={() => setActive(index)}
                      onClick={() => go(entry)}
                    >
                      <span className="query-row__index">{String(index + 1).padStart(2, '0')}</span>
                      <span className="query-row__title">{entry.title}</span>
                      <span className="query-row__meta">{entry.subtitle}</span>
                      <Icon name="arrowUpRight" size={15} />
                    </button>
                  ))}
                </section>
              ))
            )}
          </div>
        </div>

      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}
