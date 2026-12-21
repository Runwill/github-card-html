/* 程序页文档模型（v2 → v3 转换、锚点推导、校验）。
 * 函数体逐字复制自 backend-project/src/services/programPanelDocument.js 第 1–362 行（后端只读，不改）；
 * 仅在外层加 UMD 包装，导出与后端一致，另导出 documentNodeMap。用于接口仍返回 v2 时在前端补齐 v3 文档与 anchors。 */
(function (global, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else global.JadeProgramDocument = factory();
})(typeof self !== "undefined" ? self : this, function () {
const BLOCKED_TAGS = new Set([
  'script', 'style', 'iframe', 'embed', 'base', 'meta', 'link'
]);
const OBJECT_RESOURCE_ATTRS = new Set(['data', 'type', 'classid', 'codebase', 'archive']);
const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'poster', 'xlink:href']);
const VOID_HTML_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const PROTOTYPE_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const TAG_RE = /^[a-z][a-z0-9:_-]{0,79}$/i;
const ATTR_RE = /^[a-z_:][a-z0-9:._-]{0,79}$/i;
const ID_RE = /^[a-z0-9][a-z0-9_.:-]{0,127}$/i;
const MAX_NODES = 20000;
const MAX_DEPTH = 128;
const MAX_ATTRS = 64;
const MAX_TEXT_LENGTH = 100000;
const MAX_ATTR_LENGTH = 4000;
const MAX_TOTAL_TEXT = 5 * 1024 * 1024;

