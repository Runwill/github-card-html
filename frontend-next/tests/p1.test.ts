import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileAtlas, loadSampleAtlas, fold, plain, sampleSources } from '../src/lib/library.ts';
import { identityNode, sampleDetail, tokenDetailUrl } from '../src/lib/tokenDetail.ts';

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

test('draft class aliases preserve nested terms and resolve identities without changing stored attributes', () => {
  const db = loadSampleAtlas();
  const attrs = { class: 'highlight', class_name: 'irreplaceable' };
  const draw = '<draw><drawer class_name="irreplaceable"><you></you></drawer><drawHead></drawHead>'
    + '<drawQuantity class_name="irreplaceable">两张</drawQuantity><drawEnd></drawEnd></draw>';
  const [condition, action, character, skill, game] = db.resolveContent([
    { kind: 'element', tag: 'tickLimit', attrs, children: [{ kind: 'element', tag: 'you' }] },
    draw, '<span class_name="bold characterID2"></span><span class_name="狐鸣"></span><game epithet="1"></game>',
  ]);
  assert.equal(plain(condition), '你');
  assert.equal(condition.children?.[0].token?.en, 'you');
  assert.equal(condition.attrs?.class, 'highlight irreplaceable');
  assert.deepEqual(attrs, { class: 'highlight', class_name: 'irreplaceable' });
  assert.equal(plain(action), '你摸两张牌');
  assert.equal(plain(character), '陈胜/吴广');
  assert.equal(skill.token?.collection, 'skill');
  assert.equal(plain(game), '局');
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

test('detail paths escape identities and sample definitions preserve part anchors', () => {
  assert.equal(tokenDetailUrl('term-fixed', 'a&b#c'), '/tokens/term-fixed/a%26b%23c');
  const db = loadSampleAtlas();
  const draw = db.terms.find(t => t.en === 'draw')!;
  const detail = sampleDetail(db, draw.collection, draw._id)!;
  assert.equal(plain(identityNode(detail)), draw.cn);
  assert.deepEqual(detail.related.matches?.map(m => m.partKey), [null, 'drawer', 'drawQuantity']);
  assert.ok(detail.related.matches?.every(m => db.resolveContent(m.nodes).length));
  assert.equal(sampleDetail(db, 'card', draw._id), null);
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
