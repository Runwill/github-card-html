/*
 * jade-workbench / wb-act.js
 * Document interactions: hover highlight (old highlight.js rules), click → in-page detail after 420ms,
 * double-click → jump to definition, folds, display toggles, and jumps that keep the reading line.
 */
(function (global) {
  "use strict";
  var WB = global.WB;
  var doc = document.getElementById("doc");
  var CLICK_DELAY = 420;

  /* ---------- definitions: the first .scroll element per tag (old `${en}.scroll` selector) ---------- */
  var defsByTag = null;
  function tagOf(el) { return el.dataset.tag || el.localName; }
  function defFor(t) {
    if (!defsByTag) {
      defsByTag = new Map();
      WB.$$(".scroll", doc).forEach(function (el) { var k = tagOf(el); if (!defsByTag.has(k)) defsByTag.set(k, el); });
    }
    return defsByTag.get(String(t.en || "").toLowerCase()) || null;
  }
  WB.defFor = defFor;
  function scopeOf(el) { return el.closest("pronounscope, x-pronounscope, padding, x-padding") || doc; }

  /* ---------- hover: token + its definition; parts light inside divided terms; .highlight echoes in scope ---------- */
  var lit = new Set(), echo = new Set(), hoverTop = null;
  function chainFrom(node) {
    var out = [];
    for (var el = node && node.closest ? node.closest(".tok") : null; el && doc.contains(el); el = el.parentElement && el.parentElement.closest(".tok")) out.push(el);
    return out;
  }
  function litFor(el, hot, warm) {
    var t = el._wbToken;
    hot.add(el);
    var def = defFor(t);
    if (def) hot.add(def);
    if (t.divided) WB.$$(".tok", el).forEach(function (p) { hot.add(p); });
    if (t.highlight || el.classList.contains("highlight")) {
      WB.$$(".tok", scopeOf(el)).forEach(function (o) { if (o._wbKey === el._wbKey && o !== el) warm.add(o); });
    }
  }
  function swap(set, next, cls) {
    set.forEach(function (el) { if (!next.has(el)) el.classList.remove(cls); });
    next.forEach(function (el) { if (!set.has(el)) el.classList.add(cls); });
    return next;
  }
  function hover(chain) {
    var hot = new Set(), warm = new Set();
    chain.forEach(function (el) { litFor(el, hot, warm); });
    hot.forEach(function (el) { warm.delete(el); });
    lit = swap(lit, hot, "is-hot");
    echo = swap(echo, warm, "is-echo");
    hoverTop = chain[0] || null;
  }
  doc.addEventListener("pointerover", function (e) {
    if (e.pointerType === "touch" || WB.editing) return;
    var chain = chainFrom(e.target);
    if ((chain[0] || null) !== hoverTop) hover(chain);
  });
  doc.addEventListener("pointerleave", function () { hover([]); });

  /* ---------- clicks ---------- */
  var pending = null;
  function cancelPending() { if (pending) { global.clearTimeout(pending); pending = null; } }
  doc.addEventListener("click", function (e) {
    if (WB.editing) return;
    var toggle = e.target.closest(".wb-toggle");
    if (toggle) { cancelPending(); WB.toggle(toggle.dataset.toggle); return; }
    var foldBtn = e.target.closest(".fold-toggle");
    if (foldBtn) { var hb = foldBtn.parentElement; WB.setFold(hb, !hb._wbFold.classList.contains("is-collapsed")); return; }
    if (e.target.closest("a, .wb-link")) return;
    var tok = e.target.closest(".tok");
    if (tok) {
      cancelPending();
      pending = global.setTimeout(function () { pending = null; WB.openToken(tok); }, CLICK_DELAY);
      return;
    }
    var h = e.target.closest(".hd");
    if (h && h._wbFold && !(global.getSelection && String(global.getSelection()).length)) WB.setFold(h, !h._wbFold.classList.contains("is-collapsed"));
  });
  doc.addEventListener("dblclick", function (e) {
    if (WB.editing) return;
    var tok = e.target.closest(".tok");
    if (!tok) return;
    cancelPending();
    if (global.getSelection) global.getSelection().removeAllRanges();
    var def = defFor(tok._wbToken);
    WB.jumpTo(def || tok, { flash: def || tok });
  });
  doc.addEventListener("mousedown", function (e) { if (e.detail > 1 && e.target.closest(".tok")) e.preventDefault(); });

  /* ---------- display toggles (全称 / 代词 / 量词): in-memory like the old term_status ---------- */
  WB.toggle = function (key) {
    var st = WB.data.status;
    st[key] = key === "pronoun" || key === "tickQuantifier" ? Number(st[key]) ^ 1 : WB.data.resolver.nextToggle(key, st[key]);
    WB.rebuildDoc();
    var again = doc.querySelector('.wb-toggle[data-toggle="' + key + '"]');
    if (again) again.focus({ preventScroll: true });
    WB.announce(again ? again.title + "：" + (again.getAttribute("aria-pressed") === "true" ? "开" : "关") : "");
  };
  /* re-render keeping the heading under the reading line where it was */
  WB.rebuildDoc = function () {
    var anchor = WB.itemAt ? WB.itemAt(global.scrollY + WB.readLine()) : null;
    var before = anchor && anchor.el ? anchor.el.getBoundingClientRect().top : 0;
    WB.renderAll();
    defsByTag = null; lit.clear(); echo.clear(); hoverTop = null;
    var after = anchor ? WB.items[anchor.i] : null;
    if (after && after.el) global.scrollTo(0, global.scrollY + after.el.getBoundingClientRect().top - before);
    WB.remeasureFor(120);
  };

  /* ---------- jumps: reveal folds, put the target on the reading line, flash it ---------- */
  /* the reading line: just under the chrome and running head, where a jump lands its target */
  WB.readLine = function () {
    var v = parseFloat(getComputedStyle(document.body).getPropertyValue("--read-line"));
    return isFinite(v) ? v : global.innerHeight * 0.22;
  };
  WB.jumpTo = function (el, opts) {
    if (!el) return;
    WB.revealInFolds(el);
    if (WB.view !== "read" && WB.view !== "edit") WB.go("read");
    WB.remeasureFor(520);
    global.requestAnimationFrame(function () {
      var y = global.scrollY + el.getBoundingClientRect().top - WB.readLine() + 6;
      WB.scrollTarget(Math.max(0, y));
      if (opts && opts.flash) global.setTimeout(function () { WB.flash(opts.flash); }, WB.reduced ? 0 : 420);
    });
  };
  WB.flash = function (el) {
    el.classList.remove("is-flash");
    void el.offsetWidth;
    el.classList.add("is-flash");
    global.setTimeout(function () { el.classList.remove("is-flash"); }, 1400);
  };

  /* ---------- token → search entry (or a pseudo entry for cards / characters / skills) ---------- */
  WB.entryForToken = function (el) {
    var t = el._wbToken;
    var key = t.kind === "part" ? t.owner + "|" + t.en : t.kind === "term" ? t.en + "|" : null;
    var found = key && (WB.searchIndex || []).find(function (e) { return e.key.toUpperCase() === key.toUpperCase(); });
    if (found) return found;
    return {
      key: el._wbKey, termKey: t.en, partKey: null, row: null, collection: t.collection, pseudo: true,
      cn: t.label, en: t.en, missingCn: !t.label, label: t.label || t.en, color: t.color || "",
      id: t.id || null, anchors: [], item: el._wbItem, el: defFor(t) || el
    };
  };
  WB.openToken = function (el) { WB.go("detail", { entry: WB.entryForToken(el), from: el }); };
  WB.occurrences = function (entry) {
    var key = entry.partKey ? "part:" + entry.termKey + ":" + entry.partKey : entry.pseudo ? entry.key : "term:" + entry.termKey;
    var els = (WB.ctx && WB.ctx.tokens.get(key)) || [];
    var items = new Set();
    els.forEach(function (e) { if (e._wbItem >= 0) items.add(e._wbItem); });
    return { count: els.length, items: Array.from(items) };
  };
  WB.announce = function (text) { WB.setText(document.getElementById("live"), text || ""); };
})(window);
