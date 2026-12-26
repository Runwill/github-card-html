/*
 * frontend-next / resolve.js
 * 程序页解析器：把 v3 文档 AST + 词元目录解析成"已替换"的节点树。
 * 不含任何表现层代码，浏览器与 Node（等价性测试、离线导出）共用。
 *
 * 语义逐条移植自旧站流水线（行为为准，不是实现为准）：
 *   summon/program_panel.js  renderTag（含 VOID 标签吞子节点）
 *   replace/decompress.js    3 轮展开，jQuery 静态集合 + 祖先重解析导致的"陈旧引用"
 *   replace/replace_common.js scanAndObserve：getElementsByTagName('*') 活集合前序扫描
 *   replace/{character_name,skill_name,card_name,term}.js
 *   replace/utils.js runTextReplacers：character → skill → card → term-dynamic → term-fixed，2 轮
 *   replace/term.js pronounCheck；button/replace.js 与 button/hide.js 的切换
 * 非字符串 replace 视为缺省；兼容旧稿里的 class_name 属性。
 */
const ArchiveResolve = (function () {
  "use strict";

  const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
  /* HTML 解析器的 "special" 类别（节选）：结束标签匹配走到这些元素就停止，无法跨越关闭 */
  const SPECIAL_TAGS = new Set(["address", "applet", "area", "article", "aside", "base", "blockquote", "body", "br", "button", "caption", "center", "col", "dd", "details", "dir", "div", "dl", "dt", "embed", "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "html", "iframe", "img", "input", "li", "link", "main", "marquee", "menu", "meta", "nav", "object", "ol", "p", "param", "pre", "section", "select", "source", "table", "tbody", "td", "template", "textarea", "tfoot", "th", "thead", "title", "tr", "track", "ul", "wbr", "xmp"]);
  const SAFE_TAG = /^[a-z][a-z0-9:_-]{0,79}$/i;
  const PRONOUN_NAMES = ["甲", "乙", "丙"];
  const DATASET_FLAGS = {
    "data-compression-processed": "compression",
    "data-term-processed": "term",
    "data-card-processed": "card",
    "data-character-processed": "character",
    "data-skill-processed": "skill"
  };

  /* ---------- 节点模型：{type:'el'|'text', tag, attrs, children, parent, flags, srcId, token} ---------- */
  function el(tag, attrs, children) {
    // HTML fragments and imported ASTs meet here. Keep the stored draft attributes intact.
    if (attrs?.class_name) {
      attrs = { ...attrs, class: [attrs.class, attrs.class_name].filter(Boolean).join(" ") };
      delete attrs.class_name;
    }
    const node = { type: "el", tag: tag, attrs: attrs || {}, children: [], parent: null, flags: {}, srcId: null, token: null };
    setChildren(node, children || []);
    return node;
  }
  function text(value) {
    return { type: "text", text: String(value), parent: null };
  }
  function setChildren(node, children) {
    for (const old of node.children || []) if (old.parent === node) old.parent = null;
    node.children = children;
    for (const child of children) child.parent = node;
  }
  function classList(node) {
    return String(node.attrs.class == null ? "" : node.attrs.class).split(/\s+/).filter(Boolean);
  }
  function hasClass(node, name) {
    return classList(node).includes(name);
  }
  function attached(node, root) {
    let cur = node;
    while (cur && cur !== root) cur = cur.parent;
    return cur === root;
  }
  function textContent(node) {
    if (node.type === "text") return node.text;
    let out = "";
    for (const child of node.children) out += textContent(child);
    return out;
  }

  /* ---------- 片段解析：覆盖目录串与压缩串用到的 HTML 子集 ---------- */
  const NAMED_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " " };
  function decodeEntities(value) {
    return value.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, function (all, body) {
      if (body[0] === "#") {
        const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : all;
      }
      const named = NAMED_ENTITIES[body.toLowerCase()];
      return named == null ? all : named;
    });
  }
  const TOKEN_RE = /<!--[\s\S]*?-->|<\/([a-zA-Z][^\s\/>]*)[^>]*>|<([a-zA-Z][^\s\/>]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</g;
  const ATTR_RE = /([^\s=\/"'>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  function parseAttrs(source) {
    const attrs = {};
    ATTR_RE.lastIndex = 0;
    let match;
    while ((match = ATTR_RE.exec(source))) {
      const name = match[1].toLowerCase();
      if (name in attrs) continue; /* HTML 解析器保留第一次出现的同名属性 */
      const raw = match[2] != null ? match[2] : match[3] != null ? match[3] : match[4] != null ? match[4] : "";
      attrs[name] = decodeEntities(raw);
    }
    return attrs;
  }
  /* 把 html 串按 HTML 树构建规则（自定义标签部分）写进 stack 顶端 */
  function feed(html, stack, offset) {
    TOKEN_RE.lastIndex = 0;
    let match;
    while ((match = TOKEN_RE.exec(html))) {
      const top = stack[stack.length - 1];
      const token = match[0];
      if (token.startsWith("<!--")) continue;
      if (match[1]) {
        const name = match[1].toLowerCase();
        for (let i = stack.length - 1; i >= 1; i--) {
          if (stack[i].tag === name) {
            if (offset) {
              for (let j = i; j < stack.length; j++) {
                stack[j].range[1] = offset(j === i ? TOKEN_RE.lastIndex : match.index);
              }
            }
            stack.length = i;
            break;
          }
          if (SPECIAL_TAGS.has(stack[i].tag)) break; /* 无法跨越 special 元素：忽略此结束标签 */
        }
        continue;
      }
      if (match[2]) {
        const name = match[2].toLowerCase();
        const node = el(name, parseAttrs(match[3] || ""));
        if (offset) node.range = [offset(match.index), offset(VOID_TAGS.has(name) ? TOKEN_RE.lastIndex : html.length)];
        node.parent = top;
        top.children.push(node);
        /* 非 void 元素上的自闭合 "/>" 在 HTML 中被忽略，元素保持打开 */
        if (!VOID_TAGS.has(name)) stack.push(node);
        continue;
      }
      const t = text(decodeEntities(token));
      t.parent = top;
      top.children.push(t);
    }
  }
  function parseFragment(html, offset) {
    const container = el("#fragment");
    feed(String(html), [container], offset);
    return container.children.slice();
  }
  /* decompress：pre + 原内容 + suf 重新解析；原内容是平衡的序列化结果，直接以节点形式插回槽位 */
  function parseWithSlot(pre, suf, slotChildren) {
    const container = el("#fragment");
    const stack = [container];
    feed(String(pre), stack);
    const host = stack[stack.length - 1];
    for (const child of slotChildren) { child.parent = host; host.children.push(child); }
    feed(String(suf), stack);
    return container.children.slice();
  }
  /*
   * jQuery 3.7 .html(value) 的行为：
   *   undefined → 取值（无副作用）；null → 清空；string → 解析；number/boolean → 字面量文本
   */
  function setHTML(node, value) {
    if (value === undefined) return false;
    if (value === null) { setChildren(node, []); return true; }
    if (typeof value === "string") { setChildren(node, parseFragment(value)); return true; }
    setChildren(node, [text(String(value))]);
    return true;
  }

  /* ---------- AST 导入：等价于旧 renderTag 输出再被浏览器解析 ---------- */
  function importAst(ast) {
    if (!ast) return [];
    if (typeof ast === "string") return [text(ast)];
    if (ast.kind === "text") {
      /* the source id rides along so the in-place editor can map an edited run back to its AST node */
      const t = text(ast.text || "");
      if (ast.id != null) t.srcId = String(ast.id);
      return [t];
    }
    if (ast.kind === "root") return (ast.children || []).flatMap(importAst);
    if (ast.kind !== "element") return [];
    const tag = SAFE_TAG.test(String(ast.tag || "")) ? String(ast.tag).toLowerCase() : "span";
    const attrs = {};
    for (const [key, value] of Object.entries(ast.attrs || {})) {
      if (value == null || value === false) continue;
      attrs[key.toLowerCase()] = value === true ? "" : String(value);
    }
    const node = el(tag, attrs, VOID_TAGS.has(tag) ? [] : (ast.children || []).flatMap(importAst));
    node.srcId = ast.id == null ? null : String(ast.id);
    for (const [attr, flag] of Object.entries(DATASET_FLAGS)) if (attrs[attr]) node.flags[flag] = attrs[attr];
    return [node];
  }

  /* ---------- 遍历 ---------- */
  function descendants(root) {
    const out = [];
    (function walk(node) {
      for (const child of node.children) if (child.type === "el") { out.push(child); walk(child); }
    })(root);
    return out;
  }
  /* getElementsByTagName('*') 活集合：访问时才读取子节点，处理器替换的后代会在同一轮被扫到 */
  function liveScan(root, visit) {
    (function walk(node) {
      for (let i = 0; i < node.children.length; i++) {
        const child = node.children[i];
        if (child.type !== "el") continue;
        visit(child);
        walk(child);
      }
    })(root);
  }
  function hasAncestorIn(node, set, stop) {
    for (let cur = node.parent; cur && cur !== stop; cur = cur.parent) if (set.has(cur)) return true;
    return false;
  }

  /* ---------- decompress：最多 3 轮；同一词条循环里，已展开节点的后代是陈旧引用（本轮跳过，下轮再处理） ---------- */
  function decompress(root, entries, stats) {
    for (let pass = 0; pass < 3; pass++) {
      let changed = false;
      for (const entry of entries) {
        const name = String(entry && entry.name || "").toLowerCase();
        if (!name) continue;
        const matches = descendants(root).filter(node => node.tag === name);
        const expanded = new Set();
        for (const node of matches) {
          if (node.flags.compression === "true") continue;
          changed = true;
          if (hasAncestorIn(node, expanded, root)) continue;
          setChildren(node, parseWithSlot(entry.pre || "", entry.suf || "", node.children.slice()));
          node.flags.compression = "true";
          expanded.add(node);
          stats.expanded++;
        }
      }
      stats.decompressPasses = pass + 1;
      if (!changed) break;
    }
  }

  /* ---------- 目录 ---------- */
  const CSS_IDENT = /^-?[A-Za-z_][A-Za-z0-9_-]*$/;
  function buildCatalog(input) {
    const cat = { characters: new Map(), skillNames: new Set(), skills: new Map(), cards: new Map(), dynamic: new Map(), fixed: new Map(), invalidParts: [] };
    for (const c of input.characters || []) if (c) cat.characters.set(c.id, c);
    for (const s of input.skills || []) {
      if (!s || !s.role) continue;
      cat.skillNames.add(s.name);
      if (s.name && !cat.skills.has(s.name)) cat.skills.set(s.name, s);
    }
    for (const card of input.cards || []) if (card && card.en) cat.cards.set(String(card.en).toUpperCase(), card);
    for (const [key, list] of [["dynamic", input.termDynamic], ["fixed", input.termFixed]]) {
      for (const t of list || []) {
        if (!t || !t.en) continue;
        cat[key].set(String(t.en).toUpperCase(), t);
        for (const part of Array.isArray(t.part) ? t.part : []) {
          if (typeof part.en === "string" && !CSS_IDENT.test(part.en)) cat.invalidParts.push(t.en + "." + part.en);
        }
      }
    }
    cat.collectionOf = { dynamic: "term-dynamic", fixed: "term-fixed" };
    return cat;
  }

  /* ---------- 五个替换器 ---------- */
  const SPLIT_CLASS = /[\t\n\f\r ]+/;
  function classTokens(node) {
    return String(node.attrs.class == null ? "" : node.attrs.class).split(SPLIT_CLASS).filter(Boolean);
  }
  function replaceCharacters(root, cat, stats) {
    /* querySelectorAll('[class*="characterID"]')：静态集合；被前一节点替换掉的后代已脱离文档，处理无可见效果 */
    const matches = descendants(root).filter(node => String(node.attrs.class == null ? "" : node.attrs.class).includes("characterID"));
    for (const node of matches) {
      if (node.flags.character || !attached(node, root)) continue;
      let id = null;
      for (const cls of classTokens(node)) if (cls.startsWith("characterID")) { id = parseInt(cls.slice(11), 10); break; }
      if (id !== null) {
        const info = cat.characters.get(id);
        if (info && info.name) setHTML(node, info.name);
        if (info) node.token = { kind: "character", collection: "character", id: info._id, en: "characterID" + id, label: info.name, color: "#9ca8ee" };
        stats.character++;
      }
      node.flags.character = "true";
    }
  }
  function replaceSkills(root, cat, stats) {
    liveScan(root, node => {
      if (node.flags.skill) return;
      const hits = classTokens(node).filter(cls => cat.skillNames.has(cls));
      if (!hits.length) return;
      for (const name of hits) {
        setHTML(node, name);
        const info = cat.skills.get(name);
        node.token = { kind: "skill", collection: "skill", id: info && info._id, en: name, label: name, color: "#df90ff" };
      }
      stats.skill++;
      node.flags.skill = "true";
    });
  }
  function replaceCards(root, cat, stats) {
    liveScan(root, node => {
      if (node.flags.card) return;
      const info = cat.cards.get(node.tag.toUpperCase());
      if (!info) return;
      setHTML(node, info.cn);
      const color = info.type == "基本" ? "#c2f3c2" : (info.type == "锦囊" ? "#f3e6c2" : "");
      node.token = { kind: "card", collection: "card", id: info._id, en: info.en, label: info.cn, color: color };
      stats.card++;
      node.flags.card = "true";
    });
  }
  /* 非字符串 replace 视为缺省（唯一的有意偏差，见文件头） */
  function partText(part) {
    return typeof part.replace === "string" ? part.replace : part.cn;
  }
  function replaceTerms(root, cat, which, stats) {
    const map = cat[which];
    const collection = cat.collectionOf[which];
    liveScan(root, node => {
      if (node.flags.term) return;
      const t = map.get(node.tag.toUpperCase());
      if (!t) return;
      const base = { kind: "term", collection: collection, id: t._id, en: t.en, color: t.color || "", highlight: !!t.highlight };
      if (!t.part) {
        if (!hasClass(node, "irreplaceable") && !t.irreplaceable) {
          if (!t.epithet) {
            if (t.cn) setHTML(node, typeof t.replace === "string" && t.replace ? t.replace : t.cn);
            else { setHTML(node, t.en); stats.enFallback.add(t.en); base.enFallback = true; }
          } else if (Array.isArray(t.epithet) && t.epithet.length) {
            const index = node.attrs.epithet;
            if (!index) setHTML(node, t.epithet[0].cn);
            else setHTML(node, (t.epithet[index] && t.epithet[index].cn) || t.epithet[0].cn);
          } else {
            stats.warnings.push("epithet 为空：" + t.en); /* 旧站在此抛 TypeError 并中断本轮扫描 */
          }
        }
        node.token = Object.assign(base, { label: textContent(node) || t.cn || t.en });
      } else {
        for (const part of t.part) {
          if (typeof part.en !== "string" || !CSS_IDENT.test(part.en)) continue; /* 旧站 jQuery 抛 SyntaxError */
          const tag = part.en.toLowerCase();
          for (const sub of descendants(node).filter(n => n.tag === tag)) {
            if (sub.parent === node) sub.isPart = true;
            if (!attached(sub, node) || hasClass(sub, "irreplaceable")) continue;
            setHTML(sub, partText(part));
          }
        }
        node.token = Object.assign(base, { label: t.cn || t.en, divided: true });
        for (const part of t.part) {
          if (!part.termedPart || typeof part.en !== "string" || !CSS_IDENT.test(part.en)) continue;
          const tag = part.en.toLowerCase();
          for (const sub of descendants(node).filter(n => n.tag === tag)) {
            sub.token = { kind: "part", collection: collection, id: t._id, en: part.en, owner: t.en, label: part.cn || part.en, color: part.color || t.color || "" };
          }
        }
      }
      stats[which]++;
      node.flags.term = "true";
    });
  }

  /* ---------- 状态切换（button/replace.js、button/hide.js、pronounCheck） ---------- */
  const TOGGLES = {
    equaling: { tag: "equalingHead", owner: "equaling" },
    roundUp: { tag: "roundUp", owner: "roundUp" },
    include: { tag: "include", owner: "include" }
  };
  const DEFAULT_STATUS = { pronoun: 1, tickQuantifier: 1, equaling: 0, roundUp: 0, include: 0 };
  function partCount(cat, owner) {
    const t = cat.dynamic.get(owner.toUpperCase());
    return t && Array.isArray(t.part) ? t.part.length : 0;
  }
  function nextToggle(cat, key, current) {
    const n = partCount(cat, TOGGLES[key].owner);
    const cur = Number(current || 0);
    return !n || n <= 1 ? cur ^ 1 : (cur + 1) % n;
  }
  /* replaceTag：新建元素只拷贝 innerHTML，属性（含 class/irreplaceable 与处理标记）全部丢失 */
  function applyRenames(root, status) {
    for (const key of Object.keys(TOGGLES)) {
      const next = Number(status[key] || 0);
      if (!next) continue;
      const from = (TOGGLES[key].tag + "0").toLowerCase();
      const to = (TOGGLES[key].tag + next).toLowerCase();
      for (const node of descendants(root).filter(n => n.tag === from)) {
        node.tag = to;
        node.attrs = {};
        node.flags = {};
        node.srcId = null;
        node.renamedFrom = from;
      }
    }
  }
  function applyPronouns(root, on) {
    for (const i of [1, 2, 3]) {
      for (const node of descendants(root).filter(n => n.tag === "pronoun" + i)) {
        const existing = descendants(node).filter(n => n.tag === "pronounname");
        if (on) {
          if (!existing.length) {
            const name = el("pronounname", {}, [text(PRONOUN_NAMES[i - 1])]);
            name.parent = node;
            node.children.push(name);
          }
        } else {
          for (const child of existing) setChildren(child.parent, child.parent.children.filter(c => c !== child));
        }
      }
    }
  }

  /* ---------- 入口 ---------- */
  function createResolver(input) {
    const cat = buildCatalog(input || {});
    const compression = Array.isArray(input && input.compression) ? input.compression : [];
    function resolve(documentAst, statusInput) {
      const status = Object.assign({}, DEFAULT_STATUS, statusInput || {});
      const stats = { expanded: 0, decompressPasses: 0, character: 0, skill: 0, card: 0, dynamic: 0, fixed: 0, enFallback: new Set(), warnings: [] };
      const root = el("#root", {}, importAst(documentAst));
      decompress(root, compression, stats);
      applyRenames(root, status);
      for (let pass = 0; pass < 2; pass++) {
        replaceCharacters(root, cat, stats);
        replaceSkills(root, cat, stats);
        replaceCards(root, cat, stats);
        replaceTerms(root, cat, "dynamic", stats);
        replaceTerms(root, cat, "fixed", stats);
      }
      applyPronouns(root, Number(status.pronoun) === 1);
      const hideTick = Number(status.tickQuantifier) !== 1;
      for (const node of descendants(root)) if (node.tag === "tickquantifier") node.hidden = hideTick;
      stats.enFallback = Array.from(stats.enFallback);
      if (cat.invalidParts.length) stats.warnings.push("part.en 不是合法选择器：" + cat.invalidParts.join(", "));
      return { root: root, status: status, stats: stats };
    }
    return {
      resolve: resolve,
      catalog: cat,
      nextToggle: function (key, current) { return nextToggle(cat, key, current); }
    };
  }

  function headingLevel(node) {
    const match = node && node.type === "el" ? /^h([1-6])$/.exec(node.tag) : null;
    return match ? Number(match[1]) : 0;
  }
  function outline(root) {
    const out = [];
    (function walk(node) {
      for (const child of node.children) {
        if (child.type !== "el") continue;
        const level = headingLevel(child);
        if (level) out.push({ level: level, srcId: child.srcId, text: textContent(child).replace(/\s+/g, " ").trim(), node: child });
        walk(child);
      }
    })(root);
    return out;
  }
  function escapeText(value) {
    return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  function escapeAttr(value) {
    return String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  }
  /* 调试用序列化（不是渲染器） */
  function toHTML(node) {
    if (node.type === "text") return escapeText(node.text);
    const inner = node.children.map(toHTML).join("");
    if (node.tag[0] === "#") return inner;
    const attrs = Object.entries(node.attrs).map(([k, v]) => v === "" ? " " + k : " " + k + "=\"" + escapeAttr(v) + "\"").join("");
    return "<" + node.tag + attrs + ">" + inner + "</" + node.tag + ">";
  }

  return {
    createResolver: createResolver,
    importAst: importAst,
    parseFragment: parseFragment,
    descendants: descendants,
    textContent: textContent,
    headingLevel: headingLevel,
    outline: outline,
    classTokens: classTokens,
    toHTML: toHTML,
    VOID_TAGS: VOID_TAGS,
    DEFAULT_STATUS: DEFAULT_STATUS,
    TOGGLES: TOGGLES
  };
})();

export default ArchiveResolve;
