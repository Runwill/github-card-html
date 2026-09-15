import { test, expect } from '@playwright/test';

const origin = process.env.ARC_ORIGIN || 'http://127.0.0.1:5500';
const api = process.env.ARC_API || 'http://127.0.0.1:3000';
const entry = `${origin}/prototype/arc/dist/index.html?theme=elegant`;
const selection = page => page.locator('[data-testid^="badge-"][aria-pressed="true"]');
const identities = page => page.locator('[data-testid^="badge-"]');
const stage = page => page.locator('[data-mode]').first();
const preview = page => page.locator('.character-preview');
const runtimeErrors = new WeakMap();

test.use({
  browserName: 'chromium',
  channel: 'msedge',
  headless: true,
  viewport: { width: 1912, height: 948 },
  screenshot: 'off',
  video: 'off',
  trace: 'off'
});
test.describe.configure({ timeout: 45_000 });

test.beforeEach(async ({ page }) => {
  // Evidence/report writes must not let the local editor reload the test page.
  await page.routeWebSocket('ws://127.0.0.1:5500/prototype/arc/dist/index.html/ws',socket=>socket.close());
  runtimeErrors.set(page, []);
  page.on('pageerror', error => runtimeErrors.get(page).push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('strength', '0');
    localStorage.setItem('lang', 'zh');
    window.__arcQaDetailCalls = [];
    window.open = function (url, target) {
      window.__arcQaDetailCalls.push({ url: new URL(url, document.baseURI).href, target });
      return {};
    };
  });
  await page.route('**/api/**', route => {
    const method = route.request().method();
    return ['GET', 'HEAD', 'OPTIONS'].includes(method) ? route.continue() : route.abort();
  });
  await page.goto(entry);
  await expect(identities(page)).toHaveCount(6);
  await expect(selection(page)).toHaveAttribute('data-testid','badge-2');
  await page.getByTestId('badge-9').click(); // Explicit baseline for the existing rule/token fixtures.
});

test.afterEach(async ({ page }) => {
  expect(runtimeErrors.get(page), 'Unexpected runtime errors').toEqual([]);
});

test('return never steals the next input focus; keyboard selection keeps its activation target', async ({page}) => {
  await selection(page).click();
  await page.evaluate(()=>{
    document.querySelector('[data-testid="return-collection"]').click();
    document.querySelector('[data-testid="search"]').focus();
  });
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await expect(page.getByTestId('search')).toBeFocused();
  await page.keyboard.type('li');
  await expect(page.getByTestId('search')).toHaveValue('li');
  await page.getByTestId('search').clear();
  await page.getByTestId('badge-9').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('badge-11')).toBeFocused();
  await expect(selection(page)).toHaveAttribute('data-testid','badge-11');
  await expect(stage(page)).toHaveAttribute('data-mode','browse');
  for(const [key,boundary,clicked] of [['Home',2,8],['End',125,11]]){
    await selection(page).focus();await page.keyboard.press(key);await page.keyboard.press(key);
    await expect(page.getByTestId(`badge-${boundary}`)).toBeFocused();
    await page.getByTestId(`badge-${clicked}`).click();
    await expect(selection(page)).toHaveAttribute('data-testid',`badge-${clicked}`);
    await expect(page.getByTestId(`badge-${clicked}`)).toBeFocused();
  }
  await page.keyboard.press('Enter');
  await expect(stage(page)).toHaveAttribute('data-mode','read');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('badge-11')).toBeFocused();
  expect(await page.evaluate(()=>scrollY)).toBe(0);
});

test('short landscape keeps its text index above the preview and the reading title reachable', async ({page}) => {
  await page.setViewportSize({width:675,height:371});
  await expect(page.locator('.identity-track-hint')).toBeVisible();
  const indexBox=await page.locator('.identity-track').boundingBox(),previewBox=await preview(page).boundingBox();
  expect(indexBox.y+indexBox.height).toBeLessThan(previewBox.y);
  await selection(page).click();
  await page.waitForFunction(()=>Number(document.querySelector('.arc-stage').style.getPropertyValue('--progress'))===1);
  const result=await page.evaluate(()=>{
    const selected=document.querySelector('.identity-choice[aria-pressed="true"]').getBoundingClientRect();
    return {left:selected.left,right:selected.right,top:selected.top,header:document.querySelector('.arc-header').getBoundingClientRect().bottom,titleBottom:document.querySelector('#arc-reader h2').getBoundingClientRect().bottom,height:innerHeight,width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth};
  });
  expect(result.left).toBeGreaterThanOrEqual(0);expect(result.right).toBeLessThanOrEqual(result.width);
  expect(result.top).toBeGreaterThan(result.header);
  expect(result.titleBottom).toBeLessThan(result.height);
  expect(result.overflow).toBe(false);
});

