import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileAtlas, loadSampleAtlas, fold, plain, sampleSources } from '../src/lib/library.ts';
import { buildSampleTokenDetail, labelOf, resolveMatch, textFromUnknown } from '../src/lib/tokenDetail.ts';

test('sample atlas compiles to the roster, skill order, and 257-section manual', () => {
  const db = loadSampleAtlas();
  assert.equal(db.offline, true);
  assert.equal(db.people.length, 6);
  assert.equal(db.chapters.length, 257);
  assert.equal(db.terms.length, 320);
  const li = db.people.find((person) => person.name === '李耳');
  assert.ok(li);
  assert.deepEqual(li.moves.map((move) => move.skill.name), ['观复', '自然']);
  assert.ok(li.index.includes(fold('li er')));
  assert.match(li.moves[0].skill.text, /出牌阶段开始时/);
  assert.deepEqual(
    db.chapters.filter((chapter) => chapter.level === 1).map((chapter) => chapter.text),
    ['程序', '流程', '对象'],
  );
  assert.ok(db.chapters.some((chapter) => chapter.body.map(plain).join('').includes('一种时机')));
});

test('roster names resolve as dynamic tokens and display in simplified Chinese', () => {
  const character = { ...sampleSources.characters[0], name: '陳勝/吳廣' };
  const sourceSkill = sampleSources.skills.find((skill) => skill.role?.some((role) => Number(role.id) === character.id));
  assert.ok(sourceSkill);
  const skill = { ...sourceSkill, name: '狐鳴' };
  const db = compileAtlas({
    ...sampleSources,
    characters: [character],
    skills: [skill],
  }, true, 0);
  const person = db.people[0];

  assert.equal(person.name, '陳勝/吳廣');
  assert.equal(person.displayName, '陈胜/吴广');
  assert.equal(plain(person.nameTree), '陈胜/吴广');
  assert.equal(person.nameTree.children?.[0]?.token?.collection, 'character');
  assert.equal(person.moves[0].skill.name, '狐鳴');
  assert.equal(person.moves[0].skill.displayName, '狐鸣');
  assert.equal(plain(person.moves[0].skill.nameTree), '狐鸣');
  assert.equal(person.moves[0].skill.nameTree.children?.[0]?.token?.collection, 'skill');
  assert.ok(person.index.includes(fold('陈胜/吴广')));
  assert.ok(person.index.includes(fold('狐鸣')));
});

test('health symbols resolve from dynamic HTML aliases without a visible label', () => {
  const db = loadSampleAtlas();
  assert.equal(plain(db.healthMarkTree), '○');
  assert.equal(db.healthMarkTree.children?.[0]?.token?.en, 'health');
  assert.equal(plain(db.lostHealthMarkTree), '·');
  assert.equal(db.lostHealthMarkTree.children?.[0]?.token?.en, 'lostHealth');
});

test('only the designated skill on each sovereign resolves the full dominatorSkill token', () => {
  const db = loadSampleAtlas();
  assert.equal(plain(db.people[0].titleTree), '鸿鹄之志');
  const term = db.terms.find(item => item.en === 'dominatorSkill');
  assert.ok(term);
  const marked = db.people.flatMap(person => person.moves.filter(move => move.dominatorTree)
    .map(move => [person.displayName, move.skill.displayName, plain(move.dominatorTree), move.dominatorTree?.children?.[0]?.token?.id]));
  assert.deepEqual(marked, [['陈胜/吴广', '狐鸣', '君主技', term._id], ['姚重华', '允中', '君主技', term._id]]);
});

test('references use token identity even when the heading is an alias', () => {
  const data = loadSampleAtlas();
  const term = data.terms.find(item => item.cn === '若作用域')!;
  const matches = buildSampleTokenDetail(data, term.collection, term._id)!.related!.matches!;
  assert.ok(matches.length > 12);
  const first = data.chapters.find(chapter => chapter.text === '若……')!;
  assert.equal(matches[0].chapterId, first.srcId);
  assert.equal(resolveMatch(data, matches[0]), first.body);
});

test('detail references resolve AST, single nodes and complete HTML fragments with nested links', () => {
  const data = loadSampleAtlas();
  const node = { kind: 'element', tag: 'ask', children: [] };
  for (const match of [{ node }, { nodes: [node] }, { sourceHtml: '<ask></ask>' }]) {
    const [resolved] = resolveMatch(data, match);
    assert.equal(resolved.token?.en, 'ask');
    assert.equal(plain(resolved), '询问');
  }
  const text = '文'.repeat(350);
  const [start, outer] = resolveMatch(data, { markup: text + '<if><roleDefault></roleDefault></if>' });
  assert.equal(plain(start), text);
  assert.equal(outer.token?.en, 'if');
  assert.equal(outer.children?.[0].token?.en, 'roleDefault');
});

test('sample token detail keeps the production response shape', () => {
  const db = loadSampleAtlas();
  const term = db.terms.find((item) => item.cn === '询问');
  assert.ok(term);
  const detail = buildSampleTokenDetail(db, term.collection, String(term._id));
  assert.ok(detail);
  assert.equal(labelOf(detail), '询问');
  assert.equal(detail.semantic?.targetType, 'term');
  assert.ok((detail.related?.matches?.length ?? 0) > 0);
  assert.ok(textFromUnknown(detail.related?.matches?.[0]?.heading).length > 0);
  assert.equal(buildSampleTokenDetail(db, term.collection, '000000000000000000000000'), null);
  const card = db.raw.cards[0];
  const cardDetail = buildSampleTokenDetail(db, 'card', String(card._id));
  assert.ok(cardDetail);
  assert.equal(cardDetail.related?.status, 'locator-only');
});

test('invalid panel data is rejected instead of partially compiled', () => {
  const db = loadSampleAtlas();
  assert.throws(() => compileAtlas({
    characters: db.raw.characters,
    skills: db.raw.skills,
    cards: db.raw.cards,
    termFixed: db.raw.termFixed,
    termDynamic: db.raw.termDynamic,
    panel: { document: {} },
    compression: [],
  }, false, 0), /Invalid catalog/);
});
