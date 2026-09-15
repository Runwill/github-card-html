;(function(){
  var root = document.documentElement, saved = 'system', script = document.currentScript, resolvePartialsReady, queryTheme = '';
  try{ queryTheme = new URL(window.location.href).searchParams.get('theme') || ''; }catch(_){}
  try{
    saved = /^(light|dark|suya|elegant|system)$/.test(queryTheme) ? queryTheme : (localStorage.getItem('theme') || 'system');
    if(/^(light|dark|suya|elegant|system)$/.test(queryTheme)) localStorage.setItem('theme', queryTheme);
  }catch(_){}
  if(saved === 'dark' || saved === 'suya' || saved === 'elegant') root.setAttribute('data-theme', saved);
  else if(saved === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) root.setAttribute('data-theme', 'dark');
  else root.removeAttribute('data-theme');

  if(typeof window.whenDOMReady !== 'function') window.whenDOMReady = function(){ return document.readyState === 'loading' ? new Promise(function(resolve){ document.addEventListener('DOMContentLoaded', resolve, { once: true }); }) : Promise.resolve(); };
  if(script && script.hasAttribute('data-partials') && (!window.partialsReady || typeof window.partialsReady.then !== 'function')){
    window.partialsReady = new Promise(function(resolve){ resolvePartialsReady = resolve; });
    window.__partialsReadySeed = { resolve: resolvePartialsReady };
  }
  window.whenPartialsReady = function(){ return window.partialsReady && typeof window.partialsReady.then === 'function' ? window.partialsReady.catch(function(){}) : Promise.resolve(); };
  window.whenReady = function(fn){ return window.whenDOMReady().then(function(){ return window.whenPartialsReady(); }).then(fn); };
})();
