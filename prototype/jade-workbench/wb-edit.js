/*
 * jade-workbench / wb-edit.js
 * 编辑 (admin) edits the document where it stands, like the old site's Shift+F8 mode: text runs are
 * contenteditable, terms are atoms (click selects, Delete removes); Enter splits a paragraph, Tab / Shift+Tab
 * indents. The toolbar sets paragraph style, adds / removes paragraphs, inserts terms (CN / EN / pinyin /
 * initials, wrapping the selection or at the caret) and marks a term as the entry (.scroll). Save PUTs the
 * whole document with its revision; 409 keeps the draft and offers a reload.
 */
(function (global) {
  "use strict";
  var WB = global.WB, E = global.endpoints, PD = global.JadeProgramDocument;
  var doc = document.getElementById("doc");
  var bar = document.getElementById("editBar");
  var $ = function (s) { return bar.querySelector(s); };
  var ui = { style: $('[data-edit="style"]'), status: $("[data-edit-status]"), save: $('[data-edit="save"]'), token: $('[data-edit="token"]'), results: document.getElementById("tokenResults") };
  var BLOCK = { div: 1, p: 1, h1: 1, h2: 1, h3: 1, h4: 1, h5: 1, h6: 1, li: 1, blockquote: 1 };
  var NATIVE = { a: 1, article: 1, aside: 1, blockquote: 1, br: 1, div: 1, em: 1, h1: 1, h2: 1, h3: 1, h4: 1, h5: 1, h6: 1, hr: 1, li: 1, ol: 1, p: 1, padding: 1, section: 1, span: 1, strong: 1, sub: 1, sup: 1, ul: 1 };
  var st = { doc: null, rev: 0, panelId: "panel_term", base: "", sel: null, caret: null, undo: [], redo: [], busy: false };
  WB.canEdit = function () { return WB.storageGet("role") === "admin" && !!WB.storageGet("token"); };
  WB.editing = false;

  function status(text, tone) { WB.setText(ui.status, text); ui.status.dataset.tone = tone || ""; }
  var seq = 0;
  function nid() { return "e" + Date.now().toString(36) + "-" + (seq++).toString(36); }
  function textNode(t) { return { id: nid(), kind: "text", text: t || "" }; }
  function elNode(tag, attrs, kids) { return { id: nid(), kind: "element", tag: tag, attrs: attrs || {}, children: kids || [] }; }
  /* id → { node, list, index, parent } over the AST */
  function find(id, node, parent) {
    node = node || st.doc;
    var kids = node.children || [];
    for (var i = 0; i < kids.length; i++) {
      if (kids[i].id === id) return { node: kids[i], list: kids, index: i, parent: node };
      var hit = find(id, kids[i], kids[i]);
      if (hit) return hit;
    }
    return null;
  }
  function pathTo(id, node, acc) {
    node = node || st.doc; acc = acc || [];
    var kids = node.children || [];
    for (var i = 0; i < kids.length; i++) {
      if (kids[i].id === id) return acc.concat(kids[i]);
      var p = pathTo(id, kids[i], acc.concat(kids[i]));
      if (p) return p;
    }
    return null;
  }
  function blockOf(id) {
    var p = pathTo(id) || [];
    for (var i = p.length - 1; i >= 0; i--) if (p[i].kind === "element" && BLOCK[p[i].tag]) return find(p[i].id);
    return null;
  }
  function classes(n) { return String((n.attrs && n.attrs.class) || "").split(/\s+/).filter(Boolean); }
  function setClass(n, c, on) {
    var list = classes(n).filter(function (x) { return x !== c; });
    if (on) list.push(c);
    n.attrs = n.attrs || {};
    if (list.length) n.attrs.class = list.join(" "); else delete n.attrs.class;
  }
  function isToken(n) { return n && n.kind === "element" && !NATIVE[n.tag]; }
  function snapshot() { return JSON.stringify(st.doc); }
  function push() { st.undo.push(snapshot()); if (st.undo.length > 80) st.undo.shift(); st.redo = []; }
  function dirty() { return !!st.doc && snapshot() !== st.base; }

  /* ---------- render: the same resolver and renderer as reading, then text runs become editable ---------- */
  function render(focusId, offset) {
    var y = global.scrollY;
    var resolved = WB.resolveDoc(st.doc);
    WB.ctx = WB.renderDoc(doc, resolved, { edit: true });
    WB.buildItems(resolved.outline);
    WB.measure();
    global.scrollTo(0, y);
    markSelection();
    sync();
    if (focusId) focusText(focusId, offset);
  }
  function markSelection() {
    WB.$$(".is-picked", doc).forEach(function (el) { el.classList.remove("is-picked"); });
    var el = st.sel && doc.querySelector('[data-node-id="' + CSS.escape(st.sel) + '"]');
    if (el) el.classList.add("is-picked");
  }
  function sync() {
    var b = st.sel ? blockOf(st.sel) : null, tag = b ? b.node.tag : "";
    ui.style.value = /^h[1-3]$/.test(tag) ? tag : "paragraph";
    ui.style.disabled = !b;
    $('[data-edit="indent"]').disabled = !b || classes(b.node).indexOf("indent") >= 0;
    $('[data-edit="outdent"]').disabled = !b || classes(b.node).indexOf("indent") < 0;
    $('[data-edit="remove"]').disabled = !b;
    var info = st.sel ? find(st.sel) : null, tok = info && isToken(info.node) ? info.node : null;
    var entry = $('[data-edit="entry"]');
    entry.disabled = !tok;
    WB.setText(entry, tok && classes(tok).indexOf("scroll") >= 0 ? "取消词条" : "设为词条");
    var d = dirty();
    ui.save.disabled = !d || st.busy;
    if (!st.busy) status(d ? "有未保存的修改" : "rev " + st.rev + " · 与已保存版本一致", d ? "dirty" : "");
  }
  function focusText(id, offset) {
    var el = doc.querySelector('[data-text-id="' + CSS.escape(id) + '"]');
    if (!el) return;
    el.focus({ preventScroll: true });
    var node = el.firstChild || el.appendChild(document.createTextNode(""));
    var r = document.createRange();
    r.setStart(node, Math.max(0, Math.min(offset || 0, node.nodeValue.length)));
    r.collapse(true);
    var s = global.getSelection(); s.removeAllRanges(); s.addRange(r);
    rememberCaret();
  }
  function rememberCaret() {
    var s = global.getSelection && global.getSelection();
    if (!s || !s.anchorNode) return;
    var a = s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement;
    var host = a && a.closest && a.closest("[data-text-id]");
    if (!host || !doc.contains(host)) return;
    var f = s.focusNode.nodeType === 1 ? s.focusNode : s.focusNode.parentElement;
    if (!f || f.closest("[data-text-id]") !== host) return;
    var off = function (n, o) { var r = document.createRange(); r.selectNodeContents(host); r.setEnd(n, o); return r.toString().length; };
    var x = off(s.anchorNode, s.anchorOffset), y = off(s.focusNode, s.focusOffset);
    st.caret = { id: host.dataset.textId, start: Math.min(x, y), end: Math.max(x, y) };
    st.sel = host.dataset.textId;
  }

  /* ---------- operations (each pushes one undo step, then re-renders) ---------- */
  function onInput(e) {
    var host = e.target.closest && e.target.closest("[data-text-id]");
    if (!host) return;
    var info = find(host.dataset.textId);
    if (!info || info.node.kind !== "text") return;
    if (st.typing !== info.node.id) { push(); st.typing = info.node.id; }
    info.node.text = host.textContent || "";
    rememberCaret();
    sync();
  }
  /* split the block at the caret; a heading continues as an indented paragraph */
  function splitAt(textId, at) {
    var b = blockOf(textId);
    if (!b) return;
    push();
    var path = new Set((pathTo(textId) || []).map(function (n) { return n.id; })), rightId = null;
    function split(kids) {
      var left = [], right = [], found = false;
      kids.forEach(function (n) {
        if (found) { right.push(n); return; }
        if (n.id === textId) {
          var r = textNode(n.text.slice(at)); n.text = n.text.slice(0, at);
          left.push(n); right.push(r); rightId = r.id; found = true; return;
        }
        if (n.kind === "element" && path.has(n.id)) {
          var s = split(n.children || []); n.children = s.left; left.push(n);
          right.push(elNode(n.tag, Object.assign({}, n.attrs), s.right)); found = s.found; return;
        }
        left.push(n);
      });
      return { left: left, right: right, found: found };
    }
    var s = split(b.node.children || []);
    b.node.children = s.left.length ? s.left : [textNode("")];
    var heading = /^h\d$/.test(b.node.tag);
    var next = elNode(heading ? "div" : b.node.tag, heading ? { class: "indent" } : Object.assign({}, b.node.attrs), s.right.length ? s.right : [textNode("")]);
    if (!rightId) rightId = next.children[0].id;
    b.list.splice(b.index + 1, 0, next);
    st.sel = rightId;
    render(rightId, 0);
  }
  function addParagraph() {
    var b = st.sel ? blockOf(st.sel) : null, t = textNode(""), p = elNode("div", { class: "indent" }, [t]);
    push();
    if (b) b.list.splice(b.index + 1, 0, p); else st.doc.children.push(p);
    st.sel = t.id;
    render(t.id, 0);
  }
  function removeBlock() {
    var b = st.sel ? blockOf(st.sel) : null;
    if (!b) return;
    push();
    b.list.splice(b.index, 1);
    st.sel = null; st.caret = null;
    render();
  }
  function setStyle(v) {
    var b = st.sel ? blockOf(st.sel) : null;
    if (!b) return;
    var tag = /^h[1-3]$/.test(v) ? v : "div";
    push();
    b.node.tag = tag;
    setClass(b.node, "indent", tag === "div");
    render(st.caret && st.caret.id, st.caret && st.caret.start);
  }
  function indent(on) {
    var b = st.sel ? blockOf(st.sel) : null;
    if (!b || (classes(b.node).indexOf("indent") >= 0) === on) return;
    push();
    setClass(b.node, "indent", on);
    render(st.caret && st.caret.id, st.caret && st.caret.start);
  }
  function toggleEntry() {
    var info = st.sel ? find(st.sel) : null;
    if (!info || !isToken(info.node)) return;
    push();
    setClass(info.node, "scroll", classes(info.node).indexOf("scroll") < 0);
    render();
  }
  function removeToken() {
    var info = st.sel ? find(st.sel) : null;
    if (!info || !isToken(info.node)) return false;
    push();
    info.list.splice(info.index, 1);
    st.sel = null;
    render();
    return true;
  }

  /* ---------- insert a term: wrap the selected text (or insert at the caret) in the term's tag ---------- */
  var picks = [];
  function tokenMatches() {
    var q = ui.token.value.trim();
    picks = q ? WB.search(q).filter(function (e) { return !e.pseudo; }).slice(0, 12) : [];
    ui.results.textContent = "";
    picks.forEach(function (e, k) {
      var li = WB.make("li", "token-opt" + (k === 0 ? " is-active" : ""));
      li.setAttribute("role", "option");
      li.dataset.k = String(k);
      li.append(WB.make("span", "", e.label), WB.make("span", "token-en", e.partKey ? e.termKey + " › " + e.partKey : e.en));
      ui.results.appendChild(li);
    });
    ui.results.hidden = !picks.length;
    ui.token.setAttribute("aria-expanded", picks.length ? "true" : "false");
  }
  function insertToken(e) {
    var c = st.caret, info = c && find(c.id);
    if (!e || !info || info.node.kind !== "text") { status("先在正文里点一下要插入的位置", "error"); return; }
    push();
    var t = info.node.text, a = Math.min(c.start, t.length), b = Math.min(Math.max(c.end, a), t.length);
    var tag = String(e.termKey || e.en).toLowerCase();
    var inner = e.partKey ? [elNode(String(e.partKey).toLowerCase(), {}, [textNode(t.slice(a, b))])] : [textNode(t.slice(a, b))];
    var tok = elNode(tag, {}, inner);
    var after = textNode(t.slice(b));
    info.node.text = t.slice(0, a);
    info.list.splice(info.index + 1, 0, tok, after);
    st.sel = tok.id;
    ui.token.value = ""; tokenMatches();
    render(after.id, 0);
    st.sel = tok.id; markSelection(); sync();
  }

  /* ---------- load / save ---------- */
  function load() {
    status("读取编辑数据…");
    return E.requestJson("/program-panel/editor", { auth: true, timeoutMs: 12000 }).then(function (r) {
      st.doc = r.document; st.rev = Number(r.revision || 0); st.panelId = r.panelId || "panel_term";
      st.base = snapshot(); st.undo = []; st.redo = []; st.sel = null; st.caret = null;
      render();
    }, function (err) {
      status("编辑数据读取失败 · " + (err.message || err.status), "error");
      throw err;
    });
  }
  function save() {
    if (!dirty() || st.busy) return;
    var checked;
    try { checked = PD.validateProgramDocument(JSON.parse(snapshot())).document; }
    catch (err) { status("无法保存 · " + err.message, "error"); return; }
    st.busy = true; ui.save.disabled = true; status("保存中…");
    E.requestJson("/program-panel/editor", { auth: true, method: "PUT", timeoutMs: 20000, body: { panelId: st.panelId, revision: st.rev, document: checked } })
      .then(function (r) {
        st.busy = false; st.doc = r.document; st.rev = Number(r.revision || st.rev + 1); st.base = snapshot();
        WB.data.panel = { version: 3, revision: st.rev, source: r.source || "", document: r.document, anchors: r.anchors || [] };
        WB.buildSearch && render();
        status("已保存 · rev " + st.rev);
      }, function (err) {
        st.busy = false; sync();
        if (err.status === 409) status(((err.data && err.data.message) || "程序页已被其他编辑者更新") + " · 最新 rev " + ((err.data && err.data.revision) || "?") + " · 草稿已保留，可重新加载", "error");
        else status("保存失败 · " + (err.message || err.status), "error");
      });
  }

  /* ---------- the edit view: same pane as reading, toolbar shown, document re-rendered editable ---------- */
  function enter() {
    WB.editing = true;
    document.body.classList.add("is-editing");
    bar.hidden = false;
    WB.hideNow(bar);
    WB.tween(bar, "in", 0);
    load().catch(function () { st.doc = null; WB.go("read"); });
  }
  function exit(force) {
    if (!force && dirty() && !global.confirm("有未保存的修改，确定退出编辑？")) return false;
    WB.editing = false;
    document.body.classList.remove("is-editing");
    bar.hidden = true;
    st.doc = null;
    WB.renderAll();
    return true;
  }
  WB.builders.edit = function () {
    if (!WB.canEdit()) global.setTimeout(function () { WB.go("read"); }, 0);
    return [];
  };
  WB.after.edit = function () { if (!WB.editing) enter(); };
  WB.leave.edit = function () { return exit(false); };

  doc.addEventListener("input", function (e) { if (WB.editing) onInput(e); });
  document.addEventListener("selectionchange", function () {
    if (!WB.editing) return;
    rememberCaret(); markSelection(); sync();
  });
  doc.addEventListener("click", function (e) {
    if (!WB.editing) return;
    var atom = e.target.closest(".ed-atom");
    if (atom && atom.dataset.nodeId) { e.preventDefault(); st.sel = atom.dataset.nodeId; markSelection(); sync(); }
  }, true);
  doc.addEventListener("keydown", function (e) {
    if (!WB.editing) return;
    var host = e.target.closest && e.target.closest("[data-text-id]");
    if (e.key === "Enter" && host) { e.preventDefault(); rememberCaret(); splitAt(host.dataset.textId, st.caret ? st.caret.start : 0); return; }
    if (e.key === "Tab") { e.preventDefault(); indent(!e.shiftKey); return; }
    if ((e.key === "Delete" || e.key === "Backspace") && !host && removeToken()) e.preventDefault();
  });
  bar.addEventListener("mousedown", function (e) { if (e.target.closest("button")) e.preventDefault(); });
  bar.addEventListener("click", function (e) {
    var b = e.target.closest("[data-edit]");
    if (!b || b.disabled || b.tagName !== "BUTTON") return;
    var k = b.dataset.edit;
    if (k === "save") save();
    else if (k === "reload") { if (!dirty() || global.confirm("放弃未保存的修改并重新加载？")) load(); }
    else if (k === "close") WB.go("read");
    else if (k === "add") addParagraph();
    else if (k === "remove") removeBlock();
    else if (k === "indent") indent(true);
    else if (k === "outdent") indent(false);
    else if (k === "entry") toggleEntry();
  });
  ui.style.addEventListener("change", function () { setStyle(ui.style.value); });
  ui.token.addEventListener("input", tokenMatches);
  ui.token.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); insertToken(picks[0]); } });
  ui.results.addEventListener("mousedown", function (e) {
    var li = e.target.closest(".token-opt");
    if (li) { e.preventDefault(); insertToken(picks[Number(li.dataset.k)]); }
  });
  WB.keys.edit = function (e) {
    var k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === "s") { e.preventDefault(); save(); return true; }
    if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "y")) {
      var from = k === "z" && !e.shiftKey ? st.undo : st.redo, to = from === st.undo ? st.redo : st.undo;
      if (!from.length) return true;
      e.preventDefault();
      to.push(snapshot()); st.doc = JSON.parse(from.pop()); st.typing = null;
      render();
      return true;
    }
    return false;
  };
  global.addEventListener("beforeunload", function (e) { if (WB.editing && dirty()) { e.preventDefault(); e.returnValue = ""; } });
})(window);
