import {
  useCallback,
  useEffect,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { Link, useLocation, useNavigate, useNavigationType, useParams } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { usePreferences } from '../context/PreferencesContext';
import { ApiError } from '../lib/api';
import {
  buildSampleTokenDetail,
  fetchTokenDetail,
  formatTimestamp,
  labelOf,
  subtitleOf,
  textFromUnknown,
  type TokenDetailResponse,
  type TokenLogEntry,
  type TokenMatch,
  type TokenPeer,
} from '../lib/tokenDetail';
import { collectionName } from '../lib/types';

type RecordTab = 'related' | 'logs' | 'peers';
type RecordStatus = 'loading' | 'ready' | 'error' | 'notFound';

function valueText(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function snippet(value: unknown, limit = 300): string {
  const text = textFromUnknown(value).replace(/\s+/g, ' ').trim();
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

function MatchRecord({ match, index }: { match: TokenMatch; index: number }) {
  const { t } = usePreferences();
  const heading = textFromUnknown(match.heading ?? match.node).replace(/\s+/g, ' ').trim()
    || t('token.programRef', { n: index + 1 });
  const body = snippet(match.nodes ?? match.node, 320);
  const tags = [match.terms?.join(' / '), match.partKey].filter(Boolean);
  const path = Array.isArray(match.path) ? match.path.join('.') : match.path;
  return (
    <article className="record-match">
      <div className="record-match__head">
        <span>{String(index + 1).padStart(2, '0')}</span>
        <h3>{heading}</h3>
      </div>
      {tags.length ? <p className="record-match__tags">{tags.join(' · ')}</p> : null}
      {body ? <p className="record-match__body">{body}</p> : null}
      {path ? <span className="record-match__path">{String(path)}</span> : null}
    </article>
  );
}

function LogTable({ logs, emptyText }: { logs: TokenLogEntry[]; emptyText: string }) {
  const { lang, t } = usePreferences();
  if (!logs.length) return <p className="record-empty">{emptyText}</p>;
  return (
    <div className="log-table">
      {logs.map((log, index) => {
        const before = valueText(log.from);
        const after = valueText(log.to ?? log.value);
        const when = formatTimestamp(log.createdAt ?? log.ts ?? log.time, lang);
        return (
          <article key={index} className="log-row">
            <div className="log-row__head">
              <span className="log-kind">{String(log.type || 'update')}</span>
              <span className="log-user">{String(log.username || '—')}</span>
              <time>{when || '—'}</time>
            </div>
            {log.path ? <code className="log-path">{String(log.path)}</code> : null}
            {before || after ? (
              <div className="log-diff">
                <div>
                  <span>{t('token.before')}</span>
                  <pre>{before || '—'}</pre>
                </div>
                <div>
                  <span>{t('token.after')}</span>
                  <pre>{after || '—'}</pre>
                </div>
              </div>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}

function PeerRow({ peer, from }: { peer: TokenPeer; from: string }) {
  const { lang, t } = usePreferences();
  const content = (
    <>
      <span className="peer-row__collection">{collectionName(peer.collection, lang)}</span>
      <strong>{peer.label}</strong>
      {peer.current ? <span className="tag tag--current">{t('token.current')}</span> : null}
      {!peer.current ? <Icon name="arrowUpRight" size={15} /> : null}
    </>
  );
  if (peer.current) return <div className="peer-row is-current">{content}</div>;
  return (
    <Link
      className="peer-row"
      to={`/tokens/${encodeURIComponent(peer.collection)}/${encodeURIComponent(peer.id)}`}
      state={{ from }}
    >
      {content}
    </Link>
  );
}

function RecordMessage({
  code,
  title,
  hint,
  children,
  onBack,
}: {
  code: string;
  title: string;
  hint?: string;
  children?: ReactNode;
  onBack: () => void;
}) {
  const { t } = usePreferences();
  return (
    <div className="frame">
      <button type="button" className="record-back" onClick={onBack}>
        <Icon name="arrowLeft" size={17} />
        {t('token.back')}
      </button>
      <div className="state-page" role={code === 'ERROR' ? 'alert' : 'status'}>
        {code === '404' ? <p className="state-code">404</p> : null}
        <p className="state-title">{title}</p>
        {hint ? <p className="state-hint">{hint}</p> : null}
        {children}
      </div>
    </div>
  );
}

export function RecordPage() {
  const { collection = '', id = '' } = useParams();
  const { mode, invalidateSession } = useAuth();
  const { data, status: dataStatus } = useData();
  const { lang, t } = usePreferences();
  const location = useLocation();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<TokenDetailResponse | null>(null);
  const [status, setStatus] = useState<RecordStatus>('loading');
  const [errorMessage, setErrorMessage] = useState('');
  const [tab, setTab] = useState<RecordTab>('related');
  const [reloadKey, setReloadKey] = useState(0);
  const fromState = (location.state as { from?: string } | null)?.from;
  const navigationType = useNavigationType();
  const titleRef = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const title = titleRef.current;
    const origin = location.state?.termOrigin;
    if (!title || !origin || navigationType !== 'PUSH' || status !== 'ready' ||
        matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Move the scroll container with its heading so the source row can sit outside its final bounds.
    const file = title.closest<HTMLElement>('.specimen-file')!;
    const rect = title.getBoundingClientRect();
    const bounds = file.getBoundingClientRect();
    const scale = origin.size / parseFloat(getComputedStyle(title).fontSize);
    const dx = origin.x - rect.x, dy = origin.y - rect.y;
    const transformOrigin = `${rect.x - bounds.x}px ${rect.y - bounds.y}px`;
    const easing = getComputedStyle(file).getPropertyValue('--ease');
    const entrance = file.animate([
      { transformOrigin, transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
      { transformOrigin, transform: 'none' },
    ], { duration: 320, easing });
    const details = file.parentElement!.querySelectorAll(
      '.specimen-file > :not(.specimen-file__body), .specimen-file__body > :not(h1), .record-sheet',
    );
    const reveals = Array.from(details, el => el.animate([{ opacity: 0 }, { opacity: 1 }],
      { delay: 115, duration: 205, easing, fill: 'backwards' }));
    return () => {
      entrance.cancel();
      reveals.forEach(animation => animation.cancel());
    };
  }, [location.key, status, location.state, navigationType]);

  useEffect(() => {
    setTab('related');
  }, [collection, id]);

  useEffect(() => {
    if (!detail) {
      document.title = t('token.title');
    } else {
      document.title = t('token.title') + '：' + labelOf(detail);
    }
  }, [detail, t]);

  useEffect(() => {
    if (!collection || !id) {
      setStatus('notFound');
      return;
    }
    if (mode === 'preview') return;
    if (mode !== 'signedIn') return;
    const controller = new AbortController();
    let alive = true;
    setStatus('loading');
    setErrorMessage('');
    setDetail(null);
    fetchTokenDetail(collection, id, controller.signal)
      .then((result) => {
        if (!alive) return;
        setDetail(result);
        setStatus('ready');
      })
      .catch((error: unknown) => {
        if (!alive) return;
        if (error instanceof ApiError && error.status === 401) {
          invalidateSession();
          navigate('/login', {
            replace: true,
            state: { from: `${location.pathname}${location.search}` },
          });
          return;
        }
        setErrorMessage(error instanceof Error ? error.message : '');
        setStatus('error');
      });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [collection, id, mode, reloadKey, invalidateSession, navigate, location.pathname, location.search]);

  useEffect(() => {
    if (mode !== 'preview' || !collection || !id) return;
    if (dataStatus === 'loading') {
      setStatus('loading');
      return;
    }
    if (!data) {
      setStatus('error');
      return;
    }
    const sample = buildSampleTokenDetail(data, collection, id);
    if (!sample) {
      setDetail(null);
      setStatus('notFound');
      return;
    }
    setDetail(sample);
    setStatus('ready');
  }, [mode, data, dataStatus, collection, id]);

  const goBack = useCallback(() => {
    if (fromState) navigate(-1);
    else navigate('/tokens');
  }, [fromState, navigate]);

  const onTabKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const order: RecordTab[] = ['related', 'logs', 'peers'];
    const index = order.indexOf(tab);
    const next = order[(index + (event.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
    event.preventDefault();
    setTab(next);
  };

  const rawFields = useMemo(() => {
    if (!detail?.token) return '';
    const rest = { ...detail.token };
    delete rest.__v;
    return JSON.stringify(rest, null, 2);
  }, [detail]);

  if (status === 'loading') {
    return (
      <RecordMessage code="READ" title={t('token.loading')} onBack={goBack} />
    );
  }

  if (status === 'error') {
    return (
      <RecordMessage
        code="ERROR"
        title={t('token.error')}
        hint={errorMessage || t('token.needLogin')}
        onBack={goBack}
      >
        <button type="button" className="btn btn--outline" onClick={() => setReloadKey((value) => value + 1)}>
          <Icon name="rotateCcw" size={15} />
          {t('common.retry')}
        </button>
      </RecordMessage>
    );
  }

  if (status === 'notFound' || !detail) {
    return (
      <RecordMessage code="404" title={t('token.notFound')} onBack={goBack}>
        <Link className="btn btn--outline" to="/tokens">{t('nav.tokens')}</Link>
      </RecordMessage>
    );
  }

  const relationMatches = detail.related?.matches ?? [];
  const tokenLogs = detail.logs?.token ?? [];
  const relatedLogs = detail.logs?.related ?? detail.related?.logs ?? [];
  const peers = detail.semantic?.peers ?? [];
  const logCount = tokenLogs.length + relatedLogs.length;
  const label = labelOf(detail);
  const locatorOnly = detail.semantic?.targetType !== 'term' || detail.related?.status === 'locator-only';
  const specimenColor = typeof detail.token.color === 'string' && detail.token.color
    ? detail.token.color
    : 'var(--accent)';
  const isPreview = mode === 'preview';

  const tabs: Array<{ id: RecordTab; label: string; count: number }> = [
    { id: 'related', label: t('token.related'), count: relationMatches.length },
    { id: 'logs', label: t('token.logs'), count: logCount },
    { id: 'peers', label: t('token.peers'), count: peers.length },
  ];

  return (
    <div className="page record-page">
      <div className="frame">
        <div className="record-back-row">
          <button type="button" className="record-back" onClick={goBack}>
            <Icon name="arrowLeft" size={17} />
            {fromState ? t('token.backToSource') : t('token.back')}
          </button>
          <span className="record-back-row__code">{t('token.title')}</span>
        </div>

        <div className="record-grid">
          <aside className="specimen-file" style={{ '--specimen-color': specimenColor } as CSSProperties}>
            <div className="specimen-file__top">
              <div>
                <p className="specimen-file__kick">{t('token.collection')}</p>
                <p className="specimen-file__type">{collectionName(detail.collection, lang)}</p>
              </div>
              {isPreview ? <span className="tag tag--signal">{t('token.sample')}</span> : null}
            </div>

            <div className="specimen-file__body">
              <h1 ref={titleRef}>{label}</h1>
              <p className="specimen-file__alias">{subtitleOf(detail, lang)}</p>
              <div className="specimen-file__sample" aria-hidden="true" />
            </div>

            <dl className="specimen-file__meta">
              <div>
                <dt>{t('token.collection')}</dt>
                <dd>{collectionName(detail.collection, lang)}</dd>
              </div>
              <div>
                <dt>ID</dt>
                <dd>{detail.id}</dd>
              </div>
            </dl>

            <div className="specimen-file__actions">
              <Link className="btn btn--solid" to={`/rules?q=${encodeURIComponent(label)}`}>
                <Icon name="search" size={15} />
                {t('token.openRules')}
              </Link>
            </div>

            {rawFields ? (
              <details className="specimen-file__raw">
                <summary>{t('token.fields')}</summary>
                <pre>{rawFields}</pre>
              </details>
            ) : null}
          </aside>

          <section className="record-sheet" aria-label={t('token.title')}>
            <div className="record-tabs" role="tablist" aria-label={t('token.title')} onKeyDown={onTabKeyDown}>
              {tabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`record-tab-${item.id}`}
                  aria-selected={tab === item.id}
                  aria-controls={`record-panel-${item.id}`}
                  className={`record-tab${tab === item.id ? ' is-current' : ''}`}
                  onClick={() => setTab(item.id)}
                >
                  <span>{item.label}</span>
                  <small>{String(item.count).padStart(2, '0')}</small>
                </button>
              ))}
            </div>

            <div key={tab} className="record-tabpanel" role="tabpanel" id={`record-panel-${tab}`} aria-labelledby={`record-tab-${tab}`}>
              {tab === 'related' ? (
                locatorOnly ? (
                  <p className="record-note">{t('token.locatorOnly')}</p>
                ) : relationMatches.length === 0 ? (
                  <p className="record-note">{t('token.noRelated')}</p>
                ) : (
                  <div className="record-matches">
                    <p className="record-section-label">
                      <span>{t('token.related')}</span>
                      <span>{t('token.referenceCount', { count: relationMatches.length })}</span>
                    </p>
                    {relationMatches.map((match, index) => (
                      <MatchRecord key={`${String(match.path ?? '')}-${index}`} match={match} index={index} />
                    ))}
                  </div>
                )
              ) : null}

              {tab === 'logs' ? (
                <div className="record-log-section">
                  <div className="record-section-head">
                    <h2>{t('token.logs')}</h2>
                    <span>{String(tokenLogs.length).padStart(2, '0')}</span>
                  </div>
                  <LogTable logs={tokenLogs} emptyText={t('token.noLogs')} />
                  <div className="record-section-head record-section-head--secondary">
                    <h2>{t('token.relatedLogs')}</h2>
                    <span>{String(relatedLogs.length).padStart(2, '0')}</span>
                  </div>
                  <LogTable logs={relatedLogs} emptyText={t('token.noLogs')} />
                </div>
              ) : null}

              {tab === 'peers' ? (
                <div className="record-peers">
                  <div className="record-section-head">
                    <h2>{t('token.peers')}</h2>
                    <span>{String(peers.length).padStart(2, '0')}</span>
                  </div>
                  {peers.length ? peers.map((peer) => (
                    <PeerRow key={`${peer.collection}-${peer.id}`} peer={peer} from={fromState ?? `${location.pathname}${location.search}`} />
                  )) : <p className="record-empty">{t('token.noPeers')}</p>}
                </div>
              ) : null}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
