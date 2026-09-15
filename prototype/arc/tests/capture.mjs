import {chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const theme=['light','suya','dark','elegant'].find(value=>process.argv.includes(`--${value}`))||'elegant';
const out=new URL(`../../../tmp/arc-qa/${theme}/`,import.meta.url);await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
const report=[];
for(const [width,height] of [[917,849],[917,866],[1294,912],[1912,948],[1872,1086],[1180,692],[1180,734],[675,371],[371,675]]){
  const page=await browser.newPage({viewport:{width,height}});const errors=[];
  await page.routeWebSocket('ws://127.0.0.1:5500/prototype/arc/dist/index.html/ws',socket=>socket.close());
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:5500/prototype/arc/dist/index.html?theme=${theme}`);
  await page.waitForSelector('[data-testid="badge-9"]');await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(300);
  const measure=()=>page.evaluate(()=>({
    width:innerWidth,height:innerHeight,mode:document.querySelector('.arc-stage').dataset.mode,progress:Number(document.querySelector('.arc-stage').style.getPropertyValue('--progress')),scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight,
    controls:[...document.querySelectorAll('button,a,input')].filter(e=>e.getBoundingClientRect().width&&getComputedStyle(e).visibility==='visible').map(e=>{const r=e.getBoundingClientRect();return {id:e.dataset.testid||e.textContent||e.getAttribute('aria-label'),x:r.x,y:r.y,w:r.width,h:r.height};}),
    names:[...document.querySelectorAll('.identity-name')].map(e=>{const r=e.getBoundingClientRect();return {text:e.textContent,x:r.x,y:r.y,w:r.width,h:r.height,font:getComputedStyle(e).fontSize};}),
    reader:document.querySelector('#arc-reader')?.innerText
  }));
  const browse=await measure();await page.screenshot({path:fileURLToPath(new URL(`${width}x${height}-browse.png`,out))});
  await page.locator('.identity-choice[aria-pressed="true"]').click();
  await page.waitForFunction(()=>document.querySelector('.arc-stage').dataset.mode==='read'&&Number(document.querySelector('.arc-stage').style.getPropertyValue('--progress'))===1);
  const read=await measure();await page.screenshot({path:fileURLToPath(new URL(`${width}x${height}-read.png`,out))});
  report.push({width,height,browse,read,errors});await page.close();
}
await writeFile(new URL('geometry.json',out),JSON.stringify(report,null,2));await browser.close();console.log('Captured '+report.length+' viewports');
