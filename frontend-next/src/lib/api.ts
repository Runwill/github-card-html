import type { RawCard, RawCharacter, RawProgramPanel, RawSkill, RawTerm } from './types';

export const BACKEND_BASES = Object.freeze({
  public: 'http://120.55.7.7:3000',
  local: 'http://localhost:3000',
});

export const SESSION_KEYS = ['token', 'id', 'username', 'role', 'avatar', 'intro', 'permissions', 'createdAt'];
export const PREVIEW_KEY = 'atlas.preview';

function readStorage(key: string): string {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage can be unavailable in private browsing */
  }
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

export function adoptQueryApiBase(): boolean {
  try {
    const value = new URL(window.location.href).searchParams.get('apiBase') || '';
    if (!isHttpUrl(value)) return false;
    writeStorage('apiBase', value);
    return true;
  } catch {
    return false;
  }
}

function envDefaultBase(): string {
  try {
    const location = window.location;
    const host = (location.hostname || '').toLowerCase();
    if (location.protocol === 'file:' || !host) return BACKEND_BASES.local;
    if (host === 'localhost' || host === '127.0.0.1') return BACKEND_BASES.local;
    if (host === '120.55.7.7') return BACKEND_BASES.public;
    return location.origin.replace(/\/$/, '');
  } catch {
    return BACKEND_BASES.local;
  }
}

export function getApiBase(): string {
  const saved = readStorage('apiBase');
  return (isHttpUrl(saved) ? saved : envDefaultBase()).replace(/\/$/, '');
}

export function setApiBase(url: string): void {
  if (!isHttpUrl(url)) return;
  writeStorage('apiBase', url.replace(/\/$/, ''));
}

export function getBackendMode(): 'public' | 'local' {
  return getApiBase().includes('120.55.7.7') ? 'public' : 'local';
}

export function setBackendMode(mode: 'public' | 'local'): void {
  setApiBase(BACKEND_BASES[mode]);
}

export function toggleBackendMode(): 'public' | 'local' {
  const next = getBackendMode() === 'public' ? 'local' : 'public';
  setBackendMode(next);
  return next;
}

export function clearSession(): void {
  try {
    SESSION_KEYS.forEach((key) => localStorage.removeItem(key));
  } catch {
    /* noop */
  }
}

export function isTokenExpired(token: string): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return true;
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (!payload || typeof payload.exp !== 'number') return false;
    return Date.now() / 1000 >= payload.exp;
  } catch {
    return true;
  }
}

export function getStoredToken(): string {
  const token = readStorage('token');
  if (!token) return '';
  if (isTokenExpired(token)) {
    clearSession();
    return '';
  }
  return token;
}

export function enterPreviewMode(): void {
  try {
    sessionStorage.setItem(PREVIEW_KEY, '1');
  } catch {
    /* noop */
  }
}

export function leavePreviewMode(): void {
  try {
    sessionStorage.removeItem(PREVIEW_KEY);
  } catch {
    /* noop */
  }
}

export function isPreviewMode(): boolean {
  try {
    return sessionStorage.getItem(PREVIEW_KEY) === '1';
  } catch {
    return false;
  }
}

export interface ApiErrorShape {
  status: number;
  data: unknown;
  message: string;
}

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(message: string, status: number, data: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export interface RequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  auth?: boolean | 'always';
  timeoutMs?: number;
  signal?: AbortSignal;
}

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${getApiBase()}/api${normalized}`;
}

export async function requestJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.auth) {
    const token = readStorage('token');
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let body: BodyInit | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = headers['Content-Type'] || 'application/json';
    body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
  }

  const controller = options.signal ? null : new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  if (controller && options.timeoutMs && options.timeoutMs > 0) {
    timeoutId = setTimeout(() => controller.abort(), options.timeoutMs);
  }

  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      method: options.method || 'GET',
      headers,
      body,
      signal: options.signal || controller?.signal,
      cache: 'no-store',
    });
  } catch (error) {
    if (timeoutId) clearTimeout(timeoutId);
    const aborted = error instanceof DOMException && error.name === 'AbortError';
    throw new ApiError(aborted ? '请求超时' : '网络连接失败', 0, null);
  }
  if (timeoutId) clearTimeout(timeoutId);

  let data: any = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message = (data && typeof data.message === 'string' && data.message) || `HTTP ${response.status}`;
    throw new ApiError(message, response.status, data);
  }
  return data as T;
}

export interface RawCompressionEntry {
  name: string;
  pre: string;
  suf: string;
}

export interface ApiBundle {
  characters: RawCharacter[];
  skills: RawSkill[];
  cards: RawCard[];
  termFixed: RawTerm[];
  termDynamic: RawTerm[];
  panel: RawProgramPanel;
}

export async function fetchAtlasSources(era: number, signal?: AbortSignal): Promise<ApiBundle> {
  const [characters, skills, cards, termFixed, termDynamic, panel] = await Promise.all([
    requestJson<RawCharacter[]>('/character', { signal, timeoutMs: 12000 }),
    requestJson<RawSkill[]>(`/skill?strength=${encodeURIComponent(String(era))}`, { signal, timeoutMs: 12000 }),
    requestJson<RawCard[]>('/card', { signal, timeoutMs: 12000 }),
    requestJson<RawTerm[]>('/term-fixed', { signal, timeoutMs: 12000 }),
    requestJson<RawTerm[]>('/term-dynamic', { signal, timeoutMs: 12000 }),
    requestJson<RawProgramPanel>('/program-panel', { signal, timeoutMs: 12000 }),
  ]);
  const panelDocument = panel?.document as { children?: unknown } | undefined;
  if (![characters, skills, cards, termFixed, termDynamic].every(Array.isArray) || !Array.isArray(panelDocument?.children)) {
    throw new ApiError('资料格式不完整', 0, null);
  }
  return { characters, skills, cards, termFixed, termDynamic, panel };
}

export interface LoginResponse {
  token: string;
  user: {
    id?: string;
    username?: string;
    role?: string;
    createdAt?: string;
    intro?: string;
    avatar?: string;
    permissions?: string[];
  };
  message?: string;
}

export function persistSession(data: LoginResponse): LoginResponse {
  if (!data || !data.token || !data.user) {
    throw new ApiError('登录响应缺少身份信息', 0, null);
  }
  writeStorage('token', data.token);
  const fields = ['id', 'username', 'role', 'createdAt', 'intro', 'avatar'] as const;
  fields.forEach((key) => {
    const value = data.user[key];
    if (value !== undefined) writeStorage(key, value == null ? '' : String(value));
  });
  if (Array.isArray(data.user.permissions)) {
    writeStorage('permissions', JSON.stringify(data.user.permissions.map(String)));
  }
  return data;
}

export async function loginRequest(credentials: { username: string; password: string }): Promise<LoginResponse> {
  return persistSession(await requestJson<LoginResponse>('/login', {
    method: 'POST',
    body: credentials,
    timeoutMs: 12000,
  }));
}

export async function registerRequest(credentials: { username: string; password: string }): Promise<{ message?: string }> {
  return requestJson<{ message?: string }>('/register', {
    method: 'POST',
    body: credentials,
    timeoutMs: 12000,
  });
}
