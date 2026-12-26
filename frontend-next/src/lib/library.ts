import resolveModule from '../../vendor/resolve.js';
import { Converter } from 'opencc-js/t2cn';
import characterFixture from '../../sample/character.json';
import skillFixture from '../../sample/skill.json';
import cardFixture from '../../sample/card.json';
import termFixedFixture from '../../sample/term-fixed.json';
import termDynamicFixture from '../../sample/term-dynamic.json';
import programPanelFixture from '../../sample/program-panel.json';
import compressionFixture from '../../sample/compression.json';
import type {
  AtlasData,
  Chapter,
  Person,
  PersonMove,
  RawCard,
  RawCharacter,
  RawProgramPanel,
  RawSkill,
  RawTerm,
  ResolvedNode,
  ResolvedSkill,
  TermRecord,
} from './types';

interface ResolvedHeading {
  level: number;
  srcId?: string;
  text: string;
  node: ResolvedNode;
  [key: string]: unknown;
}

interface ResolverApi {
  createResolver(sources: Record<string, unknown>): {
    resolve(input: unknown): { root: ResolvedNode };
  };
  parseFragment(text: string, offset?: (index: number) => number): unknown[];
  outline(root: ResolvedNode): ResolvedHeading[];
  headingLevel(node: ResolvedNode): number | false | null | undefined;
}

const R = resolveModule as unknown as ResolverApi;
const toSimplified = Converter({ from: 't', to: 'cn' });

export function plain(node: ResolvedNode | undefined | null): string {
  if (!node || node.hidden) return '';
  if (node.type === 'text') return node.text ?? '';
  return (node.children ?? []).map(plain).join('');
}

export function factionLabel(key: string): string {
  if (key === '朱雀') return '赤';
  if (key === '青龙' || key === '青龍') return '青';
  return key;
}

export function fold(text: unknown): string {
  return String(text ?? '').toLowerCase().replace(/\s+/g, '');
}

function fragment(node: any): any {
  if (node.type === 'text') return { kind: 'text', text: node.text };
  return { kind: 'element', id: node.range?.join(':'), tag: node.tag, attrs: node.attrs, children: node.children.map(fragment) };
}

// The legacy preview strips escapes. Keep textarea UTF-16 offsets on the original tags only.
export function draftFragments(source: string) {
  const offsets: number[] = [];
  if (source.includes('\\')) {
    for (let i = 0; i < source.length; i++) if (source[i] !== '\\') offsets.push(i);
    offsets.push(source.length);
  }
  return R.parseFragment(source.replace(/\\/g, ''), i => offsets[i] ?? i).map(fragment);
}

function simplifyDisplayTree(node: ResolvedNode): void {
  if (node.type === 'text') {
    node.text = toSimplified(node.text ?? '');
    return;
  }
  if (node.token?.label) node.token.label = toSimplified(node.token.label);
  node.children?.forEach(simplifyDisplayTree);
}

function resolveDisplayElement(
  resolver: ReturnType<ResolverApi['createResolver']>,
  tag: string,
  attrs: Record<string, string>,
): ResolvedNode {
  const node = resolver.resolve({
    kind: 'root',
    children: [{ kind: 'element', tag, attrs, children: [] }],
  }).root;
  simplifyDisplayTree(node);
  return node;
}

export interface AtlasSources {
  characters: RawCharacter[];
  skills: RawSkill[];
  cards: RawCard[];
  termFixed: RawTerm[];
  termDynamic: RawTerm[];
  panel: RawProgramPanel;
  compression: unknown[];
}

