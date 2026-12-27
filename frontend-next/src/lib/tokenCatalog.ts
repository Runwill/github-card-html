import { getStoredToken, requestJson } from './api';
import { fold, plain, sampleSources } from './library';
import type { AtlasData, Chapter, ResolvedNode } from './types';

export const groups = ['term-fixed', 'term-dynamic', 'card', 'character', 'skill'] as const;
export type Group = typeof groups[number];
export type Scalar = string | number | boolean;
export type Doc = Record<string, unknown> & { _id: string };
export type Catalog = Record<Group, Doc[]>;
export type Field = { path: string; value: Scalar };
const hidden = new Set(['_id', '__v', '_v', 'py', 'pyAbbr', 'pyLabel', 'pyLabelAbbr']);

export function recordsFrom(sources: AtlasData['raw'] = sampleSources): Catalog {
  const { termFixed, termDynamic, cards, characters, skills } = sources;
  const copy = (rows: { _id: string }[]) => rows.map(row => ({ ...row }));
  return {
    'term-fixed': copy(termFixed), 'term-dynamic': copy(termDynamic),
    card: copy(cards), character: copy(characters), skill: copy(skills),
  };
}

export async function readGroup(group: Group, signal?: AbortSignal) {
  const rows = await requestJson<Doc[]>('/' + group, { signal, timeoutMs: 12000 });
  if (!Array.isArray(rows) || rows.some(doc => !doc?._id)) throw new Error(group);
  return rows;
}

export async function readCatalog(signal: AbortSignal): Promise<Catalog> {
  const buckets = await Promise.all(groups.map(async key => [key, await readGroup(key, signal)]));
  return Object.fromEntries(buckets);
}

export function fieldsOf(doc: Doc) {
  const fields: Field[] = [];
  function visit(value: unknown, path: string) {
    if (typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number') {
      fields.push({ path, value });
    } else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        if (!hidden.has(key) && !key.includes('.') && !key.startsWith('$')) {
          visit(child, path ? path + '.' + key : key);
        }
      }
    }
  }
  visit(doc, '');
  return fields;
}

export function labelOf(doc: Doc) {
  const aliases = Array.isArray(doc.epithet) ? doc.epithet : [];
  return String(doc.cn || doc.name || aliases[0]?.cn || doc.en || doc._id);
}

export function normalize(text: unknown) {
  return fold(text).replace(/[-_]/g, '');
}

export function searchText(doc: Doc) {
  return [doc._id, doc.py, doc.pyAbbr, doc.pyLabel, doc.pyLabelAbbr, ...fieldsOf(doc).map(f => f.value)].map(normalize).join('\n');
}

export function readField(doc: Doc, path: string): unknown {
  return path.split('.').reduce<unknown>((node, key) =>
    node && typeof node === 'object' ? (node as Record<string, unknown>)[key] : undefined, doc);
}

export function withValue(doc: Doc, path: string, value: Scalar): Doc {
  const copy = structuredClone(doc);
  const keys = path.split('.');
  const key = keys.pop()!;
  const parent = keys.length ? readField(copy, keys.join('.')) : copy;
  if (!parent || !Object.hasOwn(parent, key)) throw new Error(path);
  (parent as Record<string, unknown>)[key] = value;
  return copy;
}

export async function writeField(collection: Group, id: string, path: string, value: Scalar) {
  if (!getStoredToken() || localStorage.getItem('role') !== 'admin') throw new Error('403');
  const client = localStorage.getItem('tokens_client_id') || 'web_' + crypto.randomUUID();
  localStorage.setItem('tokens_client_id', client);
  await requestJson('/tokens/update', {
    method: 'POST', auth: true, timeoutMs: 15000, headers: { 'x-client-id': client },
    body: { collection, id, path, value, valueType: typeof value },
  });
}

export type Citation = { title: string; at: string; text: string; start: number; end: number; line: ResolvedNode };

export function indexPassages(chapters: Chapter[]) {
  const index = new Map<string, Citation[]>();
  chapters.forEach((chapter, i) => {
    const seen = new Set<string>();
    for (const line of chapter.body) {
      const text = plain(line);
      let offset = 0;
      // Match resolved identities, not substrings: a nested term can have its own source.
      function walk(node: ResolvedNode) {
        if (node.hidden) return;
        const start = offset;
        if (node.type === 'text') offset += node.text?.length ?? 0;
        else node.children?.forEach(walk);
        if (!node.token || start === offset) return;
        const key = node.token.collection + '/' + node.token.id;
        if (seen.has(key)) return;
        seen.add(key);
        const rows = index.get(key) ?? [];
        rows.push({ title: chapter.text, at: String(chapter.srcId ?? i), text, start, end: offset, line });
        index.set(key, rows);
      }
      walk(line);
    }
  });
  return index;
}
