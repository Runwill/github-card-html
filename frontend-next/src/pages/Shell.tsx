import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigationType } from 'react-router-dom';

import { SiteHeader } from '../components/SiteHeader';
import { SearchOverlay } from '../components/SearchOverlay';
import { useData } from '../context/DataContext';
import { usePreferences } from '../context/PreferencesContext';

export function Shell() {
  const location = useLocation();
  const { cycleTheme, t } = usePreferences();
  const { actionError, clearActionError } = useData();
  const [searchOpen, setSearchOpen] = useState(false);
  const navigationType = useNavigationType();
  const main = useRef<HTMLElement>(null);
  const previous = useRef<number | null>(null);

  useLayoutEffect(() => {
    const links = Array.from(document.querySelectorAll('.work-nav .work-link'));
    const current = links.findIndex(link => link.hasAttribute('aria-current'));
    const from = previous.current;
    previous.current = current;
    if (from === null || from === current || navigationType !== 'PUSH' ||
        matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const title = main.current?.querySelector('.page-title');
    if (!title) return;
    // Keep the heading in the page's paint layer while neighboring sheets unfold.
    const entry = title.animate([
      { color: 'color-mix(in srgb, var(--ink) 35%, transparent)', left: `${Math.sign(current - from) * .3}em` },
      { color: 'var(--ink)', left: '0em' },
    ], { duration: 200, easing: getComputedStyle(title).getPropertyValue('--settle').trim() });
    return () => entry.cancel();
  }, [location.pathname, navigationType]);

  useEffect(() => {
    setSearchOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]') || target?.isContentEditable) return;
      if (searchOpen || document.querySelector('[data-modal-open="true"]')) return;
      let themeBinding = 't';
      try {
        const saved = JSON.parse(localStorage.getItem('user_key_bindings') || '{}') as Record<string, { key?: string } | null>;
        if (saved.toggle_theme?.key) themeBinding = saved.toggle_theme.key;
      } catch {
        /* keep the formal default */
      }
      if (event.key.toLowerCase() === themeBinding.toLowerCase()) {
        event.preventDefault();
        cycleTheme();
        return;
      }
      if (event.key === '/') {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cycleTheme, searchOpen]);

  useEffect(() => {
    if (!actionError) return;
    const timer = window.setTimeout(clearActionError, 4200);
    return () => window.clearTimeout(timer);
  }, [actionError, clearActionError]);

  return (
    <div className="site-shell">
      <a className="jump-link" href="#main">{t('nav.skip')}</a>
      <SiteHeader onSearch={() => setSearchOpen(true)} searchOpen={searchOpen} />
      <main id="main" className="site-main" ref={main}>
        <Outlet />
      </main>

      {actionError ? (
        <div className="toast" role="status">
          <span>{actionError}</span>
          <button type="button" onClick={clearActionError} aria-label={t('common.close')}>
            ×
          </button>
        </div>
      ) : null}
      <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
