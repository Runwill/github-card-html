/*
 * jade-core/stage.js — 玉环跨页连续系统 (JadeStage): the one owner of carrying the ring between jade pages.
 * Load it as a plain blocking <script> right after the .stage markup (before first paint).
 *
 * How a page change stays continuous:
 *   1. Leaving: the page's words fade (html.is-leaving, 0.26 s); the ring keeps drawing where it is.
 *   2. The browser's cross-document view transition holds the old stage snapshot (lossless, exact pixels) over
 *      the new page until the new page has drawn its first ring frame — at the very pose it received — then
 *      switches (identical pixels, so the switch is invisible). Browsers without it get the old frame as an
 *      image (the "shot") in place of the static fallback instead.
 *   3. Arriving: the new page starts its ring from the received pose and moves it into its own pose.
 * The pose is noted continuously (a few numbers, throttled) and on every way out, so Back / reload / links
 * all arrive with the ring as it was last seen.
 *
 *   JadeStage.arrival()                 {model, hole} handed over (same viewport), or null
 *   JadeStage.note(model, hole)         call on every ring draw: keeps the hand-off current
 *   JadeStage.ready()                   the page has drawn its first ring frame: end the hold
 *   JadeStage.blend(model, hole, now)   for pages without their own migration: the arrival glide, else null
 *   JadeStage.endGlide()                the page takes the ring over itself (e.g. a jump)
 *   JadeStage.leave(href)               fade the words, hand off, navigate
 *   JadeStage.capture(fn)               fn() → {model, hole, canvas}: draw now and return what is on screen
 *   JadeStage.onRestore(fn)             back/forward cache return: fn(arrival)
 */