function clonePlain(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function httpError(message, status = 400, details) {
  const error = new Error(message);
  error.status = status;
  if (details) error.details = details;
  return error;
}

function stringId(value) {
  if (value == null) return '';
  if (typeof value === 'object' && typeof value.toString === 'function') return value.toString();
  return String(value);
}

function pathId(path) {
  return 'v2-' + (path.length ? path.join('-') : 'root');
}

function normalizeLegacyAttrs(attrs) {
  if (!attrs || typeof attrs !== 'object' || Array.isArray(attrs)) return {};
  return clonePlain(attrs);
}

function convertV2Inline(node, path) {
  if (typeof node === 'string') {
    return { id: pathId(path), kind: 'text', text: node };
  }
  if (!node || typeof node !== 'object') return null;
  if (node.type === 'text') {
    return { id: stringId(node._id || node.id) || pathId(path), kind: 'text', text: String(node.text || '') };
  }
  if (!node.tag) return null;
  return {
    id: stringId(node._id || node.id) || pathId(path),
    kind: 'element',
    tag: String(node.tag).toLowerCase(),
    attrs: normalizeLegacyAttrs(node.attrs),
    children: (node.content || node.children || []).map((child, index) => convertV2Inline(child, path.concat('c', index))).filter(Boolean)
  };
}

function convertV2Block(node, path) {
  if (typeof node === 'string') return { id: pathId(path), kind: 'text', text: node };
  if (!node || typeof node !== 'object') return null;
  if (node.type === 'text') {
    return { id: stringId(node._id || node.id) || pathId(path), kind: 'text', text: String(node.text || '') };
  }
  if (node.type === 'main') {
    return {
      id: stringId(node._id || node.id) || pathId(path),
      kind: 'root',
      children: (node.children || []).map((child, index) => convertV2Block(child, path.concat(index))).filter(Boolean)
    };
  }

  let tag = node.tag;
  let sourceChildren = node.children || [];
  if (node.type === 'term_heading') {
    const level = Math.max(1, Math.min(6, Number(node.level || 3)));
    tag = 'h' + level;
    sourceChildren = node.title || [];
  } else if (node.type === 'body') {
    tag = 'div';
    sourceChildren = node.content || [];
  }
  if (!tag) return null;

  const inline = node.type === 'term_heading' || node.type === 'body';
  return {
    id: stringId(node._id || node.id) || pathId(path),
    kind: 'element',
    tag: String(tag).toLowerCase(),
    attrs: normalizeLegacyAttrs(node.attrs || (node.type === 'body' ? { class: 'indent' } : {})),
    children: sourceChildren.map((child, index) => {
      const childPath = path.concat(inline ? 'i' : 'c', index);
      return inline ? convertV2Inline(child, childPath) : convertV2Block(child, childPath);
    }).filter(Boolean)
  };
}

function convertV2Panel(panel) {
  const source = panel && (panel.tree || panel.view?.main);
  if (!source) throw httpError('程序页缺少可迁移的 v2 树', 422);
  const converted = convertV2Block(source, ['root']);
  if (!converted) throw httpError('程序页 v2 树无法转换', 422);
  if (converted.kind === 'root') return converted;
  return { id: 'program-root', kind: 'root', children: [converted] };
}

function classNames(attrs) {
  return String(attrs && attrs.class || '').split(/\s+/).filter(Boolean);
}

function isHeading(node) {
  return !!(node && node.kind === 'element' && /^h[1-6]$/.test(node.tag));
}

function isEntryBlock(node) {
  return isHeading(node) || !!(node && node.kind === 'element' && classNames(node.attrs).includes('indent'));
}

function validateUrl(value, path, attrName) {
  const compact = String(value || '').trim().replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (/^(javascript|vbscript):/.test(compact) || /^data:(?!image\/(?:png|gif|jpeg|webp|svg\+xml);)/.test(compact)) {
    throw httpError('属性包含危险 URL', 400, { path, attr: attrName });
  }
}

function validateProgramDocument(input) {
  const ids = new Set();
  let nodeCount = 0;
  let totalText = 0;

  function visit(raw, depth, path, rootExpected) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw httpError('HTML 节点必须是对象', 400, { path });
    }
    if (depth > MAX_DEPTH) throw httpError('HTML 树嵌套过深', 400, { path, maxDepth: MAX_DEPTH });
    nodeCount += 1;
    if (nodeCount > MAX_NODES) throw httpError('HTML 树节点过多', 400, { maxNodes: MAX_NODES });

    const id = String(raw.id || '').trim();
    if (!ID_RE.test(id)) throw httpError('HTML 节点 ID 无效', 400, { path, id });
    if (ids.has(id)) throw httpError('HTML 节点 ID 重复', 400, { path, id });
    ids.add(id);

    const kind = String(raw.kind || '').toLowerCase();
    if (rootExpected && kind !== 'root') throw httpError('HTML 文档根节点类型无效', 400, { path });
    if (!rootExpected && kind === 'root') throw httpError('HTML 文档只能有一个根节点', 400, { path });

    if (kind === 'text') {
      const text = String(raw.text == null ? '' : raw.text);
      if (text.length > MAX_TEXT_LENGTH) throw httpError('文本节点过长', 400, { path, maxLength: MAX_TEXT_LENGTH });
      totalText += text.length;
      if (totalText > MAX_TOTAL_TEXT) throw httpError('HTML 文档文本总量过大', 400, { maxLength: MAX_TOTAL_TEXT });
      return { id, kind: 'text', text };
    }

    if (kind !== 'root' && kind !== 'element') throw httpError('HTML 节点类型无效', 400, { path, kind });
    const children = Array.isArray(raw.children) ? raw.children : [];
    if (kind === 'root') {
      return {
        id,
        kind: 'root',
        children: children.map((child, index) => visit(child, depth + 1, path.concat(index), false))
      };
    }

    const tag = String(raw.tag || '').trim().toLowerCase();
    if (!TAG_RE.test(tag) || BLOCKED_TAGS.has(tag)) throw httpError('HTML 标签不允许保存', 400, { path, tag });
    if (VOID_HTML_TAGS.has(tag) && children.length) throw httpError('HTML 空元素不能包含子节点', 400, { path, tag });
    const attrs = raw.attrs == null ? {} : raw.attrs;
    if (!attrs || typeof attrs !== 'object' || Array.isArray(attrs)) throw httpError('HTML 属性必须是对象', 400, { path });
    const attrEntries = Object.entries(attrs);
    if (attrEntries.length > MAX_ATTRS) throw httpError('HTML 节点属性过多', 400, { path, maxAttrs: MAX_ATTRS });
    const safeAttrs = {};
    for (const [rawName, rawValue] of attrEntries) {
      const name = String(rawName || '').trim();
      const lowerName = name.toLowerCase();
      if (!ATTR_RE.test(name) || lowerName.startsWith('on') || lowerName === 'srcdoc' || lowerName === 'style' || PROTOTYPE_KEYS.has(lowerName)) {
        throw httpError('HTML 属性不允许保存', 400, { path, attr: name });
      }
      if (tag === 'object' && OBJECT_RESOURCE_ATTRS.has(lowerName)) {
        throw httpError('术语 object 不能加载外部对象资源', 400, { path, attr: name });
      }
      if (rawValue == null || rawValue === false) continue;
      const value = rawValue === true ? true : String(rawValue);
      if (value !== true && value.length > MAX_ATTR_LENGTH) throw httpError('HTML 属性值过长', 400, { path, attr: name });
      if (URL_ATTRS.has(lowerName) && value !== true) validateUrl(value, path, name);
      safeAttrs[name] = value;
    }
    return {
      id,
      kind: 'element',
      tag,
      attrs: safeAttrs,
      children: children.map((child, index) => visit(child, depth + 1, path.concat(index), false))
    };
  }

  const document = visit(input, 0, [], true);
  return { document, stats: { nodeCount, totalText } };
}

