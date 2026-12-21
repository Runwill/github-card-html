/*
 * jade-workbench / wb-core.js
 * Shared namespace (WB): clock, reveal tweens, small DOM helpers.
 * Motion values are written as CSS custom properties (--o / --y) on [data-row] and [data-pane];
 * workbench.css is the single owner of how those values become opacity / transform / visibility.
 */
(function (global) {
  "use strict";
  var M = global.JadeMotion;
  var params = new URLSearchParams(global.location.search);
  var reduced = !!(global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches);
  var WB = global.WB = {
    params: params,
    reduced: reduced,
    freeze: params.get("freeze") === "1",
    M: M
  };
  WB.now = function () { return global.performance.now(); };

  /* ---------- DOM helpers ---------- */
  WB.$ = function (sel, root) { return (root || document).querySelector(sel); };
  WB.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  WB.make = function (tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  WB.setText = function (node, value) {
    var next = String(value == null ? "" : value);
    if (node && node.textContent !== next) node.textContent = next;
  };
  WB.pad = function (n, width) { var s = String(Math.max(0, Math.round(n))); while (s.length < (width || 2)) s = "0" + s; return s; };
  WB.storageGet = function (key) { return global.endpoints ? global.endpoints.storageGet(key) : ""; };
  WB.storageSet = function (key, value) { if (global.endpoints) global.endpoints.storageSet(key, value); };

  /* ---------- reveal tweens: exits are fast and monotonic, entries start from the visible value ---------- */
  var SPEC = reduced
    ? { in: { dur: 160, y: 0, curve: M.curve.enter }, out: { dur: 120, y: 0, curve: M.curve.exit }, step: 0 }
    : { in: { dur: 480, y: 18, curve: M.curve.enter }, out: { dur: 180, y: -8, curve: M.curve.exit }, step: 34 };
  WB.SPEC = SPEC;
  var tweens = new Map();

  function write(el, o, y) {
    el._o = o;
    el._y = y;
    el.style.setProperty("--o", o.toFixed(3));
    el.style.setProperty("--y", y.toFixed(2) + "px");
    el.classList.toggle("is-gone", o <= 0.002);
  }
  function current(el) {
    return { o: el._o == null ? 1 : el._o, y: el._y == null ? 0 : el._y };
  }
  function sample(tw, now) {
    var local = now - tw.t0 - tw.delay;
    if (local <= 0) return { o: tw.o0, y: tw.y0, done: false };
    var k = tw.dur > 0 ? Math.min(1, local / tw.dur) : 1;
    var e = tw.curve(k);
    return { o: tw.o0 + (tw.o1 - tw.o0) * e, y: tw.y0 + (tw.y1 - tw.y0) * e, done: k >= 1 };
  }

  /* kind: "in" (to visible) | "out" (to gone). delay in ms. Re-targeting keeps the visible value.
     opts.dir = -1 mirrors the travel (used when content rolls backwards); opts.done runs once on arrival. */
  WB.tween = function (el, kind, delay, opts) {
    if (!el) return;
    var spec = SPEC[kind];
    var dir = opts && opts.dir === -1 ? -1 : 1;
    var done = opts && opts.done;
    var now = WB.now();
    var live = tweens.get(el);
    var from = live ? sample(live, now) : current(el);
    var to = kind === "in" ? { o: 1, y: 0 } : { o: 0, y: from.y + spec.y * dir };
    if (kind === "in" && from.o >= 0.999 && Math.abs(from.y) < 0.01) { tweens.delete(el); write(el, 1, 0); if (done) done(); return; }
    if (kind === "in" && from.o <= 0.002) from = { o: 0, y: spec.y * dir };
    if (kind === "out" && from.o <= 0.002) { tweens.delete(el); write(el, 0, from.y); if (done) done(); return; }
    if (kind === "out") delay = 0;
    tweens.set(el, { o0: from.o, y0: from.y, o1: to.o, y1: to.y, t0: now, delay: delay || 0, dur: spec.dur, curve: spec.curve, done: done || null });
    WB.wake();
  };
  WB.hideNow = function (el) { tweens.delete(el); write(el, 0, SPEC.in.y); };
  WB.showNow = function (el) { tweens.delete(el); write(el, 1, 0); };
  WB.isShown = function (el) { return current(el).o > 0.002; };
  /* rows enter in order, 34 ms apart, the whole wave capped at 600 ms */
  WB.stagger = function (rows, baseDelay) {
    var step = rows.length > 1 ? Math.min(SPEC.step, 600 / (rows.length - 1)) : 0;
    rows.forEach(function (row, i) { WB.tween(row, "in", (baseDelay || 0) + i * step); });
  };
  WB.stepTweens = function (now) {
    var finished = [];
    tweens.forEach(function (tw, el) {
      var s = sample(tw, now);
      write(el, s.o, s.y);
      if (s.done) { tweens.delete(el); if (tw.done) finished.push(tw.done); }
    });
    finished.forEach(function (fn) { fn(); });
    return tweens.size > 0;
  };

  /* freeze (static captures): land every tween */
  WB.settleAll = function () {
    for (var guard = 0; tweens.size && guard < 4; guard++) {
      var finished = [];
      tweens.forEach(function (tw, el) { write(el, tw.o1, tw.y1); if (tw.done) finished.push(tw.done); });
      tweens.clear();
      finished.forEach(function (fn) { fn(); });
    }
  };

  /* the main loop installs itself here; every module calls WB.wake() after changing a target */
  WB._wake = null;
  WB.wake = function () { if (WB._wake) WB._wake(); };
})(window);
