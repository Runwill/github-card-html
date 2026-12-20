import { useEffect, useMemo, type CSSProperties } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { ErrorView, LoadingView } from '../components/PageState';
import { useData } from '../context/DataContext';
import { usePreferences } from '../context/PreferencesContext';
import { fold } from '../lib/library';
import { collectionName } from '../lib/types';

type ViewFilter = 'all' | 'fixed' | 'dynamic';

export function LexiconPage() {
  const { data, status, source, retry } = useData();
  const { t, lang } = usePreferences();
  const location = useLocation();
  const navigate = useNavigate();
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
    setParams(next, { replace: true });
  };

  if (status === 'loading') return <LoadingView />;
  if (status === 'error' || !data) return <ErrorView onRetry={() => { void retry(); }} />;

  const filters: Array<{ key: ViewFilter; label: string; count: number }> = [
    { key: 'all', label: t('tokens.filter.all'), count: terms.length },
    { key: 'fixed', label: t('tokens.filter.fixed'), count: fixedCount },
    { key: 'dynamic', label: t('tokens.filter.dynamic'), count: dynamicCount },
  ];

  return (
    <div className="page lexicon-page">
      <div className="frame">
        <header className="page-head lexicon-head">
          <div className="page-head__main">
            <h1 className="page-title">{t('nav.tokens')}</h1>
          </div>
          <div className="page-head__meta lexicon-head__meta">
            <span className={`source-tag${source === 'sample' ? ' is-offline' : ''}`}>
              {source === 'sample' ? t('source.sample') : t('source.connected')}
            </span>
            <p className="page-meta">{t('tokens.subtitle', { count: data.terms.length })}</p>
          </div>
        </header>

        <section className="lexicon-search" aria-label={t('tokens.eyebrow')}>
          <div className="lexicon-search__label">
            <span>{t('tokens.eyebrow')}</span>
          </div>
          <label className="lexicon-search__field">
            <Icon name="search" size={20} />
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
              <button type="button" className="lexicon-search__clear" onClick={() => writeParams('', view)} aria-label={t('roster.filter.clear')}>
                <Icon name="x" size={15} />
              </button>
            ) : null}
          </label>
          <div className="lexicon-filters" role="group" aria-label={t('tokens.eyebrow')}>
            {filters.map((filter) => (
              <button
                key={filter.key}
                type="button"
                className={view === filter.key ? 'is-current' : undefined}
                aria-pressed={view === filter.key}
                onClick={() => writeParams(query, filter.key)}
              >
                <span>{filter.label}</span>
                <small>{String(filter.count).padStart(2, '0')}</small>
              </button>
            ))}
          </div>
        </section>

        {filtered.length === 0 ? (
          <div className="lexicon-empty">
            <p className="state-title">{t('tokens.empty')}</p>
            <button type="button" className="btn btn--outline" onClick={() => writeParams('', 'all')}>
              {t('roster.filter.clear')}
            </button>
          </div>
        ) : (
          <>
            <div className="lexicon-columns" aria-hidden="true">
              <span>NO.</span>
              <span>{t('nav.tokens')}</span>
              <span>{t('lexicon.reading')}</span>
              <span>{t('lexicon.type')}</span>
              <span />
            </div>
            <div className="lexicon-table">
              {filtered.slice(0, limit).map((term, index) => {
                const title = term.cn || term.en;
                const color = term.color || 'var(--accent)';
                return (
                  <Link
                    key={`${term.collection}-${term._id}`}
                    className="lexicon-row"
                    to={`/tokens/${term.collection}/${term._id}`}
                    onClick={event => {
                      if (event.button || event.metaKey || event.altKey || event.shiftKey || event.ctrlKey) return;
                      const label = event.currentTarget.querySelector('strong')!;
                      const { x, y } = label.getBoundingClientRect();
                      const size = parseFloat(getComputedStyle(label).fontSize);
                      event.preventDefault();
                      navigate(`/tokens/${term.collection}/${term._id}`, {
                        state: { from: location.pathname + location.search, termOrigin: { x, y, size } },
                      });
                    }}
                  >
                    <span className="lexicon-row__index">
                      <i style={{ backgroundColor: color } as CSSProperties} aria-hidden="true" />
                      <span>{String(index + 1).padStart(3, '0')}</span>
                    </span>
                    <span className="lexicon-row__name">
                      <strong>{title}</strong>
                      {term.cn && term.cn !== term.en ? <em>{term.en}</em> : <em>{term.replace || '—'}</em>}
                    </span>
                    <span className="lexicon-row__reading">{term.pyLabel || term.pyAbbr || term.py || '—'}</span>
                    <span className="lexicon-row__class">{collectionName(term.collection, lang)}</span>
                    <Icon name="arrowUpRight" size={16} className="lexicon-row__arrow" />
                  </Link>
                );
              })}
            </div>
            {filtered.length > limit ? (
              <div className="lexicon-more">
                <button type="button" className="btn btn--outline" onClick={() => setParams(params, { replace: true, state: { lexiconLimit: limit + 80 } })}>
                  {t('tokens.more', { count: Math.min(80, filtered.length - limit) })}
                  <Icon name="chevronDown" size={15} />
                </button>
              </div>
            ) : null}
          </>
        )}
        <p className="lexicon-note">{t('tokens.readOnlyHint')}</p>
      </div>
    </div>
  );
}
