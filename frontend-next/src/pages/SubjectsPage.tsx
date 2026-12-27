import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useWheelStep } from '../lib/useWheelStep';
import { Relief } from '../components/Relief';
import { Icon } from '../components/Icon';
import { NodeView } from '../components/NodeView';
import { ErrorView, LoadingView } from '../components/PageState';
import { useData } from '../context/DataContext';
import { usePreferences } from '../context/PreferencesContext';
import { ERA_KEYS } from '../lib/i18n';
import { factionLabel, fold } from '../lib/library';
import type { Person, ResolvedNode } from '../lib/types';

function readStars(): Set<number> {
  try {
    const parsed = JSON.parse(localStorage.getItem('atlas.stars') || '[]');
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.map(Number).filter(Number.isFinite));
  } catch {
    return new Set();
  }
}

function HealthMarks({ current, limit, label, mark, lostMark }: {
  current: number;
  limit: number;
  label: string;
  mark: ResolvedNode;
  lostMark: ResolvedNode;
}) {
  return (
    <div className="health" role="group" aria-label={`${label} ${current}/${limit}`}>
      <span className="health__marks">
        {Array.from({ length: limit }, (_, index) => (
          <NodeView key={index} node={index < current ? mark : lostMark} variant="bare" />
        ))}
      </span>
    </div>
  );
}