function buildTermCatalog(fixedTerms, dynamicTerms) {
  const terms = new Map();
  const parts = new Map();
  for (const doc of [...(fixedTerms || []), ...(dynamicTerms || [])]) {
    const owner = String(doc && doc.en || '').trim();
    if (!owner) continue;
    terms.set(owner.toLowerCase(), owner);
    for (const part of Array.isArray(doc.part) ? doc.part : []) {
      const partKey = String(part && part.en || '').trim();
      if (!partKey) continue;
      const lower = partKey.toLowerCase();
      if (!parts.has(lower)) parts.set(lower, []);
      parts.get(lower).push({ owner, partKey, termedPart: part.termedPart === true });
    }
  }
  return { terms, parts };
}

function collectDirectHeadingTerms(node, catalog) {
  const out = [];
  function visit(current) {
    if (!current || current.kind !== 'element') return;
    if (classNames(current.attrs).includes('scroll')) {
      const direct = catalog.terms.get(String(current.tag || '').toLowerCase());
      if (direct && !out.includes(direct)) out.push(direct);
    }
    for (const child of current.children || []) visit(child);
  }
  visit(node);
  return out;
}

function deriveProgramAnchors(document, catalog) {
  const anchors = [];
  const infoById = new Map();

  function indexNodes(node, parent, siblings, index, path, ancestors) {
    infoById.set(node.id, { node, parent, siblings, index, path, ancestors });
    for (let childIndex = 0; childIndex < (node.children || []).length; childIndex++) {
      indexNodes(node.children[childIndex], node, node.children, childIndex, path.concat(childIndex), ancestors.concat(node));
    }
  }
  indexNodes(document, null, [document], 0, [], []);

  function entryNodeIds(anchorNode) {
    const info = infoById.get(anchorNode.id);
    const lineage = (info.ancestors || []).concat(anchorNode);
    let block = null;
    for (let index = lineage.length - 1; index >= 0; index--) {
      if (isEntryBlock(lineage[index])) {
        block = lineage[index];
        break;
      }
    }
    if (!block) return [anchorNode.id];
    if (!isHeading(block)) return [block.id];
    const blockInfo = infoById.get(block.id);
    const ids = [block.id];
    for (let index = blockInfo.index + 1; index < blockInfo.siblings.length; index++) {
      const sibling = blockInfo.siblings[index];
      if (isHeading(sibling)) break;
      ids.push(sibling.id);
    }
    return ids;
  }

  function anchorFor(node, owners, path) {
    const lowerTag = String(node.tag || '').toLowerCase();
    const direct = catalog.terms.get(lowerTag);
    let termKey = direct || '';
    let partKey = null;
    if (!termKey) {
      const allParts = catalog.parts.get(lowerTag) || [];
      const candidates = allParts.filter(part => part.termedPart);
      if (!candidates.length) {
        const reason = allParts.length ? '普通 part 不能作为术语词条锚点' : 'scroll 标记引用了未知术语';
        throw httpError(reason, 422, { path, nodeId: node.id, tag: node.tag });
      }
      const ownerSet = new Set((owners || []).map(owner => String(owner).toLowerCase()));
      const scoped = candidates.filter(candidate => ownerSet.has(candidate.owner.toLowerCase()));
      const selected = scoped.length === 1 ? scoped[0] : (!scoped.length && candidates.length === 1 ? candidates[0] : null);
      if (!selected) {
        throw httpError('termedPart 无法由父术语消歧', 422, {
          path,
          nodeId: node.id,
          tag: node.tag,
          owners,
          candidates: candidates.map(candidate => candidate.owner)
        });
      }
      termKey = selected.owner;
      partKey = selected.partKey;
    }
    return {
      id: 'anchor:' + node.id + ':' + termKey + (partKey ? ':' + partKey : ''),
      anchorNodeId: node.id,
      termKey,
      partKey,
      entryNodeIds: entryNodeIds(node),
      path: path.slice()
    };
  }

  function scanNode(node, owners, path) {
    if (!node || node.kind !== 'element') return;
    if (classNames(node.attrs).includes('scroll')) anchors.push(anchorFor(node, owners, path));
    scanChildren(node.children || [], owners, path);
  }

  function scanChildren(children, inheritedOwners, parentPath) {
    let owners = inheritedOwners || [];
    for (let index = 0; index < children.length; index++) {
      const child = children[index];
      const path = parentPath.concat(index);
      if (isHeading(child)) {
        const headingTerms = collectDirectHeadingTerms(child, catalog);
        if (headingTerms.length) owners = headingTerms;
      }
      scanNode(child, owners, path);
    }
  }

  scanChildren(document.children || [], [], []);
  return anchors;
}

