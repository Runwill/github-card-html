import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Inscription } from '../components/Inscription';
import { NodeView, PlainNodes } from '../components/NodeView';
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
  resolveMatch,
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

function MatchRecord({ match, index }: { match: TokenMatch; index: number }) {
  const { t } = usePreferences();
  const { data } = useData();
  const nodes = useMemo(() => data ? resolveMatch(data, match) : [], [data, match]);
  const first = nodes[0];
  const hasHeading = /^h[1-6]$/.test(first?.tag ?? '');
  const title = textFromUnknown(match.heading) || (!hasHeading && t('token.programRef', { n: index + 1 }));
  const tags = [match.terms?.join(' / '), match.partKey].filter(Boolean);
  const path = Array.isArray(match.path) ? match.path.join('.') : match.path;
  return (
    <article className="record-match">
      <h3>
        {match.chapterId ? (
          <Link to={`/rules?at=${encodeURIComponent(match.chapterId)}`}>
            {title}<Icon name="arrowUpRight" size={15} />
          </Link>
        ) : hasHeading ? <NodeView node={first} /> : title}
      </h3>
      {tags.length > 0 && <p className="record-match__tags">{tags.join(' · ')}</p>}
      <div className="record-match__body" data-pronoun-scope>
        <PlainNodes nodes={hasHeading ? nodes.slice(1) : nodes} />
      </div>
      {path && <span className="record-match__path">{String(path)}</span>}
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
      {peer.current ? <span className="peer-current">{t('token.current')}</span> : null}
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
  const { data, status: dataStatus, retry } = useData();
  const { t } = usePreferences();
  const location = useLocation();
  const navigate = useNavigate();
  const [remote, setRemote] = useState<TokenDetailResponse | null>(null);
  const [remoteStatus, setStatus] = useState<RecordStatus>('loading');
  const [errorMessage, setErrorMessage] = useState('');
  const [tab, setTab] = useState<RecordTab>('related');
  const [reloadKey, setReloadKey] = useState(0);
  const fromState = (location.state as { from?: string } | null)?.from;
  const sample = useMemo(() => mode === 'preview' && data
    ? buildSampleTokenDetail(data, collection, id) : null, [mode, data, collection, id]);
  const detail = mode === 'preview' ? sample : remote;
  const sampleStatus = dataStatus === 'ready' && !sample ? 'notFound' : dataStatus;
  const status = mode === 'preview' ? sampleStatus : remoteStatus;

  useLayoutEffect(() => {
    setTab('related');
    setStatus('loading');
    setRemote(null);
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
    if (mode !== 'signedIn') return;
    const controller = new AbortController();
    let alive = true;
    setStatus('loading');
    setErrorMessage('');
    fetchTokenDetail(collection, id, controller.signal)
      .then((result) => {
        if (!alive) return;
        setRemote(result);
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
    document.getElementById('record-tab-' + next)?.focus();
  };

  const rawFields = useMemo(() => {
    if (!detail?.token) return '';
    const rest = { ...detail.token };
    delete rest.__v;
    return JSON.stringify(rest, null, 2);
  }, [detail]);

  const pendingTerm = status === 'loading' && fromState
    ? data?.terms.find(term => term.collection === collection && term._id === id) : undefined;
  if (status === 'loading' && !pendingTerm) {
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
        <button type="button" className="btn btn--outline" onClick={() => mode === 'preview' ? void retry() : setReloadKey(value => value + 1)}>
          <Icon name="rotateCcw" size={15} />
          {t('common.retry')}
        </button>
      </RecordMessage>
    );
  }

  if (status === 'notFound' || (!detail && !pendingTerm)) {
    return (
      <RecordMessage code="404" title={t('token.notFound')} onBack={goBack}>
        <Link className="btn btn--outline" to="/tokens">{t('nav.tokens')}</Link>
      </RecordMessage>
    );
  }

  const relationMatches = detail?.related?.matches ?? [];
  const tokenLogs = detail?.logs?.token ?? [];
  const relatedLogs = detail?.logs?.related ?? detail?.related?.logs ?? [];
  const peers = detail?.semantic?.peers ?? [];
  const logCount = tokenLogs.length + relatedLogs.length;
  const label = detail ? labelOf(detail) : pendingTerm!.cn || pendingTerm!.en;
  const locatorOnly = detail?.semantic?.targetType !== 'term' || detail?.related?.status === 'locator-only';
  const tabs: Array<{ id: RecordTab; label: string; count: number }> = [
    { id: 'related', label: t('token.related'), count: relationMatches.length },
    { id: 'logs', label: t('token.logs'), count: logCount },
    { id: 'peers', label: t('token.peers'), count: peers.length },
  ];

  return (
    <div className="page record-page">
      <div className="frame reading-layout">
        <aside className="reading-leaf specimen-file">
          <div className="reading-head">
            <button type="button" className="record-back" onClick={goBack}>
              <Icon name="arrowLeft" size={17} />
              {fromState ? t('token.backToSource') : t('token.back')}
            </button>
            <Link className="record-find" to={`/rules?q=${encodeURIComponent(label)}`}>
              <Icon name="search" size={15} />{t('token.openRules')}
            </Link>
          </div>
          <Inscription token={detail?.token ?? pendingTerm!} collection={collection} label={label} />
          <div className="record-tools">
            {detail && <details className="record-raw">
              <summary>{t('token.fields')}<Icon name="chevronDown" size={14} /></summary>
              <pre>{rawFields}</pre>
            </details>}
          </div>
          <div className="reading-meta">
            <span className={mode === 'preview' ? 'is-offline' : undefined}>
              {mode === 'preview' ? t('source.sample') : t('source.connected')}
            </span>
            <span>ID {id}</span>
          </div>
        </aside>

        <section className="record-sheet" aria-label={t('token.title')}>
          {status === 'loading' ? <p className="state-inline" role="status">{t('token.loading')}</p> : (
            <>
              <div className="record-tabs reading-tabs" role="tablist" aria-label={t('token.title')} onKeyDown={onTabKeyDown}>
                {tabs.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    id={`record-tab-${item.id}`}
                    aria-selected={tab === item.id}
                    aria-controls={`record-panel-${item.id}`}
                    tabIndex={tab === item.id ? 0 : -1}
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
                    {peers.length ? peers.map((peer) => (
                      <PeerRow key={`${peer.collection}-${peer.id}`} peer={peer} from={fromState ?? `${location.pathname}${location.search}`} />
                    )) : <p className="record-empty">{t('token.noPeers')}</p>}
                  </div>
                ) : null}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
