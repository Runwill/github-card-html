import { useEffect, useRef, useState } from 'react';
import { useBlocker, useSearchParams } from 'react-router-dom';
import { useWheelStep } from '../lib/useWheelStep';
import { Icon } from '../components/Icon';
import { PermissionLogs } from '../components/PermissionLogs';
import { TigerPass } from '../components/TigerPass';
import { useAuth } from '../context/AuthContext';
import { usePanel, usePanelScroll, usePanelState } from '../components/ScrollKeeper';
import { usePreferences } from '../context/PreferencesContext';
import { ApiError } from '../lib/api';
import { adminRequest, directory, roleName, roles, sampleDirectory, sampleHistory, type Account, type EventLog } from '../lib/permissions';
import '../styles/permissions.css';

export function Component() {
  const { mode, user, invalidateSession } = useAuth();
  const { lang, t } = usePreferences();
  const zh = lang === 'zh';
  const preview = mode === 'preview';
  const [denied, setDenied] = useState(false);
  const [params, setParams] = useSearchParams();
  const logs = params.get('permissionsView') === 'logs';
  useEffect(() => { document.title = 'Document丨' + t('nav.permissions'); }, [t]);
  const [visited, setVisited] = useState(!logs);
  useEffect(() => { if (!logs) setVisited(true); }, [logs]);
  const [history, setHistory] = usePanelState('sampleHistory', () => preview ? sampleHistory() : []);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    currentLocation.pathname !== nextLocation.pathname && (busy || dirty) && mode !== 'signedOut');
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (!busy && confirm(t('catalog.dirty'))) blocker.proceed();
    else blocker.reset();
  }, [blocker, busy, t]);
  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy]);

  function onError(error: unknown) {
    if (error instanceof ApiError && [401, 403].includes(error.status)) {
      setDirty(false);
      setDenied(true);
      if (error.status === 401) invalidateSession();
    }
  }
  function change(key: string, value: string) {
    const query = new URLSearchParams(params);
    if (value) query.set(key, value);
    else query.delete(key);
    setParams(query, { replace: true, preventScrollReset: true, flushSync: true });
  }

  const allowed = preview || (!denied && user?.role === 'admin');
  const viewWheel = useWheelStep(busy || !allowed ? null : () => change('permissionsView', logs ? 'manage' : 'logs'));
  return <div className="page frame permissions">
    <div className="perm-head">
      <h1 className="page-title">{t('nav.permissions')}</h1>
      {allowed && <div ref={viewWheel} className="reading-tabs">
        {['manage', 'logs'].map((view, i) => <button key={view} aria-pressed={i === Number(logs)}
          disabled={busy} onClick={() => change('permissionsView', view)}>
          {i ? (zh ? '日志' : 'Logs') : (zh ? '管理' : 'Manage')}
        </button>)}
      </div>}
      {preview && <span className="page-meta">{t('catalog.sample')}</span>}
    </div>
    {!allowed ? <p>{zh ? '仅管理员可查看账号权限和变更日志。' : 'Only administrators can access accounts and logs.'}</p> : <>
      <div hidden={logs}>
        {visited && <Management active={!logs} preview={preview} busy={busy} setBusy={setBusy} setDirty={setDirty} onError={onError}
          selected={params.get('permissionUser') || ''} select={id => change('permissionUser', id)}
          record={row => setHistory(prev => [row, ...prev])} />}
      </div>
      {logs && <PermissionLogs preview={preview} history={history} setHistory={setHistory} busy={busy} setBusy={setBusy} onError={onError} />}
    </>}
  </div>;
}