export function SubjectsPage() {
  const { data, status, source, switching, switchEra, retry } = useData();
  const { t } = usePreferences();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const people = data?.people ?? [];
  const characterParam = searchParams.get('character');

  const [query, setQuery] = useState('');
  const [savedOnly, setSavedOnly] = useState(false);
  const [stars, setStars] = useState<Set<number>>(readStars);
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const numeric = Number(characterParam);
    return characterParam && Number.isFinite(numeric) ? numeric : null;
  });
  const [activeFaction, setActiveFaction] = useState<string | null>(null);
  const anchors = useRef(new Map<string, number>());
  const rackRef = useRef<HTMLDivElement>(null);
  const focusAfter = useRef(false);
  const [direction, setDirection] = useState(0);
  const filteredPeople = useMemo(() => {
    const needle = fold(query);
    return people.filter((person) => {
      if (savedOnly && !stars.has(Number(person.id))) return false;
      if (needle && !person.index.includes(needle)) return false;
      return true;
    });
  }, [people, query, savedOnly, stars]);

  const grouped = useMemo(() => {
    const map = new Map<string, Person[]>();
    filteredPeople.forEach((person) => {
      const key = person.position || '其他';
      const rows = map.get(key);
      if (rows) rows.push(person);
      else map.set(key, [person]);
    });
    return map;
  }, [filteredPeople]);

  const factionKeys = useMemo(() => Array.from(grouped.keys()), [grouped]);
  const faction = activeFaction && grouped.has(activeFaction) ? activeFaction : (factionKeys[0] ?? null);
  const list = faction ? (grouped.get(faction) ?? []) : [];
  const selected = list.find((person) => Number(person.id) === selectedId)
    ?? list.find((person) => Number(person.id) === anchors.current.get(faction ?? ''))
    ?? list[0];

  const selectPerson = useCallback((person: Person, step = 0) => {
    setDirection(step);
    const key = person.position || '其他';
    anchors.current.set(key, Number(person.id));
    setActiveFaction(key);
    setSelectedId(Number(person.id));
  }, []);

  const stepCharacter = useCallback((direction: number, moveFocus = false) => {
    if (list.length < 2) return;
    const current = list.findIndex((person) => Number(person.id) === selected?.id);
    const next = list[(current + direction + list.length) % list.length];
    if (!next) return;
    setDirection(direction);
    anchors.current.set(faction ?? '', Number(next.id));
    setSelectedId(Number(next.id));
    if (moveFocus) focusAfter.current = true;
  }, [faction, list, selected?.id]);

  const stepFaction = useCallback((direction: number, moveFocus = false) => {
    if (factionKeys.length < 2) return;
    const current = factionKeys.indexOf(faction ?? '');
    const nextKey = factionKeys[(current + direction + factionKeys.length) % factionKeys.length];
    const rows = grouped.get(nextKey);
    if (!rows?.length) return;
    const next = rows.find((person) => Number(person.id) === anchors.current.get(nextKey)) ?? rows[0];
    anchors.current.set(nextKey, Number(next.id));
    setActiveFaction(nextKey);
    setSelectedId(Number(next.id));
    if (moveFocus) focusAfter.current = true;
  }, [faction, factionKeys, grouped]);
  const factionWheel = useWheelStep(factionKeys.length > 1 ? stepFaction : null);

  const toggleSaved = useCallback((id: number) => {
    setStars((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!data) return;
    if (!characterParam) return;
    const id = Number(characterParam);
    if (!Number.isFinite(id)) return;
    const person = data.people.find((item) => Number(item.id) === id);
    if (!person) return;
    const key = person.position || '其他';
    anchors.current.set(key, id);
    setQuery('');
    setSavedOnly(false);
    setActiveFaction(key);
    setSelectedId(id);
  }, [data, characterParam, location.key]);

  useEffect(() => {
    if (!faction) {
      if (activeFaction !== null) setActiveFaction(null);
      if (selectedId !== null) setSelectedId(null);
      return;
    }
    if (activeFaction !== faction) setActiveFaction(faction);
    if (selected && selectedId !== Number(selected.id)) setSelectedId(Number(selected.id));
    if (selected && anchors.current.get(faction) !== Number(selected.id)) {
      anchors.current.set(faction, Number(selected.id));
    }
  }, [faction, selected, activeFaction, selectedId]);

  useEffect(() => {
    try {
      localStorage.setItem('atlas.stars', JSON.stringify(Array.from(stars)));
    } catch {
      /* noop */
    }
  }, [stars]);

  useLayoutEffect(() => {
    const shouldFocus = focusAfter.current;
    focusAfter.current = false;
    if (!shouldFocus) return;
    const rack = rackRef.current;
    const node = rack?.querySelector<HTMLElement>('.specimen[aria-pressed="true"]');
    if (node) node.focus({ preventScroll: true });
  }, [selected?.id, faction]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]') || target?.isContentEditable) return;
      if (document.querySelector('[data-modal-open="true"]')) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        if (list.length < 2) return;
        event.preventDefault();
        stepCharacter(event.key === 'ArrowLeft' ? -1 : 1, true);
      } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        if (factionKeys.length < 2) return;
        event.preventDefault();
        stepFaction(event.key === 'ArrowUp' ? -1 : 1, true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [factionKeys.length, list.length, stepCharacter, stepFaction]);

  useEffect(() => {
    document.title = 'Document丨' + t('nav.character');
  }, [t]);

  if (status === 'loading') return (
    <div className="access-page rack-pending">
      <Relief />
      <div className="access-top" />
      <div className="access-console"><LoadingView /></div>
    </div>
  );
  if (status === 'error' || !data) return <ErrorView onRetry={() => { void retry(); }} />;

  const selectedNumber = selected ? Number(selected.id) : null;
  const era = t(ERA_KEYS[data.era] ?? ERA_KEYS[0]);
  const selectedStarred = selectedNumber !== null && stars.has(selectedNumber);
  const health = selected ? Math.max(0, Number(selected.health) || 0) : 0;
  const healthLimit = selected
    ? Math.max(health, Number(selected.healthLimit ?? selected.maxHp) || health)
    : 0;
  const ordinal = selected ? list.findIndex((person) => Number(person.id) === selectedNumber) + 1 : 0;
  const filtersActive = Boolean(query || savedOnly);

  const clearFilters = () => {
    setQuery('');
    setSavedOnly(false);
  };

  return (
    <div className="subjects-page">
      <div className="subjects-frame">
        <header className="subjects-head">
          <div className="page-head__main">
            <h1 className="page-title">{t('nav.character')}</h1>
          </div>
          <div className="subjects-head__meta">
            <span className={`source-tag${source === 'sample' ? ' is-offline' : ''}`}>
              {source === 'sample' ? t('source.sample') : t('source.connected')}
            </span>
            {source === 'api' ? (
              <button
                type="button"
                className="era-button"
                aria-label={`${t('era.label')}：${era}，${t('roster.nextEra')}`}
                disabled={switching}
                onClick={() => { void switchEra((data.era + 1) % ERA_KEYS.length); }}
              >
                {era}
              </button>
            ) : (
              <span>{era}</span>
            )}
          </div>
        </header>

        <section className="subject-command" aria-label={t('nav.character')}>
          <div ref={factionWheel} className="faction-tabs" role="tablist" aria-label={t('roster.faction')}>
            {factionKeys.map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={key === faction}
                className={`faction-tab${key === faction ? ' is-current' : ''}`}
                onClick={() => {
                  const rows = grouped.get(key);
                  if (!rows?.length) return;
                  const next = rows.find((person) => Number(person.id) === anchors.current.get(key)) ?? rows[0];
                  anchors.current.set(key, Number(next.id));
                  setActiveFaction(key);
                  setSelectedId(Number(next.id));
                }}
              >
                <span>{factionLabel(key)}</span>
                <small>{String(grouped.get(key)?.length ?? 0).padStart(2, '0')}</small>
              </button>
            ))}
          </div>
          <div className="subject-tools">
            <label className="subject-search">
              <Icon name="search" size={16} />
              <input
                type="search"
                value={query}
                placeholder={t('roster.filter.placeholder')}
                aria-label={t('roster.filter.open')}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query ? (
                <button type="button" className="subject-search__clear" onClick={() => setQuery('')} aria-label={t('roster.filter.clear')}>
                  <Icon name="x" size={14} />
                </button>
              ) : null}
            </label>
            <button
              type="button"
              className={`saved-toggle${savedOnly ? ' is-current' : ''}`}
              aria-pressed={savedOnly}
              onClick={() => setSavedOnly((value) => !value)}
            >
              <Icon name="bookmark" size={15} />
              <span>{t('roster.savedOnly')}</span>
            </button>
          </div>
        </section>

        {filteredPeople.length === 0 ? (
          <div className="subjects-empty">
            <p className="state-title">{t('roster.noMatches')}</p>
            <button type="button" className="btn btn--outline" onClick={clearFilters}>
              {t('roster.filter.clear')}
            </button>
          </div>
        ) : (
          <div className="subject-layout">
            <section className="specimen-rack-wrap" aria-label={t('roster.eyebrow')}>
              <div ref={rackRef} className="rack-view">
                <Relief direction={direction} people={list} index={ordinal - 1} onSelect={selectPerson} />
              </div>
              <div className="rack-foot">
                <div className="rack-pager">
                  <span>{String(ordinal || 1).padStart(2, '0')} / {String(list.length).padStart(2, '0')}</span>
                  <button
                    type="button"
                    className="tool-btn tool-btn--square"
                    title={t('roster.previous')}
                    disabled={list.length < 2}
                    aria-label={t('roster.previous')}
                    onClick={() => stepCharacter(-1)}
                  >
                    <Icon name="arrowLeft" size={15} />
                  </button>
                  <button
                    type="button"
                    className="tool-btn tool-btn--square"
                    title={t('roster.next')}
                    disabled={list.length < 2}
                    aria-label={t('roster.next')}
                    onClick={() => stepCharacter(1)}
                  >
                    <Icon name="arrowRight" size={15} />
                  </button>
                </div>
              </div>
            </section>

            {selected ? (
              <aside className="dossier" aria-live="polite" aria-label={t('roster.dossier')}>
                <div className="dossier__top">
                  <p key={selected._id} className="dossier__title">
                    {selected.title ? <NodeView node={selected.titleTree} /> : selected.position}
                  </p>
                  <HealthMarks
                    current={health}
                    limit={healthLimit}
                    label={t('roster.health')}
                    mark={data.healthMarkTree}
                    lostMark={data.lostHealthMarkTree}
                  />
                  <button
                    type="button"
                    className={`dossier__save${selectedStarred ? ' is-current' : ''}`}
                    aria-pressed={selectedStarred}
                    aria-label={selectedStarred ? t('roster.unsaved') : t('roster.save')}
                    title={selectedStarred ? t('roster.unsaved') : t('roster.save')}
                    onClick={() => toggleSaved(Number(selected.id))}
                  >
                    <Icon name="bookmark" size={18} />
                  </button>
                </div>
                <div className="dossier__title-row">
                  <h2
                    key={selected._id}
                    className={selected.dominator ? 'is-dominator' : undefined}
                    aria-label={selected.dominator ? `${selected.displayName} · ${t('roster.sovereign')}` : undefined}
                  >
                    <NodeView node={selected.nameTree} variant="bare" />
                  </h2>
                </div>
                <section key={selected._id} className="dossier__skills" aria-label={t('roster.skills')}>
                  {selected.moves.length ? selected.moves.map((move, index) => (
                    <article key={`${move._id ?? move.id}-${index}`} className="skill-record">
                      <div className="skill-record__head">
                        <h3>
                          <NodeView node={move.skill.nameTree} variant="bare" />
                        </h3>
                      </div>
                      <div className="skill-record__body">
                        {move.dominatorTree && <><NodeView node={move.dominatorTree} variant="bare" />，</>}
                        <NodeView node={move.skill.tree} />
                      </div>
                      {move.lore || move.legend ? (
                        <div className="skill-record__sources" aria-label="出处">
                          {move.lore ? <p className="skill-record__note">{move.lore}</p> : null}
                          {move.legend ? <p className="skill-record__note">{move.legend}</p> : null}
                        </div>
                      ) : null}
                    </article>
                  )) : <p className="dossier__empty">{t('roster.noSkill')}</p>}
                </section>
                {filtersActive ? (
                  <button type="button" className="text-link dossier__clear" onClick={clearFilters}>
                    {t('roster.filter.clear')}
                  </button>
                ) : null}
              </aside>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
