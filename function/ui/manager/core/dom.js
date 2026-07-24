// 核心 DOM 与 URL 助手方法（IIFE + 全局命名空间）。
// CardUI Manager Core - DOM and URL helpers (IIFE + window namespace)
  'use strict';
  var w = window;
  var ns = w.CardUI.Manager.Core;

  function $(id){ return document.getElementById(id); }
  function qs(sel){ return document.querySelector(sel); }

  function abs(u){
    return (w.endpoints && typeof w.endpoints.abs === 'function') ? w.endpoints.abs(u) : u;
  }
  function api(u){
    return (w.endpoints && typeof w.endpoints.api === 'function') ? w.endpoints.api(u) : u;
  }

  function resolveAvatarUrl(u){
    if (!u) return '';
    if (/^https?:\/\//i.test(u)) return u;
    if (u.startsWith('/')) return abs(u);
    return u;
  }

  function setImageSrc(el, src, display){
    if (!el) return;
    if (!src) {
      try { el.removeAttribute('src'); } catch(_){}
      el.style.display = 'none';
      return;
    }
    var visibleDisplay = display || 'inline-block';
    el.style.display = 'none';
    el.onload = function(){ el.style.display = visibleDisplay; };
    el.onerror = function(){ el.style.display = 'none'; };
    el.src = src;
    if (el.complete && el.naturalWidth > 0) el.style.display = visibleDisplay;
  }
  function setImagesSrc(ids, src, display){ (ids || []).forEach(function(id){ setImageSrc($(id), src, display); }); }

  ns.dom = { $, qs, abs, api, resolveAvatarUrl, setImageSrc, setImagesSrc };
