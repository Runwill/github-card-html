import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { THEMES, usePreferences } from '../context/PreferencesContext';
import { roleName } from '../lib/permissions';
import { engrave } from './ChapterDial';
import { Icon } from './Icon';
import { ReleaseIndex, type Release, type ReadingPosition } from './ReleaseIndex';
import { useWindows, WindowLayer } from './WorkspaceWindows';

type Page = 'menu' | 'settings' | 'news';
const returnKey = 'card_token_detail_close_on_return';
const bindingsKey = 'user_key_bindings';
export function themeKey(): string {
  try {
    const key = JSON.parse(localStorage.getItem(bindingsKey) || '{}')?.toggle_theme?.key;
    return typeof key === 'string' && key ? key : 'T';
  }
  catch { return 'T'; }
}

function Settings() {
  const { t } = usePreferences();
  const [key, setKey] = useState(themeKey);
  const [close, setClose] = useState(() => {
    try { return localStorage.getItem(returnKey) === 'true'; } catch { return false; }
  });
  const [error, setError] = useState(false);
  function bind(next: string) {
    try {
      const settings = JSON.parse(localStorage.getItem(bindingsKey) || '{}') || {};
      if (next === 'T') delete settings.toggle_theme;
      else settings.toggle_theme = { key: next };
      localStorage.setItem(bindingsKey, JSON.stringify(settings));
      window.dispatchEvent(new Event('keybindings-changed'));
      setKey(next);
      setError(false);
    } catch { setError(true); }
  }
  return <div className="menu-settings">
    <label>{t('window.shortcut')}
      <select value={key} onChange={e => bind(e.target.value)}>
        {[...new Set([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', key])].map(letter => <option key={letter}>{letter}</option>)}
      </select>
    </label>
    <label>{t('window.closeDetail')}
      <input type="checkbox" checked={close} onChange={e => {
        try {
          localStorage.setItem(returnKey, String(e.target.checked));
          setClose(e.target.checked);
          setError(false);
        } catch { setError(true); }
      }} />
    </label>
    <button disabled={key === 'T' && !close} onClick={() => {
      try { localStorage.removeItem(returnKey); setClose(false); bind('T'); }
      catch { setError(true); }
    }}>{t('window.reset')}</button>
    {error && <p role="alert">{t('catalog.failed')}</p>}
  </div>;
}

function MenuJade() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { theme } = usePreferences();
  useLayoutEffect(() => {
    const el = canvas.current!;
    const observer = new ResizeObserver(() => engrave(el, el.clientWidth / 2));
    observer.observe(el);
    return () => observer.disconnect();
  }, [theme]);
  return <div className="menu-jade" aria-hidden="true"><canvas ref={canvas} /></div>;
}

function Menu({ close, reading }: { close: () => void; reading: ReadingPosition }) {
  const { t, theme, setTheme, lang, toggleLang } = usePreferences();
  const { user } = useAuth();
  const { signOut, busy } = useWindows();
  const [page, setPage] = useState<Page>('menu');
  const [news, setNews] = useState<Release[] | null>();
  useEffect(() => {
    if (news !== undefined) return;
    const controller = new AbortController();
    fetch('/base/announcements.json', { signal: controller.signal, cache: 'no-cache' })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        const items = data?.announcements;
        if (!controller.signal.aborted) setNews(Array.isArray(items) && items.every(item =>
          typeof item?.date === 'string' && typeof item.title === 'string' && Array.isArray(item.changes)
        ) ? items : null);
      })
      .catch(() => { if (!controller.signal.aborted) setNews(null); });
    return () => controller.abort();
  }, [news]);
  const body = useRef<HTMLDivElement>(null);
  const origin = useRef<Page | null>(null);
  const back = () => setPage('menu');
  useLayoutEffect(() => {
    if (page === 'menu') body.current?.querySelector<HTMLButtonElement>('[data-open="' + origin.current + '"]')?.focus({ preventScroll: true });
    else body.current?.focus({ preventScroll: true });
  }, [page]);
  return <WindowLayer kind="menu" label={t(`window.${page}`)} close={close} back={page === 'menu' ? undefined : back}>{dismiss =>
    <section className="menu-paper" data-page={page}>
      <div className="menu-top">
        {page !== 'menu' && <button className="tool-btn" onClick={back} aria-label={t('window.back')}>
          <Icon name="arrowLeft" />{t('window.menu')}</button>}
        <button className="tool-btn" onClick={() => dismiss()} aria-label={t('common.close')} title={t('common.close')}><Icon name="x" size={22} /></button>
      </div>
      <div key={page} ref={body} className="menu-content" tabIndex={-1}>
        {page === 'menu' ? <>
          <h2 className={user && user.username.length > 12 ? 'menu-long-name' : undefined}>{user?.username ?? t('account.preview')}</h2>
          {user && <p className="menu-profile">{roleName(user.role, lang)} {user.id}</p>}
          <div className="menu-paths">
            {(['settings', 'news'] as const).map(dest =>
              <button key={dest} onClick={() => { origin.current = dest; setPage(dest); }}
                data-open={dest}>{t(`window.${dest}`)}
                {dest === 'news' && <small>{news?.[0]?.date}</small>}<Icon name="arrowRight" /></button>)}
          </div>
          <div className="menu-preferences">
            <div>{t('theme.label')}
              <div role="radiogroup" aria-label={t('theme.label')} onKeyDown={e => {
                if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return;
                e.preventDefault();
                const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
                const i = (THEMES.indexOf(theme) + step + THEMES.length) % THEMES.length;
                setTheme(THEMES[i]);
                e.currentTarget.querySelectorAll('button')[i].focus();
              }}>
                {THEMES.map(item => <button key={item} role="radio" aria-checked={item === theme}
                  tabIndex={item === theme ? 0 : -1} onClick={() => setTheme(item)}>
                  <span className={'theme-swatch theme-swatch--' + item} />{t(`theme.${item}`)}</button>)}
              </div>
            </div>
            <button aria-label={t('lang.switch')} onClick={toggleLang}>{t('window.language')}
              <span>{lang === 'zh' ? '中文' : 'English'}<span>{t('lang.button')}</span></span></button>
          </div>
        </> : page === 'news' && news ? <ReleaseIndex releases={news} reading={reading} /> : <>
          <h2>{t(`window.${page}`)}</h2>
          {page === 'settings' ? <Settings />
            : news === undefined ? <p role="status">{t('common.loading')}</p>
            : <p role="alert">{t('window.newsError')} <button onClick={() => setNews(undefined)}>{t('common.retry')}</button></p>}
        </>}
      </div>
      {page === 'menu' && <button className="menu-exit" disabled={busy} onClick={signOut}>
        <Icon name="logOut" size={16} />{t('account.logout')}</button>}
      <MenuJade />
    </section>
  }</WindowLayer>;
}

export function AccountMenu() {
  const { t } = usePreferences();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const reading = useRef({ query: '', top: 0 });
  return <>
    <button className="tool-btn account-block" aria-haspopup="dialog" aria-expanded={open}
      aria-label={t('window.menu') + ' · ' + (user?.username ?? t('account.sampleTag'))} onClick={() => setOpen(true)}>
      <span className={user ? 'account-name' : 'sample-tag'}>{user?.username ?? t('account.sampleTag')}</span>
      <Icon name="menu" size={18} />
    </button>
    {open && <Menu reading={reading} close={() => setOpen(false)} />}
  </>;
}
