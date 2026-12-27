import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useBlocker, useNavigate, type BlockerFunction } from 'react-router-dom';
import { usePreferences } from '../context/PreferencesContext';
import { useAuth } from '../context/AuthContext';
import '../styles/windows.css';

type Guard = {
  dirty: boolean;
  busy: boolean;
  blocks: BlockerFunction;
  discard?: () => void;
};
type Question = { title: string; action: string; accept: () => void; cancel?: string };
type Controls = {
  guard: RefObject<Guard | null>;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  ask: (question: Question) => void;
  signOut: () => void;
  discardChanges: (accept: () => void) => void;
};
const Windows = createContext<Controls | null>(null);
export const useWindows = () => useContext(Windows)!;

// There is only one editing route. Use the same guard for navigation and signing out.
export function useLeaveGuard(value: Guard) {
  const { guard, setBusy } = useWindows();
  useLayoutEffect(() => {
    setBusy(value.busy);
    return () => setBusy(false);
  }, [setBusy, value.busy]);
  useLayoutEffect(() => {
    guard.current = value;
    return () => { guard.current = null; };
  }, [guard, value]);
  const protect = value.dirty || value.busy;
  useLayoutEffect(() => {
    if (!protect) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [protect]);
}

export function WindowLayer({ kind, label, close, back, children }: {
  kind: 'menu' | 'decision'; label: string; close: () => void; back?: () => void;
  children: (dismiss: (after?: () => void) => void) => ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const root = document.documentElement;
    // A stable scrollbar gutter excludes the edge from ::backdrop. Reserve it inside the page instead.
    if (!document.querySelector('.window-layer[open]')) {
      root.style.setProperty('--window-gutter', Math.max(0, innerWidth - root.offsetWidth) + 'px');
    }
    el.showModal();
    return () => {
      el.close();
      if (!document.querySelector('.window-layer[open]')) root.style.removeProperty('--window-gutter');
    };
  }, []);
  function dismiss(after = close) {
    const el = ref.current!;
    if (el.dataset.closing) return;
    el.dataset.closing = 'true';
    const fade = el.getAnimations().map(a => a.finished);
    void Promise.allSettled(fade).then(() => { if (ref.current === el && el.open) after(); });
  }
  const previous = back ?? (() => dismiss());
  return <dialog ref={ref} className={'window-layer window-' + kind} data-modal-open="true"
    role={kind === 'decision' ? 'alertdialog' : 'dialog'} aria-label={label}
    onClose={e => { if (!e.currentTarget.open) close(); }}
    onCancel={e => { e.preventDefault(); if (!e.currentTarget.dataset.closing) previous(); }}
    onKeyDown={e => {
      e.stopPropagation();
      if (e.currentTarget.dataset.closing) e.preventDefault();
      else if (e.key === 'Escape' && !e.nativeEvent.isComposing && !e.defaultPrevented) {
        e.preventDefault();
        if (!e.repeat) previous();
      }
    }}
    onClick={e => { if (e.target === e.currentTarget && !e.currentTarget.dataset.closing) previous(); }}>
    {children(dismiss)}
  </dialog>;
}

export function WorkspaceWindows({ children }: { children: ReactNode }) {
  const guard = useRef<Guard | null>(null);
  const [busy, setBusy] = useState(false);
  const [question, ask] = useState<Question | null>(null);
  const { t } = usePreferences();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const blocker = useBlocker(route => {
    if (question && route.historyAction === 'POP') return true;
    const edit = guard.current;
    return !!edit && (edit.dirty || edit.busy) && edit.blocks(route);
  });
  const blocked = blocker.state === 'blocked';
  useLayoutEffect(() => {
    if (blocked && (guard.current?.busy || question)) blocker.reset();
  }, [blocked, blocker, question]);
  const discard = { title: t('catalog.dirty'), action: t('window.discard'), cancel: t('window.keep') };
  const current = question ?? (blocked && !guard.current?.busy ? {
    ...discard, accept: () => { guard.current?.discard?.(); blocker.proceed(); },
  } : null);

  function signOut() {
    if (guard.current?.busy) return;
    const exit = () => {
      guard.current = null;
      logout();
      void navigate('/login', { replace: true, flushSync: true });
    };
    if (guard.current?.dirty) ask({ title: t('window.exitDirty'), action: t('window.exit'), accept: exit });
    else exit();
  }
  function cancel() {
    if (question) ask(null);
    else blocker.reset?.();
  }
  const discardChanges = (accept: () => void) => ask({ ...discard, accept });
  return <Windows.Provider value={{ guard, busy, setBusy, ask, signOut, discardChanges }}>
    {children}
    {current && <WindowLayer kind="decision" label={current.title} close={cancel}>{dismiss =>
      <div className="decision-body">
        <h2>{current.title}</h2>
        <div>
          <button type="button" onClick={() => dismiss()}>{current.cancel ?? t('catalog.cancel')}</button>
          <button type="button" onClick={() => dismiss(() => { ask(null); current.accept(); })}>{current.action}</button>
        </div>
      </div>
    }</WindowLayer>}
  </Windows.Provider>;
}
