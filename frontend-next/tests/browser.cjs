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

async function answerDecision(page, accept = false) {
  const dialog = page.getByRole('alertdialog');
  const buttons = dialog.getByRole('button');
  await dialog.waitFor();
  assert.ok(await buttons.first().evaluate(el => el === document.activeElement), 'default to non-destructive action');
  await (accept ? buttons.last() : buttons.first()).click();
  await dialog.waitFor({ state: 'detached' });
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

async function assertMotionEndStable(page, label, track, travel, travelTargets, clip) {
  const motions = await page.evaluateHandle(() => document.body.getAnimations({ subtree: true })
    .filter(a => Number.isFinite(a.effect?.getComputedTiming().endTime) && a.playState !== 'finished')
    .map(a => {
      a.pause();
      return { animation: a, end: a.effect.getComputedTiming().endTime, elapsed: a.currentTime || 0 };
    }));
  try {
    const ends = await motions.evaluate((items, selector) => {
      const origin = Math.max(0, ...items.map(item => item.elapsed));
      for (const item of items) {
        item.offset = origin - item.elapsed;
        item.at = Math.round((item.end + item.offset) * 1000) / 1000;
      }
      const steps = items.filter(item => selector && item.animation.effect.target?.closest(selector));
      if (selector && !steps.length) throw new Error('No active motion in ' + selector);
      const times = steps.map(item => item.at);
      if (items.length) times.push(Math.max(...items.map(item => item.at)));
      return [...new Set(times)].sort((a, b) => a - b);
    }, track);
    if (track === '.dial-stone') await motions.evaluate(items => {
      const stone = document.querySelector('.dial-stone');
      const controls = document.querySelector('.skill-seals');
      const motion = items.find(item => item.animation.effect.target === stone);
      const imprint = stone.querySelector('.dial-imprint');
      const mark = imprint.querySelector('[data-active=true]');
      const reveal = [];
      for (let t = 0; t < motion.at; t += 16) {
        for (const { animation, offset, end } of items) animation.currentTime = Math.max(0, Math.min(end, t - offset));
        if (getComputedStyle(mark).scale !== 'none') throw new Error('Imprint scales independently of the jade');
        reveal.push(parseFloat(getComputedStyle(imprint).maskPosition));
        if (+getComputedStyle(controls).opacity > .05 && controls.getBoundingClientRect().top < stone.getBoundingClientRect().bottom) {
          throw new Error('Skill filters crossed the moving jade');
        }
      }
      if (reveal[0] !== 100 || reveal.at(-1) >= 25 || !reveal.some(v => v > 30 && v < 70)) {
        throw new Error('Expected a gradual imprint reveal as the jade settles');
      }
    });
    if (track === '.cards-page') await motions.evaluate(items => {
      const deals = items.filter(({ animation }) => animation.animationName === 'deal');
      if (!deals.length || deals.length !== document.querySelectorAll('.hand-face').length) throw new Error('Missing hand motion');
      for (const { animation, end } of deals) {
        const tag = animation.effect.target;
        const face = tag.firstElementChild;
        const frames = [0, .4, .8, .99].map(at => {
          animation.currentTime = at * end;
          const { width, height, y } = face.getBoundingClientRect();
          const angle = parseFloat(getComputedStyle(tag).rotate) * Math.PI / 180;
          // A rigid face changes its projected width and height as it opens.
          const c = Math.cos(angle), s = Math.abs(Math.sin(angle));
          const w = face.offsetWidth, h = face.offsetHeight;
          if (Math.abs(width - w*c - h*s) > 1 || Math.abs(height - h*c - w*s) > 1) throw new Error('Stretched tag');
          return { w, h, y, angle };
        });
        if (frames.some(r => r.w !== frames[0].w || r.h !== frames[0].h || !Number.isFinite(r.angle))
          || frames[0].y === frames.at(-1).y) throw new Error('Cards must move without stretching');
        if (frames.at(-1).angle && frames[0].angle === frames.at(-1).angle) throw new Error('Tag did not unfold');
      }
    });
    // Track all six tags, including the longer stroke of the initial selection.
    if (travel) await motions.evaluate((items, { entering, selectors }) => {
      const targets = selectors ?? (entering
        ? Array.from({ length: 6 }, (_, i) => '.catalog-leaves button:nth-child(' + (i + 1) + ') b')
        : ['[aria-pressed=true] .leaf-face', '.catalog-row[aria-current] span', '.catalog-field > span', '.catalog-cite a']);
      const nodes = targets.map(selector => document.querySelector(selector));
      const start = nodes.map(node => node.getBoundingClientRect());
      const positions = [];
      const stop = Math.max(...items.map(item => item.at));
      // Navigation can already be running when the new page mounts.
      const begin = entering ? Math.min(...items.filter(({ animation }) =>
        animation.effect.target.closest('.catalog-leaves')).map(item => item.offset)) : 0;
      for (let t = begin; t <= stop + 16; t += 16) {
        for (const { animation, offset, end } of items) {
          animation.currentTime = Math.max(0, Math.min(end, t - offset));
        }
        if (entering && nodes.some((node, i) => Math.abs(node.getBoundingClientRect().left - start[i].left) > .01)) {
          throw new Error('A tag drifted sideways during entrance');
        }
        positions.push(nodes.map(node => node.getBoundingClientRect().top));
      }
      for (const [i, name] of targets.entries()) {
        const remaining = positions.map(row => Math.abs(row[i] - positions.at(-1)[i]));
        if (entering) {
          const steps = positions.slice(1).map((row, j) => positions[j][i] - row[i]);
          if (steps.some((v, j) => v < -.01 || (j && v - steps[j - 1] > .15))) {
            throw new Error(name + ': interrupted entrance: ' + steps);
          }
        }
        const lastPixel = remaining.findIndex(d => d <= 1);
        const settled = remaining.findIndex(d => d === 0);
        if (remaining[0] < 2 || settled - lastPixel > 3) {
          throw new Error(name + ': expected continuous travel through the final pixel: ' + remaining);
        }
      }
    }, { entering: travel === 'leaves', selectors: travelTargets });
    for (const at of ends) {
      // Freeze concurrent tracks at this boundary. Only release the tracks ending here.
      const frame = async complete => {
        await motions.evaluate(async (items, { at, complete }) => {
          for (const { animation, at: stop, offset } of items) {
            if (animation.playState === 'finished') continue;
            if (stop < at || (complete && stop === at)) animation.finish();
            else animation.currentTime = Math.max(0, at - offset - 1);
          }
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        }, { at, complete });
        return (await page.screenshot({ clip })).toString('base64');
      };
      const lastMotion = await frame(false);
      const completed = await frame(true);
      const stable = await page.evaluate(async frames => {
        const pixels = await Promise.all(frames.map(async source => {
          const image = new Image();
          image.src = 'data:image/png;base64,' + source;
          await image.decode();
          const canvas = new OffscreenCanvas(image.width, image.height);
          const context = canvas.getContext('2d');
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, image.width, image.height).data;
        }));
        return pixels[0].every((value, index) => Math.abs(value - pixels[1][index]) <= 6);
      }, [lastMotion, completed]);
      assert.ok(stable, `${label}: visible change at ${at}ms between last motion and completed frame`);
    }
  } finally { await motions.dispose(); }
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
  let registered = false;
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
    if (endpoint === '/skill' && failSwitch) return json(200, null);
    if (endpoint === '/card') return json(200, [...sample.card, ...Array.from({ length: 97 }, (_, i) => ({
      _id: 'custom-' + i, en: 'demoCard' + i, cn: i === 1 ? '长牌名测试青龙偃月刀' : '试牌' + i, type: i % 2 ? '装备牌' : '装备',
    }))]);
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
    await page.locator('.account-block').click();
    await page.locator('.menu-exit').click();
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
    const hand = page.locator('.hand-cards button:not([inert])');
    await page.locator('.work-link[href$="/tokens"]').click();
    await page.locator('.work-link.is-current').hover();
    await page.mouse.wheel(0, 100);
    await page.waitForURL(urlFor('rules')); // No admin or external page in the user's wheel cycle.
    await page.locator('.work-link[href$="/cards"]').click();
    await hand.first().waitFor();
    assert.equal(await hand.count(), 5);
    await assertMotionEndStable(page, 'full hand', '.cards-page');
    const checkTags = () => hand.evaluateAll(tags => {
      for (const tag of tags) {
        const board = tag.querySelector('.leaf-board');
        if (getComputedStyle(board).getPropertyValue('--cap-height') !== '0%' ||
          getComputedStyle(board, '::after').content !== 'none' ||
          getComputedStyle(tag, '::after').content !== 'none') throw new Error('Unexpected lacquer, hole or foot');
        const title = tag.querySelector('.hand-title');
        if (title.scrollHeight > title.clientHeight + 1 || title.clientHeight > tag.offsetHeight * .83) {
          throw new Error('Clipped name: ' + title.textContent);
        }
        const centre = (title.offsetTop + title.offsetHeight / 2) / tag.offsetHeight;
        if (centre < .49 || centre > .58 || title.offsetTop + title.offsetHeight > tag.offsetHeight * .94) {
          throw new Error('Unbalanced inscription: ' + title.textContent);
        }
        if (title.textContent === '杀' && centre < .56) throw new Error('Short inscription lost its offset');
        const r = title.getBoundingClientRect();
        const angle = parseFloat(getComputedStyle(tag.querySelector('.hand-deal')).rotate) * Math.PI / 180;
        for (const edge of [.1, .5, .9]) {
          const x = r.left + r.width / 2 - Math.tan(angle) * (edge - .5) * r.height;
          if (document.elementFromPoint(x, r.top + r.height * edge)?.closest('button') !== tag) throw new Error('Occluded tag');
        }
      }
    });
    for (const [width, height] of [[320, 675], [1004, 1000], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await checkTags();
    }
    const w = await hand.first().evaluate(el => el.offsetWidth);
    await page.getByRole('button', { name: '下一组牌' }).click();
    await page.locator('.card-name h2').filter({ hasText: /^试牌2$/ }).waitFor();
    await hand.first().press('End');
    await page.waitForFunction(() => document.activeElement?.textContent === '试牌96');
    assert.equal(await hand.count(), 5);
    assert.equal(await hand.first().evaluate(el => el.offsetWidth), w);
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.activeElement?.textContent === '杀');
    const types = page.getByRole('group', { name: '牌的类型' });
    const category = name => types.getByRole('button', { name, exact: true });
    assert.deepEqual(await types.locator('button').allTextContents(), ['全部', '基本牌', '锦囊牌', '装备牌']);
    await category('基本牌').click();
    await page.waitForFunction(() => document.querySelectorAll('.hand-cards button:not([inert])').length === 2);
    assert.deepEqual(await hand.allTextContents(), ['杀', '闪']);
    await category('装备牌').press('Enter');
    await page.locator('.card-name h2').filter({ hasText: /^试牌0$/ }).waitFor();
    assert.match(await page.locator('.hand .reading-meta').innerText(), /01 \/ 97 张/);
    await hand.first().press('PageDown');
    await page.locator('.card-name h2').filter({ hasText: /^试牌5$/ }).waitFor();
    await page.keyboard.press('End');
    await page.waitForFunction(() => document.activeElement?.textContent === '试牌96');
    assert.equal(await hand.count(), 2);
    assert.equal(await hand.first().evaluate(el => el.offsetWidth), w);
    assert.equal(await category('装备牌').getAttribute('aria-pressed'), 'true');
    await category('锦囊牌').click();
    await page.locator('.hand-find input').fill('pdzs');
    await page.locator('.card-name h2').filter({ hasText: '普度众生' }).waitFor();
    await page.locator('.hand-find input').fill('shan');
    await page.locator('.hand-stage [role=status]').waitFor();
    await category('全部').click();
    await page.locator('.card-name h2').filter({ hasText: '闪' }).waitFor();
    assert.equal(await page.locator('.hand-find input').inputValue(), 'shan');
    await page.locator('.card-reference').click();
    await page.locator('.card-name h2').filter({ hasText: '杀' }).waitFor();
    await page.locator('.work-link[href$="/roster"]').click();
    await page.waitForSelector('.specimen');

    await page.locator('.account-block').click();
    await page.locator('.menu-exit').click();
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
    console.log('ok - login, session, real-shaped API loading, logout, register');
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
    assert.equal(await page.locator('.work-link[href$="/draft"]').count(), 1);
    assert.equal(await page.locator('.work-link[href$="/permissions"]').count(), 1);
    const production = await page.locator('a[href*="openPanel=panel_game"]').getAttribute('href');
    const destination = new URL(production, base);
    const response = await page.request.get(destination.href, { maxRedirects: 0 });
    assert.equal(response.status(), 200);
    assert.equal(new URL(response.url()).searchParams.get('openPanel'), 'panel_game');
    assert.match(await response.text(), /function\/main_entry\.js/);
    assert.equal(await page.title(), 'Document丨将池');

    // Fractional grid edges can span a different number of pixels than rounded clientHeight.
    await page.setViewportSize({ width: 1912, height: 948 });
    const rackCanvas = page.locator('.specimen-rack:not([data-entering]) canvas');
    const raster = await rackCanvas.evaluate(canvas => new Promise(resolve => {
      const observer = new ResizeObserver(([entry]) => {
        observer.disconnect();
        const size = entry.devicePixelContentBoxSize[0];
        resolve({ actual: [canvas.width, canvas.height], expected: [size.inlineSize, size.blockSize] });
      });
      observer.observe(canvas);
    }));
    assert.deepEqual(raster.actual, raster.expected, 'jade inscriptions must not be resampled');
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
    await page.route('**/base/announcements.json', route => route.fulfill({ json: {} }), { times: 1 });
    await page.locator('.account-block').click();
    const currentTheme = page.getByRole('radio', { checked: true });
    await currentTheme.focus();
    await page.keyboard.press('ArrowDown');
    assert.ok(await currentTheme.evaluate(el => el === document.activeElement));
    assert.notEqual(await page.evaluate(() => document.documentElement.dataset.theme), expectedThemeShortcut);
    assert.equal(await page.locator('.dossier h2').innerText(), selected);
    for (const [label, key] of [['浅色', 'light'], ['典雅', 'elegant'], ['深色', 'dark'], ['素雅', 'suya']]) {
      await page.getByRole('radio', { name: label }).click();
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), key);
    }
    assert.equal(await page.evaluate(() => localStorage.getItem('theme')), 'suya');

    await page.getByRole('button', { name: '切换语言' }).click();
    assert.equal(await page.locator('.page-title').innerText(), 'Roster');
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
    await page.getByRole('button', { name: 'Switch language' }).click();
    assert.equal(await page.locator('.page-title').innerText(), '将池');
    const escape = () => page.keyboard.press('Escape');
    await page.locator('[data-open=news]').click();
    await page.locator('.window-menu [role=alert] button').click();
    await page.locator('.menu-release').first().waitFor();
    await page.locator('.news-pages').hover();
    await page.mouse.wheel(0, 420);
    await page.waitForFunction(() => document.querySelector('.news-pages')?.scrollTop > 0);
    assert.equal(page.url().split('?')[0], urlFor('roster'));
    const news = page.locator('.news-pages');
    const releases = require('../../base/announcements.json').announcements;
    assert.equal(await news.locator('article').count(), releases.length);
    assert.equal(await news.locator('li').count(), releases.flatMap(r => r.changes).length);
    const position = await news.evaluate(el => el.scrollTop);
    await escape();
    await page.locator('[data-open=news]').click();
    assert.equal(await news.evaluate(el => el.scrollTop), position);
    const find = page.locator('.news-head input');
    await find.fill('2025-11-11');
    assert.equal(await news.locator('article').count(), releases.filter(r => r.date === '2025-11-11').length);
    assert.equal(await news.locator('h3 small').last().innerText(), '重要');
    await find.fill('Header 区域滚轮');
    assert.equal(await news.locator('h4').first().innerText(), '优化');
    assert.equal(await news.evaluate(el => el.scrollTop), 0);
    await page.locator('.menu-top button').last().click();
    await page.locator('.window-menu').waitFor({ state: 'detached' });
    await page.locator('.account-block').click();
    await page.locator('[data-open=news]').click();
    assert.equal(await find.inputValue(), 'Header 区域滚轮');
    await find.fill('不存在的公告标题');
    await news.getByRole('status').waitFor();
    await escape();
    assert.equal(await find.inputValue(), '');
    assert.equal(await news.locator('article').count(), releases.length);
    await escape();
    await page.locator('[data-open=news]:focus').waitFor();
    await page.locator('[data-open=settings]').click();
    await page.locator('.menu-settings select').selectOption('Y');
    await page.locator('.menu-settings input').check();
    await escape();
    await page.locator('[data-open=settings]:focus').waitFor();
    await escape();
    await page.locator('.window-menu').waitFor({ state: 'detached' });
    await page.locator('.account-block:focus').waitFor();
    assert.ok(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor === getComputedStyle(document.body).backgroundColor));
    await page.keyboard.press('T');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'suya');
    await page.keyboard.press('Y');
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'elegant');
    assert.ok(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor === getComputedStyle(document.body).backgroundColor));
    await page.locator('.account-block').click();
    await page.locator('[data-open=settings]').click();
    assert.equal(await page.locator('.menu-settings select').inputValue(), 'Y');
    assert.ok(await page.locator('.menu-settings input').isChecked());
    await page.locator('.menu-settings button').click();
    assert.equal(await page.locator('.menu-settings select').inputValue(), 'T');
    assert.equal(await page.evaluate(() => localStorage.getItem('card_token_detail_close_on_return')), null);
    await escape();
    await page.locator('[data-open=settings]:focus').waitFor();
    await page.mouse.click(8, 8);
    await page.locator('.window-menu').waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => document.querySelectorAll('button button').length), 0);
    await saveShot(page, 'subjects');
    assert.deepEqual(errors, []);
    console.log('ok - subject rack, keyboard, swipe, search, favorites, skills, themes, language');
  } finally {
    await context.close();
  }
}

