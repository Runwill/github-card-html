import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { ErrorView, LoadingView } from '../components/PageState';
import { useData } from '../context/DataContext';
import { usePreferences } from '../context/PreferencesContext';
import { fold } from '../lib/library';
import { Inscription } from '../components/Inscription';
import { collectionName, type TermRecord } from '../lib/types';

type ViewFilter = 'all' | 'fixed' | 'dynamic';

export function LexiconPage() {
  const { data, status, source, retry } = useData();
  const { t, lang } = usePreferences();
  const location = useLocation();
  const [selected, setSelected] = useState<TermRecord>();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const view = (params.get('view') === 'dynamic'
    ? 'dynamic'
    : params.get('view') === 'fixed' ? 'fixed' : 'all') as ViewFilter;
  const limit: number = location.state?.lexiconLimit ?? 80;

  useEffect(() => {
    document.title = 'Document丨' + t('nav.tokens');
  }, [t]);

  const terms = data?.terms ?? [];
  const fixedCount = useMemo(() => terms.filter((term) => term.collection === 'term-fixed').length, [terms]);
  const dynamicCount = useMemo(() => terms.filter((term) => term.collection === 'term-dynamic').length, [terms]);
  const filtered = useMemo(() => {
    const needle = fold(query);
    return terms.filter((term) => {
      if (view === 'fixed' && term.collection !== 'term-fixed') return false;
      if (view === 'dynamic' && term.collection !== 'term-dynamic') return false;
      if (!needle) return true;
      return fold([
        term.cn,
        term.en,
        term.py,
        term.pyAbbr,
        term.pyLabel,
        term.pyLabelAbbr,
      ].filter(Boolean).join(' ')).includes(needle);
    });
  }, [terms, query, view]);

  const writeParams = (nextQuery: string, nextView: ViewFilter) => {
    const next = new URLSearchParams(params);
    if (nextQuery) next.set('q', nextQuery);
    else next.delete('q');
    if (nextView === 'all') next.delete('view');
    else next.set('view', nextView);
    setSelected(undefined);
    if (nextView !== view || window.matchMedia('(min-width: 981px) and (min-height: 541px)').matches) {
      window.scrollTo(0, 0);
    }
    setParams(next, { replace: true });
  };

  if (status === 'loading') return <LoadingView />;
  if (status === 'error' || !data) return <ErrorView onRetry={() => { void retry(); }} />;

  const filters: Array<{ key: ViewFilter; label: string; count: number }> = [
    { key: 'all', label: t('tokens.filter.all'), count: terms.length },
    { key: 'fixed', label: t('tokens.filter.fixed'), count: fixedCount },
    { key: 'dynamic', label: t('tokens.filter.dynamic'), count: dynamicCount },
  ];

  const visible = filtered.slice(0, limit);
  const preview = selected && visible.includes(selected) ? selected : visible[0];
  const from = location.pathname + location.search;
  const href = (term: TermRecord) => `/tokens/${term.collection}/${encodeURIComponent(term._id)}`;

  return (
    <div className="page lexicon-page">
      <div className="frame reading-layout">
        <div className="reading-leaf">
          <div className="reading-head">
            <h1 className="page-title">{t('nav.tokens')}</h1>
          </div>
          {preview ? (
            <Inscription token={preview} label={preview.cn || preview.en} collection={preview.collection}
              to={href(preview)} from={from} />
          ) : <div className="inscription" />}
          <div className="reading-tabs" role="group" aria-label={t('tokens.eyebrow')}>
            {filters.map((filter) => (
              <button
                key={filter.key}
                type="button"
                aria-pressed={view === filter.key}
                onClick={() => writeParams(query, filter.key)}
              >
                <span>{filter.label}</span>
                <small>{String(filter.count).padStart(2, '0')}</small>
              </button>
            ))}
          </div>
          <div className="reading-meta">
            <span className={source === 'sample' ? 'is-offline' : undefined}>
              {t(source === 'sample' ? 'source.sample' : 'source.connected')}
            </span>
            <span>{t('tokens.subtitle', { count: filtered.length })}</span>
          </div>
        </div>

        <section className="lexicon-search" aria-label={t('tokens.eyebrow')}>
          <label className="lexicon-search__field subject-search">
            <Icon name="search" size={15} />
            <input
              type="search"
              value={query}
              placeholder={t('tokens.searchPlaceholder')}
              aria-label={t('tokens.searchPlaceholder')}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => writeParams(event.target.value, view)}
            />
            {query ? (
              <button type="button" className="subject-search__clear" onClick={() => writeParams('', view)} aria-label={t('roster.filter.clear')}>
                <Icon name="x" size={15} />
              </button>
            ) : null}
          </label>
          {filtered.length === 0 ? (
            <div className="lexicon-empty">
              <p>{t('tokens.empty')}</p>
              <button type="button" className="tool-btn" onClick={() => writeParams('', 'all')}>
                <Icon name="x" size={15} />{t('roster.filter.clear')}
              </button>
            </div>
          ) : (
            <div className="lexicon-table">
              {visible.map(term => (
                <Link
                  key={href(term)}
                  className={`lexicon-row${preview === term ? ' is-preview' : ''}`}
                  to={href(term)}
                  state={{ from }}
                  aria-label={[term.cn, term.en, term.pyLabel, collectionName(term.collection, lang)].filter(Boolean).join(' ')}
                  onPointerMove={event => {
                    if (event.pointerType === 'mouse') setSelected(term);
                  }}
                  onFocus={() => setSelected(term)}
                >
                  <strong>{term.cn || term.en}</strong>
                  {term.cn && term.cn !== term.en && <span>{term.en}</span>}
                  <Icon name="arrowUpRight" size={16} />
                </Link>
              ))}
            </div>
          )}
          {filtered.length > limit && (
            <div className="lexicon-more">
              <button type="button" className="tool-btn" onClick={() => setParams(params, { replace: true, state: { lexiconLimit: limit + 80 } })}>
                {t('tokens.more', { count: Math.min(80, filtered.length - limit) })}
                <Icon name="chevronDown" size={15} />
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
