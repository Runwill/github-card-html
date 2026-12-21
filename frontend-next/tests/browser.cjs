const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const base = (process.env.NEXT_URL || 'http://127.0.0.1:5500/next/').replace(/\/?$/, '/');
const shotDir = process.env.P1_SHOTS || '';
let server = null;

function fixture(name) {
  return JSON.parse(fs.readFileSync(path.join(root, 'sample', name + '.json'), 'utf8'));
}
const sample = {
  character: fixture('character'),
  skill: fixture('skill'),
  card: fixture('card'),
  'term-fixed': fixture('term-fixed'),
  'term-dynamic': fixture('term-dynamic'),
  'program-panel': fixture('program-panel'),
};
const termId = sample['term-fixed'].find((item) => item.cn === '询问')._id;

function executablePath() {
  if (process.env.BROWSER_PATH) return process.env.BROWSER_PATH;
  const candidates = [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ];
  return candidates.find((candidate) => fs.existsSync(candidate));
}

async function reachable() {
  try {
    const response = await fetch(base, { signal: AbortSignal.timeout(1500) });
    return response.ok;
  } catch {
    return false;
  }
}

async function ensureServer() {
  if (await reachable()) return;
  const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  server = spawn(process.execPath, [vite, '--host', '127.0.0.1', '--port', '5500'], {
    cwd: root,
    stdio: 'ignore',
    windowsHide: true,
  });
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (await reachable()) return;
  }
  throw new Error('Vite dev server did not start at ' + base);
}