async function openDetail(context, action) {
  const pending = context.waitForEvent('page');
  await action();
  const detail = await pending;
  await detail.waitForURL(url => url.pathname.startsWith('/next/tokens/'), { waitUntil: 'commit' });
  await detail.locator('.folio-id h1').waitFor({ timeout: 10000 });
  const [collection, id] = new URL(detail.url()).pathname.split('/').slice(-2);
  const params = new URL(detail.url()).searchParams;
  params.set('collection', collection);
  params.set('id', id);
  await detail.close();
  return params;
}

async function testTokenReader(browser) {
  const { context, page, errors } = await openPage(browser, { viewport: { width: 1180, height: 692 } });
  const heading = page.locator('.folio-id h1');
  const body = page.locator('.folio-body');
  const heng = page.locator('.folio-heng');
  const tabs = heng.locator('button');
  const path = (group, row) => urlFor('tokens/' + group + '/' + row._id);
  const ask = sample['term-fixed'].find(t => t._id === termId);
  const draw = sample['term-fixed'].find(t => t.en === 'draw');
  try {
    await enterPreview(page);
    await page.goto(path('term-fixed', draw));
    await heading.waitFor();
    await page.evaluate(() => document.fonts.ready);
    await assertMotionEndStable(page, 'token reader', '.folio');
    const geometry = () => tabs.evaluateAll(buttons => buttons.map(button => {
      const label = button.querySelector('b').getBoundingClientRect();
      const cord = getComputedStyle(button, '::before');
      return [label.y, parseFloat(cord.height)];
    }));
    const resting = await geometry();
    await tabs.last().hover();
    await assertMotionEndStable(page, 'reader category hover', '.folio-heng', 'top', ['.folio-heng button:last-child b']);
    const hover = await geometry();
    assert.deepEqual(hover.slice(0, 2), resting.slice(0, 2));
    assert.ok(hover[2][0] > resting[2][0] && hover[2][1] > resting[2][1]);
    assert.equal(await heading.innerText(), draw.cn);
    assert.ok((await body.innerText()).includes('摸牌数'));
    await body.evaluate(el => { el.scrollTop = 185; });
    await tabs.last().click();
    await assertMotionEndStable(page, 'reader category selection', '.folio-heng');
    const selected = await geometry();
    assert.deepEqual(selected[0], resting[0]);
    assert.ok(selected[2][0] > hover[2][0] && selected[2][1] > hover[2][1]);
    assert.match(await body.innerText(), /离线样本/);
    await tabs.last().press('ArrowLeft');
    assert.equal(await body.evaluate(el => el.scrollTop), 185);
    await tabs.nth(1).hover();
    await page.mouse.wheel(0, -100);
    await heng.locator('button:first-child[aria-pressed=true]').waitFor();
    await page.keyboard.press('t');
    await page.locator('html[data-theme=elegant]').waitFor();
    await page.keyboard.press('?');
    await page.locator('.folio-tools [role=status]').waitFor();
    await page.keyboard.press('Escape');
    await page.goto(urlFor('tokens?type=term-fixed&q=ask'));
    await page.locator('.catalog-actions a').click();
    await heading.waitFor();
    assert.equal(await heading.innerText(), ask.cn);
    assert.equal(await body.locator('.folio-passage').count(), 2);
    await body.locator('.term-link:not([data-reading])').first().press('Enter');
    await page.waitForURL(url => !url.pathname.endsWith(termId));
    await page.locator('.folio-tools button').click();
    await page.waitForURL(path('term-fixed', ask));
    await page.locator('.folio-tools button').click();
    await page.locator('.catalog-row[aria-current]').waitFor();
    assert.equal(await page.locator('.catalog-heading input').inputValue(), 'ask');
    await page.goto(path('character', sample.character.find(c => c.name === '陈胜/吴广')));
    assert.equal(await body.locator('.health__marks').innerText().then(v => v.replace(/\s/g, '')), '○○○○');
    await body.locator('h3').getByText('狐鸣').click();
    await page.waitForURL(path('skill', sample.skill.find(s => s.name === '狐鸣')));
    assert.match(await body.innerText(), /君主技，/);
    await page.goto(path('card', sample.card[0]));
    assert.match(await body.innerText(), /伤害/);
    await page.goto(path('card', sample.card[1]));
    assert.match(await body.innerText(), /抵消/);
    await page.goto(path('term-dynamic', sample['term-dynamic'][0]));
    assert.match(await body.innerText(), /等同于/);
    await page.goto(path('term-fixed', sample['term-fixed'].find(t => t.en === 'cardDefault')));
    await heng.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(a => a.finished)));
    for (const [width, height] of [[320,675],[371,675],[568,320],[675,371],[1180,692],[1180,734],[1872,1086],[1912,948]]) {
      await page.setViewportSize({ width, height });
      await noOverflow(page, 'detail ' + width);
      assert.ok(await heng.evaluate(el => !el.getAnimations({ subtree: true }).some(
        a => ['height', 'top'].includes(a.transitionProperty))), 'Resize must not animate cord geometry');
      const reading = await body.boundingBox();
      assert.ok(reading.width > width * (width >= 1180 ? .49 : .38) && reading.height > height * .42, 'Reading space at ' + width);
      assert.ok(await body.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      assert.ok(await tabs.evaluateAll(buttons => buttons.every((button, i) => {
        const stone = button.parentElement.getBoundingClientRect();
        const cord = getComputedStyle(button, '::before');
        const r = button.querySelector('b').getBoundingClientRect();
        return Math.abs(parseFloat(cord.top) - stone.width * [100, 56, 100][i] / 480) < 1 &&
          Math.abs(r.x + r.width / 2 - stone.x - stone.width * (i + .5) / 3) < 1 &&
          [r.top + 1, r.bottom - 1].every(y => document.elementFromPoint(r.x + r.width / 2, y)?.closest('button') === button);
      })), 'Each label hangs from its drilling and is fully clickable at ' + width);
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path('term-fixed', ask));
    await heading.waitFor();
    await tabs.last().hover();
    assert.equal(await heng.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
    await page.setViewportSize({ width: 568, height: 320 });
    assert.ok(await page.locator('.folio-index').evaluate(el => el.scrollHeight <= el.clientHeight + 1),
      'Short names use the larger heading and must still leave room for all three categories');
    await page.goto(urlFor('tokens/term-fixed/missing'));
    await page.locator('.folio-page [role=alert]').waitFor();
    await page.locator('.folio-tools button').click();
    await page.waitForURL(urlFor('tokens'));
    assert.deepEqual(errors, []);
  } finally { await context.close(); }

  const live = await openPage(browser);
  try {
    await live.page.addInitScript(token => {
      localStorage.setItem('username', 'reader');
      localStorage.setItem('token', token);
    }, fakeJwt());
    const peer = { ...ask, _id: '111111111111111111111111', cn: '另一问' };
    let calls = 0;
    await live.page.route('**/api/**', async route => {
      const url = new URL(route.request().url());
      const key = url.pathname.slice(5);
      if (key !== 'tokens/detail') return route.fulfill({ json: sample[key] });
      assert.ok(route.request().headers().authorization);
      if (!calls++) return route.fulfill({ status: 503, json: {} });
      const id = url.searchParams.get('id');
      const collection = url.searchParams.get('collection');
      const token = id === termId ? ask : peer;
      return route.fulfill({ json: { collection, id, token, semantic: { label: token.cn,
        peers: [ask, peer].map(t => ({ collection, label: t.cn, id: t._id })) },
        related: { status: 'none', matches: [] }, logs: { token: [{ type: 'update', path: 'cn', from: '问', value: '询问' }],
          related: [{ type: 'update', from: true, to: false }] } } });
    });
    await live.page.goto(path('term-fixed', ask));
    await live.page.locator('[role=alert] button').click();
    await live.page.locator('.folio-heng button').last().click();
    assert.deepEqual(await live.page.locator('.folio-diff pre').allTextContents(), ['问', '询问', 'true', 'false']);
    await live.page.locator('.folio-heng button').first().click();
    await live.page.locator('.folio-peer').click();
    await live.page.waitForURL(path('term-fixed', peer));
    assert.equal(await live.page.locator('.folio-id h1').innerText(), peer.cn);
    await live.page.goBack();
    await live.page.locator('.folio-peer').waitFor();
    assert.deepEqual(live.errors.filter(e => !e.includes('503')), []);
    console.log('ok - token detail, reading history, peer identity, live logs and suspended categories');
  } finally { await live.context.close(); }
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
      const params = await openDetail(context, () => action(target));
      assert.equal(params.get('collection'), collection);
      assert.equal(params.get('id'), id);
      assert.equal(params.get('sourcePanel'), 'panel_character');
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
    const dial = page.getByRole('slider');
    await dial.press('End');
    await page.waitForFunction(() => document.querySelector('.dial-number')?.textContent === '257');
    await dial.press('Home');
    await page.waitForFunction(() => Number(document.querySelector('.dial-number')?.textContent) <= 2);
    const pointer = await page.locator('.dial-cursor').boundingBox();
    const x = pointer.x + pointer.width, y = pointer.y;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 100, { steps: 8 });
    await page.mouse.up();
    await page.waitForFunction(() => Number(document.querySelector('.dial-number')?.textContent) > 5);
    await dial.press('ArrowDown');
    await page.waitForFunction(() => document.querySelector('.dial-number')?.textContent
      === document.querySelector('.chapter-dial canvas').getAttribute('aria-valuenow').padStart(3, '0'));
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
    const manual = await openDetail(context, () => link.evaluate(element => element.click()));
    assert.equal(manual.get('sourcePanel'), 'panel_term');
    await page.waitForFunction((expected) => Math.abs(window.scrollY - expected) <= 2, before);
    assert.equal(await page.evaluate(() => document.querySelectorAll('button button').length), 0);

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
    await entry.click();
    await page.locator('.query-field input').fill('询问');
    const result = page.locator('.query-row').filter({ hasText: 'ask' }).first();
    const params = await openDetail(context, () => result.click());
    assert.equal(params.get('id'), termId);
    assert.equal(params.get('collection'), 'term-fixed');
    const nav = page.locator('.work-link[href$="/tokens"]');
    await nav.click();
    await page.waitForSelector('.catalog-row');
    const tab = await context.newPage();
    await tab.goto(urlFor('?openPanel=panel_tokens'), { waitUntil: 'commit' });
    await tab.waitForURL(url => url.pathname === '/index.html', { waitUntil: 'commit' });
    assert.equal(new URL(tab.url()).searchParams.get('openPanel'), 'panel_tokens');
    await tab.close();
    await page.goto(urlFor('tokens/term-fixed/' + termId));
    assert.equal(await page.locator('.folio-id h1').innerText(), '询问');

    assert.deepEqual(errors, []);
    console.log('ok - global search, TOC, manual position, legacy panel and token deep links');
  } finally {
    await context.close();
  }
}

