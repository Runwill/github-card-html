import { useEffect, useRef, useState } from 'react';
import { usePanelState } from './ScrollKeeper';
import { usePreferences } from '../context/PreferencesContext';
import { useWheelChoice, useWheelStep } from '../lib/useWheelStep';
import { adminRequest, categories, initialFilter, logQuery, logText, outcomes, type EventLog } from '../lib/permissions';
import { Icon } from './Icon';
import { useWindows } from './WorkspaceWindows';

function eventTime(value: string, lang: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) return { absolute: '', relative: '' };
  const seconds = (date.valueOf() - Date.now()) / 1000;
  const absolute = date.toLocaleString(lang);
  const format = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const relative = Math.abs(seconds) < 3600 ? format.format(Math.round(seconds / 60), 'minute')
    : Math.abs(seconds) < 86400 ? format.format(Math.round(seconds / 3600), 'hour')
    : format.format(Math.round(seconds / 86400), 'day');
  return { absolute, relative };
}

export function PermissionLogs({ preview, history, setHistory, busy, setBusy, onError }: {
  preview: boolean; history: EventLog[]; setHistory: (rows: EventLog[]) => void;
  busy: boolean; setBusy: (busy: boolean) => void; onError: (reason: unknown) => void;
}) {
  const { lang, t } = usePreferences();
  const { ask } = useWindows();
  const zh = lang === 'zh';
  const [filter, setFilter] = usePanelState('logFilter', initialFilter);
  const [input, setInput] = usePanelState('logInput', '');
  const [rows, setRows] = useState<EventLog[]>([]);
  const [loading, setLoading] = useState(!preview);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [absolute, setAbsolute] = usePanelState('absolute', false);
  const observed = useRef(new Set<string>());
  const params = logQuery(filter, Array.from(observed.current));
  const fmt = filter.category && params.get('types')?.split(',').map(type => logText(type, lang).message).find(Boolean);
  const query = params.toString();
  const [refresh, setRefresh] = useState(0);
  const types = params.get('types')?.split(',');
  const entries = !preview ? rows : history.filter(row =>
    !!row.deleted === filter.trash && (!types || types.includes(row.type))
    && (!filter.since || row.createdAt.slice(0, 10) >= filter.since)
    && (!filter.until || row.createdAt.slice(0, 10) <= filter.until)
    && [row.actorName, row.userId, ...Object.values(logText(row.type, lang, row))].join(' ').toLowerCase().includes(filter.q.toLowerCase()));
  useEffect(() => {
    if (preview) return;
    let current = true;
    setLoading(true); setRows([]); setError('');
    adminRequest<{ list: EventLog[] }>('/user/logs?' + query).then(data => {
      if (!current) return;
      data.list.forEach(entry => observed.current.add(entry.type));
      setRows(data.list);
    }).catch(reason => {
      if (current) { onError(reason); setError(zh ? '日志读取失败' : 'Unable to load logs'); }
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [preview, query, refresh]);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(''), 1500);
    return () => clearTimeout(id);
  }, [copied]);

  function apply(change: Partial<typeof initialFilter>) {
    setFilter({ ...filter, q: input.trim(), ...change });
    setError('');
  }
  function move(row: EventLog) {
    if (busy) return;
    if (row.deleted) void transfer(row);
    else ask({ title: t('window.trash'), action: t('window.move'), accept: () => void transfer(row) });
  }
  async function transfer(row: EventLog) {
    setBusy(true); setError('');
    try {
      if (preview) setHistory(history.map(item => item === row ? { ...item, deleted: !item.deleted } : item));
      else {
        const path = '/user/logs/' + encodeURIComponent(row._id);
        if (row.deleted) await adminRequest(path + '/restore', { method: 'PATCH', body: {} });
        else await adminRequest(path, { method: 'DELETE' });
        setRows(current => current.filter(item => item._id !== row._id));
      }
    } catch (reason) {
      onError(reason); setError(t('catalog.failed'));
    } finally { setBusy(false); }
  }

  const kinds = ['', ...categories];
  const categoryWheel = useWheelChoice(kinds, filter.category, category => apply({ category }), busy);
  const scopeWheel = useWheelStep(busy ? null : () => apply({ trash: !filter.trash }));
  const labels = zh ? ['注册', '用户名', '简介', '头像', '权限', '密码', '角色', '其他']
    : ['Registration', 'Username', 'Intro', 'Avatar', 'Permissions', 'Password', 'Role', 'Other'];
  const results = zh ? ['已提交', '已通过', '已拒绝', '已撤回'] : ['Submitted', 'Approved', 'Rejected', 'Cancelled'];
  return <div className="perm-layout perm-logs">
    <form className="perm-filters" onSubmit={e => { e.preventDefault(); apply({}); setRefresh(n => n + 1); }}>
      <div className="perm-search">
        <input type="search" value={input} onChange={e => setInput(e.target.value)}
          aria-label={t('common.search')} placeholder={zh ? '申请人、审核人或内容' : 'People or content'} />
        <button className="tool-btn" aria-label={t('common.search')} title={t('common.search')}><Icon name="search" /></button>
      </div>
      <div ref={scopeWheel} className="perm-scope">
        <button type="button" aria-pressed={!filter.trash} onClick={() => apply({ trash: false })}>{zh ? '当前' : 'Current'}</button>
        <button type="button" aria-pressed={filter.trash} onClick={() => apply({ trash: true })}>{zh ? '回收站' : 'Trash'}</button>
        <button type="button" className="tool-btn" onClick={() => { setInput(''); apply(initialFilter); setRefresh(n => n + 1); }}
          title={t('catalog.reset')} aria-label={t('catalog.reset')}><Icon name="rotateCcw" size={16} /></button>
      </div>
      <div ref={categoryWheel} className="perm-kinds">
        {kinds.map((category, i) => <button key={category} type="button" aria-pressed={filter.category === category}
          onClick={() => apply({ category })}>{i ? labels[i - 1] : (zh ? '全部类型' : 'All types')}</button>)}
      </div>
      <label>{zh ? '结果' : 'Result'}<select value={filter.outcome} onChange={e => apply({ outcome: e.target.value })}>
        <option value="">{zh ? '全部结果' : 'All results'}</option>
        {outcomes.map((o, i) => <option key={o} value={o}>{results[i]}</option>)}
      </select></label>
      <label>{zh ? '起始' : 'From'}<input type="date" value={filter.since} max={filter.until}
        onChange={e => apply({ since: e.target.value })} /></label>
      <label>{zh ? '结束' : 'To'}<input type="date" value={filter.until} min={filter.since}
        onChange={e => apply({ until: e.target.value })} /></label>
    </form>
    <section className="perm-stream">
      <div className="perm-grants">
        <h3>{zh ? '变更记录' : 'Account history'}</h3><small>{!loading && entries.length}</small>
        <button aria-pressed={absolute} onClick={() => setAbsolute(!absolute)}>
          {absolute ? (zh ? '具体时间' : 'Date and time') : (zh ? '相对时间' : 'Relative time')}
        </button>
      </div>
      {fmt && <p className="perm-format">{fmt.split(/(\{\w+\})/).map((part, i) =>
        part.startsWith('{') ? <em key={i}>{part}</em> : part)}</p>}
      {error && <p role="alert">{error} <button onClick={() => { setError(''); setRefresh(n => n + 1); }}>{t('catalog.refresh')}</button></p>}
      {loading ? <p role="status">{t('common.loading')}</p> : !entries.length && !error && <p>{t('catalog.none')}</p>}
      <ol>{entries.map(row => {
        const time = eventTime(row.createdAt, lang);
        const { title, message } = logText(row.type, lang, row);
        const copy = zh ? '复制' : 'Copy';
        const action = row.deleted ? (zh ? '恢复' : 'Restore') : (zh ? '删除' : 'Delete');
        return <li key={row._id}>
          <time title={time.absolute}>{absolute ? time.absolute : time.relative}</time>
          <div><strong>{title}</strong> <span>{row.actorName}</span><p>{message}</p></div>
          <button className="tool-btn" title={copy} aria-label={copy} onClick={async () => {
            try {
              await navigator.clipboard.writeText([time.absolute, title, row.actorName, message].join(' '));
              setCopied(row._id);
            } catch { setError(t('skills.copyError')); }
          }}><Icon name={copied === row._id ? 'check' : 'copy'} size={16} /></button>
          <button className="tool-btn" title={action} aria-label={action} disabled={busy || !row._id}
            onClick={() => move(row)}><Icon name={row.deleted ? 'undo' : 'x'} size={18} /></button>
        </li>;
      })}</ol>
    </section>
  </div>;
}
