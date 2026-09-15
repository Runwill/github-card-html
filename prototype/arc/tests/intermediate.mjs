import {chromium} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir} from 'node:fs/promises';
const theme=['light','suya','dark','elegant'].find(value=>process.argv.includes(`--${value}`))||'elegant';
const out=new URL(process.argv.find(arg=>arg.startsWith('--out='))?.slice(6)||`../../../tmp/arc-qa/${theme}/`,import.meta.url);await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
for(const threshold of [.05,.15,.35,.55,.75,.95]){
  const page=await browser.newPage({viewport:{width:1180,height:734}});
  await page.routeWebSocket('ws://127.0.0.1:5500/prototype/arc/dist/index.html/ws',socket=>socket.close());
  await page.addInitScript(()=>{
    const raf=window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame=callback=>raf(time=>{
      if(window.__freeze)return;
      callback(time);
      const p=Number(document.querySelector('.arc-stage')?.style.getPropertyValue('--progress'));
      if(window.__pauseAt&&p>=window.__pauseAt)window.__freeze=p;
    });
  });
  await page.goto(`http://127.0.0.1:5500/prototype/arc/dist/index.html?theme=${theme}`);
  await page.waitForSelector('[data-testid="badge-9"]');await page.evaluate(()=>document.fonts.ready);
  await page.evaluate(threshold=>{window.__pauseAt=threshold;document.querySelector('.identity-choice[aria-pressed="true"]').click();},threshold);
  await page.waitForFunction(()=>window.__freeze,{},{polling:30});
  await page.screenshot({path:fileURLToPath(new URL(`mid-${threshold}.png`,out))});
  console.log(threshold,await page.evaluate(()=>window.__freeze));await page.close();
}
await browser.close();
