/*
 * jade-workbench / wb-data.js
 * Data: backend API first; if any request fails, the whole set falls back to fixture/*.json
 * (never a mix), and the page shows a visible offline-sample notice.
 * Also builds the search index and the authenticated token-detail request.
 */
(function (global) {
  "use strict";
  var WB = global.WB;
  var E = global.endpoints;
  var PD = global.JadeProgramDocument;
  var R = global.JadeResolve;

  function getJson(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error(url + " → HTTP " + r.status);
      return r.json();
    });
  }
  function fromApi() {
    var opts = { timeoutMs: 6000 };
    return Promise.all([
      E.requestJson(E.programPanel(), opts),
      E.requestJson(E.termFixed(), opts),
      E.requestJson(E.termDynamic(), opts),
      E.requestJson(E.card(), opts),
      E.requestJson(E.character(), opts),
      E.requestJson(E.skill(), opts)
    ]).then(function (r) {
      return { source: "api", panel: r[0], termFixed: r[1], termDynamic: r[2], cards: r[3], characters: r[4], skills: r[5] };
    });
  }
  function fromFixture() {
    var names = ["program-panel", "term-fixed", "term-dynamic", "card", "character", "skill"];
    return Promise.all(names.map(function (n) { return getJson("fixture/" + n + ".json"); })).then(function (r) {
      return { source: "fixture", panel: r[0], termFixed: r[1], termDynamic: r[2], cards: r[3], characters: r[4], skills: r[5] };
    });
  }

  /* v3 is used as is; v2 is converted with the backend's own (verbatim) converter */
  function normalizePanel(panel, catalog) {
    var version = Number(panel && panel.version) || 0;
    var document = version >= 3 && panel.document ? panel.document : PD.convertV2Panel(panel);
    var anchors = version >= 3 && Array.isArray(panel.anchors) ? panel.anchors : PD.deriveProgramAnchors(document, catalog);
    return { version: 3, revision: Number(panel.revision || 0), source: panel.source || "", document: document, anchors: anchors };
  }

  WB.loadData = function () {
    var primary = WB.params.get("data") === "fixture" ? Promise.reject(new Error("fixture requested")) : fromApi();
    var raw = primary.catch(function (err) {
      WB.dataError = err && err.message;
      return fromFixture();
    });
    var compression = getJson("../../base/compression.json").catch(function () { return []; });
    return Promise.all([raw, compression]).then(function (both) {
      var d = both[0];
      var catalog = PD.buildTermCatalog(d.termFixed, d.termDynamic);
      var strength = WB.storageGet("strength") || "0";
      var skills = (d.skills || []).filter(function (s) { return s && (s.strength == null || String(s.strength) === String(strength)); });
      var lists = { compression: both[1], termFixed: d.termFixed || [], termDynamic: d.termDynamic || [], cards: d.cards || [], characters: d.characters || [], skills: skills };
      WB.data = {
        source: d.source,
        panel: normalizePanel(d.panel, catalog),
        lists: lists,
        resolver: R.createResolver(lists),
        status: Object.assign({}, R.DEFAULT_STATUS)
      };
      return WB.data;
    });
  };

  WB.resolveDoc = function (document, status) {
    var out = WB.data.resolver.resolve(document, status || WB.data.status);
    out.outline = R.outline(out.root);
    return out;
  };

  /* ---------- search: anchors joined to catalog rows; exact 0 › prefix 10 › substring 20 ---------- */
  WB.buildSearch = function (items, nodeEls) {
    var rows = new Map();
    WB.data.lists.termDynamic.forEach(function (t) { if (t && t.en) rows.set(String(t.en).toUpperCase(), { row: t, collection: "term-dynamic" }); });
    WB.data.lists.termFixed.forEach(function (t) { if (t && t.en && !rows.has(String(t.en).toUpperCase())) rows.set(String(t.en).toUpperCase(), { row: t, collection: "term-fixed" }); });
    var groups = new Map();
    WB.data.panel.anchors.forEach(function (a) {
      var hit = rows.get(String(a.termKey || "").toUpperCase());
      if (!hit) return;
      var key = a.termKey + "|" + (a.partKey || "");
      var part = a.partKey && Array.isArray(hit.row.part) ? hit.row.part.find(function (p) { return p.en === a.partKey; }) : null;
      var src = part || hit.row;
      var entry = groups.get(key);
      if (!entry) {
        /* same precedence as the old site (function/replace/term.js): epithet[0].cn wins over cn */
        var epithets = !part && Array.isArray(src.epithet) ? src.epithet.filter(function (x) { return x && x.cn; }) : [];
        var cn = epithets.length ? epithets[0].cn : src.cn || "";
        entry = {
          key: key, termKey: a.termKey, partKey: a.partKey || null, row: hit.row, collection: hit.collection,
          cn: cn, en: src.en || hit.row.en, missingCn: !cn, label: cn || src.en || hit.row.en,
          color: (part && part.color) || hit.row.color || "", anchors: [],
          fields: [cn, src.en, src.pyLabel, src.pyLabelAbbr, hit.row.py].concat(epithets.map(function (x) { return x.cn; })).filter(Boolean).map(function (f) { return String(f).toLowerCase(); })
        };
        entry.fields = entry.fields.concat(entry.fields.map(function (f) { return f.replace(/\s+/g, ""); }));
        groups.set(key, entry);
      }
      var el = nodeEls.get(a.anchorNodeId);
      var item = el && el._wbItem != null ? el._wbItem : -1;
      entry.anchors.push({ anchor: a, el: el || null, item: item });
    });
    WB.searchIndex = Array.from(groups.values()).filter(function (e) { return e.anchors.some(function (x) { return x.el; }); });
    WB.searchIndex.forEach(function (e) {
      e.item = e.anchors[0].item; e.el = e.anchors[0].el;
      /* irreplaceable terms keep the author's own CJK text in the body (甲/乙/丙); use it as the name */
      if (!e.missingCn) return;
      var shown = e.anchors.map(function (x) { return x.el ? x.el.textContent.trim() : ""; }).find(function (t) { return /[㐀-鿿]/.test(t); });
      if (shown) { e.cn = e.label = shown; e.missingCn = false; e.fields.push(shown.toLowerCase()); }
    });
    return WB.searchIndex;
  };

  WB.search = function (query) {
    var q = String(query || "").trim().toLowerCase();
    if (!q) return [];
    var qs = q.replace(/\s+/g, "");
    var out = [];
    WB.searchIndex.forEach(function (e) {
      var best = Infinity;
      e.fields.forEach(function (f) {
        var score = f === q || f === qs ? 0 : (f.indexOf(q) === 0 || f.indexOf(qs) === 0) ? 10 : (f.indexOf(q) > 0 || f.indexOf(qs) > 0) ? 20 : Infinity;
        if (score < best) best = score;
      });
      if (best < Infinity) out.push({ entry: e, score: best });
    });
    out.sort(function (a, b) { return a.score - b.score || a.entry.label.length - b.entry.label.length || a.entry.item - b.entry.item; });
    return out.map(function (x) { return x.entry; });
  };

  /* ---------- authenticated detail: admin / moderator only; 401 shows "登录后可见" without redirect ---------- */
  WB.fetchDetail = function (collection, id) {
    var token = WB.storageGet("token");
    var role = WB.storageGet("role");
    if (!token) return Promise.resolve({ state: "anon" });
    if (role !== "admin" && role !== "moderator") return Promise.resolve({ state: "forbidden" });
    if (!collection || !/^[0-9a-fA-F]{24}$/.test(String(id || ""))) return Promise.resolve({ state: "none" });
    var url = "/tokens/detail?collection=" + encodeURIComponent(collection) + "&id=" + encodeURIComponent(id);
    return E.requestJson(url, { auth: true, timeoutMs: 8000 }).then(function (data) {
      return { state: "ok", data: data };
    }, function (err) {
      if (err && err.status === 401) return { state: "anon" };
      if (err && err.status === 403) return { state: "forbidden" };
      return { state: "error", message: (err && err.message) || "请求失败" };
    });
  };
  WB.detailUrl = function (collection, id) {
    var q = new URLSearchParams();
    q.set("collection", String(collection || ""));
    q.set("id", String(id || ""));
    q.set("sourcePanel", "panel_term");
    return "../../token_detail.html?" + q.toString();
  };
})(window);
