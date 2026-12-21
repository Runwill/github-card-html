/*
 * jade-workbench / wb-main.js
 * Boot (same order as jade-login: progress → renderer → ready → start), data + document render,
 * the single rAF loop (runs only while the ring, a tween or a jump is moving), chrome, keys.
 */
(function (global) {
  "use strict";
  var WB = global.WB, M = WB.M;
  var body = document.body, boot = document.getElementById("boot"), bar = document.getElementById("bootBar");
  var notice = document.getElementById("notice"), docHost = document.getElementById("doc");
  var STATES = ["read", "locate", "search", "detail", "edit"];

  function setProgress(v) { bar.style.transform = "scaleX(" + M.clamp(v, 0, 1) + ")"; }
  function showNotice(text) { notice.hidden = !text; WB.setText(notice, text || ""); }
  WB.notice = showNotice;

  /* ---------- document: resolve → render → outline → search index → measure ---------- */
  WB.renderAll = function () {
    var resolved = WB.resolveDoc(WB.data.panel.document);
    WB.ctx = WB.renderDoc(docHost, resolved);
    WB.buildItems(resolved.outline);
    WB.buildSearch(WB.items, WB.ctx.nodes);
    WB.measure();
    if (WB.invalidateLocate) WB.invalidateLocate();
    if (WB.invalidateSearch) WB.invalidateSearch();
    if (WB.updateHead) WB.updateHead();
  };

  /* ---------- remeasure while folds / fonts / images settle ---------- */
  var measureUntil = 0;
  WB.remeasureFor = function (ms) { measureUntil = Math.max(measureUntil, WB.now() + (ms || 0)); WB.wake(); };
  function remeasure(now) {
    if (now > measureUntil) return false;
    WB.measure();
    if (WB.updateHead) WB.updateHead();
    return true;
  }

  /* ---------- damped scroll: any user scroll input hands control back at once ---------- */
  var scrollGoal = null;
  WB.scrollTarget = function (y) {
    var max = Math.max(0, document.documentElement.scrollHeight - global.innerHeight);
    y = M.clamp(y, 0, max);
    if (WB.reduced || WB.freeze) { scrollGoal = null; global.scrollTo(0, y); WB.wake(); return; }
    scrollGoal = { y: y, s: { x: global.scrollY, v: 0 } };
    WB.wake();
  };
  function cancelScroll() { scrollGoal = null; }
  function stepScroll(dt) {
    if (!scrollGoal) return false;
    M.damp(scrollGoal.s, scrollGoal.y, 7.5, dt);
    var done = Math.abs(scrollGoal.s.x - scrollGoal.y) < 0.5 && Math.abs(scrollGoal.s.v) < 4;
    global.scrollTo(0, done ? scrollGoal.y : scrollGoal.s.x);
    if (done) scrollGoal = null;
    return !done;
  }
  ["wheel", "touchstart"].forEach(function (t) { global.addEventListener(t, cancelScroll, { passive: true }); });

  /* ---------- one loop: ring → jade → text. While a view is settled the ring keeps a slow idle drift
     (breathing tilt + a very slow roll), drawn at ~30fps so a still page stays cheap. ---------- */
  var raf = 0, last = 0, lastDraw = 0, holeK = WB.reduced ? 1 : 0;
  function tick(dt, now) {
    /* on the way out the ring holds the frame JadeStage handed off (the next page starts from exactly it) */
    if (S && S.leaving()) { WB.stepTweens(now); return false; }
    var moving = WB.stepRing(dt, now);
    if (WB.freeze) { WB.settleRing(); WB.settleAll(); moving = false; }
    holeK = WB.freeze || WB.reduced ? 1 : M.approach(holeK, 1, 1.6, dt);
    if (holeK > 0.995) holeK = 1;
    var idle = !WB.freeze && !WB.reduced && !global.document.hidden;
    if (WB.renderer && (moving || idle && now - lastDraw > 32 || !tick.painted || holeK < 1)) {
      if (WB.renderer.hole) WB.renderer.hole(holeK < 1 ? M.smooth(holeK) : 1);
      var model = WB.solvePose(WB.idlePose(now), WB.metrics());
      WB.renderer(0.02, model);
      if (S) S.note(model, WB.renderer.hole ? WB.renderer.hole() : 1);
      lastDraw = now;
      tick.painted = true;
    }
    var tweening = WB.stepTweens(now);
    var measuring = remeasure(now), scrolling = stepScroll(dt);
    return moving || idle || tweening || measuring || scrolling || holeK < 1;
  }
  global.document.addEventListener("visibilitychange", function () { WB.wake(); });
  function frame() {
    raf = 0;
    var now = WB.now(), dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (tick(dt, now)) raf = global.requestAnimationFrame(frame);
  }
  WB._wake = function () {
    if (raf || !WB.started) return;
    last = WB.now();
    raf = global.requestAnimationFrame(frame);
  };
  WB.repaint = function () { tick.painted = false; WB.wake(); };

  /* ---------- entry: ?state=… (or #hash), ?q=…, ?term=EN|中文 ---------- */
  function initialView() {
    var v = WB.params.get("state") || global.location.hash.slice(1);
    return STATES.indexOf(v) >= 0 ? v : "read";
  }
  function entryFromParams() {
    var t = WB.params.get("term"), idx = WB.searchIndex || [];
    var hit = t ? WB.search(t)[0] : null;
    if (hit) return hit;
    return idx.slice().sort(function (a, b) { return b.anchors.length - a.anchors.length; })[0] || null;
  }

  /* ---------- chrome: session pill, edit link, nav ---------- */
  var pill = document.getElementById("sessionPill"), editLink = WB.$('[data-go="edit"]');
  WB.sessionPill = function () {
    var token = WB.storageGet("token"), name = WB.storageGet("username");
    WB.setText(pill, token ? name || "已登录" : "登录");
    pill.title = token ? "已登录 · 切换账号" : "登录以查看关联、改动记录与编辑";
    if (editLink) editLink.hidden = !WB.canEdit();
  };
  WB.$$("[data-go]").forEach(function (a) {
    a.addEventListener("click", function (e) {
      e.preventDefault();
      var v = a.dataset.go;
      if (v === WB.view) return;
      WB.go(v, v === "detail" ? { entry: entryFromParams() } : {});
    });
  });

  /* ---------- keys: "/" search, Esc steps back, the rest belongs to the current view ---------- */
  function typing(t) { return t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName)); }
  global.addEventListener("keydown", function (e) {
    if (e.defaultPrevented || e.altKey || e.metaKey || !WB.started) return;
    if (e.key === "/" && !e.ctrlKey && !typing(e.target)) { e.preventDefault(); WB.go("search"); return; }
    if (WB.keys[WB.view] && WB.keys[WB.view](e)) return;
    if (e.key === "Escape" && WB.view !== "read" && WB.view !== "edit") {
      e.preventDefault();
      WB.go(WB.view === "detail" ? WB.detailBack() : "read");
      return;
    }
    if (/^(PageUp|PageDown|Home|End|ArrowUp|ArrowDown| )$/.test(e.key)) cancelScroll();
  });
  global.addEventListener("resize", function () {
    if (!WB.started) return;
    WB.measure(); WB.reaim(); WB.repaint();
  });

  /* ---------- boot: progress → renderer → data → start (3s fallback like jade-login) ---------- */
  var S = global.JadeStage || null;
  var arrived = S && S.arrival();
  var handModel = arrived ? arrived.model : null;
  function makeRenderer() {
    try {
      WB.renderer = global.JadeRing.createRenderer({
        canvas: document.getElementById("jade"), stage: document.getElementById("stage"),
        texture: "../arc/public/jade-ring-uv.png", value: function () { return 0.02; },
        /* first WebGL frame = the previous page's last frame, so the canvas takes over from the shot */
        model: function () { return handModel; }
      });
      if (WB.renderer && arrived && WB.renderer.hole) WB.renderer.hole(arrived.hole || 0);
    } catch (err) { WB.renderer = null; }
    return WB.renderer && WB.renderer.ready ? WB.renderer.ready : Promise.resolve();
  }
  /* leaving: the stage captures the frame on screen; links to other jade pages go through it */
  if (S) {
    S.capture(function () {
      if (!WB.renderer) return null;
      var model = WB.solvePose(WB.idlePose(WB.now()), WB.metrics());
      WB.renderer(0.02, model);
      return { model: model, hole: WB.renderer.hole ? WB.renderer.hole() : 1, canvas: WB.renderer.canvas };
    });
    WB.$$('a[href^="../jade-login/"]').forEach(function (a) {
      a.addEventListener("click", function (e) {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (WB.editing && WB.editDirty && WB.editDirty() && !global.confirm("有未保存的修改，确定离开？")) { e.preventDefault(); return; }
        e.preventDefault();
        S.leave(a.getAttribute("href"));
      });
    });
    /* back/forward-cache return (pageshow, before the restored page paints): draw the ring at once at the pose
       the other page left it in, so the first restored frame is that frame; then glide home and re-enter */
    S.onRestore(function (a) {
      document.documentElement.classList.remove("is-handoff");
      if (a && WB.renderer) {
        WB.placeRing(WB.poseToState(a.model, WB.metrics()));
        holeK = a.hole || 0;
        if (WB.renderer.hole) WB.renderer.hole(holeK);
        WB.renderer(0.02, a.model);
      }
      S.ready();
      WB.go(WB.view || "read", { force: true, migrate: true });
      WB.repaint();
    });
  }
  function optsFor(view, opts) {
    var o = Object.assign({ force: true, migrate: true }, opts || {});
    if (view === "detail" && !o.entry) { o.entry = entryFromParams(); o.from = o.from || "read"; }
    if (view === "search" && o.query == null && WB.params.get("q") != null) o.query = WB.params.get("q");
    return o;
  }
  function start() {
    if (WB.started || !WB.data) return;
    WB.started = true;
    setProgress(1);
    /* the ring arrives from the pose the previous page left it in (else jade-login's first pose), then
       migrates to the first view; an off-centre hole eases to centred on the way */
    if (WB.renderer) WB.placeRing(WB.poseToState(handModel || WB.renderer.pose(0.02), WB.metrics()));
    holeK = WB.reduced ? 1 : arrived ? arrived.hole || 0 : 0;
    WB.sessionPill();
    WB.go(initialView(), optsFor(initialView()));
    WB.wake();
    global.setTimeout(function () {
      body.classList.remove("is-loading");
      boot.classList.add("done");
      document.documentElement.classList.remove("is-handoff");
      global.dispatchEvent(new CustomEvent("wb:ready"));
    }, 90);
  }
  WB.editDirty = WB.editDirty || null;
  setProgress(0.18);
  var rendererReady = makeRenderer();
  /* the ring is on screen at the handed-off pose as soon as the texture is in: the hold can lift */
  rendererReady.then(function () { if (S) S.ready(); }, function () { if (S) S.ready(); });
  WB.loadData().then(function () {
    setProgress(0.78);
    WB.renderAll();
    if (WB.data.source === "fixture") showNotice(WB.params.get("data") === "fixture" ? "离线样例数据" : "离线样例数据 · 接口未连接");
    rendererReady.then(start, start);
    global.setTimeout(start, 3000);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { WB.measure(); WB.remeasureFor(240); });
  }).catch(function (err) {
    showNotice("程序页数据读取失败 · " + ((err && err.message) || "未知错误"));
    body.classList.remove("is-loading");
    boot.classList.add("done");
  });
})(window);