export function compileAtlas(sources: AtlasSources, offline: boolean, era: number): AtlasData {
  const { characters, skills, cards, termFixed, termDynamic, panel, compression } = sources;
  const panelDocument = panel?.document as { children?: unknown } | undefined;
  if (![characters, skills, cards, termFixed, termDynamic, compression].every(Array.isArray)
    || !Array.isArray(panelDocument?.children)) {
    throw new Error('Invalid catalog');
  }

  const resolver = R.createResolver({
    characters,
    skills,
    cards,
    termFixed,
    termDynamic,
    compression,
  });

  const resolvedSkills: ResolvedSkill[] = skills.map((skill) => {
    const tree = resolver.resolve({
      kind: 'root',
      children: R.parseFragment(skill.content || '').map(fragment),
    }).root;
    const nameTree = resolveDisplayElement(resolver, 'characterSkillElement', { class: skill.name });
    return { ...skill, tree, text: plain(tree), nameTree, displayName: plain(nameTree) };
  });

  const roles = new Map<number, PersonMove[]>();
  for (const skill of resolvedSkills) {
    for (const role of skill.role ?? []) {
      const id = Number(role.id);
      if (!roles.has(id)) roles.set(id, []);
      roles.get(id)!.push({
        ...role,
        skill,
        dominatorTree: role.dominator
          ? resolveDisplayElement(resolver, 'dominatorSkill', {})
          : undefined,
      });
    }
  }

  const people: Person[] = characters.map((character) => {
    const moves = (roles.get(Number(character.id)) ?? []).slice().sort((a, b) => (a.skill_order ?? 0) - (b.skill_order ?? 0));
    const titleTree = resolver.resolve({
      kind: 'root',
      children: R.parseFragment(character.title || '').map(fragment),
    }).root;
    simplifyDisplayTree(titleTree);
    const nameTree = resolveDisplayElement(resolver, 'characterName', { class: `characterID${character.id}` });
    const displayName = plain(nameTree);
    const index = fold([
      character.name,
      displayName,
      character.py,
      character.pyAbbr,
      character.title,
      character.position,
      ...moves.flatMap((move) => [move.skill.name, move.skill.displayName, move.skill.py, move.skill.text]),
    ].join(' '));
    return { ...character, moves, index, titleTree, nameTree, displayName };
  });

  const healthMarkTree = resolveDisplayElement(resolver, 'health', { epithet: '2' });
  const lostHealthMarkTree = resolveDisplayElement(resolver, 'lostHealth', { epithet: '2' });

  const root = resolver.resolve(panel.document).root;
  const headings = R.outline(root);
  const chapters: Chapter[] = [];
  let current: Chapter | undefined;

  function visit(node: ResolvedNode): void {
    if (!node || node.hidden) return;
    if (R.headingLevel(node)) {
      const heading = headings[chapters.length];
      if (!heading) return;
      current = {
        ...heading,
        body: [],
        key: node.children?.find((child) => child.token)?.token?.en ?? '',
        index: '',
      };
      chapters.push(current);
      return;
    }
    const hasNestedHeading = (node.children ?? []).some((child) => R.headingLevel(child) || child.tag === 'padding');
    if (node.tag === '#root' || node.tag === 'padding' || hasNestedHeading) {
      (node.children ?? []).forEach(visit);
      return;
    }
    if (current && plain(node).trim()) current.body.push(node);
  }

  visit(root);
  chapters.forEach((chapter) => {
    chapter.index = fold(chapter.text + chapter.body.map(plain).join(''));
  });

  const terms: TermRecord[] = [
    ...termFixed.map((term) => ({ ...term, collection: 'term-fixed' as const })),
    ...termDynamic.map((term) => ({ ...term, collection: 'term-dynamic' as const })),
  ];

  return {
    resolveContent(source) {
      const children = source.flatMap(value => {
        if (typeof value === 'string') return R.parseFragment(value).map(fragment);
        const node = value as ResolvedNode | null;
        if (node?.type === 'text' || node?.type === 'el') return [fragment(node)];
        return [value];
      });
      return resolver.resolve({ kind: 'root', children }).root.children ?? [];
    },
    people,
    healthMarkTree,
    lostHealthMarkTree,
    skills: resolvedSkills,
    cards,
    terms,
    chapters,
    offline,
    era,
    raw: { characters, skills, cards, termFixed, termDynamic, panel },
  };
}

export const sampleSources = {
  characters: characterFixture as unknown as RawCharacter[],
  skills: skillFixture as unknown as RawSkill[],
  cards: cardFixture as unknown as RawCard[],
  termFixed: termFixedFixture as unknown as RawTerm[],
  termDynamic: termDynamicFixture as unknown as RawTerm[],
  panel: programPanelFixture as unknown as RawProgramPanel,
  compression: compressionFixture as unknown[],
};

export function loadSampleAtlas(): AtlasData {
  const data = compileAtlas(sampleSources, true, 0);
  return { ...data, raw: { ...data.raw } };
}
