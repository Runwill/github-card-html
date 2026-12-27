import { useLayoutEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useWheelStep } from '../lib/useWheelStep';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import type { MessageKey } from '../lib/i18n';
import { usePanel } from './ScrollKeeper';
import { UtilityBar } from './UtilityBar';

interface WorkItem {
  id: string;
  key: MessageKey;
  to?: string;
  legacyPanel?: string;
}

const WORK_ITEMS: WorkItem[] = [
  { id: 'term', key: 'nav.term', to: '/rules' },
  { id: 'skill', key: 'nav.skill', to: '/skills' },
  { id: 'card', key: 'nav.card', to: '/cards' },
  { id: 'character', key: 'nav.character', to: '/roster' },
  { id: 'draft', key: 'nav.draft', to: '/draft' },
  { id: 'tokens', key: 'nav.tokens', to: '/tokens' },
  { id: 'permissions', key: 'nav.permissions', to: '/permissions' },
  { id: 'game', key: 'nav.game', legacyPanel: 'panel_game' },
];

function activeWork(pathname: string): string {
  if (pathname.startsWith('/tokens/')) return 'tokens';
  return WORK_ITEMS.find(item => item.to === pathname.replace(/\/$/, ''))?.id ?? '';
}

export function SiteHeader({ onSearch, searchOpen }: { onSearch: () => void; searchOpen: boolean }) {
  const location = useLocation();
  const { t, theme } = usePreferences();
  const active = activeWork(location.pathname);
  const { mode, user } = useAuth();
  const navigate = useNavigate();
  const { destination } = usePanel();
  const navRef = useWheelStep<HTMLElement>(searchOpen || !active ? null : direction => {
    if (document.querySelector('[data-modal-open="true"]')) return;
    const current = WORK_ITEMS.findIndex(item => item.id === active);
    for (let i = 1; i < WORK_ITEMS.length; i++) {
      const item = WORK_ITEMS[(current + i * direction + WORK_ITEMS.length) % WORK_ITEMS.length];
      if (!item.to || (item.id === 'permissions' && mode !== 'preview' && user?.role !== 'admin')) continue;
      void navigate(destination(item.to), { state: { resumePanel: true } });
      break;
    }
  });

  useLayoutEffect(() => {
    const nav = navRef.current;
    const current = nav?.querySelector<HTMLElement>('.work-link.is-current');
    if (!nav || !current) return;
    const align = () => {
      nav.style.setProperty('--mark-x', current.offsetLeft + 'px');
      nav.style.setProperty('--mark-size', current.offsetWidth + 'px');
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(nav);
    for (const link of nav.children) observer.observe(link);
    const navRect = nav.getBoundingClientRect();
    const currentRect = current.getBoundingClientRect();
    if (currentRect.left < navRect.left) {
      nav.scrollBy({ left: currentRect.left - navRect.left - 8, behavior: 'auto' });
    } else if (currentRect.right > navRect.right) {
      nav.scrollBy({ left: currentRect.right - navRect.right + 8, behavior: 'auto' });
    }
    return () => observer.disconnect();
  }, [active, t]);

  return (
    <header className="site-header">
      <div className="site-header__inner frame">
        <nav ref={navRef} className="work-nav" aria-label={t('nav.index')}>
          {WORK_ITEMS.map((item) => {
            const current = item.id === active;
            const here = current && !location.pathname.startsWith('/tokens/');
            const className = `work-link${current ? ' is-current' : ''}${item.legacyPanel ? ' is-legacy' : ''}`;
            if (item.to) {
              return (
                <Link
                  key={item.id}
                  to={here ? location : destination(item.to)}
                  state={{ resumePanel: true }}
                  onClick={here ? e => { if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) e.preventDefault(); } : undefined}
                  className={className}
                  aria-current={current ? 'page' : undefined}
                  title={t(item.key)}
                >
                  <span className="work-link__label">{t(item.key)}</span>
                </Link>
              );
            }
            return (
              <a
                key={item.id}
                href={`/index.html?openPanel=${item.legacyPanel}&theme=${encodeURIComponent(theme)}`}
                className={className}
                title={`${t(item.key)} · ${t('nav.legacyTitle')}`}
                aria-label={`${t(item.key)} · ${t('nav.legacyTitle')}`}
              >
                <span className="work-link__label">{t(item.key)}</span>
              </a>
            );
          })}
        </nav>

        <UtilityBar key={location.pathname} onSearch={onSearch} searchOpen={searchOpen} />
      </div>
    </header>
  );
}