const urlFor = (route) => new URL(route.replace(/^\//, ''), base).href;

async function openPage(browser, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (error) => errors.push('pageerror: ' + error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
  return { context, page, errors };
}

async function enterPreview(page) {
  await page.goto(urlFor('login'), { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: '离线样本预览' }).click();
  await page.waitForURL((target) => target.pathname.endsWith('/roster'));
  await page.waitForSelector('.specimen');
}

async function noOverflow(page, label) {
  const metrics = await page.evaluate(() => ({
    viewport: innerWidth,
    html: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  assert.ok(metrics.html <= metrics.viewport + 1, `${label}: html width ${metrics.html} > ${metrics.viewport}`);
  assert.ok(metrics.body <= metrics.viewport + 1, `${label}: body width ${metrics.body} > ${metrics.viewport}`);
}

async function activeNavVisible(page, label) {
  await page.waitForFunction(() => {
    const nav = document.querySelector('.work-nav');
    const current = nav?.querySelector('.work-link.is-current');
    if (!nav || !current) return false;
    const navRect = nav.getBoundingClientRect();
    const currentRect = current.getBoundingClientRect();
    return currentRect.left >= navRect.left - 1 && currentRect.right <= navRect.right + 1;
  }, null, { timeout: 2500 }).catch(() => {
    throw new Error(label + ': active workspace link is outside the visible index');
  });
}

async function assertPainted(page, label) {
  await page.waitForFunction(() => {
    const canvas = document.querySelector('.relief canvas');
    if (!canvas) return false;
    const { width, height } = canvas;
    const x = canvas.closest('.access-page') && canvas.clientWidth > 800 ? .305 : .49;
    const { data } = canvas.getContext('2d').getImageData(width * x - 28, height / 2 - 28, 56, 56);
    // The original motifs are tinted by the theme, distinct from the blank slats.
    const ink = getComputedStyle(canvas).getPropertyValue('--engraving').trim();
    const rgb = [1, 3, 5].map(i => parseInt(ink.slice(i, i + 2), 16));
    let hits = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (rgb.every((v, j) => Math.abs(v - data[i + j]) < 6)) hits++;
    }
    return hits > 12;
  }, null, { timeout: 4500 }).catch(() => { throw new Error(label + ': motif not painted'); });
  const pixels = await page.locator('.relief canvas').evaluate(canvas => {
    const { width, height } = canvas;
    const data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
    const ink = getComputedStyle(canvas).getPropertyValue('--engraving').trim();
    const rgb = [1, 3, 5].map(i => parseInt(ink.slice(i, i + 2), 16));
    let opaque = 0, printed = 0;
    const shades = new Set();
    for (let i = 0; i < data.length; i += 68) {
      if (data[i + 3] < 245) continue;
      opaque++;
      shades.add(data[i + 1]);
      if (rgb.every((v, j) => Math.abs(v - data[i + j]) < 6)) printed++;
    }
    return { coverage: opaque * 17 / (width * height), shades: shades.size, printed };
  });
  assert.ok(pixels.coverage > .08 && pixels.shades > 30, label + ' should show a shaded relief');
  return pixels.printed;
}

async function saveShot(page, name) {
  if (!shotDir) return;
  fs.mkdirSync(shotDir, { recursive: true });
  await page.screenshot({ path: path.join(shotDir, name + '.png'), fullPage: false });
}

function fakeJwt(expiryOffset = 3600) {
  const payload = Buffer.from(JSON.stringify({
    exp: Math.floor(Date.now() / 1000) + expiryOffset,
    sub: 'p1-tester',
  })).toString('base64');
  return 'eyJhbGciOiJub25lIn0.' + payload + '.fixture-signature';
}

async function testAuthAndApi(browser) {
  const { context, page, errors } = await openPage(browser);
  const token = fakeJwt();
  let detailAuth = '';
  let registered = false;
  let forceUnauthorized = false;
  let failSwitch = false;

  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const parsed = new URL(request.url());
    const endpoint = parsed.pathname.replace(/^\/api/, '');
    const method = request.method();
    const json = (status, body) => route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
    if (endpoint === '/login' && method === 'POST') {
      const body = request.postDataJSON();
      if (body.username === 'p1tester' && body.password === 'p1-test-pass') {
        return json(200, {
          token,
          user: { id: 'p1', username: 'p1tester', role: 'user', avatar: '', intro: 'P1 fixture' },
        });
      }
      return json(401, { message: '密码错误' });
    }
    if (endpoint === '/register' && method === 'POST') {
      registered = true;
      return json(201, { message: '注册成功，待审核' });
    }
    if (endpoint === '/tokens/detail') {
      detailAuth = request.headers().authorization || '';
      if (forceUnauthorized) return json(401, { message: '登录已过期' });
      return json(200, {
        collection: parsed.searchParams.get('collection'),
        id: parsed.searchParams.get('id'),
        token: { _id: parsed.searchParams.get('id'), cn: '询问', en: 'ask', color: '#e6a0de', py: 'xun wen xw' },
        semantic: {
          label: '询问',
          key: 'ask',
          targetType: 'term',
          peers: [{ collection: 'term-fixed', id: parsed.searchParams.get('id'), label: '询问', current: true }],
        },
        logs: {
          token: [{
            type: 'update',
            path: 'cn',
            username: 'p1tester',
            createdAt: new Date().toISOString(),
            from: '问',
            value: '询问',
          }],
          related: [],
        },
        related: {
          status: 'matched',
          matches: [{
            heading: { type: 'text', text: '时机' },
            nodes: [{ kind: 'text', text: '一次程序引用。' }, { kind: 'element', tag: 'ask', children: [] }],
            path: '0.1',
          }, {
            html: '文'.repeat(350) + '<if><roleDefault></roleDefault></if>',
          }],
          logs: [],
        },
      });
    }
    if (endpoint === '/skill' && failSwitch) return json(200, null);
    if (endpoint === '/character') return json(200, sample.character.map((person, i) =>
      i === 0 ? { ...person, health: 4, healthLimit: 5 } : person));
    const key = endpoint.replace(/^\//, '').split('?')[0];
    if (sample[key]) return json(200, sample[key]);
    return json(404, { message: 'fixture missing: ' + endpoint });
  });

  try {
    await page.goto(urlFor('login'), { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.relief canvas');
    const { width, height } = page.viewportSize();
    // A reversed draw order paints the beveled edges over the print on one side.
    const printCounts = [];
    for (const x of [10, width - 10]) {
      await page.mouse.move(x, height / 2);
      await page.waitForTimeout(1400);
      printCounts.push(await assertPainted(page, 'login parallax at ' + x));
    }
    assert.ok(Math.min(...printCounts) > .8 * Math.max(...printCounts), 'parallax obscured the print');
    // A tiny pointer move near 12% used to switch the shadow across an entire adjacent face.
    await page.mouse.move(Math.round(width * .12), height / 2);
    await page.waitForTimeout(1400);
    const changes = await page.locator('.relief canvas').evaluate(async canvas => {
      const ctx = canvas.getContext('2d');
      const { width: w, height: h } = canvas;
      const sample = async fraction => {
        window.dispatchEvent(new PointerEvent('pointermove', { clientX: innerWidth * fraction, pointerType: 'mouse' }));
        await new Promise(resolve => requestAnimationFrame(resolve));
        return ctx.getImageData(w * .41, h * .5, w * .16, h * .28).data;
      };
      const a = await sample(.1201), b = await sample(.12025);
      let changed = 0, jumps = 0;
      for (let i = 1; i < a.length; i += 4) {
        const diff = Math.abs(a[i] - b[i]);
        if (diff) changed++;
        if (diff > 8) jumps++;
      }
      return { changed, jumpRatio: jumps / (a.length / 4) };
    });
    assert.ok(changes.changed > 0 && changes.jumpRatio < .01, 'expected subtle movement without a shadow flash');
    const firstPrint = await page.evaluate(async () => {
      document.querySelector('.access-preview__btn').click();
      const deadline = performance.now() + 4000;
      while (performance.now() < deadline) {
        await new Promise(requestAnimationFrame);
        const canvas = document.querySelector('.specimen-rack canvas');
        if (!canvas) continue;
        const pixels = canvas.getContext('2d').getImageData(canvas.width * .49 - 55, canvas.height / 2 - 55, 110, 110).data;
        let ink = 0;
        for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 1] < 125 && pixels[i + 3] > 150) ink++;
        return ink;
      }
      return 0;
    });
    assert.ok(firstPrint > 80, 'first rack frame should inherit the decoded print');
    await assertPainted(page, 'preview');
    await page.getByRole('button', { name: '退出' }).click();
    await page.waitForURL((target) => target.pathname.endsWith('/login'));
    await page.getByRole('button', { name: '进入' }).click();
    await page.waitForFunction(() => document.querySelector('.access-message')?.textContent.includes('请填写用户名和密码'));

    await page.getByLabel('用户名').fill('p1tester');
    assert.equal(await page.getByLabel('确认密码').isDisabled(), true);
    await page.getByLabel('密码', { exact: true }).fill('wrong-password');
    await page.getByRole('button', { name: '进入' }).click();
    await page.waitForFunction(() => document.querySelector('.access-message')?.textContent.includes('密码错误'));
    assert.equal(await page.locator('.access-submit').isEnabled(), true);

    await page.getByLabel('密码', { exact: true }).fill('p1-test-pass');
    await page.getByRole('button', { name: '进入' }).click();
    await page.waitForURL((target) => target.pathname.endsWith('/roster'));
    await page.waitForSelector('.specimen');
    assert.equal(await page.locator('.account-name').innerText(), 'p1tester');
    assert.equal(await page.locator('.era-button').count(), 1);
    assert.equal(await page.locator('.era-button').innerText(), '太平');
    assert.match(await page.locator('.subjects-head .source-tag').innerText(), /已连接/);
    assert.equal(await page.evaluate(() => localStorage.getItem('token')), token);
    assert.equal(await page.evaluate(() => localStorage.getItem('role')), 'user');

    assert.equal(await page.locator('.health').textContent(), '○○○○·');
    const era = page.locator('.era-button');
    for (const [value, label] of [[1, '升平'], [2, '衰乱'], [0, '太平']]) {
      const request = page.waitForRequest(req => req.url().endsWith('/skill?strength=' + value));
      await era.click();
      await request;
      await page.waitForFunction(name => document.querySelector('.era-button')?.textContent === name, label);
    }
    failSwitch = true;
    await era.click();
    await page.getByText('切换纪元失败，保留当前资料').waitFor();
    assert.equal(await era.innerText(), '太平');
    assert.equal(await era.isEnabled(), true);
    failSwitch = false;

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.account-name');
    assert.equal(await page.locator('.account-name').innerText(), 'p1tester');
    assert.ok(await page.locator('.specimen').count() > 0);

    await page.goto(urlFor('tokens/term-fixed/' + termId), { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.specimen-file h1');
    assert.equal(await page.locator('.specimen-file h1').innerText(), '询问');
    assert.equal(detailAuth.startsWith('Bearer '), true, 'token detail request should carry the session token');
    await page.waitForSelector('.record-match [data-term="ask"]');
    assert.ok((await page.locator('.record-match__body').nth(1).innerText()).length > 350);
    const inner = page.locator('.record-match [data-term="if"] [data-term="roleDefault"]');
    await inner.hover();
    await page.getByRole('tab', { name: /程序引用/ }).press('ArrowRight');
    assert.equal(await page.locator('[role="tab"]:focus').getAttribute('id'), 'record-tab-logs');
    await page.waitForSelector('.log-row');
    assert.match(await page.locator('.log-row').first().innerText(), /update/i);
    await page.getByRole('tab', { name: /同内容词元/ }).click();
    assert.equal(await page.locator('.peer-row.is-current').count(), 1);

    forceUnauthorized = true;
    await page.goto(urlFor('tokens/term-fixed/' + termId), { waitUntil: 'domcontentloaded' });
    await page.waitForURL((target) => target.pathname.endsWith('/login'));
    assert.equal(await page.evaluate(() => localStorage.getItem('token')), null);
    forceUnauthorized = false;
    await page.getByLabel('用户名').fill('p1tester');
    await page.getByLabel('密码', { exact: true }).fill('p1-test-pass');
    await page.getByRole('button', { name: '进入' }).click();
    await page.waitForURL((target) => target.pathname.endsWith('/tokens/term-fixed/' + termId));
    await page.waitForSelector('.specimen-file h1');
    assert.equal(await page.locator('.specimen-file h1').innerText(), '询问');

    await page.getByRole('button', { name: '退出' }).click();
    await page.waitForURL((target) => target.pathname.endsWith('/login'));
    assert.equal(await page.evaluate(() => localStorage.getItem('token')), null);

    const username = page.locator('#access-username');
    const loginPosition = await username.boundingBox();
    await page.getByRole('tab', { name: '创建账号' }).click();
    await page.locator('.confirm-slot').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
    assert.ok(Math.abs((await username.boundingBox()).y - loginPosition.y) < 1, 'registration shifted the username field');
    await page.getByLabel('用户名').fill('newuser');
    await page.getByLabel('密码', { exact: true }).fill('new-password');
    await page.getByLabel('确认密码').fill('different');
    await page.getByRole('button', { name: '提交注册' }).click();
    await page.waitForFunction(() => document.querySelector('.access-message')?.textContent.includes('两次密码不一致'));
    await page.getByLabel('确认密码').fill('new-password');
    await page.getByRole('button', { name: '提交注册' }).click();
    await page.waitForFunction(() => document.querySelector('.access-message')?.textContent.includes('注册成功，待审核'));
    assert.equal(registered, true);
    assert.equal((await page.locator('.access-console__title').innerText()).replace(/\s/g, ''), '登录');

    assert.deepEqual(errors.filter((entry) => !entry.includes('401 (Unauthorized)')), []);
    console.log('ok - login, session, real-shaped API loading, token detail, expiry, logout, register');
  } finally {
    await context.close();
  }
}

async function testSubjectsAndPreferences(browser) {
  const { context, page, errors } = await openPage(browser);
  try {
    await enterPreview(page);
    assert.equal(await page.locator('.specimen').count(), 2);
    assert.equal(await page.locator('.dossier h2').innerText(), '陈胜/吴广');
    assert.equal(await page.locator('.dossier h2').getAttribute('aria-label'), '陈胜/吴广 · 君主');
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('.dossier__title').innerText(), '鸿鹄之志');
    assert.equal(await page.locator('.health').textContent(), '○○○○');
    assert.equal(await page.locator('.term-link[title]').count(), 0);
    assert.match(await page.locator('.skill-record').nth(1).innerText(), /^狐鸣/);
    const bodies = page.locator('.skill-record__body');
    assert.match(await bodies.first().textContent(), /^锁定技，/);
    assert.match(await bodies.nth(1).textContent(), /^君主技，/);
    assert.equal(await bodies.nth(1).getByRole('button', { name: '君主技', exact: true }).count(), 1);
    assert.equal(await page.locator('.dossier h2').getAttribute('class'), 'is-dominator');
    await page.waitForSelector('.faction-tab.is-current', { state: 'visible', timeout: 1500 });
    assert.equal(await page.locator('.faction-tab.is-current').innerText(), '赤\n02');
    const production = await page.locator('a[href*="openPanel=panel_draft"]').getAttribute('href');
    const destination = new URL(production, base);
    const response = await page.request.get(destination.href, { maxRedirects: 0 });
    assert.equal(response.status(), 200);
    assert.equal(new URL(response.url()).searchParams.get('openPanel'), 'panel_draft');
    assert.match(await response.text(), /function\/main_entry\.js/);
    assert.equal(await page.title(), 'Document丨将池');

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.evaluate(() => document.fonts.ready);
    const rack = page.locator('.rack-view');
    const bounds = await rack.boundingBox();
    await page.locator('.rack-pager button').last().click();
    await page.waitForFunction(() => document.querySelector('.dossier h2').textContent === '田忌/孙膑');
    assert.equal(await page.locator('.dossier h2 .term-link').evaluate(n => getComputedStyle(n).backgroundImage), 'none');
    assert.deepEqual(await rack.boundingBox(), bounds);
    await page.locator('.rack-pager button').first().click();
    await page.waitForFunction(() => document.querySelector('.dossier h2').textContent === '陈胜/吴广');

    await page.locator('.page-title').click();
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(() => document.querySelector('.dossier h2')?.textContent === '玄奘');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.querySelector('.dossier h2')?.textContent === '李耳');
    assert.equal(await page.locator('.specimen[aria-pressed=true]:focus').count(), 1);
    assert.equal(await page.locator('.specimen').count(), 4);

    await page.locator('.subject-search input').fill('李耳');
    await page.waitForFunction(() => {
      return document.querySelectorAll('.specimen').length === 1
        && document.querySelector('.dossier h2')?.textContent === '李耳';
    });
    await page.locator('.subject-search__clear').click();
    await page.waitForFunction(() => document.querySelectorAll('.specimen').length === 4);
    await page.locator('.faction-tab').first().click();
    await page.waitForFunction(() => {
      return document.querySelectorAll('.specimen').length === 2
        && document.querySelector('.dossier h2')?.textContent === '陈胜/吴广';
    });

    const active = page.locator('.specimen[aria-pressed=true]');
    await active.hover({ trial: true });
    const card = await active.boundingBox();
    assert.ok(card);
    await page.mouse.move(card.x + card.width * 0.82, card.y + card.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(card.x + card.width * 0.15, card.y + card.height * 0.5, { steps: 8 });
    await page.mouse.up();
    await page.waitForFunction(() => document.querySelector('.dossier h2')?.textContent === '田忌/孙膑');

    await page.locator('.dossier__save').click();
    assert.equal(await page.locator('.dossier__save').getAttribute('aria-pressed'), 'true');
    await page.locator('.saved-toggle').click();
    await page.waitForFunction(() => document.querySelectorAll('.specimen').length === 1);
    assert.equal(await page.locator('.dossier h2').innerText(), '田忌/孙膑');
    await page.locator('.saved-toggle').click();
    await page.waitForFunction(() => document.querySelectorAll('.specimen').length === 2);
    assert.ok(await page.locator('.skill-record').count() > 0);

    const selected = await page.locator('.dossier h2').innerText();
    await page.locator('.page-title').focus();
    const beforeThemeShortcut = await page.evaluate(() => document.documentElement.dataset.theme);
    const cycle = ['light', 'dark', 'suya', 'elegant'];
    const expectedThemeShortcut = cycle[(cycle.indexOf(beforeThemeShortcut) + 1) % cycle.length];
    await page.keyboard.press('T');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), expectedThemeShortcut);
    await page.locator('.subject-search input').focus();
    await page.keyboard.press('T');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), expectedThemeShortcut);
    await page.locator('.theme-trigger').click();
    await page.keyboard.press('ArrowDown');
    await page.waitForSelector('.menu-option:focus');
    assert.equal(await page.locator('.dossier h2').innerText(), selected);
    await page.keyboard.press('Escape');
    await page.waitForSelector('.theme-trigger:focus');
    const focusStyle = await page.locator('.theme-trigger').evaluate(element => {
      const style = getComputedStyle(element);
      return { outlineStyle: style.outlineStyle, boxShadow: style.boxShadow };
    });
    assert.equal(focusStyle.outlineStyle, 'none');
    assert.notEqual(focusStyle.boxShadow, 'none');
    for (const [label, key] of [['浅色', 'light'], ['典雅', 'elegant'], ['深色', 'dark'], ['素雅', 'suya']]) {
      await page.getByRole('button', { name: '主题' }).click();
      await page.getByRole('menuitemradio', { name: label }).click();
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), key);
    }
    assert.equal(await page.evaluate(() => localStorage.getItem('theme')), 'suya');

    await page.getByRole('button', { name: '切换语言' }).click();
    assert.equal(await page.locator('.page-title').innerText(), 'Roster');
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
    await page.getByRole('button', { name: 'Switch language' }).click();
    assert.equal(await page.locator('.page-title').innerText(), '将池');

    assert.equal(await page.evaluate(() => document.querySelectorAll('button button').length), 0);
    await saveShot(page, 'subjects');
    assert.deepEqual(errors, []);
    console.log('ok - subject rack, keyboard, swipe, search, favorites, skills, themes, language');
  } finally {
    await context.close();
  }
}