async function testCrossPageMotion(browser) {
  const { context, page, errors } = await openPage(browser, { viewport: { width: 1004, height: 840 }, deviceScaleFactor: 1.25 });
  const routes = [
    ['login', '.access-console', 'login'],
    ['roster', '.specimen', 'roster'],
    ['rules', '.chapter:not(.chapter--root)', 'rules'],
    ['skills', '.skill-article', 'skills', ['.skill-entry h2', '.skill-owners', '.skill-entry .chapter__body']],
    ['permissions', '.perm-role', 'permissions', ['.perm-role-face', '.perm-role-label']],
    ['tokens', '.catalog-row', 'tokens'],
  ];
  try {
    await page.goto(urlFor('login'), { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.access-page[data-scene-ready="true"] .access-console');
    await page.evaluate(() => document.fonts.ready);
    await assertMotionEndStable(page, 'login');
    const username = page.locator('#access-username');
    for (const action of ['blur', 'focus']) {
      await username[action]();
      assert.ok(await username.evaluate(input => input.closest('.access-field').getAnimations({ subtree: true })
        .some(animation => animation.effect.pseudoElement === '::after')), 'login underline: ' + action);
      await assertMotionEndStable(page, 'login underline: ' + action);
    }

    // Pointer tilt continues on the canvas clock while the entrance is paused.
    await page.getByRole('button', { name: '离线样本预览' }).press('Enter');
    await page.waitForURL((target) => target.pathname.endsWith('/roster'));
    await page.waitForSelector('.specimen');
    await assertMotionEndStable(page, 'roster');
    // The canvas keeps moving while the individual text fades finish.
    const dossier = await page.locator('.dossier').boundingBox();
    await page.locator('.rack-pager button').last().evaluate(button => button.click());
    await page.locator('.dossier h2').filter({ hasText: '田忌/孙膑' }).waitFor();
    await assertMotionEndStable(page, 'roster selection', '.dossier', null, null, dossier);

    for (const [route, selector, label, moving] of routes.slice(2)) {
      const enteringCatalog = route === 'tokens';
      // Catch short entrance tracks before waiting for the results and fonts.
      const track = enteringCatalog ? '.catalog' : moving && selector;
      if (track) await page.evaluate(track => {
        const observer = new MutationObserver(() => {
          const target = document.querySelector(track);
          if (!target || (track === '.catalog' && !target.querySelector('.leaf-face'))) return;
          observer.disconnect();
          for (const animation of target.getAnimations({ subtree: true })) {
            if (Number.isFinite(animation.effect?.getComputedTiming().endTime)) animation.pause();
          }
        });
        observer.observe(document.body, { childList: true, subtree: true });
      }, track);
      await page.locator(`.work-link[href$="/${route}"]`).click();
      await page.waitForSelector(selector);
      await page.evaluate(() => document.fonts.ready);
      await assertMotionEndStable(page, label, track, enteringCatalog ? 'leaves' : moving && 'top', moving);
      if (enteringCatalog) {
        const dynamic = page.locator('.catalog-leaves button').nth(2);
        const neighbors = () => page.locator('.leaf-face').evaluateAll(faces =>
          [1, 3].map(i => faces[i].getBoundingClientRect().top));
        const resting = await neighbors();
        assert.equal(resting[0], resting[1], 'the selected leaf must leave the others aligned');
        await dynamic.hover();
        await assertMotionEndStable(page, 'category hover', '.leaf-face');
        assert.deepEqual(await neighbors(), resting, 'hover must not pull adjacent leaves');
        const top = () => dynamic.locator('.leaf-face').evaluate(face => face.getBoundingClientRect().top);
        const rim = () => dynamic.locator('.leaf-board').evaluate(board => getComputedStyle(board, '::after').boxShadow);
        const preview = await top();
        const previewRim = await rim();
        await page.mouse.down();
        await page.waitForTimeout(125);
        assert.ok(Math.abs(await top() - preview) < .1, 'press must not undo the preview lift');
        assert.equal(await rim(), previewRim, 'press must preserve the hole rim and inner shadow');
        await page.mouse.up();
        assert.equal(await rim(), previewRim, 'release must preserve the hole rim and inner shadow');
        await page.locator('.catalog-word h2').filter({ hasText: '等同于作用域' }).waitFor();
        await page.locator('.catalog-source p').waitFor();
        await assertMotionEndStable(page, 'category selected', '.catalog', 'top');
        assert.deepEqual(await neighbors(), resting, 'selection must not pull adjacent leaves');
        await page.locator('.catalog-row').nth(1).click();
        await page.locator('.catalog-row[aria-current]').filter({ hasText: '向上取整' }).waitFor();
        await assertMotionEndStable(page, 'record selection', '.catalog');
        await page.locator('.catalog-leaves button').nth(1).click();
        await page.locator('.catalog-leaves button[aria-pressed="true"]').filter({ hasText: '固定词元' }).waitFor();
        await assertMotionEndStable(page, 'switch between categories', '.catalog');
      }
    }

    assert.deepEqual(errors, []);
    console.log('ok - cross-page motion end stability');
  } finally { await context.close(); }
}

async function testWheelNavigation(browser) {
  const { page, context, errors } = await openPage(browser, { viewport: { width: 1180, height: 692 }, reducedMotion: 'reduce' });
  const roll = async (selector, until, delta = 100) => {
    await page.locator(selector).first().hover();
    await page.mouse.wheel(0, delta);
    await page.waitForSelector(until, { timeout: 3500 });
  };
  try {
    await enterPreview(page);
    await roll('.faction-tab', '.faction-tab:nth-child(2)[aria-selected=true]');
    await roll('.work-link', '#draft-source');
    await page.locator('#draft-source').fill('草稿保留');
    await roll('.draft-views', '.draft-views button:last-child[aria-pressed=true]');
    await roll('.draft-views', '#draft-source', -100);
    assert.equal(await page.locator('#draft-source').inputValue(), '草稿保留');
    await roll('.work-link', '.catalog-row');
    await page.locator('.catalog input[type=search]').fill('dtyzyy');
    await roll('.catalog-leaves button', '.catalog-leaves button:nth-child(2)[aria-pressed=true]');
    assert.equal(await page.locator('.catalog input[type=search]').inputValue(), 'dtyzyy');
    await roll('.work-link', '.perm-identity');
    await roll('.perm-head .reading-tabs', '.perm-logs');
    await roll('.perm-kinds button', '.perm-kinds button:nth-child(2)[aria-pressed=true]');
    await roll('.work-link', '.manual-page');
    await roll('.chapter-slips button', '.chapter-slips button:nth-child(2)[aria-current]');
    await roll('.reading-tabs', '.reading-tabs button:nth-child(2)[aria-pressed=true]');
    await roll('.work-link', '.skill-page');
    const emblem = page.locator('.dial-imprint [data-active=true]');
    const initial = await emblem.evaluate(el => el.style.maskImage);
    await roll('.chapter-slips button', '.chapter-slips button:nth-child(2)[aria-current]');
    await page.waitForFunction(() => scrollY > 0);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const index = page.locator('.chapter-slips');
    await index.evaluate(list => {
      for (const deltaY of [100, 100, 100, -100]) {
        list.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }));
      }
    });
    await page.waitForFunction(() => {
      const heading = document.querySelectorAll('.skill-entry')[3];
      const inset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
      return document.querySelector('.chapter-slips button:nth-child(4)[aria-current]') &&
        Math.abs(heading.getBoundingClientRect().top - inset) <= 2;
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await roll('.skill-seals button:nth-child(3)', '.skill-seals button:nth-child(2)[aria-pressed=true]');
    assert.equal(await emblem.evaluate(el => el.style.maskImage), initial, 'hover must yield to the wheel selection');
    assert.equal(await page.evaluate(() => scrollY), 0);
    await roll('.work-link', '.hand-stage');
    await roll('.hand-stage', '.hand-cards button:nth-child(2)[aria-pressed=true]');
    await roll('.hand-types button', '.hand-types button:nth-child(2)[aria-pressed=true]');
    await roll('.work-link', '.skill-seals button:nth-child(2)[aria-pressed=true]', -100);
    await roll('.work-link', '.hand-types button:nth-child(2)[aria-pressed=true]');
    assert.deepEqual(errors, []);
    console.log('ok - workspace wheel navigation, editing state, index and filter selection');
  } finally {
    await context.close();
  }
}

async function testPanelMemory(browser) {
  const { page, context, errors } = await openPage(browser, { viewport: { width: 1180, height: 692 } });
  // Locator.click can scroll the document to centre the sticky header before pointerdown.
  const nav = async route => {
    const link = page.locator('.work-link[href*="/' + route + '"]');
    const box = await link.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForSelector('.work-link.is-current[href*="/' + route + '"]');
  };
  const top = () => page.evaluate(() => window.scrollY);
  const offset = selector => page.locator(selector).evaluate(el => el.scrollTop);
  try {
    await enterPreview(page);
    await page.locator('.faction-tab').nth(1).click();
    await page.locator('.rack-pager button').last().click();
    const person = await page.locator('.dossier h2').textContent();
    await nav('rules');
    await page.locator('.index-rail input').fill('若');
    await page.evaluate(() => {
      window.scrollTo({ top: 15535, behavior: 'instant' });
      document.querySelector('.index-results').scrollTop = 255;
    });
    await nav('skills');
    await page.evaluate(() => window.scrollTo({ top: 455, behavior: 'instant' }));
    await nav('cards');
    await page.locator('.hand-cards button').first().press('ArrowRight');
    await page.waitForURL(url => url.searchParams.get('at') === 'dodge');
    await nav('roster');
    assert.equal(await page.locator('.dossier h2').textContent(), person);
    await nav('draft');
    await page.locator('.draft-library input').fill('xunwen');
    await page.locator('.draft-entries [data-entry="询问"]').click();
    await page.locator('.draft-fold').press('ArrowDown');
    await page.locator('.draft-library .draft-caption [aria-pressed]').click();
    await page.locator('.draft-views button').last().click();
    await page.locator('#relation-graph-search').fill('时');
    await page.locator('#relation-graph-mode').click();
    await page.locator('#relation-graph-density').press('ArrowRight');
    await page.locator('.relation-graph-detail__item').first().click();
    const graph = () => page.evaluate(() => ['#relation-graph-search', '#relation-graph-mode',
      '#relation-graph-density', '#relation-graph-scale', '.relation-graph-detail__title']
      .map(s => document.querySelector(s)?.value || document.querySelector(s)?.textContent));
    await page.locator('.draft-map canvas').hover();
    await page.mouse.wheel(0, -230);
    await page.waitForTimeout(450);
    const view = await graph();
    await nav('tokens');
    await page.locator('.catalog-more').click();
    await page.locator('.catalog-row').nth(43).click();
    await page.locator('.catalog-cite button').last().click();
    const citation = await page.locator('.catalog-source p').textContent();
    const listOffset = await offset('.catalog-results');
    assert.ok(listOffset > 0);
    await nav('permissions');
    await page.locator('.perm-head button').last().click();
    await page.locator('.perm-kinds button').nth(3).click();
    await page.locator('.perm-filters input[type=search]').fill('甲');
    await nav('cards');
    assert.equal(await page.locator('.card-name h2').textContent(), '闪');
    await nav('skills');
    assert.equal(await top(), 455);
    await page.evaluate(() => {
      const observer = new MutationObserver(() => {
        if (!document.querySelector('.index-results')) return;
        observer.disconnect();
        window.firstReading = [scrollY, document.querySelector('.index-results').scrollTop];
      });
      observer.observe(document.querySelector('main'), { childList: true, subtree: true });
    });
    await nav('rules');
    assert.deepEqual(await page.evaluate(() => window.firstReading), [15535, 255]);
    await page.waitForTimeout(700);
    assert.equal(await top(), 15535);
    assert.equal(await offset('.index-results'), 255);
    await nav('draft');
    await page.locator('.draft-map canvas').waitFor();
    assert.deepEqual(await graph(), view);
    await page.locator('.draft-views button').first().click();
    assert.equal(await page.locator('.draft-fold').getAttribute('aria-valuenow'), '40');
    assert.equal(await page.locator('.draft-library input').inputValue(), 'xunwen');
    assert.equal(await page.locator('.draft-library .draft-caption [aria-pressed]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('.draft-node[aria-selected=true]').count(), 1);
    await page.locator('.draft-tree .draft-caption button').first().click();
    assert.equal(await page.locator('.draft-node').count(), 0);
    await nav('permissions');
    assert.equal(await page.locator('.perm-filters input[type=search]').inputValue(), '甲');
    assert.equal(await page.locator('.perm-kinds button').nth(3).getAttribute('aria-pressed'), 'true');
    await nav('tokens');
    await page.locator('.catalog-row').nth(80).waitFor();
    assert.equal(await offset('.catalog-results'), listOffset);
    assert.equal(await page.locator('.catalog-source p').textContent(), citation);
    await page.locator('.catalog-cite a').click();
    await page.locator('.chapter.is-targeted').waitFor();
    assert.equal(await page.locator('.index-rail input').inputValue(), '');
    // Wait for the explicit citation jump before moving away from its target.
    await page.waitForFunction(() => {
      const heading = document.querySelector('.chapter.is-targeted');
      return heading && Math.abs(heading.getBoundingClientRect().top -
        parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)) < 2;
    });
    await page.evaluate(() => scrollTo({ top: 800, behavior: 'instant' }));
    assert.equal(await top(), 800);
    await page.goBack();
    await page.locator('.catalog-source p').waitFor();
    assert.equal(await offset('.catalog-results'), listOffset);
    await page.goForward();
    await page.locator('.manual-page').waitFor();
    await page.waitForTimeout(450);
    assert.equal(await top(), 800);
    await page.locator('.account-block').click();
    await page.locator('.menu-exit').click();
    await page.locator('.access-preview button').click();
    await page.locator('.specimen').first().waitFor();
    await nav('draft');
    await page.locator('#draft-source').waitFor();
    assert.equal(await page.locator('.draft-library input').inputValue(), '');
    assert.deepEqual(errors, []);
    console.log('ok - panel memory, independent scroll positions, graph, history and explicit targets');
  } finally { await context.close(); }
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

    await page.locator('.work-link[href$="/tokens"]').waitFor();

    assert.deepEqual(errors, []);
    console.log('ok - mobile index drawer, scroll lock, active workspace link');
  } finally {
    await context.close();
  }
}

async function testCatalog(browser) {
  const { context, page, errors } = await openPage(browser, { reducedMotion: 'reduce' });
  const search = page.locator('.catalog input[type=search]');
  const nested = page.getByRole('button', { name: '编辑 part.0.cn' });
  const input = page.locator('.catalog-field form input');
  const submit = page.locator('.catalog-field [type=submit]');
  try {
    await enterPreview(page);
    await page.locator('.work-link[href$="/tokens"]').click();
    await page.locator('.catalog-leaves button').nth(2).click();
    await search.fill('dtyzyy');
    await nested.click();
    await input.fill('临时值');
    for (const selector of ['.catalog-leaves button', '.work-link']) {
      await page.locator(selector).first().hover();
      await page.mouse.wheel(0, 100);
      await answerDecision(page);
      assert.equal(await input.inputValue(), '临时值');
    }
    await page.locator('.catalog-refresh').click();
    await answerDecision(page);
    assert.equal(await input.inputValue(), '临时值');
    await input.press('Escape');
    assert.equal(await nested.innerText(), '等同于');
    await nested.click();
    await input.fill('试改');
    await submit.click();
    assert.equal(await nested.innerText(), '试改');
    await page.locator('.work-link[href$="/cards"]').click();
    await page.locator('.work-link[href*="/tokens?"]').click();
    assert.equal(await nested.innerText(), '试改');
    await page.setViewportSize({ width: 320, height: 675 });
    await page.locator('.catalog-row').first().click();
    await noOverflow(page, 'editor');
    const firstLabel = page.locator('.catalog-field').filter({ has: nested }).locator(':scope > span');
    assert.ok(await firstLabel.evaluate(el => el.clientHeight - parseFloat(getComputedStyle(el).paddingBlockStart) -
      parseFloat(getComputedStyle(el).paddingBlockEnd) <= parseFloat(getComputedStyle(el).lineHeight) + 1));
    await nested.click();
    await noOverflow(page, 'nested edit');
    await input.press('Escape');
    await page.locator('.catalog-return').click();
    assert.equal(await search.inputValue(), 'dtyzyy');
    await page.locator('.catalog-refresh').click();
    await page.locator('.catalog-row').first().click();
    assert.equal(await nested.innerText(), '等同于');
    await page.evaluate(() => localStorage.setItem('lang', 'en'));
    await page.goto(urlFor('tokens'));
    await page.waitForSelector('.catalog-row');
    await noOverflow(page, 'narrow English token filters');
    assert.ok(await page.locator('.catalog-leaves button').last().evaluate(el => el.getBoundingClientRect().right <= innerWidth));
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }

  const admin = await openPage(browser);
  const tab = admin.page;
  const data = structuredClone(sample);
  const writes = [];
  let readBack = false;
  await tab.route('**/api/**', async route => {
    const req = route.request();
    const key = new URL(req.url()).pathname.replace(/^\/api\//, '');
    if (key === 'tokens/update') {
      const body = req.postDataJSON();
      writes.push({ body, client: req.headers()['x-client-id'], method: req.method() });
      if (writes.length === 1) return route.fulfill({ status: 409, json: { message: '未更新' } });
      if (writes.length === 2) return route.fulfill({ json: { success: true } });
      data['term-fixed'][0].cn = body.value;
      return route.fulfill({ json: { success: true } });
    }
    if (key === 'term-fixed' && writes.length >= 3) readBack = true;
    return route.fulfill({ json: data[key] || [] });
  });
  try {
    await tab.addInitScript(token => {
      localStorage.setItem('username', 'catalog-test');
      localStorage.setItem('token', token);
      if (!localStorage.getItem('role')) localStorage.setItem('role', 'admin');
    }, fakeJwt());
    await tab.goto(urlFor('tokens?type=term-fixed&q=询问'));
    await tab.locator('.catalog-word h2 button').click();
    const name = tab.locator('.catalog-field form input');
    await name.fill('新名称');
    const save = tab.locator('.catalog-field [type=submit]');
    await save.click();
    await tab.locator('form [role=alert]').filter({ hasText: '保存失败' }).waitFor();
    assert.equal(await name.inputValue(), '新名称');
    await save.click();
    await tab.locator('form [role=alert]').filter({ hasText: '无法核对' }).waitFor();
    assert.equal(await name.inputValue(), '新名称');
    await save.click();
    await tab.locator('.catalog [role=status]').filter({ hasText: '已保存' }).waitFor();
    assert.deepEqual(writes[2].body, { collection: 'term-fixed', id: termId, path: 'cn', value: '新名称', valueType: 'string' });
    assert.equal(writes[2].method, 'POST');
    assert.ok(writes[2].client && readBack);
    assert.equal(await tab.locator('.catalog-row[aria-current] span').innerText(), '新名称');
    assert.equal(await tab.locator('.catalog-word h2 button').innerText(), '新名称');
    await tab.evaluate(() => localStorage.setItem('role', 'user'));
    await tab.reload();
    await tab.locator('.catalog-tools').getByText('只读').waitFor();
    await tab.locator('.catalog input[type=search]').fill('ask');
    await tab.locator('.catalog-row').first().click();
    await tab.locator('.catalog-cite a').waitFor();
    const passage = tab.locator('.catalog-source p');
    const start = await passage.innerText();
    await tab.getByRole('button', { name: '下一处' }).click();
    assert.notEqual(await passage.innerText(), start);
    assert.equal(await tab.locator('.catalog-source mark').innerText(), await tab.locator('.catalog-word h2').innerText());
    const source = await tab.locator('.catalog-cite a').getAttribute('href');
    await tab.locator('.catalog-cite a').click();
    await tab.waitForURL(url => url.pathname.endsWith('/rules') && url.searchParams.get('at') === new URL(source, base).searchParams.get('at'));
    await tab.goBack();
    await tab.locator('.catalog-row').first().waitFor();
    assert.equal(await tab.locator('.catalog input[type=search]').inputValue(), 'ask');
    assert.equal(await tab.locator('.catalog-editor [data-path], .catalog-editor input, .catalog-editor form').count(), 0);
    assert.equal(await tab.locator('.catalog-editor').getByText('编辑').count(), 0);
    assert.equal(writes.length, 3);
    assert.deepEqual(admin.errors.filter(error => !error.includes('409')), []);
    console.log('ok - token filters, local edits, cancellation, failed writes, verification and access');
  } finally {
    await admin.context.close();
  }
}

async function testCollections(browser) {
  const { context, page, errors } = await openPage(browser, { viewport: { width: 1320, height: 806 } });
  const nav = route => page.locator(`.work-link[href$="/${route}"]`).click();
  const index = page.locator('.chapter-slips button');
  const dial = page.getByRole('slider');
  const search = page.locator('.index-rail input');
  const hand = page.locator('.hand-cards button');
  try {
    await enterPreview(page);
    await nav('rules');
    await page.waitForSelector('.chapter-dial canvas');
    const stone = await page.locator('.dial-stone').elementHandle();
    const center = () => stone.evaluate(el => {
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await dial.press('End');
    await page.waitForFunction(() => document.querySelector('.dial-number')?.textContent === '257');
    await page.waitForTimeout(820);
    const origin = await center();
    // Observe the order of route and article changes without assuming a fixed frame rate.
    const turn = async route => {
      const events = await stone.evaluateHandle(el => {
        const manual = el.closest('.manual-page');
        const order = [];
        const observer = new MutationObserver(records => {
          for (const record of records) {
            if (record.attributeName === 'data-camera') order.push(manual.dataset.camera);
            if ([...record.addedNodes].some(node => node.matches?.('.manual-article'))) {
              order.push('article');
              observer.disconnect();
            }
          }
        });
        observer.observe(manual, { subtree: true, childList: true, attributeFilter: ['data-camera'] });
        return order;
      });
      await nav(route);
      await page.waitForFunction(order => order.includes('article'), events);
      assert.equal(await events.evaluate(order => order[0]), route);
      await events.dispose();
    };
    await turn('skills');
    await page.waitForSelector('.skill-entry');
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await index.count(), sample.skill.length);
    assert.equal(await page.locator('.skill-copy').count(), 0);
    assert.equal(await dial.count(), 0);
    await page.waitForFunction(x => {
      const r = document.querySelector('.dial-stone').getBoundingClientRect();
      return r.x + r.width / 2 > x + 20;
    }, origin.x);
    const mid = await center();
    assert.ok(Math.abs(mid.y - origin.y) < 2, 'shared object slipped vertically');
    await turn('rules');
    await dial.waitFor();
    assert.equal(await stone.evaluate(el => el.isConnected), true);
    await page.waitForTimeout(820);
    assert.ok(Math.abs((await center()).x - origin.x) < 2, 'interrupted turn missed its origin');
    await turn('skills');
    await assertMotionEndStable(page, 'jade and imprint', '.dial-stone');
    assert.ok((await center()).x > mid.x + 20, 'no intermediate pose');
    assert.equal(await stone.evaluate(el => el === document.querySelector('.dial-stone')), true);
    const activeSeal = page.locator('.dial-imprint [data-active=true]');
    const firstSeal = await activeSeal.evaluate(el => el.style.maskImage);
    assert.ok(firstSeal && !firstSeal.includes('undefined'));
    const changes = await page.locator('.dial-imprint').evaluateHandle(el => {
      const marks = [];
      const observer = new MutationObserver(() => marks.push(el.querySelector('[data-active=true]')?.style.maskImage));
      observer.observe(el, { subtree: true, attributeFilter: ['data-active'] });
      return { marks, observer };
    });
    // Cross a different faction and turn back while the directory is still following the scroll.
    for (const i of [1, 0]) {
      await page.locator('.skill-entry').nth(i).evaluate(el => el.scrollIntoView({ behavior: 'instant' }));
      await page.waitForFunction(i => document.querySelectorAll('.chapter-slips button')[i].hasAttribute('aria-current'), i);
    }
    await page.waitForTimeout(220);
    assert.deepEqual(await changes.evaluate(state => state.marks), []);
    await index.nth(6).click();
    await page.waitForFunction(() => document.querySelector('.chapter-slips button:nth-child(7)[aria-current]'));
    await page.waitForFunction(first => {
      const mark = document.querySelector('.dial-imprint [data-active=true]');
      return mark && mark.style.maskImage !== first && +getComputedStyle(mark).opacity >= .87;
    }, firstSeal);
    const position = name => page.locator('.skill-seals').getByRole('button', { name, exact: true });
    const readingSeal = await activeSeal.evaluate(el => el.style.maskImage);
    assert.notEqual(readingSeal, firstSeal);
    assert.deepEqual(await changes.evaluate(({ marks, observer }) => {
      observer.disconnect();
      return marks;
    }), [readingSeal]);
    await changes.dispose();
    await position('赤').hover();
    await assertMotionEndStable(page, 'imprint preview', '.dial-imprint');
    assert.equal(await activeSeal.evaluate(el => el.style.maskImage), firstSeal);
    assert.equal(await position('全部').getAttribute('aria-pressed'), 'true');
    assert.equal(await index.count(), sample.skill.length);
    await page.mouse.move(0, 0);
    assert.equal(await activeSeal.evaluate(el => el.style.maskImage), readingSeal);
    await position('全部').press('Tab');
    assert.equal(await activeSeal.evaluate(el => el.style.maskImage), firstSeal);
    await search.focus();
    assert.equal(await activeSeal.evaluate(el => el.style.maskImage), readingSeal);
    await position('赤').click();
    await page.waitForFunction(() => document.querySelectorAll('.skill-entry').length === 3);
    await search.fill('chen');
    await page.waitForFunction(() => document.querySelectorAll('.skill-entry').length === 2);
    await position('青').click();
    await page.locator('.skill-article [role=status]').waitFor();
    await position('全部').click();
    await page.waitForFunction(() => document.querySelectorAll('.skill-entry').length === 2);
    await search.fill('hu ming');
    await page.waitForFunction(() => document.querySelectorAll('.skill-entry').length === 1);
    assert.match(await page.locator('.skill-entry').innerText(), /君主技，/);
    await search.fill('noSuchSkill');
    await page.locator('.skill-article [role=status]').waitFor();
    assert.equal(await activeSeal.count(), 0);
    await search.fill('鸿志');
    await page.locator('.skill-entry .chapter__body [data-term="狐鸣"]').dblclick();
    await page.locator('.skill-entry.is-targeted h2').filter({ hasText: '狐鸣' }).waitFor();
    await nav('cards');
    await hand.first().waitFor();
    await assertMotionEndStable(page, 'card entrance', '.cards-page');
    assert.equal(await hand.count(), sample.card.length);
    const filters = page.locator('.hand-types');
    await page.evaluate(() => {
      const deck = document.querySelector('.hand-cards');
      const [all, basic] = document.querySelectorAll('.hand-types button');
      const original = [...deck.children];
      const pose = button => {
        const face = button.querySelector('.hand-face');
        const r = face.getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2, parseFloat(getComputedStyle(face.parentElement).rotate), +getComputedStyle(button).getPropertyValue('--hand-show')];
      };
      const change = filter => {
        const before = original.map(pose);
        filter.click();
        original.forEach((el, i) => {
          if (el.parentElement !== deck || pose(el).some((value, j) => Math.abs(value - before[i][j]) > .05)) {
            throw new Error('Card jumped at filter change: ' + el.textContent);
          }
        });
        if (deck.getAnimations({ subtree: true }).some(a => a.animationName === 'deal')) throw new Error('Dealt twice');
      };
      const start = pose(original[1]);
      change(basic);
      for (const a of deck.getAnimations({ subtree: true })) { a.pause(); a.currentTime = 100; }
      const [x, , tilt] = pose(original[1]);
      const alpha = pose(original[2])[3];
      if (!(x > start[0] && x < start[0] + original[1].offsetWidth / 2 && tilt > 0
        && original[2].inert && alpha > 0 && alpha < 1)) throw new Error('Missing card switch motion');
      original[2].focus();
      if (document.activeElement === original[2]) throw new Error('Exiting card took focus');
      change(all);
    });
    await assertMotionEndStable(page, 'reverse card filter', '.hand-cards');
    assert.equal(await hand.evaluateAll(nodes => nodes.filter(n => !n.inert).length), sample.card.length);
    for (const label of ['基本牌', '锦囊牌', '全部']) {
      await filters.getByRole('button', { name: label }).click();
      await assertMotionEndStable(page, 'filter ' + label, '.hand-cards');
      assert.equal(await page.locator('.hand-cards [inert]').count(), 0);
    }
    await filters.getByRole('button', { name: '装备牌' }).click();
    await page.locator('.hand-stage [role=status]').filter({ hasText: '暂无牌面' }).waitFor();
    assert.equal(await page.locator('.card-reading').count(), 0);
    await filters.getByRole('button', { name: '全部' }).click();
    await hand.first().waitFor();
    await assertMotionEndStable(page, 'return from empty card type', '.hand-cards');
    assert.match(await page.locator('.card-clauses').innerText(), /造成一点伤害/);
    const first = page.locator('.hand-face').first();
    const before = await first.boundingBox();
    await hand.nth(1).hover();
    await assertMotionEndStable(page, 'card preview', '.hand-face');
    assert.deepEqual(await first.boundingBox(), before);
    await page.locator('.card-clauses [data-term="dodge"]').dblclick();
    await page.locator('.card-name h2').filter({ hasText: '闪' }).waitFor();
    assert.match(await page.locator('.card-clauses').innerText(), /抵消之/);
    await page.locator('.card-reference').click();
    await page.locator('.card-name h2').filter({ hasText: '杀' }).waitFor();
    assert.equal(await hand.first().getAttribute('aria-pressed'), 'true');
    await hand.first().press('End');
    await page.locator('.card-name h2').filter({ hasText: '普度众生' }).waitFor();
    assert.match(await page.locator('.card-clauses').innerText(), /回复一点体力/);
    await page.keyboard.press('/');
    await page.locator('.query-field input').fill('hu ming');
    await page.locator('.query-row').filter({ hasText: '狐鸣' }).first().click();
    await page.locator('.skill-entry.is-targeted').waitFor();
    await page.setViewportSize({ width: 371, height: 675 });
    await page.locator('.index-toggle').click();
    await search.fill('摸牌阶段');
    await index.filter({ hasText: '泊心' }).first().click();
    await page.locator('.index-rail.is-open').waitFor({ state: 'detached' });
    assert.match(await page.locator('.skill-article').innerText(), /泊心/);
    assert.deepEqual(errors, []);
    console.log('ok - shared jade motion, skill positions, filters, deep links, card rules, hover, keyboard, mobile');
  } finally { await context.close(); }
}

async function testDraft(browser) {
  const { page, context, errors } = await openPage(browser);
  try {
    await enterPreview(page);
    const view = name => page.locator('.draft-views').getByRole('button', { name, exact: true }).click();
    const action = name => page.locator('.draft-tree').getByRole('button', { name, exact: true }).first().click();
    const source = page.locator('#draft-source');
    const nodes = page.locator('.draft-node');
    const tree = () => page.evaluate(() => JSON.parse(localStorage.getItem('cardEditorTreeStructure')));
    const preview = page.locator('.draft-proof .draft-preview');
    const raw = '<ask class="irreplaceable">甲</ask>乙';
    await page.evaluate(text => localStorage.setItem('draftBlockContent', text), raw);
    await page.locator('.work-link[href$="/draft"]').click();
    await source.waitFor();
    await assertMotionEndStable(page, 'draft entrance', '.draft-sheet');
    const divider = page.getByRole('separator', { name: '调整原文与预览比例' });
    const initial = await source.boundingBox();
    await divider.press('ArrowDown');
    assert.ok((await source.boundingBox()).height < initial.height);
    await divider.press('Enter');
    assert.equal((await source.boundingBox()).height, initial.height);
    assert.equal(await source.inputValue(), raw);
    await page.locator('.draft-preview [data-term="ask"]').waitFor();
    const nested = String.raw`<ask class=\"irreplaceable\">甲<you></you>乙</ask>和<you></you>`;
    await source.fill(nested);
    const you = page.locator('.draft-preview [data-term="you"]');
    await you.last().waitFor();
    await source.press('Control+Home');
    await source.press('ArrowRight');
    await page.locator('.draft-preview .is-current[data-term="ask"]').waitFor();
    await source.evaluate((el, i) => el.setSelectionRange(i, i), nested.indexOf('<you>') + 1);
    await source.press('ArrowRight');
    assert.ok(await you.first().evaluate(el => el.classList.contains('is-current')));
    await you.last().hover();
    assert.equal(await page.locator('.draft-input mark').innerText(), '<you></you>');
    assert.equal(await page.locator('.draft-input mark').evaluate(el => el.previousSibling.textContent.length), nested.lastIndexOf('<you>'));
    assert.equal(await source.evaluate(el => document.activeElement === el && el.selectionStart), nested.indexOf('<you>') + 2);
    await source.fill((nested + '\n').repeat(50));
    await page.waitForFunction(() => document.querySelectorAll('.draft-preview [data-term="you"]').length === 100);
    await source.press('Control+End');
    assert.equal(await page.locator('.draft-preview .is-current').count(), 0);
    await source.press('ArrowLeft');
    await source.press('ArrowLeft');
    assert.ok(await you.last().evaluate(el => el.classList.contains('is-current')));
    await page.waitForFunction(() => {
      const input = document.querySelector('#draft-source');
      return input.scrollTop > 0 && input.scrollTop === input.previousElementSibling.scrollTop;
    });
    assert.ok(await page.locator('.draft-preview').evaluate(el => el.scrollTop > 0 && el.scrollHeight > el.clientHeight));
    assert.equal((await source.boundingBox()).height, initial.height);
    await source.fill('');
    await assertMotionEndStable(page, 'draft types', '.draft-type');
    const starters = page.locator('.draft-type button');
    assert.equal(await starters.count(), 6);
    for (const button of await starters.all()) {
      const label = await button.getAttribute('aria-label');
      await button.click();
      assert.equal((await page.locator('.draft-preview').textContent()).replace(/，$/, ''), label);
      assert.ok(await source.evaluate(el => el === document.activeElement && el.selectionStart === el.value.length));
      assert.equal(await tree(), null);
      await source.fill('');
      assert.equal(await page.evaluate(() => localStorage.getItem('draftBlockContent')), '');
    }
    await page.reload();
    assert.equal(await source.inputValue(), '');
    await source.fill(raw);
    assert.deepEqual(await page.locator('.draft-views button').allTextContents(), ['编辑', '关系图']);
    assert.ok(await page.locator('.draft-tree').isVisible());
    assert.equal(await tree(), null);
    await action('导入原文');
    assert.equal(await nodes.count(), 3);
    assert.equal(await preview.textContent(), '甲乙');
    assert.equal(await preview.locator('[data-term="ask"]').textContent(), '甲');
    await source.focus();
    await source.press('End');
    await source.press('z');
    await source.press('Control+z');
    assert.equal(await source.inputValue(), raw);
    assert.equal(await nodes.count(), 3);
    await nodes.last().click();
    await nodes.first().click();
    await page.keyboard.press('z');
    const edit = page.locator('.draft-node input');
    await edit.fill('临时');
    assert.equal(await preview.textContent(), '甲临时乙');
    assert.equal((await tree()).nodes[0].children[1].text, '');
    await edit.press('Escape');
    assert.equal(await preview.textContent(), '甲乙');
    await action('编辑');
    await edit.fill('新增');
    assert.equal(await preview.locator('.is-current').textContent(), '新增');
    await edit.press('Enter');
    assert.equal((await tree()).nodes[0].children[1].text, '新增');
    await page.keyboard.press('Control+z');
    assert.equal((await tree()).nodes[0].children[1].text, '');
    assert.equal(await preview.textContent(), '甲乙');
    await page.keyboard.press('Control+y');
    assert.equal(await preview.textContent(), '甲新增乙');
    assert.equal((await tree()).nodes[0].children[1].text, '新增');
    await nodes.first().click();
    const value = page.locator('.draft-attr input').last();
    await value.fill('original');
    assert.equal(await preview.textContent(), '询问乙');
    await value.press('Escape');
    assert.equal(await preview.textContent(), '甲新增乙');
    await value.fill('original');
    await value.press('Enter');
    const name = page.getByRole('textbox', { name: '属性名' });
    await name.fill('onclick');
    await name.press('Enter');
    assert.equal(await name.inputValue(), 'class');
    await name.fill('title');
    await name.press('Enter');
    assert.equal((await tree()).nodes[0].attrs.title, 'original');
    await page.keyboard.press('f');
    const search = page.locator('.draft-library input');
    assert.ok(await search.evaluate(el => document.activeElement === el));
    await search.fill('xunwen');
    const ask = page.locator('.draft-entries [data-entry="询问"]');
    await ask.click();
    assert.equal((await tree()).nodes[0].children.at(-1).tag, 'ask');
    await page.keyboard.press('q');
    await page.keyboard.press('Delete');
    assert.equal((await tree()).nodes.length, 2);
    const from = await nodes.last().boundingBox();
    const to = await nodes.first().boundingBox();
    await page.mouse.move(from.x + 40, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + 40, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();
    assert.equal((await tree()).nodes[0].children.at(-1).text, '乙');
    assert.equal((await tree()).nodes.length, 1);
    assert.equal(await preview.textContent(), '询问');
    assert.equal(await page.evaluate(() => localStorage.getItem('draftBlockContent')), raw);
    await view('关系图');
    const canvas = page.locator('.draft-map canvas');
    await page.locator('.draft-sheet:visible').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
    assert.ok(await canvas.evaluate(el => el.getContext('2d').getImageData(0, 0, el.width, el.height).data.some(v => v)));
    const mapBox = await canvas.boundingBox();
    const detail = page.locator('.draft-neighbours');
    await page.locator('#relation-graph-search').fill('时');
    await detail.waitFor();
    assert.deepEqual(await canvas.boundingBox(), mapBox, 'selection must not resize the graph');
    const side = await page.locator('.draft-graph-reading').boundingBox();
    assert.ok(side.x >= mapBox.x + mapBox.width, 'graph controls and details must leave the map clear');
    const links = detail.locator('.relation-graph-detail__item');
    const combined = await links.allTextContents();
    assert.ok(combined.length);
    await page.locator('#relation-graph-mode').click();
    assert.equal(await page.locator('#relation-graph-mode').innerText(), '嵌套');
    assert.notDeepEqual(await links.allTextContents(), combined);
    const nextName = await links.first().locator('span').first().textContent();
    await links.first().click();
    assert.equal(await detail.locator('.relation-graph-detail__title').textContent(), nextName);
    await page.locator('#relation-graph-search').fill('询问');
    assert.equal(await detail.locator('.relation-graph-detail__title').textContent(), '询问');
    await view('编辑');
    assert.equal(await preview.textContent(), '询问');
    assert.equal(await source.inputValue(), raw);
    await source.fill('原文独立');
    await page.waitForFunction(() => document.querySelector('.draft-preview').textContent === '原文独立');
    await page.reload();
    assert.equal(await source.inputValue(), '原文独立');
    assert.equal(await preview.textContent(), '原文独立');
    assert.equal(await nodes.count(), 5);
    await nodes.first().click();
    assert.equal(await preview.textContent(), '询问');
    await action('写回原文');
    await answerDecision(page);
    assert.equal(await source.inputValue(), '原文独立');
    await action('写回原文');
    await answerDecision(page, true);
    await source.waitFor();
    assert.ok((await source.inputValue()).includes(String.raw`title=\"original\"`));
    await page.goto(urlFor('?openPanel=panel_draft'));
    await source.waitFor();
    assert.match(await source.inputValue(), /新增/);
    const rule = '<tickLimit class_name="irreplaceable"><when><whenHead></whenHead>一名<roleDefault></roleDefault>'
      + '<whenEnteringDying></whenEnteringDying></when></tickLimit>，<draw><drawer class_name="irreplaceable">'
      + '<you></you></drawer><drawHead></drawHead><drawQuantity class_name="irreplaceable">两张</drawQuantity><drawEnd></drawEnd></draw>。';
    const sentence = '当一名角色陷入濒死时，你摸两张牌。';
    await source.fill(rule);
    await page.waitForFunction(text => document.querySelector('.draft-writing .draft-preview').textContent === text, sentence);
    await action('导入原文');
    await answerDecision(page, true);
    assert.equal(await preview.textContent(), sentence);
    assert.equal((await tree()).nodes[0].attrs.class_name, 'irreplaceable');
    assert.equal(await preview.locator('[data-term="you"]').textContent(), '你');
    await source.fill('');
    await page.reload();
    await source.waitFor();
    assert.equal(await source.inputValue(), '');
    assert.equal(await preview.textContent(), sentence);
    assert.deepEqual(errors, []);
    console.log('ok - draft preview, independent local tree, shortcuts, drag, attributes, relation graph and output');
  } finally { await context.close(); }
}

async function testPermissions(browser) {
  const { page, context, errors } = await openPage(browser, { permissions: ['clipboard-read', 'clipboard-write'] });
  const calls = [];
  const writes = [];
  const members = [
    { _id: 'a', username: '甲', permissions: ['legacy'], role: 'moderator' },
    { id: 'b', username: '乙', permissions: [], role: 'user' },
  ];
  const log = { _id: '1', type: 'role-changed', actorName: '甲', data: { username: '乙', oldRole: 'guest', newRole: 'user' },
    deleted: false, createdAt: '2026-03-01T10:00:00Z' };
  const button = name => page.getByRole('button', { name, exact: true });
  const right = name => page.getByRole('checkbox', { name, exact: true });
  const name = page.locator('.perm-name h2');
  const search = page.getByRole('searchbox');
  await page.route('**/api/**', route => {
    const req = route.request();
    const { pathname, searchParams } = new URL(req.url());
    const key = pathname.slice(5);
    if (sample[key]) return route.fulfill({ json: sample[key] });
    calls.push({ key, searchParams });
    if (key === 'permissions') return route.fulfill({ json: ['beta', 'alpha'] });
    if (key === 'users/permissions') return route.fulfill({ json: members.filter(u => !searchParams.has('search')
      || u.username === searchParams.get('search')) });
    if (key === 'user/logs') return route.fulfill({ json: { list: log.deleted === searchParams.has('deletedOnly') ? [log] : [] } });
    const body = req.postData() ? req.postDataJSON() : {};
    writes.push([key, req.method(), body]);
    if (key === 'user/permissions/update' && writes.length === 2) return route.fulfill({ status: 409, json: { message: '冲突' } });
    if (key.startsWith('user/logs/')) log.deleted = req.method() === 'DELETE';
    return route.fulfill({ json: { success: true } });
  });
  try {
    await enterPreview(page);
    await page.evaluate(() => document.fonts.ready);
    await page.locator('.work-link[href$="/permissions"]').click();
    const seal = page.locator('.perm-role');
    await seal.waitFor();
    await assertMotionEndStable(page, 'permissions entrance', '.perm-role');
    await page.mouse.move(1, 1);
    await seal.hover();
    await assertMotionEndStable(page, 'role hover', '.perm-role');
    const resting = await seal.boundingBox();
    await seal.click();
    assert.equal(await seal.textContent(), '版主');
    await assertMotionEndStable(page, 'role change', '.perm-role');
    assert.deepEqual(await seal.boundingBox(), resting);
    for (const label of ['用户', '访客', '管理员']) {
      await seal.click();
      assert.equal(await seal.textContent(), label);
    }
    assert.ok(await button('应用到预览').isDisabled());
    await seal.press('ArrowLeft');
    assert.equal(await seal.textContent(), '访客');
    await page.locator('.perm-list button').nth(1).click();
    await answerDecision(page);
    assert.equal(await seal.textContent(), '访客');
    await page.locator('.work-link[href$="/cards"]').click();
    await page.getByRole('alertdialog').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.window-decision').waitFor({ state: 'detached' });
    assert.equal(await seal.textContent(), '访客');
    await page.locator('.account-block').click();
    await assertMotionEndStable(page, 'account menu entrance', '.window-menu');
    await page.locator('[data-open=settings]').click();
    await assertMotionEndStable(page, 'settings entrance', '.window-menu');
    await page.keyboard.press('Escape');
    await page.locator('[data-open=settings]:focus').waitFor();
    await assertMotionEndStable(page, 'return to menu', '.window-menu');
    await page.locator('[data-open=news]').click();
    await assertMotionEndStable(page, 'unfold updates', '.window-menu');
    await page.keyboard.press('Escape');
    await assertMotionEndStable(page, 'fold updates', '.window-menu');
    await page.locator('.menu-exit').click();
    await answerDecision(page);
    await page.locator('.menu-exit:focus').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.window-menu').waitFor({ state: 'detached' });
    assert.equal(await seal.textContent(), '访客');
    await page.goBack();
    await answerDecision(page);
    assert.equal(await seal.textContent(), '访客');
    await page.goBack();
    await answerDecision(page, true);
    await page.locator('.specimen').first().waitFor();
    await page.locator('.work-link[href*="/permissions"]').click();
    assert.equal(await seal.textContent(), '管理员');
    await seal.click();
    await button('取消').click();
    assert.equal(await seal.textContent(), '管理员');
    await page.locator('.perm-list button').nth(1).click();
    await page.getByRole('heading', { name: '长庚' }).waitFor();
    await assertMotionEndStable(page, 'account selection', '.perm-account');
    await page.locator('.perm-list button').first().click();
    await page.getByRole('heading', { name: '清和' }).waitFor();
    await right('词元编辑').click();
    await button('日志').click();
    await button('管理').click();
    assert.equal(await right('词元编辑').isChecked(), true);
    await button('应用到预览').click();
    await page.locator('.work-link[href$="/cards"]').click();
    await page.locator('.work-link[href*="/permissions"]').click();
    assert.equal(await right('词元编辑').isChecked(), true);
    await button('日志').click();
    assert.match(await page.locator('.perm-stream li').first().innerText(), /词元编辑/);
    assert.equal(calls.length, 0);
    await page.evaluate(token => {
      localStorage.setItem('username', 'perm-test');
      localStorage.setItem('token', token);
      localStorage.setItem('role', 'user');
    }, fakeJwt());
    await page.reload();
    await page.getByText(/仅管理员可查看/).waitFor();
    assert.equal(calls.length, 0);
    await page.evaluate(() => localStorage.setItem('role', 'admin'));
    await page.goto(urlFor('?openPanel=panel_permissions&permissionUser=b'));
    await page.waitForURL('**/permissions?permissionUser=b');
    assert.equal(await name.innerText(), '乙');
    await button('已授权').click();
    await page.getByRole('heading', { name: '甲' }).waitFor();
    assert.equal(await right('legacy').isChecked(), true);
    await search.fill('乙');
    await search.press('Enter');
    await page.getByRole('heading', { name: '乙' }).waitFor();
    assert.ok(calls.some(c => c.searchParams.get('search') === '乙'));
    assert.equal(await right('legacy').count(), 0);
    await right('alpha').click();
    await button('取消').click();
    assert.equal(await right('alpha').isChecked(), false);
    await right('alpha').click();
    await right('beta').click();
    await seal.press('ArrowLeft');
    assert.equal(await seal.textContent(), '版主');
    assert.equal(writes.length, 0);
    await button('保存').click();
    await page.getByRole('alert').filter({ hasText: '冲突' }).waitFor();
    assert.equal(await seal.textContent(), '版主');
    assert.equal(await right('beta').isChecked(), true);
    await button('保存').click();
    await page.getByText('已保存', { exact: true }).waitFor();
    assert.deepEqual(writes.map(([, , data]) => data.permission || data.role), ['alpha', 'beta', 'beta', 'moderator']);
    assert.ok(writes.every(([, method, data]) => data.userId === 'b' && method === 'POST'));
    await button('清空').click();
    await button('保存').click();
    await page.waitForFunction(() => document.querySelector('.perm-actions button:last-child:disabled') && !document.querySelector('.perm-password:disabled'));
    assert.deepEqual(writes.slice(-2).map(([, , data]) => data.action), ['revoke', 'revoke']);
    await button('修改密码').click();
    await page.locator('[name=password]').fill('sample1');
    await page.locator('[name=repeat]').fill('sample2');
    await button('保存').click();
    await page.getByRole('alert').filter({ hasText: '不一致' }).waitFor();
    assert.equal(writes.length, 6);
    await page.locator('[name=repeat]').fill('sample1');
    await button('保存').click();
    await page.locator('.perm-password-form').waitFor({ state: 'detached' });
    assert.deepEqual(writes.at(-1), ['user/password/set', 'POST', { userId: 'b', newPassword: 'sample1' }]);
    await button('日志').click();
    await page.getByText('目标：乙，角色：访客 → 用户').waitFor();
    await button('复制').click();
    await page.waitForFunction(async () => (await navigator.clipboard.readText()).includes('角色变更'));
    await button('角色').click();
    await page.locator('.perm-format').waitFor();
    await Promise.all([
      page.waitForResponse(r => new URL(r.url()).searchParams.get('types') === '__none__'),
      page.locator('.perm-filters select').selectOption('approved'),
    ]);
    assert.equal(calls.at(-1).searchParams.get('types'), '__none__');
    await button('清除筛选').click();
    await button('删除').click();
    await answerDecision(page, true);
    await page.locator('.perm-stream li').waitFor({ state: 'detached' });
    await button('回收站').click();
    await button('恢复').click();
    await page.locator('.perm-stream li').waitFor({ state: 'detached' });
    assert.deepEqual(writes.slice(-2).map(([key, method]) => [key, method]), [['user/logs/1', 'DELETE'], ['user/logs/1/restore', 'PATCH']]);
    await button('管理').click();
    await seal.click();
    await page.locator('.account-block').click();
    await page.locator('.menu-exit').click();
    await answerDecision(page, true);
    await page.waitForURL('**/login');
    assert.equal(await page.evaluate(() => localStorage.getItem('token')), null);
    assert.deepEqual(errors.filter(e => !e.includes('409 (Conflict)')), []);
    console.log('ok - permission directory, preview isolation, admin guard, partial retries, role, password, logs and restore');
  } finally { await context.close(); }
}

async function testViewportMatrix(browser) {
  const sizes = [[320, 675], [371, 675], [675, 371], [1180, 692], [1180, 734], [1872, 1086], [1912, 948]];
  const routes = [
    ['roster', '.specimen'],
    ['rules', '.chapter:not(.chapter--root)'],
    ['skills', '.skill-entry'],
    ['cards', '.hand-face'],
    ['tokens', '.catalog-row'],
    ['draft', '#draft-source'],
    ['permissions', '.perm-identity'],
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
          if (route === 'permissions') {
            for (const view of ['日志', '管理']) {
              await page.locator('.perm-head').getByText(view, { exact: true }).click();
              await noOverflow(page, label + ' permissions ' + view);
            }
          }
          if (route === 'draft') {
            for (const name of ['编辑', '关系图']) {
              await page.locator('.draft-views').getByText(name, { exact: true }).click();
              await noOverflow(page, label + ' ' + name);
              const overflow = await page.locator('.draft-sheet:visible').evaluate(el => el.scrollWidth - el.clientWidth);
              assert.ok(overflow <= 1, label + ' draft controls clipped: ' + overflow);
              if (name === '编辑') {
                await page.locator('.draft-empty button').click();
                const edit = page.locator('.draft-node input');
                await edit.fill('同屏预览');
                await edit.evaluate(el => el.scrollIntoView({ block: 'center' }));
                const result = page.locator('.draft-proof .is-current');
                assert.equal(await result.textContent(), '同屏预览');
                for (const target of [result, edit]) assert.ok(await target.evaluate(el => {
                  const box = el.getBoundingClientRect();
                  return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
                }), label + ' edit or preview obstructed');
                await edit.press('Enter');
              }
            }
          }
          if (route === 'rules') assert.equal(await page.locator('.chapter').count(), 257);
          if (route === 'skills') {
            if (width <= 980) await page.locator('.index-toggle').click();
            await page.locator('.skill-seals').waitFor();
            const space = await page.locator('.skill-seals').evaluate(el => {
              const r = el.getBoundingClientRect();
              const box = selector => document.querySelector(selector).getBoundingClientRect();
              const stone = box('.dial-stone');
              const search = box('.index-rail__search');
              const name = box('.chapter-slips button span');
              const imprint = getComputedStyle(document.querySelector('.dial-imprint'));
              return {
                clear: r.top > stone.bottom && r.bottom <= el.parentElement.getBoundingClientRect().bottom + 1,
                centered: Math.abs(r.left + r.width / 2 - stone.left - stone.width / 2) < 1,
                aligned: Math.abs(stone.left - search.left) < search.width * .1,
                separated: stone.right < name.left && box('.skill-article').left - name.right < search.width * .45,
                visible: getComputedStyle(el).opacity === '1' && getComputedStyle(document.querySelector('.chapter-dial')).opacity === '1',
                revealed: imprint.transitionProperty === 'none' && parseFloat(imprint.maskPosition) === 0,
              };
            });
            assert.ok(space.clear && space.centered && space.visible && space.revealed, label + ': skill filters');
            if (width > 980) assert.ok(space.aligned && space.separated, label + ': skill column balance');
          }
          if (route === 'cards') {
            const bounds = await page.locator('.hand-types').evaluate(el => {
              const bottom = Math.max(...Array.from(document.querySelectorAll('.hand-face'), face => face.getBoundingClientRect().bottom));
              const row = el.getBoundingClientRect();
              return row.top > bottom && row.bottom <= document.querySelector('.hand-find').getBoundingClientRect().top
                && [...el.children].every(button => button.offsetTop === el.firstElementChild.offsetTop);
            });
            assert.ok(bounds, label + ': card categories should stay in one row below the fan');
            await page.locator('.hand-types button').nth(1).click();
            await page.waitForFunction(() => document.querySelectorAll('.hand-cards button').length === 2);
            const tracks = await page.locator('.hand-cards').evaluate(el => el.getAnimations({ subtree: true })
              .map(a => [a.effect.target.className, a.transitionProperty || a.animationName, a.effect.getComputedTiming().endTime]));
            assert.deepEqual(tracks, [], label + ': card filter with reduced motion');
          }
          if (route === 'roster') {
            for (let n = 0; n < 2; n++) {
              await page.locator('.account-block').click();
              const menu = page.locator('.window-menu');
              // A hovered icon can still inherit the global 0.01ms reduced-motion color transition.
              const tracks = await menu.evaluate(el => el.getAnimations({ subtree: true })
                .filter(a => a.transitionProperty !== 'color' || a.effect.getComputedTiming().endTime > .01)
                .map(a => a.transitionProperty || a.animationName));
              assert.deepEqual(tracks, [], label + ' menu with reduced motion');
              assert.ok(await page.locator('.menu-content').evaluate(el => el.scrollWidth <= el.clientWidth + 1), label + ' menu clipped');
              await page.keyboard.press('Escape');
              await menu.waitFor({ state: 'detached' });
            }
            assert.ok(await page.locator('.specimen').count() >= 2);
            await assertPainted(page, label + ' roster');
          }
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
    await testTokenReader(browser);
    await testWheelNavigation(browser);
    await testPanelMemory(browser);
    await testDraft(browser);
    await testPermissions(browser);
    await testCatalog(browser);
    await testNestedTokens(browser);
    await testAuthAndApi(browser);
    await testSubjectsAndPreferences(browser);
    await testSearchReaderAndRecords(browser);
    await testCrossPageMotion(browser);
    await testMobileIndex(browser);
    await testCollections(browser);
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
