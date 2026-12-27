import type { AtlasData, ResolvedNode } from './types';
import type { Doc, Group } from './tokenCatalog';

export function tokenDetailUrl(collection: string, id: string) {
  return '/tokens/' + encodeURIComponent(collection) + '/' + encodeURIComponent(id);
}

const panels: Record<string, string> = {
  '/roster': 'panel_character', '/rules': 'panel_term', '/skills': 'panel_skill',
  '/cards': 'panel_card', '/draft': 'panel_draft', '/permissions': 'panel_permissions', '/tokens': 'panel_tokens',
};

export function openDetailTab(path: string, source: string) {
  const url = new URL(import.meta.env.BASE_URL + path.slice(1), location.origin);
  url.searchParams.set('sourcePanel', panels[source] ?? 'panel_tokens');
  // A same-origin child inherits the tab's offline preview session and can return to the live source.
  window.open(url, '_blank');
}

export function sourceRoute(panel: string) {
  return Object.keys(panels).find(path => panels[path] === panel) ?? '/tokens';
}

export interface Peer {
  collection: Group;
  id: string;
  label: string;
  strength?: number;
}

export interface Change {
  type: string;
  path?: string;
  createdAt?: string;
  username?: string;
  from?: unknown;
  to?: unknown;
  value?: unknown;
}

export interface Detail {
  collection: Group;
  id: string;
  token: Doc;
  semantic: { label: string; peers: Peer[] };
  logs: { token: Change[]; related: Change[] };
  related: { status: string; matches?: { nodes: unknown[]; partKey?: string }[] };
}

interface SourceNode { id: string; children?: SourceNode[] }
interface Anchor { termKey: string; entryNodeIds: string[]; partKey?: string }

// Use the same v3 anchors as /tokens/detail, not a text search for the term's name.
export function sampleDetail(data: AtlasData, collection: Group, id: string, edited?: Doc): Detail | null {
  const term = collection.startsWith('term-');
  const rows = term ? data.terms.filter(t => t.collection === collection)
    : collection === 'card' ? data.cards : collection === 'skill' ? data.raw.skills : data.raw.characters;
  const record = edited?._id === id ? edited : rows.find(row => row._id === id);
  if (!record) return null;
  const token: Doc = { ...record };
  const label = String(token.cn || token.name || (typeof token.replace === 'string' && token.replace) || token.en || token.id);
  const peers: Peer[] = term ? data.terms.filter(t => t.en === token.en).map(t => ({
    collection: t.collection, id: t._id, label: t.cn || t.replace || t.en,
  })) : collection === 'skill' ? data.skills.filter(s => s.name === token.name).map(s => ({
    collection, id: s._id, label: s.name, strength: s.strength,
  })) : [];
  const panel = data.raw.panel;
  const anchors = term ? (panel.anchors as Anchor[] || []).filter(a =>
    a.termKey.toLowerCase() === String(token.en).toLowerCase()) : [];
  const nodes = new Map<string, SourceNode>();
  function visit(node: SourceNode) {
    nodes.set(node.id, node);
    node.children?.forEach(visit);
  }
  if (anchors.length) visit(panel.document as SourceNode);
  const matches = anchors.map(a => ({ partKey: a.partKey, nodes: a.entryNodeIds.map(key => nodes.get(key)).filter(Boolean) }));
  return { id, collection, token, semantic: { label, peers }, logs: { token: [], related: [] },
    related: { status: !term ? 'locator-only' : matches.length ? 'matched' : 'none', matches } };
}

export function identityNode(detail: Detail): ResolvedNode {
  const { collection, id, token, semantic } = detail;
  const kind = collection.startsWith('term-') ? 'term' : collection;
  return { type: 'el', token: { kind, collection, id, en: String(token.en || token.name || token.id), color: String(token.color || '') },
    children: [{ type: 'text', text: semantic.label }] };
}
