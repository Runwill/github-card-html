/*
 * jade-workbench / wb-views.js
 * View state machine. The ring is a background object (as on jade-login): each view has one pose,
 * read from CSS tokens (--ring-x/-y/-r fractions, --ring-rx tilt, --ring-tz depth). It moves only when the
 * view changes — critically damped, dt-based, keeping velocity when interrupted — and rolls along its
 * travel like a disc crossing a table. Old text leaves at once; new text enters when the ring is ~60% there.
 */
(function (global) {
  "use strict";
  var WB = global.WB, M = WB.M;
  var body = document.body;
  var VIEWS = ["read", "locate", "search", "detail", "edit"];
  var GATE = 0.6, FALLBACK = 900;
  var panes = {};
  WB.$$("[data-pane]").forEach(function (p) {
    panes[p.dataset.pane] = p; p.hidden = false; WB.hideNow(p);
    p.setAttribute("aria-hidden", "true"); p.toggleAttribute("inert", true);
  });
  /* editing happens on the document itself: the edit view shares the reading pane */
  panes.edit = panes.read;
  WB.panes = panes;
  WB.view = null;
  WB.builders = {};
  WB.leave = {};
  WB.after = {};
  WB.gateHooks = {};
  WB.keys = {};

  /* ---------- targets: fractions of the viewport ---------- */
  function token(cs, name, fb) { var v = parseFloat(cs.getPropertyValue(name)); return isFinite(v) ? v : fb; }
  function readTokens() {
    var cs = getComputedStyle(body), m = WB.metrics();
    return {
      x: token(cs, "--ring-x", 0.5) * m.width, y: token(cs, "--ring-y", 0.5) * m.height,
      R: token(cs, "--ring-r", 0.3) * Math.min(m.height, m.width * token(cs, "--ring-wcap", 9)),
      rx: token(cs, "--ring-rx", 0.08), tz: token(cs, "--ring-tz", 0), ry: -0.08
    };
  }
  var CH = ["x", "y", "R", "rx", "ry", "tz", "rz"];
  var ring = null, target = null, mig = null;
  WB.placeRing = function (st) { ring = {}; CH.forEach(function (c) { ring[c] = { x: st[c] || 0, v: 0 }; }); WB.idleT0 = WB.now(); };
  WB.ringNow = function () { var o = {}; CH.forEach(function (c) { o[c] = ring[c].x; }); return o; };
  /* idle life on top of the settled pose: a slow breathing tilt, a sway, a drift of a pixel or two and a
     very slow roll. Pure functions of time (no state), faded in from boot so the first frame is exactly
     the handed-off pose; amplitudes stay far below anything that reads as the ring "moving somewhere". */
  WB.idlePose = function (now) {
    var o = WB.ringNow();
    if (WB.freeze || WB.reduced) return o;
    var t = (now - (WB.idleT0 || 0)) / 1000, a = M.smooth(M.clamp(t / 2.5, 0, 1)), TAU = Math.PI * 2;
    o.rx += a * 0.014 * Math.sin(TAU * t / 9.5);
    o.ry += a * 0.011 * Math.sin(TAU * t / 13 + 1.1);
    o.y += a * Math.max(1.5, o.R * 0.004) * Math.sin(TAU * t / 11 + 0.4);
    o.rz += 0.018 * t * a;
    return o;
  };
  function dist() {
    return Math.hypot(ring.x.x - target.x, ring.y.x - target.y, (ring.R.x - target.R) * 1.4, (ring.tz.x - target.tz) * 60, (ring.rx.x - target.rx) * 300, (ring.ry.x - target.ry) * 300);
  }
  /* retarget: migrate = a view change (rolls the ring, runs the text gate); otherwise a resize re-aim */
  WB.retarget = function (migrate) {
    var prev = target;
    target = readTokens();
    if (!ring) WB.placeRing(Object.assign({}, target, { rz: 0 }));
    var rAvg = Math.max(40, (target.R + ring.R.x) / 2);
    target.rz = migrate ? ring.rz.x + (target.x - ring.x.x) / rAvg * 0.5 : prev ? prev.rz : ring.rz.x;
    if (migrate) { mig = { t0: WB.now(), d0: 0, p: 0, fired: false, toRead: WB.view === "read" }; mig.d0 = dist(); }
    WB.wake();
  };
  WB.reaim = function () { if (WB.view && target) WB.retarget(false); };

  WB.stepRing = function (dt, now) {
    if (!ring || !target) return false;
    var live = mig && !mig.done;
    var k = WB.reduced ? 8 : 1, back = live && mig.toRead ? 1.35 : 1;
    ["x", "y", "R", "tz", "rz"].forEach(function (c) { M.damp(ring[c], target[c], 4.6 * k * back, dt); });
    ["rx", "ry"].forEach(function (c) { M.damp(ring[c], target[c], 3.8 * k * back, dt); });
    if (live) {
      mig.p = Math.max(mig.p, mig.d0 > 1 ? 1 - dist() / mig.d0 : 1);
      if (!mig.fired && (mig.p >= GATE || now - mig.t0 > FALLBACK)) { mig.fired = true; gate(); }
      if (mig.fired && (mig.p > 0.995 || now - mig.t0 > 3200)) mig.done = true;
    }
    /* within half a pixel the ring snaps onto its pose and the loop stops drawing it */
    var tol = { x: 0.5, y: 0.5, R: 0.5, rx: 0.001, ry: 0.001, tz: 0.004, rz: 0.001 };
    var still = CH.every(function (c) { return Math.abs(ring[c].x - target[c]) < tol[c] && Math.abs(ring[c].v) < tol[c] * 6; });
    if (still) CH.forEach(function (c) { ring[c].x = target[c]; ring[c].v = 0; });
    return !still;
  };
  WB.settleRing = function () {
    if (!ring || !target) return;
    CH.forEach(function (c) { ring[c].x = target[c]; ring[c].v = 0; });
    if (mig && !mig.fired) { mig.fired = true; gate(); }
    if (mig) mig.done = true;
  };
  WB.gateOpen = function () { return !mig || mig.fired; };

  /* ---------- switching: old text leaves at once; new rows wait for the gate and for the old pane ---------- */
  var pendingRows = [], paneClearAt = 0;
  function clearIn() { return Math.max(0, paneClearAt - WB.now()); }
  function gate() {
    WB.stagger(pendingRows, clearIn());
    pendingRows = [];
    var hook = WB.gateHooks[WB.view];
    if (hook) hook();
    WB.wake();
  }
  WB.go = function (view, opts) {
    opts = opts || {};
    if (VIEWS.indexOf(view) < 0) return;
    if (WB.leave[WB.view] && WB.view !== view && WB.leave[WB.view](view) === false) return;
    var sig = view + "|" + (opts.entry ? opts.entry.key : "") + "|" + (opts.query != null ? opts.query : "");
    if (sig === WB.viewSig && !opts.force) return;
    WB.viewSig = sig;
    var prev = WB.view, fresh = prev !== view || !!opts.migrate;
    var samePane = prev && panes[prev] === panes[view];
    if (prev && prev !== view && !samePane) {
      WB.tween(panes[prev], "out");
      paneClearAt = WB.now() + WB.SPEC.out.dur;
      panes[prev].setAttribute("aria-hidden", "true");
      panes[prev].toggleAttribute("inert", true);
    }
    WB.view = view;
    body.dataset.view = view;
    document.documentElement.classList.toggle("is-locked", view !== "read" && view !== "edit");
    WB.$$("[data-go]").forEach(function (a) { a.classList.toggle("is-current", a.dataset.go === view); });
    var rows = WB.builders[view] ? WB.builders[view](opts) || [] : [];
    if (prev !== view && !samePane) {
      WB.showNow(panes[view]);
      panes[view].removeAttribute("aria-hidden");
      panes[view].toggleAttribute("inert", false);
    }
    /* read ⇄ edit keep the document on screen: only the ring moves */
    if (samePane) rows = rows.filter(function (r) { return r !== document.getElementById("doc") && !r.classList.contains("running-head"); });
    if (fresh) { rows.forEach(WB.hideNow); pendingRows = rows; WB.retarget(true); }
    else WB.showRows(rows);
    if (WB.after[view]) WB.after[view](opts, prev);
  };
  /* rows built after the gate stagger in at once; before it they wait in line */
  WB.showRows = function (rows) {
    rows.forEach(WB.hideNow);
    if (WB.gateOpen()) WB.stagger(rows, clearIn()); else pendingRows = pendingRows.concat(rows);
  };

  /* ---------- outline helpers ---------- */
  WB.groupOf = function (it) { return it && it.group >= 0 ? WB.groups[it.group] : null; };
  WB.itemOf = function (i) { return WB.items && i >= 0 ? WB.items[i] || null : null; };
  WB.pathFor = function (i) {
    var it = WB.itemOf(i);
    if (!it) return [];
    var out = [], d = WB.domains[it.domain], g = WB.groupOf(it);
    if (d) out.push(d.text);
    if (g) out.push(g.text);
    if (it.level >= 3) out.push(it.text);
    return out;
  };
  /* focus once a gated row is visible (visibility:hidden refuses focus until its tween starts) */
  WB.focusSoon = function (el, n) {
    if (!el || WB.freeze) return;
    el.focus({ preventScroll: true });
    if (document.activeElement !== el && (n || 0) < 40) global.requestAnimationFrame(function () { WB.focusSoon(el, (n || 0) + 1); });
  };
})(window);