function Management({ active, preview, selected, select, busy, setBusy, setDirty, onError, record }: {
  active: boolean; preview: boolean; selected: string; select: (id: string) => void;
  busy: boolean; setBusy: (value: boolean) => void; setDirty: (value: boolean) => void;
  onError: (error: unknown) => void; record: (row: EventLog) => void;
}) {
  const { lang, t } = usePreferences();
  const zh = lang === 'zh';
  const [sample, setSample] = usePanelState('sample', () => preview ? sampleDirectory() : null);
  const [directoryData, setDirectory] = useState<ReturnType<typeof sampleDirectory> | null>(null);
  const data = preview ? sample : directoryData;
  const [query, setQuery] = usePanelState('query', '');
  const [search, setSearch] = usePanelState('search', '');
  const [all, setAll] = usePanelState('all', Boolean(selected));
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(!preview);
  const [failed, setFailed] = useState(false);
  const [changes, setChanges] = useState<string[] | null>(null);
  const [nextRole, setNextRole] = useState('');
  const [password, setPassword] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const { visit } = usePanel();
  const listRef = usePanelScroll('accounts', list, active && !loading && !failed);
  const followSelection = useRef(!visit.offsets.has('accounts'));
  const users = (data?.users || []).filter(u => search
    ? !preview || (u.username + '\n' + u.id).toLowerCase().includes(search.toLowerCase())
    : all || u.permissions.length);
  const user = users.find(u => u.id === selected) || users[0];
  const role = nextRole || user?.role || 'guest';
  const choices = user?.role && !roles.includes(user.role) ? [...roles, user.role] : roles;
  const adjacent = (step: number) => choices[(choices.indexOf(role) + choices.length + step) % choices.length];
  const following = roleName(adjacent(1), lang);
  function changeRole(step: number) {
    const value = adjacent(step);
    setNextRole(value === user.role ? '' : value);
    setNotice('');
  }
  const master = [...new Set([...(data?.master || []), ...(data?.users || []).flatMap(u => u.permissions)])].filter(Boolean).sort();
  const chosen = changes || user?.permissions || [];
  const delta = user ? master.filter(p => chosen.includes(p) !== user.permissions.includes(p)) : [];
  const dirty = !!(delta.length || nextRole || password);
  useEffect(() => setDirty(dirty), [dirty, setDirty]);
  useEffect(() => {
    if (preview) return;
    let current = true;
    setLoading(true);
    setFailed(false);
    directory(search).then(result => {
      if (current) setDirectory(result);
    }).catch(reason => {
      if (current) { setFailed(true); onError(reason); }
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [preview, search, reload]);
  useEffect(() => {
    const box = list.current;
    const item = box?.querySelector<HTMLElement>('[aria-current=true]');
    if (!active || loading || !item || !box || !followSelection.current) return;
    followSelection.current = false;
    if (item.offsetTop < box.scrollTop || item.offsetTop + item.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = item.offsetTop;
    }
  }, [user?.id, active, loading]);

  function reset() {
    setChanges(null); setNextRole(''); setPassword(false); setError(''); setNotice('');
  }
  function leave() {
    if (busy || (dirty && !confirm(t('catalog.dirty')))) return false;
    reset();
    return true;
  }
  function find(value: string) {
    if (!leave()) return;
    if (!preview) setLoading(true);
    followSelection.current = true;
    setSearch(value.trim()); setQuery(value); select('');
    setReload(v => v + 1);
  }
  function scope(value: boolean) {
    if (!search && all === value) return;
    if (!leave()) return;
    if (search && !preview) setLoading(true);
    followSelection.current = true;
    setSearch(''); setQuery(''); setAll(value);
  }
  const scopeWheel = useWheelStep(busy ? null : () => scope(!all && !search));
  function update(account: Account) {
    const setData = preview ? setSample : setDirectory;
    setData(prev => prev && ({ ...prev, users: prev.users.map(u => u.id === account.id ? account : u) }));
  }
  async function save(newPassword?: string) {
    if (busy || !user) return;
    setBusy(true); setError(''); setNotice('');
    const userId = user.id;
    let account = user;
    async function send(path: string, body: object, type: string, fields?: object) {
      if (!preview) return adminRequest(path, { method: 'POST', body: { userId, ...body } });
      record({ _id: crypto.randomUUID(), createdAt: new Date().toISOString(), type, actorName: t('account.preview'),
        userId, data: { username: user.username, ...fields } });
    }
    try {
      if (newPassword) {
        await send('/user/password/set', { newPassword }, 'password-change');
      } else {
        // Each acknowledgement advances the baseline, so a retry sends only outstanding changes.
        for (const permission of delta) {
          const grant = chosen.includes(permission);
          await send('/user/permissions/update', { action: grant ? 'grant' : 'revoke', permission },
            grant ? 'permissions-granted' : 'permissions-revoked', { perm: permission });
          const permissions = grant ? [...account.permissions, permission] : account.permissions.filter(p => p !== permission);
          account = { ...account, permissions };
          if (!permissions.length) { setAll(true); select(userId); }
          update(account);
        }
        if (nextRole) {
          await send('/user/role/set', { role: nextRole }, 'role-changed', { oldRole: user.role, newRole: nextRole });
          update({ ...account, role: nextRole });
        }
      }
      reset();
      setNotice(t(preview ? 'catalog.mock' : 'catalog.saved'));
    } catch (reason) {
      onError(reason);
      setError(t('catalog.failed') + (reason instanceof ApiError && !newPassword ? ' · ' + reason.message : ''));
    } finally { setBusy(false); }
  }

  return <div className="perm-layout">
    <section className="perm-directory">
      <form className="perm-search" onSubmit={e => { e.preventDefault(); find(query); }}>
        <input type="search" aria-label={t('common.search')} placeholder={zh ? '用户名或 ID' : 'Username or ID'}
          value={query} onChange={e => setQuery(e.target.value)} />
        {(query || search) && <button type="button" className="tool-btn" aria-label={t('catalog.reset')}
          onClick={() => find('')}><Icon name="x" size={16} /></button>}
        <button className="tool-btn" aria-label={t('common.search')} title={t('common.search')}><Icon name="search" /></button>
      </form>
      <div ref={scopeWheel} className="perm-scope">
        <button aria-pressed={!all && !search} onClick={() => scope(false)}>
          {zh ? '已授权' : 'Granted'}</button>
        <button aria-pressed={all || !!search} onClick={() => scope(true)}>
          {t('catalog.all')}</button>
        <small>{!loading && !failed && users.length}</small>
      </div>
      <div className="perm-list" ref={listRef}>
        {loading ? <p role="status">{t('common.loading')}</p> : failed ? <button onClick={() => setReload(n => n + 1)}>
          {zh ? '读取失败' : 'Unable to load'} · {t('common.retry')}</button> : !users.length ? <p>{t('catalog.none')}</p>
          : users.map(u => <button key={u.id} aria-current={u.id === user.id} onClick={() => {
            if (u.id !== user.id && leave()) select(u.id);
          }}>
            <span>{u.username || u.id}</span><span>{roleName(u.role, lang)}</span>
            <small title={zh ? '权限数' : 'Permissions'}>{String(u.permissions.length).padStart(2, '0')}</small>
          </button>)}
      </div>
    </section>
    {!loading && !failed && user && <section className="perm-account">
      <div className="perm-identity">
        <button className="perm-role" type="button" data-role={role} disabled={busy || password}
          title={zh ? '切换角色：' + following : 'Switch to ' + following}
          aria-label={(zh ? '切换角色，当前：' : 'Change role, current: ') + roleName(role, lang)}
          onClick={() => changeRole(1)}
          onKeyDown={e => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            changeRole(e.key === 'ArrowLeft' ? -1 : 1);
          }}>
          <TigerPass role={role} />
          <span className="perm-role-label" key={role} aria-live="polite">{roleName(role, lang)}</span>
        </button>
        <div className="perm-name" key={user.id}>
          <h2>{user.username || user.id}</h2>
          <div className="perm-meta"><span>{user.id}</span>
            {user.createdAt && <span>{zh ? '注册于' : 'Joined'} {user.createdAt.slice(0, 10)}</span>}</div>
        </div>
        <button className="perm-password" disabled={busy} aria-expanded={password} onClick={() => {
          if (password) reset(); else if (leave()) setPassword(true);
        }}>{zh ? '修改密码' : 'Change password'}<Icon name={password ? 'x' : 'arrowUpRight'} size={15} /></button>
      </div>
      {password ? <form className="perm-password-form" key="password" onSubmit={e => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        const value = String(fields.get('password') || '');
        if (!value.trim() || value.length < 6) setError(zh ? '新密码至少需要 6 位' : 'Use at least 6 characters');
        else if (value !== fields.get('repeat')) setError(zh ? '两次输入的密码不一致' : 'Passwords do not match');
        else void save(value);
      }}>
        <label>{zh ? '新密码' : 'New password'}<input name="password" type="password" autoComplete="new-password" autoFocus required disabled={busy} /></label>
        <label>{zh ? '确认新密码' : 'Repeat password'}<input name="repeat" type="password" autoComplete="new-password" required disabled={busy} /></label>
        <div className="perm-actions"><button type="button" disabled={busy} onClick={reset}>{t('catalog.cancel')}</button>
          <button disabled={busy}>{t(busy ? 'catalog.write' : preview ? 'catalog.local' : 'catalog.save')}</button></div>
      </form> : <>
        <div className="perm-grants">
          <h3>{zh ? '授权' : 'Permissions'}</h3><small>{chosen.length} / {master.length}</small>
          <button disabled={busy} onClick={() => { setChanges(master); setNotice(''); }}>{zh ? '全选' : 'Select all'}</button>
          <button disabled={busy} onClick={() => { setChanges([]); setNotice(''); }}>{zh ? '清空' : 'Clear'}</button>
        </div>
        <div className="perm-rights">
          {master.map(p => <button key={p} role="checkbox" aria-checked={chosen.includes(p)} disabled={busy}
            onClick={() => { setChanges(chosen.includes(p) ? chosen.filter(v => v !== p) : [...chosen, p]); setNotice(''); }}>
            <span className="perm-tally" aria-hidden="true"><Icon name="check" size={14} strokeWidth={2.4} /></span>
            <span>{p}</span>{delta.includes(p) && <Icon name={chosen.includes(p) ? 'plus' : 'minus'} size={14} />}
          </button>)}
        </div>
        <div className="perm-actions">
          {nextRole && <span>{roleName(user.role, lang)} → {roleName(nextRole, lang)}</span>}
          <button disabled={!dirty || busy} onClick={reset}>{t('catalog.cancel')}</button>
          <button disabled={!dirty || busy} onClick={() => save()}>{t(busy ? 'catalog.write' : preview ? 'catalog.local' : 'catalog.save')}</button>
        </div>
      </>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </section>}
  </div>;
}