for(const noWebGL of [false,true]){
  test(`${noWebGL?'no-WebGL fallback':'WebGL'} uses a static material-only lower fade through both view states`,async ({page})=>{
    if(noWebGL){
      await page.addInitScript(()=>{
        const original=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(type,...args){return type==='webgl'?null:original.call(this,type,...args);};
      });
      await page.reload();
      await expect(identities(page)).toHaveCount(6);
    }
    const frame=page.locator('.arc-surface-frame'),fallback=page.locator('.arc-surface-fallback');
    await expect(frame).toHaveCount(1);
    await expect(frame.locator(':scope > canvas.arc-surface')).toHaveCount(1);
    await expect(frame.locator('.identity-track,.arc-identity,.collection-intro,#arc-reader,.arc-header')).toHaveCount(0);
    let browse;
    if(noWebGL){
      await expect(frame.locator(':scope > img.arc-surface-fallback')).toBeVisible();
      await expect(fallback).toHaveJSProperty('naturalWidth',2048);
      browse=await fallback.boundingBox();
      expect(browse.width).toBeCloseTo(browse.height,3);
    }else{
      expect(await frame.locator('canvas').evaluate(canvas=>Boolean(canvas.getContext('webgl')))).toBe(true);
      await expect(fallback).toHaveCount(0);
    }
    const samples=await frame.evaluate(async element=>{
      const sample=()=>{
        const style=getComputedStyle(element),rect=element.getBoundingClientRect(),stage=document.querySelector('.arc-stage');
        return {p:Number(stage.style.getPropertyValue('--progress')),mask:style.maskImage,supported:CSS.supports('mask-image',style.maskImage),maskPosition:style.maskPosition,maskSize:style.maskSize,
          transform:style.transform,translate:style.translate,rotate:style.rotate,scale:style.scale,x:rect.x,y:rect.y,height:rect.height,
          ringBottom:parseFloat(stage.style.getPropertyValue('--ring-y'))+parseFloat(stage.style.getPropertyValue('--ring-size'))};
      };
      const samples=[sample()];
      document.querySelector('.identity-choice[aria-pressed="true"]').click();
      await new Promise(resolve=>{
        const tick=()=>{const state=sample();samples.push(state);if(state.p===1)resolve();else requestAnimationFrame(tick);};
        requestAnimationFrame(tick);
      });
      return samples;
    });
    const {p,ringBottom,...fixed}=samples[0];
    expect(p).toBe(0);
    expect(fixed.supported).toBe(true);
    expect(fixed.mask).toMatch(/^linear-gradient\(rgb\(0, 0, 0\) 72%,/);
    expect(fixed.mask).toMatch(/rgba\(0, 0, 0, 0\)\)$/);
    for(const property of ['transform','translate','rotate','scale'])expect(fixed[property]).toBe('none');
    expect(fixed.height).toBeCloseTo(page.viewportSize().height,3);
    expect(samples.some(state=>state.p>0&&state.p<1)).toBe(true);
    for(const {p,ringBottom,...state} of samples)expect(state).toEqual(fixed);
    const read=samples.at(-1);
    expect(read.ringBottom).toBeGreaterThan(0);
    expect(read.ringBottom).toBeLessThan(fixed.height*.72);
    if(noWebGL){
      const readBox=await fallback.boundingBox();
      expect(readBox.width).toBeCloseTo(readBox.height,3);
      expect(readBox.y).toBeLessThan(browse.y);
    }else await expect(fallback).toHaveCount(0);
    await expect(page.locator('#arc-reader h2')).toBeVisible();
  });
}

