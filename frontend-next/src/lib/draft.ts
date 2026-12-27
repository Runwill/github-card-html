import '../../../editor/scripts/data.js';
import '../../../editor/scripts/recommendations.js';
import '../../../editor/scripts/relation_graph.js';
import '../../../editor/scripts/key_actions.js';
import snippets from '../../../editor/data/compressed_elements.json';
import pinyin from '../../../editor/data/pinyin_table.json';
import zh from '../../../i18n/zh.json';
import en from '../../../i18n/en.json';
import type { AtlasData, Lang } from './types';

export interface DraftNode {
  id: string;
  element: boolean;
  text: string;
  tag: string;
  attrs: Record<string, string | boolean>;
  children: DraftNode[];
  expanded?: boolean;
}

export interface DraftTree {
  documentRootId: string;
  nodes: DraftNode[];
  escapeQuotes: boolean;
}

export interface Entry {
  key: string;
  value: unknown;
  source: 'snippet' | 'token';
  hasVariant: boolean;
}

interface ElementData {
  entries: Entry[];
  chineseMap: Record<string, { label: string; color?: string }>;
  defaultElements: Record<string, unknown>;
  relationCorpus: string[];
}
interface Score { entry: Entry; score: number; nested: number; adjacent: number }
export interface GraphView {
  mode: string; density: number; search: string; selected?: string;
  zoom: number; x: number; y: number;
}
interface Graph {
  snapshot(): GraphView;
  update(payload: { root: HTMLElement; entries: Entry[]; index: unknown; view?: GraphView }): void;
  activate(): void;
  destroy(): void;
}
type Params = Record<string, string | number>;
type Messages = Record<string, string>;
const host = window as Window & typeof globalThis & {
  CardEditor: {
    Data: {
      buildElementData(...inputs: unknown[]): ElementData;
      matchingEntries(entries: Entry[], query: string): Entry[];
      parseHtmlToNodes(html: string, elements: ElementData['defaultElements'], labels: ElementData['chineseMap']): DraftNode[];
      serializeNodes(nodes: DraftNode[], escape: boolean): string;
      documentFromNodes(nodes: DraftNode[], rootId: string): { children: unknown[] };
      isVoidTag(tag: string): boolean;
      isSafeTag(tag: string): boolean;
      isSafeAttribute(tag: string, name: string, value: string | boolean): boolean;
      getVariant(value: unknown, index: number): string[];
      makeId(): string;
    };
    Recommendations: {
      buildIndex(entries: Entry[], elements: ElementData['defaultElements'], corpus: string[]): unknown;
      getForKey(index: unknown, entries: Entry[], key: string, both: boolean, limit: number): Score[];
    };
    createRelationGraph(translate: (key: string, params?: Params) => string): Graph;
  };
  CardEditorKeyActions: Record<string, { default: { key: string } }>;
};
export const { Data, Recommendations, createRelationGraph } = host.CardEditor;

export function draftKeymap() {
  let saved: Record<string, { key?: string } | null> = {};
  try { saved = JSON.parse(localStorage.getItem('user_key_bindings') || '{}') || {}; } catch { /* defaults */ }
  return Object.fromEntries(Object.entries(host.CardEditorKeyActions).map(([id, action]) => [
    id, (id in saved ? saved[id]?.key || '' : action.default.key).toLowerCase(),
  ]));
}

export function draftLibrary(raw: AtlasData['raw']) {
  const data = Data.buildElementData(raw.termFixed, raw.termDynamic, raw.cards, raw.skills, snippets, pinyin);
  const { entries, defaultElements, chineseMap, relationCorpus } = data;
  const index = Recommendations.buildIndex(entries, defaultElements, relationCorpus);
  return { ...data, index, parse: (html: string) => Data.parseHtmlToNodes(html, defaultElements, chineseMap) };
}
export type DraftLibrary = ReturnType<typeof draftLibrary>;

