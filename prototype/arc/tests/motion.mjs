import {chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const themeName=['light','suya','dark','elegant'].find(value=>process.argv.includes(`--${value}`))||'elegant';
const out=new URL(process.argv.find(arg=>arg.startsWith('--out='))?.slice(6)||`../../../tmp/arc-qa/${themeName}/`,import.meta.url);await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
const page=await browser.newPage({viewport:{width:1912,height:948}});const errors=[];
await page.routeWebSocket('ws://127.0.0.1:5500/prototype/arc/dist/index.html/ws',socket=>socket.close());
page.on('pageerror',e=>errors.push(e.message));
await page.goto(`http://127.0.0.1:5500/prototype/arc/dist/index.html?theme=${themeName}`);
await page.waitForSelector('[data-testid="badge-9"]');await page.evaluate(()=>document.fonts.ready);
const sample=action=>page.evaluate(async action=>{
  const stage=document.querySelector('.arc-stage'),samples=[],longTasks=[];
  const observer=new PerformanceObserver(list=>longTasks.push(...list.getEntries().map(e=>({start:e.startTime,duration:e.duration}))));observer.observe({type:'longtask',buffered:false});
  let start=performance.now(),last=start;
  if(action==='open')document.querySelector('.identity-choice[aria-pressed="true"]').click();
  if(action==='close')document.querySelector('[data-testid="return-collection"]').click();
  if(action==='reverse'){document.querySelector('.identity-choice[aria-pressed="true"]').click();setTimeout(()=>document.querySelector('[data-testid="return-collection"]').click(),250);}
  await new Promise(resolve=>{
    const frame=now=>{
      const r=document.querySelector('[data-testid="badge-9"]').getBoundingClientRect();
      samples.push({t:now-start,dt:now-last,p:Number(stage.style.getPropertyValue('--progress')),x:r.x,y:r.y,scrollY});last=now;
      if(now-start<1100)requestAnimationFrame(frame);else resolve();
    };requestAnimationFrame(frame);
  });observer.disconnect();
  // Only the first interval mixes performance.now() with an rAF timestamp.
  const delta=samples.slice(1).map(s=>s.dt).sort((a,b)=>a-b),at=q=>delta[Math.floor((delta.length-1)*q)];
  return {action,samples,p50:at(.5),p95:at(.95),p99:at(.99),maxInterval:delta.at(-1),visibility:document.visibilityState,longTasks,finalMode:stage.dataset.mode,readerVisible:getComputedStyle(document.querySelector('#arc-reader')).display!=='none'};
},action);
const motion=[];for(let run=0;run<(process.argv.includes('--repeat')?3:1);run++)for(const action of ['idle','open','close','reverse'])motion.push({...await sample(action),run});
await page.emulateMedia({reducedMotion:'reduce'});motion.push(await sample('open'));await page.emulateMedia({reducedMotion:'no-preference'});
const theme=[];
for(const name of (process.argv.includes('--repeat')?[]:['light','dark','suya','elegant'])){
  await page.evaluate(name=>window.setTheme(name),name);await page.waitForTimeout(350);
  theme.push(await page.evaluate(()=>({theme:document.documentElement.dataset.theme||'light',bodyFont:getComputedStyle(document.querySelector('.arc-skill')).fontFamily,text:getComputedStyle(document.body).color,bg:getComputedStyle(document.body).backgroundColor,overflow:document.documentElement.scrollWidth>innerWidth})));
  await page.screenshot({path:fileURLToPath(new URL(`theme-${name}.png`,out))});
}
await writeFile(new URL(process.argv.includes('--repeat')?'motion-repeat.json':'motion.json',out),JSON.stringify({environment:'temporary headless Edge; no screenshots during frame sampling; not a physical-display FPS guarantee',motion,theme,errors},null,2));
console.log(JSON.stringify({motion:motion.map(({samples,...r})=>({...r,frames:samples.length})),theme,errors},null,2));await browser.close();