(function (global) {
  "use strict";
  var KEY = "jade:handoff", MAX_AGE = 20000, GLIDE = 1400, LEAVE = 280, HOLD_CAP = 1600;
  var doc = global.document, root = doc.documentElement;
  var reduced = !!(global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches);
  /* cross-document view transitions (Chrome / Edge 126+, Safari 18.2+) */
  var crossVT = typeof global.PageRevealEvent === "function" && !!(global.CSS && CSS.supports && CSS.supports("view-transition-name: a"));
  var arrival = null, t0 = 0, glideOff = false, captureFn = null, restoreFn = null;
  var last = null, lastWrite = 0, writeTimer = 0, revealVT = null, readyDone = false, left = false;

  function read() {
    try {
      var h = JSON.parse(global.sessionStorage.getItem(KEY) || "null");
      global.sessionStorage.removeItem(KEY);
      if (!h || Date.now() - h.t > MAX_AGE || !Array.isArray(h.model) || h.model.length !== 7) return null;
      if (h.w !== global.innerWidth || h.h !== global.innerHeight) return null;
      return h;
    } catch (e) { return null; }
  }
  function write(shot) {
    if (!last) return;
    var data = { model: last.model, hole: last.hole, w: global.innerWidth, h: global.innerHeight, t: Date.now(), shot: shot || "" };
    try { global.sessionStorage.setItem(KEY, JSON.stringify(data)); }
    catch (e) { data.shot = ""; try { global.sessionStorage.setItem(KEY, JSON.stringify(data)); } catch (e2) { /* no storage */ } }
    lastWrite = Date.now();
  }
  function capture(withShot) {
    var c = null;
    try { c = captureFn && captureFn(); } catch (e) { c = null; }
    if (c && c.model) last = { model: Array.prototype.slice.call(c.model, 0, 7), hole: c.hole || 0 };
    var shot = "";
    if (withShot && c && c.canvas) {
      try { shot = c.canvas.toDataURL("image/webp", 0.95); } catch (e) { shot = ""; }
      if (shot.length > 2600000) shot = "";
    }
    write(shot);
  }
  function arm(h) { arrival = h; t0 = 0; glideOff = false; readyDone = false; }
  function ease(k) { return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; }
  function turn(a, b, e) { return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * e; }
  /* end the hold: finish the stage's view-transition animations (the new page now shows the same frame) */
  function release() {
    if (!doc.getAnimations) return;
    doc.getAnimations().forEach(function (a) {
      var p = a.effect && a.effect.pseudoElement;
      if (p && p.indexOf("jade-stage") >= 0) { try { a.finish(); } catch (e) { /* already gone */ } }
    });
  }

  /* cold arrival (before first paint): mark it and put the shot in place of the static fallback. With a view
     transition the old snapshot covers it anyway; without one, it is what shows until the ring is drawn. */
  arm(read());
  if (arrival) {
    root.classList.add("is-handoff");
    var img = doc.querySelector(".stage .jade-fallback");
    if (img && arrival.shot) { img.src = arrival.shot; img.classList.add("is-shot"); }
  }

  global.addEventListener("pagereveal", function (e) {
    revealVT = e.viewTransition || null;
    if (!revealVT) return;
    if (!arrival) { release(); return; }
    if (readyDone) release();
    global.setTimeout(release, HOLD_CAP);
  });
  void crossVT;
  /* every way out: the newest pose (the arriving page may already be reading it, so it was noted before too) */
  /* (a leave() already wrote the frame with its shot; nothing after that may overwrite it). pagehide writes the
     shot too: Back / Forward from the browser's own buttons never get a view transition, and a page that is
     not restored from the back/forward cache then shows these pixels until its ring is drawn */
  global.addEventListener("pageswap", function () { if (!left) capture(false); });
  global.addEventListener("pagehide", function () { if (!left) capture(true); });
  global.addEventListener("pageshow", function (e) {
    root.classList.remove("is-leaving");
    left = false;
    if (!e.persisted) return;
    arm(read());
    if (restoreFn) restoreFn(arrival);
  });

  global.JadeStage = {
    reduced: reduced,
    arrival: function () { return arrival; },
    /* noting starts only after this page has taken the ring over (ready), so an arrival is never overwritten
       by the page that is still reading it */
    note: function (model, hole) {
      if (left || !readyDone) return;
      last = { model: Array.prototype.slice.call(model, 0, 7), hole: hole || 0 };
      if (Date.now() - lastWrite > 250) write("");
      else if (!writeTimer) writeTimer = global.setTimeout(function () { writeTimer = 0; if (!left) write(""); }, 260);
    },
    ready: function () {
      if (readyDone) return;
      readyDone = true;
      /* one frame later, so the first ring frame is on screen before the hold lifts */
      global.requestAnimationFrame(function () { global.requestAnimationFrame(release); });
    },
    blend: function (model, hole, now) {
      if (!arrival) return null;
      if (!t0) t0 = now;
      var k = reduced ? 1 : Math.min(1, (now - t0) / GLIDE), e = ease(k), a = arrival.model, h0 = arrival.hole || 0;
      var out = {
        model: glideOff ? model : model.map(function (v, i) { return i >= 3 && i <= 5 ? turn(a[i], v, e) : a[i] + (v - a[i]) * e; }),
        hole: h0 + (hole - h0) * e
      };
      if (k >= 1) arrival = null;
      return out;
    },
    endGlide: function () { glideOff = true; },
    /* is this page on its way out? Its ring must then hold the handed-off frame: anything drawn between the
       capture and the browser's swap would be a frame the next page never receives */
    leaving: function () { return left; },
    leave: function (href) {
      /* the shot is written even where view transitions exist: the browser may still skip one (hidden tab,
         a reload in between), and the arriving page then shows these pixels instead */
      var go = function () { capture(true); left = true; global.clearTimeout(writeTimer); global.location.assign(href); };
      if (reduced) { go(); return; }
      root.classList.add("is-leaving");
      global.setTimeout(go, LEAVE);
    },
    capture: function (fn) { captureFn = fn; },
    onRestore: function (fn) { restoreFn = fn; }
  };
})(window);