async function testNestedTokens(browser) {
  const { context, page, errors } = await openPage(browser, { reducedMotion: 'reduce', hasTouch: true });
  try {
    await enterPreview(page);
    const body = page.locator('.skill-record__body').first();
    const word = text => body.getByText(text, { exact: true }).first();
    const ink = locator => locator.evaluate(async el => {
      await Promise.all(el.getAnimations().map(animation => animation.finished));
      return getComputedStyle(el).backgroundColor;
    });
    const clear = 'rgba(0, 0, 0, 0)';
    const skill = word('狐鸣');
    assert.equal(await skill.evaluate(el => el.closest('.term-link').textContent), '狐鸣');
    assert.equal(await page.locator('button button, .term-link[title]').count(), 0);
    await skill.hover();
    assert.ok(await page.locator('.dossier .term-link').evaluateAll(nodes => nodes.every(el => {
      const style = getComputedStyle(el);
      return style.borderBottomWidth === '0px' && !style.textDecorationLine.includes('underline');
    })), 'standalone, outer and nested tokens should have no underline, including on hover');
    for (const text of ['或', '发动', '〖', '狐鸣']) assert.notEqual(await ink(word(text)), clear, text);
    assert.equal(await ink(word('摸')), clear);
    const fill = await ink(skill);
    await page.keyboard.press('t');
    assert.notEqual(await ink(skill), fill, 'hover colors follow theme without pointer movement');
    await word('发动').hover();
    assert.equal(await ink(skill), clear);
    assert.equal(await ink(word('〖')), clear);
    assert.notEqual(await ink(word('或')), clear);
    await word('你').hover();
    assert.equal(await ink(word('或')), clear);
    assert.notEqual(await ink(word('你')), await ink(word('摸')));
    assert.notEqual(await ink(word('摸')), clear);
    await skill.click({ modifiers: ['Control'] });
    await page.waitForTimeout(460);
    assert.equal(page.url(), urlFor('roster'));
    await skill.evaluate(el => {
      window.getSelection().selectAllChildren(el);
      el.click();
      window.getSelection().removeAllRanges();
    });
    assert.equal(page.url(), urlFor('roster'));

    const phrase = page.locator('.skill-record__body').nth(1).locator('[data-term="tickLimit"]').first();
    const actor = phrase.locator('[data-term="roleDefault"]');
    await actor.hover();
    for (let i = 0; i < 4; i++) {
      // Sample rendered sRGB, independent of the browser's CSS color serialization.
      const [outer, inner] = await page.evaluate(fills => {
        const ctx = document.createElement('canvas').getContext('2d');
        return fills.map(fill => {
          ctx.fillStyle = fill;
          ctx.fillRect(0, 0, 1, 1);
          return Array.from(ctx.getImageData(0, 0, 1, 1).data);
        });
      }, [await ink(phrase), await ink(actor)]);
      assert.ok(outer[1] > outer[2] && inner[2] > inner[1] && inner[2] - outer[2] >= 12,
        `Expected distinct green and blue fills in ${await page.locator('html').getAttribute('data-theme')}`);
      await page.keyboard.press('t');
    }

    const detail = async (target, key, action = el => el.click()) => {
      const collection = key === '狐鸣' ? 'skill' : 'term-fixed';
      const id = sample[collection].find(item => (item.en || item.name) === key)._id;
      await action(target);
      await page.waitForURL(urlFor('tokens/' + collection + '/' + id));
      await page.goBack();
      await body.waitFor();
      assert.equal(page.url(), urlFor('roster'));
    };
    await detail(skill, '狐鸣');
    await detail(word('〖'), 'skillQuote');
    await detail(word('发动'), 'activate');
    await detail(word('或'), 'or');
    await detail(word('两张'), 'draw');
    await detail(word('角色'), 'roleDefault', el => el.press('Enter'));
    await detail(page.locator('.skill-record__body').nth(1).getByText('阴', { exact: true }), 'yin', el => el.tap());

    for (const [part, title, en] of [['摸', '摸牌', 'draw'], ['两张', '摸牌数', 'drawQuantity'], ['陷入濒死时', '濒死者', 'whenEnteringDying']]) {
      await word(part).dblclick();
      await page.waitForURL(/\/rules\?at=/);
      assert.equal(await page.locator('.chapter.is-targeted .chapter__title').innerText(), title);
      await page.locator(`[data-term="${en}"][data-definition]:focus`).waitFor();
      await page.waitForTimeout(480);
      assert.ok(page.url().includes('/rules?at='), 'double-click must cancel detail navigation');
      await page.goBack();
      await body.waitFor();
    }
    await page.goto(urlFor('rules'));
    const role = page.locator('.chapter__body .term-link [data-term="roleDefault"]').first();
    const heading = page.locator('[data-term="roleDefault"][data-definition]').first();
    await role.hover();
    assert.notEqual(await ink(heading), clear);
    await page.mouse.move(0, 0);
    assert.equal(await ink(heading), clear);
    await role.dblclick();
    await page.locator('[data-term="roleDefault"][data-definition]:focus').waitFor();
    assert.deepEqual(errors, []);
    console.log('ok - nested token hover, detail, keyboard, touch and definition targets');
  } finally {
    await context.close();
  }
}

