import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  clearSession,
  enterPreviewMode,
  getStoredToken,
  isPreviewMode,
  leavePreviewMode,
  loginRequest,
  registerRequest,
} from '../lib/api';

export type AuthMode = 'signedIn' | 'preview' | 'signedOut';

export interface SessionUser {
  id: string;
  username: string;
  role: string;
  avatar: string;
}

interface AuthValue {
  mode: AuthMode;
  user: SessionUser | null;
  login: (credentials: { username: string; password: string }) => Promise<void>;
  register: (credentials: { username: string; password: string }) => Promise<string>;
  logout: () => void;
  enterPreview: () => void;
  invalidateSession: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

function storageValue(key: string): string {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function readStoredUser(): SessionUser | null {
  const username = storageValue('username');
  if (!username) return null;
  return {
    id: storageValue('id'),
    username,
    role: storageValue('role'),
    avatar: storageValue('avatar'),
  };
}

function initialAuth(): { mode: AuthMode; user: SessionUser | null } {
  if (getStoredToken()) {
    const user = readStoredUser();
    if (user) return { mode: 'signedIn', user };
    clearSession();
  }
  if (isPreviewMode()) return { mode: 'preview', user: null };
  return { mode: 'signedOut', user: null };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const initial = useMemo(initialAuth, []);
  const [mode, setMode] = useState<AuthMode>(initial.mode);
  const [user, setUser] = useState<SessionUser | null>(initial.user);

  const login = useCallback(async (credentials: { username: string; password: string }) => {
    await loginRequest(credentials);
    const nextUser = readStoredUser();
    leavePreviewMode();
    setUser(nextUser);
    setMode('signedIn');
  }, []);

  const register = useCallback(async (credentials: { username: string; password: string }) => {
    const response = await registerRequest(credentials);
    return response.message || '';
  }, []);

  const logout = useCallback(() => {
    clearSession();
    leavePreviewMode();
    setUser(null);
    setMode('signedOut');
  }, []);

  const enterPreview = useCallback(() => {
    clearSession();
    enterPreviewMode();
    setUser(null);
    setMode('preview');
  }, []);

  const invalidateSession = useCallback(() => {
    clearSession();
    setUser(null);
    setMode('signedOut');
  }, []);

  const value = useMemo<AuthValue>(
    () => ({ mode, user, login, register, logout, enterPreview, invalidateSession }),
    [mode, user, login, register, logout, enterPreview, invalidateSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
