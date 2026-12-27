import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { THEMES, usePreferences } from '../context/PreferencesContext';
import type { MessageKey } from '../lib/i18n';
import type { Theme } from '../lib/types';
import { Icon } from './Icon';

function ThemeMenu() {
  const { theme, setTheme, t } = usePreferences();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const choose = (next: Theme) => {
    setTheme(next);
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div
      className="theme-menu"
      ref={rootRef}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={event => {
        if (!open || !['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('.menu-option'));
        const current = options.indexOf(event.target as HTMLButtonElement);
        const step = event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 1;
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
          : current < 0 ? (step > 0 ? 0 : options.length - 1) : (current + step + options.length) % options.length;
        options[next]?.focus({ preventScroll: true });
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className="tool-btn theme-trigger"
        title={t('theme.label')} aria-label={t('theme.label')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className={`theme-swatch theme-swatch--${theme}`} aria-hidden="true" />
        <span className="tool-label">{t(`theme.${theme}` as MessageKey)}</span>
        <Icon name="chevronDown" size={13} />
      </button>
      <div inert={!open} className="menu-sheet" role="menu" aria-label={t('theme.label')}>
          {THEMES.map((item) => {
            const active = item === theme;
            return (
              <button
                key={item}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                className={`menu-option${active ? ' is-current' : ''}`}
                onClick={() => choose(item)}
              >
                <span className={`theme-swatch theme-swatch--${item}`} aria-hidden="true" />
                <span>{t(`theme.${item}` as MessageKey)}</span>
                {active ? <span className="menu-current-mark" aria-hidden="true" /> : null}
              </button>
            );
          })}
      </div>
    </div>
  );
}

export function UtilityBar({
  onSearch,
  searchOpen = false,
  showAccount = true,
  tone = 'canvas',
}: {
  onSearch?: () => void;
  searchOpen?: boolean;
  showAccount?: boolean;
  tone?: 'canvas' | 'panel';
}) {
  const { mode, user, logout } = useAuth();
  const { lang, toggleLang, t } = usePreferences();
  const navigate = useNavigate();

  const signOut = () => {
    logout();
    navigate('/login', { replace: true, flushSync: true });
  };

  return (
    <div className="utility-bar" data-tone={tone}>
      {onSearch ? (
        <button
          type="button"
          className="tool-btn tool-btn--search"
          title={t('search.open')} aria-label={t('search.open')}
          aria-haspopup="dialog"
          aria-expanded={searchOpen}
          onClick={onSearch}
        >
          <Icon name="search" size={17} />
          <span className="tool-label">{t('search.open')}</span>
        </button>
      ) : null}
      <ThemeMenu />
      <button
        type="button"
        className="tool-btn lang-btn"
        aria-label={t('lang.switch')}
        title={t('lang.switch')}
        onClick={toggleLang}
      >
        <span>{lang === 'en' ? '中' : 'EN'}</span>
      </button>
      {showAccount && mode === 'signedIn' && user ? (
        <div className="account-block">
          <span className="account-name" title={user.username}>{user.username}</span>
          <button
            type="button"
            className="tool-btn tool-btn--icon"
            onClick={signOut}
            aria-label={t('account.logout')}
            title={t('account.logout')}
          >
            <Icon name="logOut" size={16} />
          </button>
        </div>
      ) : showAccount && mode === 'preview' ? (
        <div className="account-block">
          <span className="sample-tag">{t('account.sampleTag')}</span>
          <button
            type="button"
            className="tool-btn tool-btn--icon"
            onClick={signOut}
            aria-label={t('account.logout')}
            title={t('account.logout')}
          >
            <Icon name="logOut" size={16} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