test('real pointer reaches all six names through transparent heading space at three desktop sizes',async ({page})=>{
  test.setTimeout(90_000);
  const otherArrows=page.locator('.identity-choice[aria-pressed="false"] svg');
  for(const [width,height] of [[1288,910],[917,849],[1912,948]]){
    await page.setViewportSize({width,height});
    for(const id of [2,6,8,9,11,125]){
      const choice=page.getByTestId(`badge-${id}`);
      await expect(choice).toHaveAttribute('aria-pressed','false');
      // Do not replace these clicks with DOM dispatch or force: hit testing is the regression.
      await choice.click({timeout:5000});
      await expect(selection(page)).toHaveAttribute('data-testid',`badge-${id}`);
      await expect(stage(page)).toHaveAttribute('data-mode','browse');
      await expect(preview(page)).toHaveAttribute('data-character-id',String(id));
      await expect(choice.locator('svg')).toHaveCSS('opacity','1');
      await expect.poll(()=>otherArrows.evaluateAll(elements=>elements.map(e=>getComputedStyle(e).opacity))).toEqual(Array(5).fill('0'));
      await choice.click({timeout:5000});
      await expect(stage(page)).toHaveAttribute('data-mode','read');
      await page.waitForFunction(()=>Number(document.querySelector('.arc-stage').style.getPropertyValue('--progress'))===1);
      await expect(choice.locator('svg')).toHaveCSS('opacity','0');
      await expect.poll(()=>otherArrows.evaluateAll(elements=>elements.map(e=>getComputedStyle(e).opacity))).toEqual(Array(5).fill('0'));
      await page.getByTestId('return-collection').click({timeout:5000});
      await page.waitForFunction(()=>Number(document.querySelector('.arc-stage').style.getPropertyValue('--progress'))===0);
      await expect(selection(page)).toHaveAttribute('data-testid',`badge-${id}`);
    }
  }
});

test('every selected identity stays visible below the header throughout expansion',async ({page})=>{
  for(const id of [2,6,8,9,11,125]){
    await page.getByTestId(`badge-${id}`).click();
    const samples=await page.evaluate(async id=>{
      document.querySelector('.identity-choice[aria-pressed="true"]').click();
      const samples=[];
      await new Promise(resolve=>{
        const frame=()=>{
          const badge=document.querySelector(`[data-testid="badge-${id}"]`),r=badge.getBoundingClientRect();
          const p=Number(document.querySelector('.arc-stage').style.getPropertyValue('--progress'));
          samples.push({x:r.x,right:r.right,y:r.y,header:document.querySelector('.arc-header').getBoundingClientRect().bottom,opacity:Number(getComputedStyle(badge.parentElement).opacity),p});
          if(p===1)resolve();else requestAnimationFrame(frame);
        };requestAnimationFrame(frame);
      });
      return samples;
    },id);
    expect(samples.length).toBeGreaterThan(2);
    for(const s of samples){expect(s.y).toBeGreaterThan(s.header);expect(s.x).toBeGreaterThan(0);expect(s.right).toBeLessThan(1912);expect(s.opacity).toBe(1);}
    await page.getByTestId('return-collection').click();
    await page.waitForFunction(()=>Number(document.querySelector('.arc-stage').style.getPropertyValue('--progress'))===0);
  }
});

test('query edits and both clear controls cancel the shared locator', async ({ page }) => {
  const search = page.getByTestId('search');
  await page.evaluate(() => {
    const cancel = window.scrollActions.cancel;
    window.__arcQaCancelCount = 0;
    window.scrollActions.cancel = function (...args) {
      window.__arcQaCancelCount++;
      return cancel.apply(this, args);
    };
  });
  for (const action of ['input', 'clear']) {
    await search.fill('李耳');
    await selection(page).click();
    await page.waitForFunction(() => Number(document.querySelector('.arc-stage').style.getPropertyValue('--progress')) === 1);
    await page.locator('#arc-reader h2 characterName').dblclick();
    await expect(page.locator('#row-highlight-overlay')).toBeAttached();
    const before = await page.evaluate(() => window.__arcQaCancelCount);
    if (action === 'input') await search.fill('li');
    else await page.getByRole('search').getByRole('button', { name: '清除检索', exact: true }).click();
    expect(await page.evaluate(() => window.__arcQaCancelCount)).toBe(before + 1);
    await expect(page.locator('#row-highlight-overlay')).toHaveCount(0);
    await expect(stage(page)).toHaveAttribute('data-mode', action === 'input' ? 'browse' : 'read');
  }
  await page.getByTestId('return-collection').click();
  await search.fill('zzqvxnotfound');
  const before = await page.evaluate(() => window.__arcQaCancelCount);
  await page.getByTestId('empty-state').getByRole('button', { name: '清除检索', exact: true }).click();
  expect(await page.evaluate(() => window.__arcQaCancelCount)).toBe(before + 1);
  await expect(search).toHaveValue('');
  await expect(identities(page)).toHaveCount(6);
});

test('an interrupted locator cannot reopen a dismissed reader', async ({page}) => {
  await page.evaluate(()=>{
    document.querySelector('.character-preview[data-character-id="9"] characterName').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
    requestAnimationFrame(()=>document.querySelector('[data-testid="return-collection"]').click());
  });
  await page.waitForTimeout(1000);
  await expect(stage(page)).toHaveAttribute('data-mode','browse');
  expect(await stage(page).evaluate(e=>Number(e.style.getPropertyValue('--progress')))).toBe(0);
});