function documentNodeMap(document) {
  const map = new Map();
  function visit(node) {
    if (!node) return;
    map.set(node.id, node);
    for (const child of node.children || []) visit(child);
  }
  visit(document);
  return map;
}

function collectProgramTermEntriesV3(panelDoc, key) {
  const wanted = String(key || '').trim().toLowerCase();
  if (!wanted || !panelDoc?.document) return [];
  const nodes = documentNodeMap(panelDoc.document);
  return (panelDoc.anchors || [])
    .filter(anchor => String(anchor && anchor.termKey || '').toLowerCase() === wanted)
    .map(anchor => {
      const entryNodes = (anchor.entryNodeIds || []).map(id => nodes.get(String(id))).filter(Boolean);
      return {
        kind: anchor.partKey ? 'term_part_anchor' : 'term_anchor',
        key: anchor.termKey,
        terms: [anchor.termKey],
        partKey: anchor.partKey || null,
        anchor: clonePlain(anchor),
        nodes: clonePlain(entryNodes),
        nodeIds: entryNodes.map(node => node.id),
        path: Array.isArray(anchor.path) ? anchor.path.join('.') : ''
      };
    });
}

return { buildTermCatalog, collectProgramTermEntriesV3, convertV2Panel, deriveProgramAnchors, validateProgramDocument, documentNodeMap };
});
