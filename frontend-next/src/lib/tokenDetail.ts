import { requestJson } from './api';
import type { AtlasData, Lang, RawCard, RawCharacter, RawSkill, RawTerm, ResolvedNode } from './types';

export interface TokenPeer {
  collection: string;
  id: string;
  label: string;
  current?: boolean;
  strength?: number;
}

export interface TokenLogEntry {
  type?: string;
  path?: string;
  username?: string;
  createdAt?: string;
  ts?: string | number;
  time?: string | number;
  from?: unknown;
  value?: unknown;
  to?: unknown;
  [key: string]: unknown;
}

export interface TokenMatch {
  chapterId?: string;
  heading?: unknown;
  nodes?: unknown[];
  node?: unknown;
  terms?: string[];
  partKey?: string;
  path?: string | string[];
  [key: string]: unknown;
}

export interface TokenDetailResponse {
  collection: string;
  id: string;
  token: Record<string, any>;
  semantic?: {
    label?: string;
    key?: string;
    targetType?: string;
    locator?: unknown;
    peers?: TokenPeer[];
    [key: string]: unknown;
  };
  logs?: {
    token?: TokenLogEntry[];
    related?: TokenLogEntry[];
  };
  related?: {
    type?: string;
    key?: string;
    panelId?: string;
    status?: string;
    matches?: TokenMatch[];
    logs?: TokenLogEntry[];
    [key: string]: unknown;
  };
}

export function labelOf(detail: TokenDetailResponse): string {
  const token = detail.token ?? {};
  return String(detail.semantic?.label || token.cn || token.name || token.en || detail.id);
}

export function resolveMatch(data: AtlasData, match: TokenMatch): ResolvedNode[] {
  if (data.offline && match.chapterId && match.nodes) return match.nodes as ResolvedNode[];
  if (Array.isArray(match.nodes)) return data.resolveContent(match.nodes);
  if (match.node) return data.resolveContent([match.node]);
  const html = [match.html, match.sourceHtml, match.source, match.markup]
    .find(value => typeof value === 'string' && value.trim());
  return html ? data.resolveContent([html]) : [];
}

export function fetchTokenDetail(collection: string, id: string, signal?: AbortSignal): Promise<TokenDetailResponse> {
  const params = new URLSearchParams({ collection, id });
  return requestJson<TokenDetailResponse>(`/tokens/detail?${params.toString()}`, {
    auth: true,
    timeoutMs: 12000,
    signal,
  });
}

function tokensOf(data: AtlasData, collection: string, id: string): Record<string, any> | undefined {
  if (collection === 'term-fixed') return data.raw.termFixed.find((item) => String(item._id) === id);
  if (collection === 'term-dynamic') return data.raw.termDynamic.find((item) => String(item._id) === id);
  if (collection === 'character') return data.raw.characters.find((item) => String(item._id) === id);
  if (collection === 'skill') return data.raw.skills.find((item) => String(item._id) === id);
  if (collection === 'card') return data.raw.cards.find((item) => String(item._id) === id);
  return undefined;
}

function labelForRaw(collection: string, raw: Record<string, any>): string {
  if (collection.startsWith('term')) return String(raw.cn || raw.en || raw._id);
  return String(raw.name || raw.cn || raw.en || raw._id);
}

function semanticKeyForRaw(collection: string, raw: Record<string, any>): string {
  if (collection.startsWith('term')) return String(raw.en || raw.cn || '');
  if (collection === 'character') return String(raw.id ?? raw.name ?? '');
  if (collection === 'skill') return String(raw.name ?? '');
  return String(raw.en || raw.cn || raw.name || '');
}

export function buildSampleTokenDetail(
  data: AtlasData,
  collection: string,
  id: string,
): TokenDetailResponse | null {
  const raw = tokensOf(data, collection, id);
  if (!raw) return null;
  const label = labelForRaw(collection, raw);
  const key = semanticKeyForRaw(collection, raw);
  const targetType = collection.startsWith('term') ? 'term' : collection;

  const peers: TokenPeer[] = [];
  if (targetType === 'term') {
    const add = (item: RawTerm, collectionKey: 'term-fixed' | 'term-dynamic') => {
      if (String(item.en).toLowerCase() !== String(raw.en).toLowerCase()) return;
      peers.push({ collection: collectionKey, id: String(item._id), label: String(item.cn || item.en), current: collectionKey === collection && String(item._id) === id });
    };
    data.raw.termFixed.forEach((item) => add(item, 'term-fixed'));
    data.raw.termDynamic.forEach((item) => add(item, 'term-dynamic'));
  } else if (targetType === 'skill') {
    data.raw.skills
      .filter((item) => String(item.name) === String(raw.name))
      .forEach((item) => peers.push({
        collection: 'skill',
        id: String(item._id),
        label: labelForRaw('skill', item as Record<string, any>),
        strength: item.strength,
        current: String(item._id) === id,
      }));
  }

  const matches: TokenMatch[] = [];
  if (targetType === 'term') {
    const contains = (node: ResolvedNode): boolean => !node.hidden &&
      ((node.token?.collection === collection && node.token.id === id) || Boolean(node.children?.some(contains)));
    data.chapters.forEach((chapter, index) => {
      if (!contains(chapter.node) && !chapter.body.some(contains)) return;
      matches.push({
        chapterId: chapter.srcId ?? String(index),
        heading: chapter.node,
        nodes: chapter.body,
      });
    });
  }

  return {
    collection,
    id,
    token: raw,
    semantic: {
      label,
      key,
      targetType,
      locator: null,
      peers,
    },
    logs: { token: [], related: [] },
    related: targetType === 'term'
      ? { type: 'program-term', key, status: matches.length ? 'matched' : 'none', matches, logs: [] }
      : { type: targetType, key, status: 'locator-only', matches: [], logs: [] },
  };
}

export function textFromUnknown(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(textFromUnknown).join('');
  if (typeof value === 'object') {
    const node = value as Record<string, any>;
    if (node.hidden) return '';
    if (typeof node.text === 'string' && (!node.children || node.type === 'text')) return node.text;
    if (Array.isArray(node.children)) return node.children.map(textFromUnknown).join('');
    if (typeof node.text === 'string') return node.text;
  }
  return '';
}

export function formatTimestamp(value: unknown, lang: Lang): string {
  if (value == null || value === '') return '';
  const date = value instanceof Date ? value : new Date(value as string | number);
  if (Number.isNaN(date.getTime())) return String(value);
  try {
    return date.toLocaleString(lang === 'en' ? 'en-US' : 'zh-CN');
  } catch {
    return date.toISOString();
  }
}

export type RawCardRecord = RawCard;
export type RawTermRecord = RawTerm;
export type RawCharacterRecord = RawCharacter;
export type RawSkillRecord = RawSkill;