test('token labels follow language and same-character locating keeps the arc settled', async ({page}) => {
  await page.getByRole('button',{name:'切换语言',exact:true}).click();
  await expect(preview(page).locator('characterName')).toHaveAttribute('aria-label',/Open token details/);
  await selection(page).click();await page.waitForTimeout(850);
  await page.locator('#arc-reader h2 characterName').dblclick();await page.waitForTimeout(80);
  expect(await stage(page).evaluate(e=>Number(e.style.getPropertyValue('--progress')))).toBe(1);
  await expect(page.locator('#row-highlight-overlay')).toBeAttached();
});

test('API identities and complete skill references are preserved', async ({ page, request }) => {
  const characters = await (await request.get(`${api}/api/character`)).json();
  const skills = await (await request.get(`${api}/api/skill?strength=0`)).json();
  expect(characters).toHaveLength(6);
  for (const character of characters.sort((a, b) => a.id - b.id)) {
    const badge = page.getByTestId(`badge-${character.id}`);
    await expect(badge).toBeVisible();
    await expect(badge).toHaveText(character.name);
    await expect(page.locator('.identity-track .identity-glyph,.identity-track .identity-meta,.identity-track [data-token-detail-id]')).toHaveCount(0);
    await badge.click();
    await expect(badge).toHaveAttribute('aria-pressed', 'true');
    await expect(stage(page)).toHaveAttribute('data-mode', 'browse');
    await expect(preview(page)).toHaveCount(1);
    await expect(preview(page)).toHaveAttribute('data-character-id',String(character.id));
    await expect(preview(page).locator('.identity-name characterName')).toContainText(character.name);
    await expect(page.locator('.expand-control,[data-testid="open-character"]')).toHaveCount(0);
    await expect(page.locator('.identity-title,.eyebrow')).toHaveCount(0);
    const symbol=preview(page).locator('.identity-symbol');
    await expect(symbol).toHaveCount(1);await expect(symbol).toHaveAttribute('role','img');
    const mask=await symbol.evaluate(e=>getComputedStyle(e).getPropertyValue('--identity-mask').trim());
    const path=mask.match(/^url\(["']?(.*?)["']?\)$/)?.[1];
    expect(path).toBeTruthy();
    expect(decodeURIComponent(new URL(path,origin).pathname)).toBe(`/source/${character.position}${character.dominator?'_君主':''}.png`);
    const epithet=page.locator('.epithet-layer');
    await expect(epithet).toHaveAttribute('aria-hidden','true');
    await expect(epithet).toHaveJSProperty('inert',true);
    await expect(epithet).toHaveCSS('pointer-events','none');
    const title=await page.evaluate(async html=>{
      const expected=document.createElement('div');expected.innerHTML=html||'';
      // Compare API-authored markup after the shared enhancement contract, never flatten rich titles.
      await window.enhanceProgramPanel(expected,{compressionPath:'/base/compression.json',collapsible:false,passes:2,skillUrl:window.endpoints.skill('0')});
      window.i18n?.apply?.(expected);
      return {text:expected.textContent,html:expected.innerHTML};
    },character.title);
    await expect(epithet.locator('.epithet-text')).toHaveText(title.text);
    expect(await epithet.locator('.epithet-text > div').innerHTML()).toBe(title.html);
    await selection(page).click();
    const reader = page.locator('#arc-reader');
    await expect(reader).toHaveAttribute('data-character-id', String(character.id));
    await expect(reader.locator(`[data-token-detail-collection="character"][data-token-detail-id="${character._id}"]`).first()).toContainText(character.name);
    await expect(reader.locator('.arc-character-title')).toHaveText(title.text);
    const expected = skills.filter(skill => skill.role?.some(role => role.id === character.id));
    for (const skill of expected) {
      const name = reader.locator(`.arc-skill [data-token-detail-collection="skill"][data-token-detail-id="${skill._id}"]`).first();
      await expect(name).toHaveText(skill.name);
      const rule = name.locator('xpath=ancestor::pronounscope[1]');
      await expect(rule).toContainText('<');
      await expect(rule).toContainText('>');
      for (const role of skill.role || []) {
        await expect(rule.locator(`charactername.characterID${role.id}`)).toContainText(characters.find(item => item.id === role.id)?.name || '');
      }
    }
    await expect(reader.locator('skillquoteleft').first()).not.toBeEmpty();
    await expect(reader.locator('skillquoteright').first()).not.toBeEmpty();
    expect(await reader.locator('[data-token-detail-collection="term-fixed"], [data-token-detail-collection="term-dynamic"]').count()).toBeGreaterThan(0);
    await page.getByTestId('return-collection').click();
  }
});

for(const theme of ['light','dark','suya','elegant']){
  test(`${theme}: text index hover, persistent selection and keyboard feedback survive reduced motion`,async ({page})=>{
    await page.goto(entry.replace('theme=elegant',`theme=${theme}`));
    await expect(identities(page)).toHaveCount(6);
    let normalDuration;
    for(const reducedMotion of ['no-preference','reduce']){
      await page.emulateMedia({reducedMotion});
      await page.mouse.move(0,0);
      const initial=await selection(page).getAttribute('data-testid'),id=initial==='badge-8'?9:8,badge=page.getByTestId(`badge-${id}`);
      await identities(page).evaluateAll(elements=>Promise.all(elements.flatMap(e=>e.getAnimations().map(a=>a.finished))));
      const selectedName=selection(page).locator('span');
      const underline=await selectedName.evaluate(e=>getComputedStyle(e).borderBottomColor);
      expect(underline).not.toBe('rgba(0, 0, 0, 0)');
      await expect(selectedName).toHaveCSS('border-bottom-style','solid');
      await badge.evaluate(element=>{
        const sample=()=>{const s=getComputedStyle(element),r=element.getBoundingClientRect();return {color:s.color,transform:s.transform,x:r.x,y:r.y,width:r.width,height:r.height};};
        const duration=Math.max(...getComputedStyle(element).transitionDuration.split(',').map(v=>parseFloat(v)*1000));
        const samples=[sample()];
        window.__arcQaIndexHover=new Promise(resolve=>element.addEventListener('pointerenter',()=>{
          const start=performance.now();
          const tick=()=>{samples.push(sample());if(performance.now()-start>=duration+80)resolve({samples,duration});else requestAnimationFrame(tick);};
          requestAnimationFrame(tick);
        },{once:true}));
      });
      await badge.hover();
      const {samples,duration}=await page.evaluate(()=>window.__arcQaIndexHover),first=samples[0],last=samples.at(-1);
      expect(last.color).not.toBe(first.color);
      if(reducedMotion==='no-preference'){
        normalDuration=duration;expect(duration).toBeGreaterThan(0);
        expect(samples.some(s=>s.color!==first.color&&s.color!==last.color)).toBe(true);
      }else expect(duration).toBeLessThan(normalDuration);
      for(const {color,...shape} of samples){const {color:_,...base}=first;expect(shape).toEqual(base);}
      await expect(selection(page)).toHaveAttribute('data-testid',initial);
      await expect(stage(page)).toHaveAttribute('data-mode','browse');
      await expect(selectedName).toHaveCSS('border-bottom-color',underline);
      await expect(badge.locator('span')).toHaveCSS('border-bottom-color','rgba(0, 0, 0, 0)');
      const faces=await identities(page).evaluateAll(elements=>elements.map(e=>{const s=getComputedStyle(e);return [s.backgroundColor,s.backgroundImage,s.borderTopWidth,s.borderRightWidth,s.borderBottomWidth,s.borderLeftWidth,s.boxShadow,s.borderRadius];}));
      for(const face of faces)expect(face).toEqual(['rgba(0, 0, 0, 0)','none','0px','0px','0px','0px','none','0px']);
      await page.mouse.move(0,0);
      await page.keyboard.press('Tab');await badge.focus();
      await expect(badge).toBeFocused();
      expect(await badge.evaluate(e=>e.matches(':focus-visible'))).toBe(true);
      await expect(badge).toHaveCSS('outline-color',underline);
      await expect(badge).toHaveCSS('outline-style','solid');
      expect(await badge.evaluate(e=>parseFloat(getComputedStyle(e).outlineWidth))).toBeGreaterThan(0);
      const activation=reducedMotion==='reduce'?'Space':'Enter';
      await page.keyboard.press(activation);
      await expect(selection(page)).toHaveAttribute('data-testid',`badge-${id}`);
      await expect(stage(page)).toHaveAttribute('data-mode','browse');
      await expect(selectedName).toHaveCSS('border-bottom-color',underline);
      await page.keyboard.press(activation);
      await expect(stage(page)).toHaveAttribute('data-mode','read');
      await page.waitForFunction(()=>Number(document.querySelector('.arc-stage').style.getPropertyValue('--progress'))===1);
      await expect(selection(page)).toHaveAttribute('data-testid',`badge-${id}`);
      await expect(selectedName).toHaveCSS('border-bottom-color',underline);
      await page.getByTestId('return-collection').click();
      await page.waitForFunction(()=>Number(document.querySelector('.arc-stage').style.getPropertyValue('--progress'))===0);
    }
  });
}

test('search handles names, joined/spaced pinyin, initials, skills and no results', async ({ page }) => {
  const search = page.getByTestId('search');
  for (const query of ['李耳', 'lier', 'li er', 'le', '观复', 'guanfu']) {
    await search.fill(query);
    await expect(page.getByTestId('badge-9')).toBeVisible();
    await expect(identities(page)).toHaveCount(1);
  }
  await search.fill('xuan zang');
  await expect(page.getByTestId('badge-8')).toBeVisible();
  await search.fill('zzqvxnotfound');
  await expect(identities(page)).toHaveCount(0);
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await expect(selection(page)).toHaveCount(0);
  await expect(preview(page)).toHaveCount(0);
  await search.clear();
  await expect(identities(page)).toHaveCount(6);
});

test('return remembers query and selection and every result remains reachable', async ({ page }) => {
  const search = page.getByTestId('search');
  await search.fill('列御寇');
  await selection(page).click();
  await expect(stage(page)).toHaveAttribute('data-mode', 'read');
  await page.getByTestId('return-collection').click();
  await expect(search).toHaveValue('列御寇');
  await expect(selection(page)).toHaveAttribute('data-testid', 'badge-11');
  await search.clear();
  await expect(selection(page)).toHaveAttribute('data-testid','badge-11');
  await selection(page).focus();await page.keyboard.press('Home');
  await expect(page.getByTestId('previous')).toBeDisabled();
  const visited = new Set();
  for (let i = 0; i < 6; i++) {
    visited.add(await selection(page).getAttribute('data-testid'));
    if(i<5)await page.getByTestId('next').click();
  }
  expect(visited.size).toBe(6);
  await expect(page.getByTestId('next')).toBeDisabled();
  await page.getByTestId('previous').click();
  await expect(selection(page)).toHaveAttribute('data-testid', [...visited].at(-2));
});

test('filter selects the first match and clearing retains the current legal selection', async ({ page }) => {
  const search = page.getByTestId('search');
  await expect(selection(page)).toHaveCount(1);
  await expect(selection(page)).toHaveAttribute('data-testid', 'badge-9');
  for (const retained of [11, 9]) {
    await page.getByTestId(`badge-${retained}`).click();
    await search.fill('玄奘');
    await expect(identities(page)).toHaveCount(1);
    await expect(selection(page)).toHaveCount(1);
    await expect(selection(page)).toHaveAttribute('data-testid', 'badge-8');
    await selection(page).click();
    await expect(page.locator('#arc-reader')).toHaveAttribute('data-character-id', '8');
    await page.getByTestId('return-collection').click();
    await expect(search).toHaveValue('玄奘');
    await search.clear();
    await expect(identities(page)).toHaveCount(6);
    await expect(selection(page)).toHaveCount(1);
    await expect(selection(page)).toHaveAttribute('data-testid', 'badge-8');
  }
});

test('index first click selects and second click reads; wheel only selects once per gesture',async ({page})=>{
  await page.getByTestId('badge-8').click();
  await expect(selection(page)).toHaveAttribute('data-testid','badge-8');
  await expect(preview(page)).toHaveAttribute('data-character-id','8');
  await expect(stage(page)).toHaveAttribute('data-mode','browse');
  await page.getByTestId('badge-8').click();
  await expect(stage(page)).toHaveAttribute('data-mode','read');
  await expect(page.locator('#arc-reader')).toHaveAttribute('data-character-id','8');
  expect(await page.evaluate(()=>window.__arcQaDetailCalls)).toHaveLength(0);
  await page.waitForFunction(()=>Number(document.querySelector('.arc-stage').style.getPropertyValue('--progress'))===1);
  const settled=await selection(page).evaluate(async element=>{
    element.click();const values=[];
    await new Promise(resolve=>{const frame=()=>{values.push(Number(document.querySelector('.arc-stage').style.getPropertyValue('--progress')));if(values.length===4)resolve();else requestAnimationFrame(frame);};requestAnimationFrame(frame);});
    return values;
  });
  expect(settled).toEqual([1,1,1,1]);
  await page.getByTestId('return-collection').click();
  await page.waitForFunction(()=>Number(document.querySelector('.arc-stage').style.getPropertyValue('--progress'))===0);
  const pose=()=>stage(page).evaluate(e=>['--ring-x','--ring-y','--ring-size','--progress'].map(k=>e.style.getPropertyValue(k)));
  const before=await pose();
  const wheel=(selector,deltas)=>page.evaluate(({selector,deltas})=>deltas.map(deltaY=>{
    const event=new WheelEvent('wheel',{deltaY,bubbles:true,cancelable:true});document.querySelector(selector).dispatchEvent(event);return event.defaultPrevented;
  }),{selector,deltas});
  expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight+2)).toBe(true);
  expect(await wheel('.arc-stage',[40,120,80])).toEqual([true,true,true]);
  await expect(selection(page)).toHaveAttribute('data-testid','badge-9');
  await expect(stage(page)).toHaveAttribute('data-mode','browse');
  expect(await pose()).toEqual(before);
  expect(await wheel('[data-testid=search]',[120])).toEqual([false]);
  expect(await wheel('.character-preview characterName',[120])).toEqual([false]);
  await page.waitForTimeout(200);await wheel('.arc-stage',[-40,-100]);
  await expect(selection(page)).toHaveAttribute('data-testid','badge-8');
  await selection(page).click();
  expect(await wheel('#arc-reader',[120])).toEqual([false]);
  await expect(selection(page)).toHaveAttribute('data-testid','badge-8');
  await page.getByTestId('return-collection').click();
  await page.setViewportSize({width:675,height:371});
  expect(await wheel('.identity-track',[120])).toEqual([false]);
});

test('test-only eight-record fixture preserves six-item groups, bounded navigation and ID search',async ({page,request})=>{
  const characters=await (await request.get(`${api}/api/character`)).json();
  const extra=[900001,900002].map((id,i)=>({...characters.at(-1),id,_id:`fffffffffffffffffffffff${i+1}`,name:`测试人物${i?'乙':'甲'}`,title:'',py:'',pyAbbr:''}));
  await page.route('**/api/character',route=>route.fulfill({json:[...characters,...extra]}));
  await page.reload();
  await expect(identities(page)).toHaveCount(6);
  await expect(selection(page)).toHaveAttribute('data-testid','badge-2');
  const pages=page.locator('.index-pages');
  await expect(pages).toContainText('本组 1–6');
  await expect(pages.getByRole('button',{name:'上一组',exact:true})).toBeDisabled();
  await pages.getByRole('button',{name:'下一组',exact:true}).click();
  await expect(identities(page)).toHaveCount(2);
  await expect(pages).toContainText('本组 7–8');
  await expect(selection(page)).toHaveAttribute('data-testid','badge-900001');
  await expect(pages.getByRole('button',{name:'下一组',exact:true})).toBeDisabled();
  await selection(page).focus();await page.keyboard.press('End');await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('badge-900002')).toBeFocused();
  await expect(page.getByTestId('next')).toBeDisabled();
  await page.getByTestId('search').fill('900002');
  await expect(identities(page)).toHaveCount(1);
  await page.getByTestId('search').clear();
  await expect(selection(page)).toHaveAttribute('data-testid','badge-900002');
  await selection(page).focus();await page.keyboard.press('Home');await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('badge-2')).toBeFocused();
  await expect(page.getByTestId('previous')).toBeDisabled();
});

