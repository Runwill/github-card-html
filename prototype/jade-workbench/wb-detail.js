/*
 * jade-workbench / wb-detail.js
 * 词元详情 is a record, not prose: who the term is (name, English, collection, colour) and then its
 * properties in sections — 释义 (the defining entry, rendered live), 组成 / 拼音, 出现 (every section it
 * occurs in, each a jump), and, once signed in, 程序页词条 / 改动记录 / 同内容词元 from /tokens/detail.
 * The name is set over the ring like jade-login's headline; the sections read down the right.
 */
(function (global) {
  "use strict";
  var WB = global.WB;
  var pane = WB.panes.detail;
  var idBox = pane.querySelector("[data-detail-id]");
  var secs = pane.querySelector("[data-detail-secs]");
  var btnJump = pane.querySelector('[data-act="jump"]');
  var btnOpen = pane.querySelector('[data-act="open"]');
  var btnBack = pane.querySelector('[data-act="back"]');
  var COLL = { "term-fixed": "固定术语", "term-dynamic": "动态术语", card: "卡牌", character: "角色", skill: "技能" };
  var state = { e: null, from: "read", rows: [], seq: 0 };

  function idOf(e) { return (e.row && e.row._id) || e.id || null; }
  function section(title, body, note) {
    var s = WB.make("section", "rec");
    s.dataset.row = "";
    var h = WB.make("h3", "rec-head");
    h.appendChild(WB.make("span", "", title));
    if (note != null) h.appendChild(WB.make("span", "rec-note", note));
    s.appendChild(h);
    if (body) s.appendChild(body);
    return s;
  }
  /* the defining entry: its heading and body, rendered as the document renders them */
  function definition(e) {
    var blocks = WB.defBlocks(e, 4);
    if (!blocks.length) return null;
    var box = WB.make("div", "doc rec-doc");
    blocks.forEach(function (b) { box.appendChild(cleanClone(b)); });
    return box;
  }
  function cleanClone(el) {
    var c = el.cloneNode(true);
    WB.$$(".fold-toggle, .wb-toggle", c).forEach(function (x) { x.remove(); });
    WB.$$(".fold.is-collapsed", c).forEach(function (x) { x.classList.remove("is-collapsed"); x.removeAttribute("inert"); });
    c.removeAttribute("data-oi");
    return c;
  }
  function compose(e) {
    var row = e.row;
    if (row && Array.isArray(row.part) && row.part.length && !e.partKey) return { label: "组成", text: row.part.map(function (p) { return p.cn || p.en; }).join(" + ") };
    var src = row && e.partKey && Array.isArray(row.part) ? row.part.find(function (p) { return p.en === e.partKey; }) : row;
    return src && src.pyLabel ? { label: "拼音", text: src.pyLabel } : null;
  }
  /* every section the term occurs in, grouped by part › group; each line jumps to that occurrence */
  function occurrences(e) {
    var key = WB.entryKey(e), els = (WB.ctx && WB.ctx.tokens.get(key)) || [];
    var seen = new Map();
    els.forEach(function (el) {
      var i = el._wbItem;
      if (i == null || i < 0 || seen.has(i)) return;
      seen.set(i, el);
    });
    var ol = WB.make("ol", "rec-occ");
    seen.forEach(function (el, i) {
      var li = WB.make("li");
      var b = WB.make("button", "rec-link");
      b.type = "button";
      b.appendChild(WB.make("span", "rec-path", WB.pathFor(i).join(" › ")));
      b.addEventListener("click", function () { WB.jumpTo(el, { flash: el }); });
      li.appendChild(b);
      ol.appendChild(li);
    });
    return { list: ol, count: els.length, sections: seen.size };
  }

  function identity(e) {
    idBox.textContent = "";
    var coll = COLL[e.collection] || e.collection || "术语";
    idBox.appendChild(WB.make("p", "rec-kicker", e.missingCn ? coll + " · 缺中文" : coll));
    var name = WB.make("h2", "rec-name", e.label);
    if (e.color) name.style.setProperty("--tok", e.color);
    idBox.appendChild(name);
    var meta = WB.make("p", "rec-meta");
    if (!e.missingCn && e.en) meta.appendChild(WB.make("span", "rec-en", e.partKey ? e.termKey + " › " + e.partKey : e.en));
    if (e.color) {
      var c = WB.make("span", "rec-color");
      var chip = WB.make("i", "rec-chip");
      chip.style.setProperty("--tok", e.color);
      c.append(chip, e.color.toUpperCase());
      meta.appendChild(c);
    }
    idBox.appendChild(meta);
    idBox.dataset.row = "";
  }

  WB.builders.detail = function (opts) {
    var e = state.e = opts.entry;
    if (opts.from) state.from = opts.from === "search" ? "search" : "read";
    secs.textContent = "";
    if (!e) return [];
    identity(e);
    var rows = [idBox];
    var def = definition(e);
    rows.push(section("释义", def || WB.make("p", "rec-empty", "正文中没有该术语的词条")));
    var cp = compose(e);
    if (cp) rows.push(section(cp.label, WB.make("p", "rec-text", cp.text)));
    var occ = occurrences(e);
    rows.push(section("出现", occ.list, occ.count + " 处 · " + occ.sections + " 小节"));
    rows.forEach(function (r) { if (r !== idBox) secs.appendChild(r); });
    state.rows = rows;
    btnJump.disabled = !WB.entryDef(e);
    btnOpen.disabled = !(e.collection && idOf(e));
    WB.setText(btnBack, state.from === "search" ? "← 返回检索" : "← 返回正文");
    var actions = pane.querySelector(".rec-actions");
    rows.push(actions);
    loadRemote(e);
    return rows;
  };
  WB.after.detail = function () { pane.scrollTop = 0; };
  WB.gateHooks.detail = function () { WB.focusSoon(btnJump.disabled ? btnBack : btnJump); };
  WB.detailBack = function () { return state.from; };
  WB.leave.detail = function () { state.seq++; };

  /* ---------- signed-in sections: one placeholder, then the real sections when /tokens/detail answers ---------- */
  function when(v) {
    var d = v ? new Date(v) : null;
    return d && !isNaN(d) ? d.getFullYear() + "-" + WB.pad(d.getMonth() + 1, 2) + "-" + WB.pad(d.getDate(), 2) + " " + WB.pad(d.getHours(), 2) + ":" + WB.pad(d.getMinutes(), 2) : "";
  }
  function brief(v) {
    if (v == null) return "—";
    var s = typeof v === "string" ? v : JSON.stringify(v);
    return s.length > 80 ? s.slice(0, 79) + "…" : s;
  }
  function logList(logs) {
    var ol = WB.make("ol", "rec-log");
    logs.slice(0, 20).forEach(function (l) {
      var li = WB.make("li");
      var head = WB.make("p", "rec-log-head");
      head.appendChild(WB.make("span", "rec-badge", l.type === "create" ? "新建" : l.type === "delete" ? "删除" : "修改"));
      head.appendChild(WB.make("span", "", [when(l.createdAt || l.time || l.ts), l.username || ""].filter(Boolean).join(" · ")));
      if (l.path) head.appendChild(WB.make("span", "rec-path", l.path));
      li.appendChild(head);
      var diff = WB.make("p", "rec-diff");
      diff.append(WB.make("span", "rec-from", brief(l.from)), " → ", WB.make("span", "rec-to", brief(l.value != null ? l.value : l.to)));
      li.appendChild(diff);
      ol.appendChild(li);
    });
    return ol;
  }
  function peers(list) {
    var ul = WB.make("ul", "rec-peers");
    list.forEach(function (p) {
      var li = WB.make("li", p.current ? "is-current" : "");
      li.appendChild(WB.make("span", "", (p.label || p.id) + " · " + (COLL[p.collection] || p.collection) + (p.strength != null ? " · S" + p.strength : "")));
      ul.appendChild(li);
    });
    return ul;
  }
  function loadRemote(e) {
    var seq = ++state.seq, id = idOf(e);
    var slot = section("关联与改动记录", WB.make("p", "rec-empty", ""));
    var msg = slot.querySelector(".rec-empty");
    secs.appendChild(slot);
    state.rows.push(slot);
    if (WB.data.source === "fixture") { WB.setText(msg, "离线样例数据 · 接口未连接"); return; }
    if (!id) { WB.setText(msg, "该词元没有可查询的记录"); return; }
    WB.setText(msg, "读取中…");
    WB.fetchDetail(e.collection, id).then(function (r) {
      if (seq !== state.seq) return;
      if (r.state === "anon") { WB.setText(msg, "登录后可见关联词条与改动记录"); return; }
      if (r.state === "forbidden") { WB.setText(msg, "关联与改动记录仅管理员与审核员可见"); return; }
      if (r.state !== "ok") { WB.setText(msg, "读取失败 · " + (r.message || "")); return; }
      var d = r.data, add = [];
      var matches = (d.related && d.related.matches) || [];
      if (matches.length) {
        var ol = WB.make("ol", "rec-occ");
        matches.forEach(function (m, k) {
          var li = WB.make("li");
          li.appendChild(WB.make("span", "rec-path", "程序页词条 " + (k + 1) + " · " + [(m.terms || []).join(" / "), m.partKey].filter(Boolean).join(" · ")));
          ol.appendChild(li);
        });
        add.push(section("程序页词条", ol, matches.length + " 条"));
      }
      var own = (d.logs && d.logs.token) || [], rel = (d.logs && d.logs.related) || [];
      if (own.length || rel.length) {
        var box = WB.make("div", "rec-logs");
        if (own.length) box.append(WB.make("h4", "rec-sub", "词元"), logList(own));
        if (rel.length) box.append(WB.make("h4", "rec-sub", "关联内容"), logList(rel));
        add.push(section("改动记录", box, (own.length + rel.length) + " 条"));
      } else add.push(section("改动记录", WB.make("p", "rec-empty", "暂无改动记录")));
      var ps = (d.semantic && d.semantic.peers) || [];
      if (ps.length > 1) add.push(section("同内容词元", peers(ps), ps.length + " 个"));
      slot.replaceWith.apply(slot, add);
      WB.showRows(add);
    });
  }

  function jump() { var d = state.e && WB.entryDef(state.e); if (d) WB.jumpTo(d, { flash: d }); }
  pane.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-act]");
    if (!b || b.disabled) return;
    if (b.dataset.act === "jump") jump();
    if (b.dataset.act === "back") WB.go(state.from);
    if (b.dataset.act === "open") global.open(WB.detailUrl(state.e.collection, idOf(state.e)), "_blank", "noopener");
  });
  WB.keys.detail = function (ev) {
    if (ev.key === "Enter" && !(ev.target && ev.target.closest && ev.target.closest("button, a"))) { ev.preventDefault(); jump(); return true; }
    return false;
  };
})(window);
