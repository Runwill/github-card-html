const KEY='theme', THEMES=new Set(['light','dark','suya','elegant','system']), root=window.document.documentElement, media=window.matchMedia('(prefers-color-scheme: dark)')
let timer=null
const apply=t=>{
  if(t==='dark') return root.setAttribute('data-theme','dark')
  if(t==='suya') return root.setAttribute('data-theme','suya')
  if(t==='elegant') return root.setAttribute('data-theme','elegant')
  if(t==='light') return root.removeAttribute('data-theme')
  media.matches ? root.setAttribute('data-theme','dark') : root.removeAttribute('data-theme')
}
/* 主题切换前：标记所有已完成入场动画的元素，防止 CSS 变量重算导致
   animation-fill-mode 失效、元素回到 opacity:0（文本消失）*/
const freezeAnimated=()=>{
  window.document.querySelectorAll('.panel-enter-target.animate-in:not(.animate-done)').forEach(el=>{
    el.classList.remove('animate-in')
    el.classList.add('animate-done')
  })
}
const fade=t=>{
  freezeAnimated()
  // 优先使用 View Transitions API (Chromium 111+)，提供极其流畅的全页颜色交叉淡入淡出
  if (window.document.startViewTransition) {
    let applied=false
    window.document.startViewTransition(() => { applied=true; apply(t) })
    window.setTimeout(()=>{ if(!applied) apply(t) }, 120)
    return;
  }
  // 降级方案：通过 body 透明度闪烁来掩盖 DOM 变化的突兀感
  if(timer) clearTimeout(timer);
  root.classList.add('theme-switching');
  window.requestAnimationFrame(()=>{
    apply(t);
    timer=window.setTimeout(()=>{ root.classList.remove('theme-switching'); timer=null },180)
  })
}
const queryTheme=(()=>{ try{ const value=new URL(window.location.href).searchParams.get(KEY)||''; return THEMES.has(value)?value:'' }catch(_){ return '' } })()
const saved=(()=>{ try{ const value=queryTheme||window.localStorage.getItem(KEY)||'system'; if(queryTheme) window.localStorage.setItem(KEY,queryTheme); return THEMES.has(value)?value:'system' }catch(_){ return queryTheme||'system' } })(); apply(saved)
if(saved==='system'){ const h=()=>fade('system'); try{ media.addEventListener('change',h) }catch(_){ media.addListener(h) } }
window.setTheme=function(t){ const v=(t==='light'||t==='dark'||t==='suya'||t==='elegant')?t:'system'; try{ window.localStorage.setItem(KEY,v) }catch(_){} fade(v) }
const currentTheme=()=>{ try{ const value=window.localStorage.getItem(KEY)||''; if(THEMES.has(value)) return value }catch(_){} const active=root.getAttribute('data-theme'); return active==='dark'||active==='suya'||active==='elegant'?active:'light' }
const withTheme=(href)=>{ try{ const url=new URL(href,window.location.href); url.searchParams.set(KEY,currentTheme()); return url.href }catch(_){ return href } }
window.ThemeState={ withTheme }