test('era zero-match clears old reader HTML and valid empty-skill characters remain readable',async ({page})=>{
  // Explicit empty-era response is a valid API fixture, not an unavailable backend.
  await page.route('**/api/skill?strength=1',route=>route.fulfill({json:[]}));
  await page.getByTestId('search').fill('观复');
  await selection(page).click();
  await expect(page.locator('#arc-reader .arc-skill')).not.toHaveCount(0);
  await page.getByTestId('era').click();
  await expect.poll(()=>page.evaluate(()=>localStorage.getItem('strength'))).toBe('1');
  await expect(stage(page)).toHaveAttribute('data-mode','browse');
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await expect(selection(page)).toHaveCount(0);await expect(preview(page)).toHaveCount(0);
  await expect(page.locator('#arc-reader .character-document')).toHaveCount(0);
  await page.getByTestId('search').clear();
  await expect(preview(page).locator('.empty-skills')).toHaveText('当前纪元暂无技能');
  await expect(preview(page).locator('.identity-skills')).toBeEmpty();
  await selection(page).click();
  await expect(page.locator('#arc-reader h2')).not.toBeEmpty();
  await expect(page.locator('#arc-reader .empty-skills')).toHaveText('当前纪元暂无技能');
  await expect(page.locator('#arc-reader .arc-skill')).toHaveCount(0);
});

