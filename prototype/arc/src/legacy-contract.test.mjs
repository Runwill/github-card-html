import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCharacterMarkup } from './legacy.js';

test('backend title HTML retains its original font/style span semantics', () => {
  const title = '<span class="title-script" style="font-family:serif">太上道祖</span>';
  const html = buildCharacterMarkup({ id: 9, title, health: 3 }, []);
  assert.ok(html.includes(`<div class="arc-character-title">${title}</div>`));
  assert.ok(!html.includes('&lt;span'));
});

test('identity anatomy is name, title, then health and semantic skill summary', () => {
  const skills = [{ name: '观复', content: '<pronoun1></pronoun1>', role: [{ id: 9, skill_order: 1 }] }];
  const html = buildCharacterMarkup({ id: 9, title: '太上道祖', health: 3 }, skills);
  const heading = '<h2><characterName class="characterID9 scroll"></characterName></h2>';
  assert.ok(html.includes(heading));
  assert.ok(html.indexOf(heading) < html.indexOf('class="arc-character-title"'));
  assert.ok(html.indexOf('class="arc-character-title"') < html.indexOf('class="arc-character-meta"'));
  assert.equal((html.match(/<health epithet="2">/g) || []).length, 3);
  assert.ok(html.includes('<span class="arc-character-skills"><skillQuote'));
  assert.ok(html.includes('<skillQuoteLeft></skillQuoteLeft>'));
  assert.ok(html.includes('<skillQuoteRight></skillQuoteRight>'));
  assert.ok(html.includes('<pronoun1></pronoun1>'));
  assert.equal((html.match(/class="arc-skill"/g) || []).length, 1);
});