async function testSearchReaderAndRecords(browser) {
  const { context, page, errors } = await openPage(browser);
  try {
    await enterPreview(page);
    await page.keyboard.press('/');
    await page.waitForSelector('.query-layer');
    await page.locator('.query-field input').fill('李耳');
    await page.keyboard.press('Enter');
    await page.waitForURL((target) => target.searchParams.get('character') === '9');
    await page.waitForFunction(() => document.querySelector('.dossier h2')?.textContent === '李耳');

    await page.keyboard.press('/');
    await page.locator('.query-field input').fill('条件');
    await page.waitForSelector('.query-row');
    assert.match(await page.locator('.query-row').first().innerText(), /条件/);
    await page.keyboard.press('Enter');
    await page.waitForURL((target) => target.pathname.endsWith('/rules'));
    await page.waitForSelector('.chapter.is-targeted');
    assert.match(await page.locator('.chapter.is-targeted').innerText(), /条件/);
    assert.equal(await page.locator('.chapter').count(), 257);
    assert.equal(
      await page.locator('.chapter--root .chapter__head').first().evaluate((element) => getComputedStyle(element).display),
      'none',
    );
    await saveShot(page, 'manual');
    assert.equal(await page.locator('.chapter-slips button').count(), 13);
    await page.locator('.index-rail .reading-tabs button').nth(1).click();
    await page.waitForFunction(() => document.querySelector('.chapter-slips [aria-current]')?.textContent === '局流程');
    await page.locator('.chapter-slips button').nth(1).click();
    await page.waitForFunction(() => document.querySelector('.chapter-slips [aria-current]')?.textContent === '轮流程');
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForFunction(() => document.querySelector('.chapter-slips [aria-current]')?.textContent === '条件');

    const beforeToc = await page.evaluate(() => window.scrollY);
    await page.locator('.index-rail__search input').fill('若');
    await page.waitForFunction(() => document.querySelectorAll('.index-row').length > 3);
    await page.locator('.index-row').first().click();
    await page.waitForTimeout(700);
    const afterToc = await page.evaluate(() => window.scrollY);
    assert.ok(afterToc > beforeToc, 'TOC selection should jump into the manual');

    const count = await page.locator('.chapter__body .term-link').count();
    assert.ok(count > 20);
    const link = page.locator('.chapter__body .term-link').nth(count - 10);
    await link.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(200);
    const before = await page.evaluate(() => window.scrollY);
    await link.evaluate((element) => element.click());
    await page.waitForURL((target) => target.pathname.includes('/tokens/'));
    await page.waitForSelector('.specimen-file h1');
    assert.ok((await page.locator('.specimen-file h1').innerText()).length > 0);
    await saveShot(page, 'record');
    await page.getByRole('tab', { name: /改动记录/ }).click();
    assert.equal(await page.getByRole('tab', { name: /改动记录/ }).getAttribute('aria-selected'), 'true');
    await page.getByRole('tab', { name: /同内容词元/ }).click();
    assert.equal(await page.getByRole('tab', { name: /同内容词元/ }).getAttribute('aria-selected'), 'true');
    await page.locator('.record-back').click();
    await page.waitForURL((target) => target.pathname.endsWith('/rules'));
    await page.waitForFunction((expected) => Math.abs(window.scrollY - expected) <= 2, before);
    assert.equal(await page.evaluate(() => document.querySelectorAll('button button').length), 0);

    await page.goto(urlFor('tokens'), { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.lexicon-row');
    const preview = page.locator('.lexicon-row').nth(7);
    await preview.hover();
    await page.waitForFunction(() => document.querySelector('.inscription strong')?.textContent === '若作用域');
    const face = await page.locator('.inscription__face').boundingBox();
    await preview.click();
    await page.waitForSelector('.record-match h3 a');
    assert.deepEqual(await page.locator('.inscription__face').boundingBox(), face);
    assert.equal(await page.locator('.record-match h3 a').first().innerText(), '若……');
    await page.locator('.record-back').click();
    await page.waitForSelector('.lexicon-row:nth-child(8):focus');
    await page.locator('.lexicon-more button').click();
    const hundred = page.locator('.lexicon-row').nth(99);
    await hundred.evaluate(row => row.scrollIntoView({ block: 'end' }));
    const readingPosition = await page.evaluate(() => window.scrollY);
    await hundred.click();
    await page.waitForSelector('.specimen-file h1');
    assert.ok(await page.locator('.specimen-file').evaluate(file =>
      file.querySelector('h1').getBoundingClientRect().bottom <= file.getBoundingClientRect().bottom + 1));
    await page.locator('.record-back').click();
    await page.waitForSelector('.lexicon-row:nth-child(100):focus');
    assert.ok(Math.abs(await page.evaluate(() => window.scrollY) - readingPosition) <= 1);
    assert.equal(await page.locator('.lexicon-row').count(), 160);
    const entry = page.locator('.tool-btn--search');
    const origin = await entry.boundingBox();
    await entry.click();
    await page.waitForSelector('.query-field input:focus');
    assert.deepEqual(await entry.boundingBox(), origin);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.tool-btn--search:focus');
    await entry.click();
    await page.waitForSelector('.query-field input:focus');
    assert.equal(await page.locator('.query-row').first().getAttribute('aria-selected'), 'true');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.query-layer', { state: 'detached' });
    assert.deepEqual(await entry.boundingBox(), origin);
    await page.locator('.lexicon-search__field input').fill('作用域');
    await page.waitForURL((target) => target.searchParams.get('q') === '作用域');
    await page.waitForFunction(() => document.querySelector('.lexicon-row')?.textContent.includes('作用域'));
    assert.match(await page.locator('.lexicon-row').first().innerText(), /作用域/);
    await page.locator('.lexicon-row').first().click();
    await page.waitForURL((target) => target.pathname.includes('/tokens/term-'));
    await page.locator('.record-back').click();
    await page.waitForURL((target) => target.pathname.endsWith('/tokens') && target.searchParams.get('q') === '作用域');
    await page.waitForFunction(() => document.querySelector('.lexicon-search__field input')?.value === '作用域');

    assert.deepEqual(errors, []);
    console.log('ok - global search, TOC, manual term link, record return, lexicon state');
  } finally {
    await context.close();
  }
}

async function testMobileIndex(browser) {
  const { context, page, errors } = await openPage(browser, { viewport: { width: 371, height: 675 }, hasTouch: true });
  try {
    await enterPreview(page);
    await page.goto(urlFor('rules'), { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.chapter:not(.chapter--root)');
    await page.locator('.index-toggle').click();
    await page.waitForSelector('.index-rail.is-open');
    await page.waitForTimeout(300);
    const geometry = await page.evaluate(() => {
      const rail = document.querySelector('.index-rail.is-open').getBoundingClientRect();
      return {
        x: rail.x,
        y: rail.y,
        width: rail.width,
        bottom: rail.bottom,
        viewport: [innerWidth, innerHeight],
        overflow: document.body.style.overflow,
      };
    });
    assert.ok(Math.abs(geometry.x) <= 1 && Math.abs(geometry.y) <= 1, 'index drawer should sit at viewport origin');
    assert.ok(geometry.bottom >= geometry.viewport[1] - 1, 'index drawer should fill the mobile viewport');
    assert.equal(geometry.overflow, 'hidden');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.index-rail.is-open'));
    assert.equal(await page.evaluate(() => document.body.style.overflow), '');

    await page.goto(urlFor('tokens'), { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.lexicon-row');
    await activeNavVisible(page, 'mobile tokens');

    assert.deepEqual(errors, []);
    console.log('ok - mobile index drawer, scroll lock, active workspace link');
  } finally {
    await context.close();
  }
}

async function testViewportMatrix(browser) {
  const sizes = [[320, 675], [371, 675], [675, 371], [1180, 692], [1180, 734], [1872, 1086], [1912, 948]];
  const routes = [
    ['roster', '.specimen'],
    ['rules', '.chapter:not(.chapter--root)'],
    ['tokens', '.lexicon-row'],
    ['tokens/term-fixed/' + termId, '.specimen-file h1'],
  ];
  try {
    for (const [width, height] of sizes) {
      const { context, page, errors } = await openPage(browser, {
        viewport: { width, height },
        reducedMotion: 'reduce',
      });
      const login = await context.newPage();
      login.setDefaultTimeout(10000);
      const loginErrors = [];
      login.on('pageerror', (error) => loginErrors.push('pageerror: ' + error.message));
      login.on('console', (message) => { if (message.type() === 'error') loginErrors.push('console: ' + message.text()); });
      const label = `${width}x${height}`;
      try {
        await enterPreview(page);
        for (const [route, selector] of routes) {
          await page.goto(urlFor(route), { waitUntil: 'domcontentloaded' });
          await page.waitForSelector(selector);
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(180);
          await noOverflow(page, `${label} ${route}`);
          await activeNavVisible(page, `${label} ${route}`);
          if (route === 'rules') assert.equal(await page.locator('.chapter').count(), 257);
          if (route === 'roster') {
            assert.ok(await page.locator('.specimen').count() >= 2);
            await assertPainted(page, label + ' roster');
          }
          if (route === 'tokens') assert.ok(await page.locator('.lexicon-row').count() > 0);
        }

        await login.goto(urlFor('login'), { waitUntil: 'domcontentloaded' });
        await login.waitForSelector('.access-submit');
        await login.evaluate(() => document.fonts.ready);
        await noOverflow(login, `${label} login`);
        await assertPainted(login, label + ' login');
        const submit = await login.locator('.access-submit').boundingBox();
        assert.ok(submit && submit.x >= 0 && submit.x + submit.width <= width + 1, `${label}: login submit is clipped`);
        assert.deepEqual(errors, []);
        assert.deepEqual(loginErrors, []);
      } finally {
        await context.close();
      }
    }
    console.log('ok - seven viewport sizes with no page overflow and active index in view');
  } finally {
    // The error is surfaced by each inner assertion; nothing to clean up here.
  }
}

(async () => {
  await ensureServer();
  const browser = await chromium.launch({ executablePath: executablePath(), headless: true });
  try {
    await testNestedTokens(browser);
    await testAuthAndApi(browser);
    await testSubjectsAndPreferences(browser);
    await testSearchReaderAndRecords(browser);
    await testMobileIndex(browser);
    await testViewportMatrix(browser);
    console.log('browser checks passed');
  } finally {
    await browser.close();
    if (server) server.kill();
  }
})().catch((error) => {
  console.error(error);
  if (server) server.kill();
  process.exitCode = 1;
});
