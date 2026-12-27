import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useWheelStep } from '../lib/useWheelStep';
import { Relief } from '../components/Relief';
import { Icon } from '../components/Icon';
import { UtilityBar } from '../components/UtilityBar';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { ApiError, getBackendMode, toggleBackendMode } from '../lib/api';

type AccessTab = 'login' | 'register';

interface AccessLocationState {
  from?: string | { pathname?: string; search?: string };
}

function returnTarget(state: unknown): string {
  const from = (state as AccessLocationState | null)?.from;
  if (typeof from === 'string' && from.startsWith('/') && !from.startsWith('//')) return from;
  if (from && typeof from === 'object' && typeof from.pathname === 'string'
    && from.pathname.startsWith('/') && !from.pathname.startsWith('//')) {
    return `${from.pathname}${typeof from.search === 'string' ? from.search : ''}`;
  }
  return '/roster';
}

export function AccessPage() {
  const { mode, login, register, enterPreview } = useAuth();
  const { t } = usePreferences();
  const location = useLocation();
  const navigate = useNavigate();
  const [tab, setTab] = useState<AccessTab>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [backend, setBackend] = useState<'local' | 'public'>(() => getBackendMode());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success' | 'info'; text: string } | null>(null);
  const usernameRef = useRef<HTMLInputElement>(null);
  const target = useMemo(() => returnTarget(location.state), [location.state]);

  useEffect(() => {
    document.title = t(tab === 'login' ? 'login.title' : 'login.tab.register');
  }, [tab, t]);

  useEffect(() => {
    if (mode !== 'signedOut') navigate(target, { replace: true });
  }, [mode, navigate, target]);

  useEffect(() => {
    if (window.matchMedia?.('(pointer: fine)').matches) usernameRef.current?.focus();
  }, [tab]);

  const tabWheel = useWheelStep(busy || password || confirm ? null :
    () => switchTab(tab === 'login' ? 'register' : 'login'));

  if (mode !== 'signedOut') return (
    <div className="access-page"><Relief /><div className="access-top" /></div>
  );

  const switchTab = (next: AccessTab) => {
    if (next === tab) return;
    setTab(next);
    setMessage(null);
    setPassword('');
    setConfirm('');
  };

  const toggleEnvironment = () => {
    setMessage(null);
    setBackend(toggleBackendMode());
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const name = username.trim();
    if (!name || !password) {
      setMessage({ tone: 'error', text: t('login.needFields') });
      return;
    }
    if (tab === 'register' && password !== confirm) {
      setMessage({ tone: 'error', text: t('login.passwordMismatch') });
      return;
    }
    setBusy(true);
    setMessage({ tone: 'info', text: t(tab === 'login' ? 'login.submitting' : 'login.registering') });
    try {
      if (tab === 'login') {
        await login({ username: name, password });
      } else {
        const notice = await register({ username: name, password });
        setMessage({ tone: 'success', text: notice || t('login.registerSuccess') });
        setTab('login');
        setPassword('');
        setConfirm('');
      }
    } catch (error) {
      if (error instanceof ApiError) {
        setMessage({ tone: 'error', text: error.message || t('login.failed') });
      } else {
        setMessage({ tone: 'error', text: t('login.network') });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="access-page">
      <Relief register={tab === 'register'} />
      <header className="access-top frame">
        <UtilityBar showAccount={false} />
      </header>
      <main className="access-console">
        <div className="access-console__body">
          <div ref={tabWheel} key={tab} className="access-tabs" role="tablist" aria-label={t('login.title')}>
            <button
              type="button"
              role="tab"
              id="access-tab-login"
              aria-controls="access-panel"
              aria-selected={tab === 'login'}
              className={`access-tab${tab === 'login' ? ' is-current' : ''}`}
              disabled={busy}
              onClick={() => switchTab('login')}
            >
              <span className={tab === 'login' ? 'access-console__title' : undefined}>{t('login.tab.login')}</span>
            </button>
            <button
              type="button"
              role="tab"
              id="access-tab-register"
              aria-controls="access-panel"
              aria-selected={tab === 'register'}
              className={`access-tab${tab === 'register' ? ' is-current' : ''}`}
              disabled={busy}
              onClick={() => switchTab('register')}
            >
              <span className={tab === 'register' ? 'access-console__title' : undefined}>{t('login.tab.register')}</span>
            </button>
          </div>

          <form
            className="access-form"
            id="access-panel"
            role="tabpanel"
            aria-labelledby={`access-tab-${tab}`}
            onSubmit={submit}
            noValidate
          >
            <label className="access-field" htmlFor="access-username">
              <span>{t('login.username')}</span>
              <input
                ref={usernameRef}
                id="access-username"
                name="username"
                type="text"
                autoComplete="username"
                value={username}
                disabled={busy}
                onChange={(event) => { setUsername(event.target.value); setMessage(null); }}
              />
            </label>
            <label className="access-field" htmlFor="access-password">
              <span>{t('login.password')}</span>
              <input
                id="access-password"
                name="password"
                type="password"
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                value={password}
                disabled={busy}
                onChange={(event) => { setPassword(event.target.value); setMessage(null); }}
              />
            </label>
            <div className="confirm-slot" aria-hidden={tab !== 'register'}>
              <div>
              <label className="access-field" htmlFor="access-confirm">
                <span>{t('login.confirm')}</span>
                <input
                  id="access-confirm"
                  name="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  disabled={busy || tab !== 'register'}
                  onChange={(event) => { setConfirm(event.target.value); setMessage(null); }}
                />
              </label>
              </div>
            </div>

            <div className="access-form__meta">
              <button type="button" className="env-switch" onClick={toggleEnvironment} disabled={busy}>
                <span className="env-switch__led" aria-hidden="true" />
                <span>{t('login.environment')}</span>
                <span className="env-switch__value">{backend === 'public' ? t('login.public') : t('login.local')}</span>
              </button>
            </div>

            <button type="submit" className="access-submit" disabled={busy}>
              <span>{busy ? t(tab === 'login' ? 'login.submitting' : 'login.registering') : t(tab === 'login' ? 'login.submit' : 'login.registerSubmit')}</span>
              <span className="access-submit__mark" aria-hidden="true">
                <Icon name="arrowRight" size={18} />
              </span>
            </button>
          </form>

          <p
            className={`access-message${message ? ` is-${message.tone}` : ''}`}
            role={message?.tone === 'error' ? 'alert' : 'status'}
            aria-live="polite"
          >
            {message?.text ?? ''}
          </p>

          <div className="access-preview">
            <button type="button" className="access-preview__btn" onClick={enterPreview} disabled={busy}>
              <span>{t('login.preview')}</span>
              <Icon name="arrowUpRight" size={16} />
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