test('single-click character, skill and term open the right root-level detail exactly once', async ({ page }) => {
  for (let cycle = 0; cycle < 3; cycle++) {
    await selection(page).click();
    await expect(stage(page)).toHaveAttribute('data-mode', 'read');
    if (cycle < 2) await page.getByTestId('return-collection').click();
  }
  for (const collection of ['character', 'skill', 'term-fixed']) {
    const token = page.locator(`#arc-reader [data-token-detail-collection="${collection}"]`).first();
    await expect(token).toBeVisible();
    expect(await token.evaluate(element => Boolean(element.closest('button, a, [role="button"]')))).toBe(false);
    const id = await token.getAttribute('data-token-detail-id');
    const before = await page.evaluate(() => window.__arcQaDetailCalls.length);
    await token.click();
    await expect.poll(() => page.evaluate(() => window.__arcQaDetailCalls.length)).toBe(before + 1);
    await page.waitForTimeout(480);
    const calls = await page.evaluate(() => window.__arcQaDetailCalls);
    expect(calls).toHaveLength(before + 1);
    const url = new URL(calls.at(-1).url);
    expect(url.pathname).toBe('/token_detail.html');
    expect(url.searchParams.get('collection')).toBe(collection);
    expect(url.searchParams.get('id')).toBe(id);
    expect(url.searchParams.get('sourcePanel')).toBe('panel_character');
  }
});