// Match the original editor's stable per-tag fallback for elements without a palette entry.
export function nodeColor(tag: string, color?: string) {
  if (color && CSS.supports('color', color) && !color.includes('var(')) return color;
  let seed = 0;
  for (let i = 0; i < tag.length; i++) seed = (31 * seed + tag.charCodeAt(i)) | 0;
  return `hsl(${Math.abs(seed) % 360} 54% 52%)`;
}

export const sourceKey = 'draftBlockContent';
export const treeKey = 'cardEditorTreeStructure';
export function readLocal(key: string) {
  try { return localStorage.getItem(key) || ''; } catch { return ''; }
}
export function loadTree(): DraftTree {
  const empty = { nodes: [], documentRootId: 'draft-root', escapeQuotes: true };
  try {
    const parsed = JSON.parse(readLocal(treeKey) || 'null');
    if (Array.isArray(parsed?.nodes)) return { ...empty, ...parsed };
  } catch { /* Keep the stored value untouched until the first edit. */ }
  return empty;
}

export function locate(nodes: DraftNode[], id: string): { node: DraftNode; list: DraftNode[]; at: number } | undefined {
  for (const [at, node] of nodes.entries()) {
    if (node.id === id) return { node, list: nodes, at };
    const found = locate(node.children, id);
    if (found) return found;
  }
}
export type Placement = 'before' | 'after' | 'child';
export function canNest(node: DraftNode) {
  return node.element && !Data.isVoidTag(node.tag);
}

// Resolve the destination after removal: moving between siblings can change its index.
export function place(nodes: DraftNode[], items: DraftNode[], target: string, mode: Placement, moving = false) {
  if (!items.length || (target && locate(items, target))) return false;
  if (moving) {
    const source = locate(nodes, items[0].id);
    if (!source) return false;
    source.list.splice(source.at, 1);
  }
  const dest = target && locate(nodes, target);
  if (!dest) nodes.push(...items);
  else if (mode === 'child' && canNest(dest.node)) {
    dest.node.expanded = true;
    dest.node.children.push(...items);
  } else dest.list.splice(dest.at + (mode === 'before' ? 0 : 1), 0, ...items);
  return true;
}

const words = {
  graph: ['关系图', 'Relations'], treePreview: ['结构预览', 'Tree preview'], sourcePreview: ['原文预览', 'Source preview'],
  source: ['原文', 'Source'], local: ['本地草稿', 'Local draft'],
  placeholder: ['输入文字或 HTML', 'Text or HTML'], copy: ['复制原文', 'Copy source'],
  copied: ['已复制', 'Copied'], failed: ['复制失败', 'Copy failed'], count: ['{count} 字', '{count} characters'],
  storage: ['本地保存失败，请先复制原文', 'Local save failed. Copy your draft before leaving.'],
  invalid: ['暂时无法预览，请检查原文', 'Unable to preview this draft. Check the source.'],
  import: ['导入原文', 'Import source'], output: ['写回原文', 'Write to source'],
  replace: ['用结构树的内容替换当前原文？', 'Replace the current source with the tree?'],
  replaceTree: ['用原文替换当前结构树？', 'Replace the current tree with the source?'],
  undo: ['撤销', 'Undo'], redo: ['重做', 'Redo'], edit: ['编辑', 'Edit'], remove: ['删除', 'Delete'],
  child: ['加子级', 'Add child'], sibling: ['加同级', 'Add sibling'], deselect: ['取消选择', 'Deselect'],
  addText: ['添加文本', 'Add text'], tag: ['标签名', 'Tag'], search: ['搜索元素', 'Find elements'],
  unsafe: ['标签名无效或不安全', 'Invalid or unsafe tag'], none: ['无匹配元素', 'No matches'],
  attrs: ['属性', 'Attributes'], move: ['已移动节点', 'Node moved'],
  split: ['调整原文与预览比例', 'Resize source and preview'],
};
export function draftText(lang: Lang) {
  const dictionary: Messages = lang === 'zh' ? zh : en;
  return (key: string, params: Params = {}) => {
    const word = words[key as keyof typeof words]?.[lang === 'zh' ? 0 : 1] ?? dictionary[key] ?? key;
    return word.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? ''));
  };
}
