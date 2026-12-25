export type Theme = 'suya' | 'light' | 'elegant' | 'dark';
export type Lang = 'zh' | 'en';

export interface TokenRef {
  kind: string;
  collection: string;
  id: string;
  en: string;
  color?: string;
  highlight?: boolean;
  label?: string;
  divided?: boolean;
  owner?: string;
}

export interface ResolvedNode {
  type: 'el' | 'text';
  tag?: string;
  text?: string;
  attrs?: Record<string, string>;
  children?: ResolvedNode[];
  hidden?: boolean;
  isPart?: boolean;
  token?: TokenRef | null;
  srcId?: string;
}

export interface RawCharacter {
  _id: string;
  id: number;
  name: string;
  title?: string;
  health?: number;
  healthLimit?: number;
  maxHp?: number;
  dominator?: boolean;
  position?: string;
  py?: string;
  pyAbbr?: string;
  pyLabel?: string;
  pyLabelAbbr?: string;
}

export interface RawSkillRole {
  id: number | string;
  skill_order?: number;
  dominator?: boolean;
  lore?: string;
  legend?: string;
  _id?: string;
}

export interface RawSkill {
  _id: string;
  name: string;
  content: string;
  strength?: number;
  role?: RawSkillRole[];
  py?: string;
  pyAbbr?: string;
  pyLabel?: string;
  pyLabelAbbr?: string;
}

export interface RawCard {
  _id: string;
  en: string;
  cn?: string;
  type?: string;
  py?: string;
  pyAbbr?: string;
  pyLabel?: string;
  pyLabelAbbr?: string;
}

export interface RawTerm {
  _id: string;
  cn?: string;
  en: string;
  color?: string;
  replace?: string;
  part?: Array<{ cn?: string; en?: string }>;
  epithet?: Array<{ cn?: string; pyLabel?: string }>;
  py?: string;
  pyAbbr?: string;
  pyLabel?: string;
  pyLabelAbbr?: string;
}

export interface RawProgramPanel {
  version?: number;
  source?: string;
  renderer?: string;
  revision?: number;
  document: unknown;
  anchors?: unknown;
}

export interface ResolvedSkill extends RawSkill {
  tree: ResolvedNode;
  text: string;
  nameTree: ResolvedNode;
  displayName: string;
}

export interface PersonMove extends RawSkillRole {
  skill: ResolvedSkill;
  dominatorTree?: ResolvedNode;
}

export interface Person extends RawCharacter {
  moves: PersonMove[];
  index: string;
  titleTree: ResolvedNode;
  nameTree: ResolvedNode;
  displayName: string;
}

export interface TermRecord extends RawTerm {
  collection: 'term-fixed' | 'term-dynamic';
}

export interface Chapter {
  level: number;
  srcId?: string;
  text: string;
  node: ResolvedNode;
  body: ResolvedNode[];
  key: string;
  index: string;
}

export interface AtlasData {
  resolveContent: (source: unknown[]) => ResolvedNode[];
  people: Person[];
  healthMarkTree: ResolvedNode;
  lostHealthMarkTree: ResolvedNode;
  skills: ResolvedSkill[];
  cards: RawCard[];
  terms: TermRecord[];
  chapters: Chapter[];
  offline: boolean;
  era: number;
  raw: {
    characters: RawCharacter[];
    skills: RawSkill[];
    cards: RawCard[];
    termFixed: RawTerm[];
    termDynamic: RawTerm[];
    panel: RawProgramPanel;
  };
}

export const COLLECTION_NAMES: Record<string, [string, string]> = {
  'term-fixed': ['固定词元', 'Fixed terms'],
  'term-dynamic': ['动态词元', 'Dynamic terms'],
  card: ['牌', 'Cards'],
  character: ['角色', 'Characters'],
  skill: ['技能', 'Skills'],
  'program-panel': ['程序页', 'Rules page'],
};

export function collectionName(collection: string, lang: Lang): string {
  const hit = COLLECTION_NAMES[collection];
  return hit ? hit[lang === 'en' ? 1 : 0] : collection;
}
