/*
 * jade-workbench / wb-doc.js
 * Resolved tree → DOM. Term tags keep their names (they are the anchors' identity) except names that
 * carry built-in HTML behaviour (area, object …), which become x-<name> with data-tag. Toggle anchors
 * become labelled aria-pressed buttons; the health-bar anchor becomes a real external link.
 */
(function (global) {
  "use strict";
  var WB = global.WB;
  var R = global.JadeResolve;
  var KEEP_CLASS = { scroll: 1, indent: 1, bold: 1, h: 1, highlight: 1, irreplaceable: 1 };
  var NATIVE_OK = { div: 1, h1: 1, h2: 1, h3: 1, h4: 1, h5: 1, h6: 1 };
  var TOGGLES = {
    button_equaling: { key: "equaling", label: "全称", title: "等同于：显示 / 省略引导词" },
    button_roundUp: { key: "roundUp", label: "全称", title: "向上取整 / 归上" },
    button_include: { key: "include", label: "全称", title: "包含 / 含" },
    button_pronoun: { key: "pronoun", label: "代词", title: "代词甲乙丙：显示 / 隐藏代称" },
    button_tickQuantifier: { key: "tickQuantifier", label: "量词", title: "时机限制中的量词：显示 / 隐藏" }
  };
  var LINK_LABEL = { "health_bar": "体力条示意" };
  var ROOT_URL = new URL("../../", global.location.href);
  var safeCache = Object.create(null);

  function safeTag(tag) {
    if (safeCache[tag]) return safeCache[tag];
    var out = tag;
    if (!NATIVE_OK[tag] && tag.indexOf("-") < 0) {
      try {
        if (!(document.createElement(tag) instanceof HTMLUnknownElement)) out = "x-" + tag;
      } catch (e) { out = "x-unsafe"; }
    }
    return (safeCache[tag] = out);
  }
  WB.toggleOn = function (key, status) {
    var v = Number((status || WB.data.status)[key]);
    return key === "pronoun" || key === "tickQuantifier" ? v === 1 : v === 0;
  };
  function rebase(href) {
    try {
      var url = new URL(href, ROOT_URL);
      return /^https?:$/.test(url.protocol) ? url.href : "";
    } catch (e) { return ""; }
  }
  function buildAnchor(node) {
    var classes = R.classTokens(node);
    var toggle = null;
    classes.forEach(function (c) { if (TOGGLES[c]) toggle = TOGGLES[c]; });
    if (toggle) {
      var b = WB.make("button", "wb-toggle");
      b.type = "button";
      b.dataset.toggle = toggle.key;
      b.title = toggle.title;
      b.setAttribute("aria-pressed", String(WB.toggleOn(toggle.key)));
      b.append(WB.make("i", "wb-toggle-mark"), WB.make("span", "", toggle.label));
      return b;
    }
    var href = node.attrs.href ? rebase(node.attrs.href) : "";
    var link = WB.make(href ? "a" : "span", "wb-link");
    if (href) { link.href = href; link.target = "_blank"; link.rel = "noopener"; }
    var name = (/([a-z_]+)\.html/i.exec(node.attrs.href || "") || [])[1];
    if (!R.textContent(node).trim()) link.textContent = (LINK_LABEL[name] || "链接") + " ↗";
    return link;
  }

  function tokenKey(t) {
    if (t.kind === "part") return "part:" + t.owner + ":" + t.en;
    if (t.kind === "term") return "term:" + t.en;
    return t.kind + ":" + (t.id || t.en || t.label);
  }
  WB.tokenKey = tokenKey;

  /* ctx: { nodes: Map srcId→el, tokens: Map key→[el], defs: Map key→el, headings: [{el, oi}], item } */
  function build(node, ctx) {
    if (node.type === "text") {
      /* edit mode: a source text run (not text a term resolved to) becomes an editable span */
      if (ctx.edit && node.srcId && !ctx.inToken) {
        var t = WB.make("span", "ed-text", node.text);
        t.dataset.textId = node.srcId;
        t.contentEditable = "true";
        t.spellcheck = false;
        return t;
      }
      return document.createTextNode(node.text);
    }
    if (node.hidden) {
      ctx.oi += (R.headingLevel(node) ? 1 : 0) + R.descendants(node).filter(R.headingLevel).length;
      return null;
    }
    var level = R.headingLevel(node);
    var el;
    if (node.tag === "a") el = buildAnchor(node);
    else {
      el = document.createElement(safeTag(node.tag));
      if (el.localName !== node.tag) el.dataset.tag = node.tag;
      var cls = R.classTokens(node).filter(function (c) { return KEEP_CLASS[c]; });
      if (cls.length) el.className = cls.join(" ");
    }
    if (level) { ctx.item = ctx.oi; ctx.oi += 1; ctx.headings.push({ el: el, oi: ctx.item }); }
    if (node.srcId) { el.dataset.nodeId = node.srcId; ctx.nodes.set(node.srcId, el); }
    el._wbItem = ctx.item;
    if (node.token) {
      var key = tokenKey(node.token);
      el._wbToken = node.token;
      el._wbKey = key;
      el.classList.add("tok");
      if (node.token.color) el.style.setProperty("--tok", node.token.color);
      if (!ctx.tokens.has(key)) ctx.tokens.set(key, []);
      ctx.tokens.get(key).push(el);
      if (el.classList.contains("scroll") && !ctx.defs.has(key)) ctx.defs.set(key, el);
    }
    var atom = ctx.edit && node.token && !ctx.inToken;
    if (atom) { el.contentEditable = "false"; el.classList.add("ed-atom"); ctx.inToken = true; }
    if (node.tag !== "a") node.children.forEach(function (child) { var c = build(child, ctx); if (c) el.appendChild(c); });
    if (atom) ctx.inToken = false;
    return el;
  }

  WB.renderDoc = function (host, resolved, opts) {
    var ctx = { nodes: new Map(), tokens: new Map(), defs: new Map(), headings: [], item: -1, oi: 0, edit: !!(opts && opts.edit) };
    var frag = document.createDocumentFragment();
    resolved.root.children.forEach(function (child) { var c = build(child, ctx); if (c) frag.appendChild(c); });
    host.replaceChildren(frag);
    ctx.headings.forEach(function (h) {
      var item = resolved.outline[h.oi];
      h.el.classList.add("hd", "hd-" + item.level);
      h.el.dataset.oi = h.oi;
      item.el = h.el;
    });
    if (!ctx.edit) buildFolds(ctx.headings.map(function (h) { return h.el; }));
    return ctx;
  };

  /* ---------- folds: a heading folds the siblings up to the next heading of the same or higher level,
     but only when that run contains a deeper heading (same rule as the old collapsible.js) ---------- */
  function level(el) { var m = /^h([1-6])$/.exec(el.localName); return m ? Number(m[1]) : 0; }
  function buildFolds(headings) {
    for (var i = headings.length - 1; i >= 0; i--) {
      var h = headings[i];
      var lv = level(h);
      var run = [];
      var deeper = false;
      for (var n = h.nextSibling; n; n = n.nextSibling) {
        if (n.nodeType === 1) {
          var l2 = level(n);
          if (l2 && l2 <= lv) break;
          if (l2 > lv || (n.querySelector && n.querySelector("h1,h2,h3,h4,h5,h6"))) deeper = true;
        }
        run.push(n);
      }
      if (!deeper || !run.length) continue;
      var wrap = WB.make("div", "fold");
      var inner = WB.make("div", "fold-inner");
      wrap.id = "fold-" + (h.dataset.nodeId || i);
      run.forEach(function (n) { inner.appendChild(n); });
      wrap.appendChild(inner);
      h.after(wrap);
      var btn = WB.make("button", "fold-toggle");
      btn.type = "button";
      btn.setAttribute("aria-controls", wrap.id);
      btn.setAttribute("aria-label", "折叠 / 展开");
      h.appendChild(btn);
      h._wbFold = wrap;
      WB.setFold(h, WB.storageGet("term_panel_collapse_node_" + h.dataset.nodeId) === "collapsed", true);
    }
  }
  WB.setFold = function (h, collapsed, silent) {
    var wrap = h._wbFold;
    if (!wrap) return;
    wrap.classList.toggle("is-collapsed", collapsed);
    wrap.toggleAttribute("inert", collapsed);
    h.classList.toggle("is-collapsed", collapsed);
    var btn = h.querySelector(":scope > .fold-toggle");
    if (btn) btn.setAttribute("aria-expanded", String(!collapsed));
    if (!silent) {
      WB.storageSet("term_panel_collapse_node_" + h.dataset.nodeId, collapsed ? "collapsed" : "expanded");
      if (WB.remeasureFor) WB.remeasureFor(520);
    }
  };
  /* open every collapsed fold that contains el (for jumps into folded sections) */
  WB.revealInFolds = function (el) {
    for (var f = el && el.parentElement ? el.parentElement.closest(".fold.is-collapsed") : null; f; f = f.parentElement.closest(".fold.is-collapsed")) {
      var h = f.previousElementSibling;
      if (h && h._wbFold === f) WB.setFold(h, false);
    }
  };
})(window);
