import { useLayoutEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { usePreferences } from '../context/PreferencesContext';
import type { MessageKey } from '../lib/i18n';
import { UtilityBar } from './UtilityBar';

interface WorkItem {
  id: string;
  key: MessageKey;
  to?: string;
  legacyPanel?: string;
}

const WORK_ITEMS: WorkItem[] = [
  { id: 'term', key: 'nav.term', to: '/rules' },
  { id: 'skill', key: 'nav.skill', legacyPanel: 'panel_skill' },
  { id: 'card', key: 'nav.card', legacyPanel: 'panel_card' },
  { id: 'character', key: 'nav.character', to: '/roster' },
  { id: 'draft', key: 'nav.draft', legacyPanel: 'panel_draft' },
  { id: 'tokens', key: 'nav.tokens', to: '/tokens' },
  { id: 'permissions', key: 'nav.permissions', legacyPanel: 'panel_permissions' },
  { id: 'game', key: 'nav.game', legacyPanel: 'panel_game' },
];

function activeWork(pathname: string): string {
  if (pathname.startsWith('/tokens')) return 'tokens';
  if (pathname.startsWith('/rules')) return 'term';
  if (pathname.startsWith('/roster')) return 'character';
  return '';
}

export function SiteHeader({ onSearch, searchOpen }: { onSearch: () => void; searchOpen: boolean }) {
  const location = useLocation();
  const { t, theme } = usePreferences();
  const active = activeWork(location.pathname);
  const navRef = useRef<HTMLElement>(null);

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
            const className = `work-link${current ? ' is-current' : ''}${item.legacyPanel ? ' is-legacy' : ''}`;
            if (item.to) {
              return (
                <Link
                  key={item.id}
                  to={item.to}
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

        <UtilityBar onSearch={onSearch} searchOpen={searchOpen} />
      </div>
    </header>
  );
}