test('character double-click locates the reading state without a stray detail', async ({ page }) => {
  const token = preview(page).locator('[data-token-detail-collection="character"]').first();
  await token.dblclick();
  await expect(stage(page)).toHaveAttribute('data-mode', 'read');
  await expect(page.locator('#arc-reader')).toHaveAttribute('data-character-id', '9');
  await page.waitForTimeout(520);
  expect(await page.evaluate(() => window.__arcQaDetailCalls)).toHaveLength(0);
  const identity = page.locator('#arc-reader [data-token-detail-collection="character"]').first();
  await identity.dblclick();
  await page.waitForTimeout(520);
  await expect(stage(page)).toHaveAttribute('data-mode', 'read');
  expect(await page.evaluate(() => window.__arcQaDetailCalls)).toHaveLength(0);
});

for (const [collection, panelId, method] of [['skill', 'panel_skill', 'class'], ['term-fixed', 'panel_term', 'tag']]) {
  test(`${collection} double-click uses the existing definition locator`, async ({ page }) => {
    await selection(page).click();
    await page.route('**/index.html?tokenLocator=*', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Locator destination intercepted by read-only QA</title>' }));
    const token = page.locator(`#arc-reader [data-token-detail-collection="${collection}"]`).first();
    await token.dblclick();
    await page.waitForURL(url => url.pathname === '/index.html' && url.searchParams.has('tokenLocator'));
    const locator = JSON.parse(new URL(page.url()).searchParams.get('tokenLocator'));
    expect(locator.panelId).toBe(panelId);
    expect(locator.method).toBe(method);
    expect(locator.className || locator.key).toBeTruthy();
  });
}

test('era request commits atomically and a failed request preserves the previous state', async ({ page }) => {
  await selection(page).click();
  const era = page.getByTestId('era');
  const reader = page.locator('#arc-reader');
  await expect(reader).toBeVisible();
  await page.waitForFunction(()=>Number(document.querySelector('.arc-stage').style.getPropertyValue('--progress'))===1);
  const oldText = await reader.innerText();
  const oldLabel = await era.innerText();
  let release;
  const barrier = new Promise(resolve => { release = resolve; });
  await page.route('**/api/skill?strength=1', async route => {
    await barrier;
    await route.continue();
  });
  await era.click();
  await expect(era).toBeDisabled();
  expect(await reader.innerText()).toBe(oldText);
  expect(await era.innerText()).toBe(oldLabel);
  expect(await page.evaluate(() => localStorage.getItem('strength'))).toBe('0');
  release();
  await expect(era).toBeEnabled();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('strength'))).toBe('1');
  await expect(era).not.toHaveText(oldLabel);
  await expect(reader).not.toHaveText(oldText);
  const currentText = await reader.innerText();
  const currentLabel = await era.innerText();
  await page.route('**/api/skill?strength=2', route => route.fulfill({ status: 503, body: '{"message":"QA unavailable"}', contentType: 'application/json' }));
  await era.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(era).toBeEnabled();
  expect(await era.innerText()).toBe(currentLabel);
  expect(await reader.innerText()).toBe(currentText);
  expect(await page.evaluate(() => localStorage.getItem('strength'))).toBe('1');
});
