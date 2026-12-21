/*
 * jade-workbench / wb-search.js
 * 检索: a result list. Each row is one term: name, English, where it is defined (part › group), a short
 * line of its definition, and how often it occurs. An empty query lists the most-used terms.
 * ↑↓ moves, Enter / click opens the term's record (词元详情).
 */
(function (global) {
  "use strict";
  var WB = global.WB;
  var pane = WB.panes.search;
  var input = document.getElementById("q");
  var list = document.getElementById("results");
  var countEl = document.getElementById("searchCount");
  var head = pane.querySelector(".search-head");
  var state = { q: null, hits: [], active: 0, rows: [], rest: true };
  var LIMIT = 60, popCache = null;

  WB.entryKey = function (e) { return e.pseudo ? e.key : e.partKey ? "part:" + e.termKey + ":" + e.partKey : "term:" + e.termKey; };
  WB.entryDef = function (e) { return (WB.ctx && WB.ctx.defs.get(WB.entryKey(e))) || e.el || null; };
  WB.entryItem = function (e) { var d = WB.entryDef(e); return d && d._wbItem != null ? d._wbItem : e.item; };
  /* the defining entry as the document lays it out: its heading, then the body blocks that follow it up to
     the next heading. Folds are looked into; a block that itself holds headings is a new entry and stops. */
  WB.defBlocks = function (e, max) {
    var d = WB.entryDef(e);
    if (!d) return [];
    var h = d.closest("h1,h2,h3,h4,h5,h6");
    if (!h) return [d.closest("div,p") || d];
    var out = [h], next = h.nextElementSibling;
    if (next && next.classList.contains("fold")) next = next.querySelector(".fold-inner > *");
    for (; next && out.length <= (max || 3); next = next.nextElementSibling) {
      if (/^h\d$/.test(next.localName) || next.querySelector("h1,h2,h3,h4,h5,h6")) break;
      out.push(next);
    }
    return out;
  };
  WB.defLine = function (e, max) {
    var text = WB.defBlocks(e, 2).slice(1).map(function (b) { return b.textContent; }).join(" ").replace(/\s+/g, " ").trim();
    return text.length > (max || 60) ? text.slice(0, (max || 60) - 1) + "…" : text;
  };
  WB.invalidateSearch = function () { popCache = null; state.q = null; };

  function popular() {
    if (!popCache) popCache = (WB.searchIndex || []).map(function (e) { return { e: e, n: WB.occurrences(e).count }; })
      .sort(function (a, b) { return b.n - a.n; }).slice(0, 12).map(function (x) { return x.e; });
    return popCache;
  }
  function row(e, k) {
    var li = WB.make("li", "result");
    li.id = "res-" + k;
    li.setAttribute("role", "option");
    li.dataset.row = "";
    li.dataset.k = String(k);
    if (e.color) li.style.setProperty("--tok", e.color);
    var name = WB.make("span", "result-name");
    name.appendChild(WB.make("span", "result-zh", e.label));
    if (!e.missingCn && e.en) name.appendChild(WB.make("span", "result-en", e.en));
    li.appendChild(name);
    li.appendChild(WB.make("span", "result-count", WB.occurrences(e).count + " 处"));
    li.appendChild(WB.make("span", "result-path", WB.pathFor(WB.entryItem(e)).slice(0, 2).join(" › ")));
    var line = WB.defLine(e, 64);
    if (line) li.appendChild(WB.make("span", "result-def", line));
    return li;
  }
  function markActive() {
    state.rows.forEach(function (r, k) {
      r.classList.toggle("is-active", k === state.active);
      r.setAttribute("aria-selected", k === state.active ? "true" : "false");
    });
    if (state.rows[state.active]) input.setAttribute("aria-activedescendant", state.rows[state.active].id);
    else input.removeAttribute("aria-activedescendant");
  }
  function run(q) {
    q = String(q || "");
    if (q === state.q) return false;
    state.q = q;
    state.rest = !q.trim();
    state.hits = state.rest ? popular() : WB.search(q);
    state.active = 0;
    list.textContent = "";
    state.rows = state.hits.slice(0, LIMIT).map(row);
    state.rows.forEach(function (r) { list.appendChild(r); });
    list.scrollTop = 0;
    markActive();
    var n = state.hits.length;
    WB.setText(countEl, state.rest ? "常用术语 · 按出现次数" : n ? n + " 项" + (n > LIMIT ? " · 显示前 " + LIMIT : "") : "无结果 · 试试英文或拼音");
    input.setAttribute("aria-expanded", state.rows.length ? "true" : "false");
    return true;
  }

  WB.builders.search = function (opts) {
    if (opts.query != null) input.value = opts.query;
    run(input.value);
    return [head].concat(state.rows);
  };
  WB.gateHooks.search = function () { WB.focusSoon(input); };
  function setActive(k, scroll) {
    k = Math.max(0, Math.min(state.rows.length - 1, k));
    if (k === state.active) return;
    state.active = k;
    markActive();
    var r = state.rows[k];
    if (scroll && r) r.scrollIntoView({ block: "nearest" });
  }
  function open(k) { var e = state.hits[k]; if (e) WB.go("detail", { entry: e, from: "search" }); }

  input.addEventListener("input", function () { if (run(input.value)) WB.showRows(state.rows); });
  list.addEventListener("pointermove", function (e) {
    var r = e.pointerType !== "touch" && e.target.closest(".result");
    if (r) setActive(Number(r.dataset.k));
  });
  list.addEventListener("click", function (e) { var r = e.target.closest(".result"); if (r) open(Number(r.dataset.k)); });
  WB.keys.search = function (ev) {
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") { ev.preventDefault(); setActive(state.active + (ev.key === "ArrowDown" ? 1 : -1), true); return true; }
    if (ev.key === "Enter") { ev.preventDefault(); open(state.active); return true; }
    return false;
  };
})(window);
