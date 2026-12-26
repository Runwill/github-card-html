var ns = window.CardEditor = window.CardEditor || {};
var VOID_HTML_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
var BLOCKED_HTML_TAGS = new Set(['script', 'style', 'iframe', 'embed', 'base', 'meta', 'link']);
var OBJECT_RESOURCE_ATTRS = new Set(['data', 'type', 'classid', 'codebase', 'archive']);
var URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'poster', 'xlink:href']);
var PROTOTYPE_ATTRS = new Set(['__proto__', 'prototype', 'constructor']);
var SAFE_TAG_RE = /^[a-z][a-z0-9:_-]{0,79}$/i;
var SAFE_ATTR_RE = /^[a-z_:][a-z0-9:._-]{0,79}$/i;

var EDITOR_DATA_BASE = 'editor/data/';
var editorStaticDataPromise = null;

function responseJson(response) {
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}

function fetchEditorJson(fileName, fallback) {
  return fetch(EDITOR_DATA_BASE + fileName).then(responseJson).catch(function () { return fallback; });
}

function loadStaticEditorData() {
  if (!editorStaticDataPromise) {
    editorStaticDataPromise = Promise.all([
      fetchEditorJson('pinyin_table.json', {}),
      fetchEditorJson('compressed_elements.json', {})
    ]).then(function (data) {
      return { pinyinTable: data[0] || {}, compressedElements: data[1] || {} };
    });
  }
  return editorStaticDataPromise;
}

function t(key, params) {
  return window.t ? window.t(key, params) : key;
}

function fetchList(url) {
  if (!url) return Promise.resolve([]);
  return window.fetchJsonCached(url).catch(function () { return []; });
}

function partsForSource(item, sourceType) {
  if (!Array.isArray(item.part) || !item.part.length) return [];
  return sourceType === 'dynamic' ? item.part.slice(0, 1) : item.part;
}

function epithetText(item, fallback) {
  return fallback || (Array.isArray(item.epithet) ? item.epithet.map(function (ep) { return ep && ep.cn; }).filter(Boolean).join('/') : '');
}

function pinyinMeta(item, fallback) {
  var current = item || {};
  var parent = fallback || {};
  return {
    py: current.pyLabel || current.py || parent.pyLabel || parent.py || '',
    abbr: current.pyLabelAbbr || current.pyAbbr || parent.pyLabelAbbr || parent.pyAbbr || ''
  };
}

function isVariantValue(value) {
  return Array.isArray(value) && Array.isArray(value[0]);
}

function normalizeVariants(value) {
  if (!Array.isArray(value)) return [[String(value || '')]];
  return isVariantValue(value) ? value : [value];
}

function getVariant(value, index) {
  var variants = normalizeVariants(value);
  var selected = variants[Math.max(0, Math.min(index || 0, variants.length - 1))] || variants[0] || [''];
  return [String(selected[0] || ''), String(selected.length > 1 ? selected[1] || '' : '')];
}

function stripTags(html) {
  var div = document.createElement('div');
  div.innerHTML = html || '';
  return (div.textContent || '').trim();
}

function htmlTagNames(html) {
  var names = [];
  String(html || '').replace(/<\/?([a-z][a-z0-9:_-]*)/gi, function (_, name) {
    var normalized = String(name || '').toLowerCase();
    if (normalized && names.indexOf(normalized) === -1) names.push(normalized);
    return _;
  });
  return names;
}

function normalizedSearchValues(values) {
  return (values || []).map(function (value) {
    return String(value || '').trim().toLowerCase();
  }).filter(function (value, index, list) {
    return !!value && list.indexOf(value) === index;
  });
}

function mergeInheritedAttributes(openHtml, cNode) {
  if (!/>\s*$/.test(openHtml || '')) return openHtml;
  var insertion = Array.from(cNode.attributes || []).map(function (attr) {
    if (attr.name === 'name' || attr.name === 'type') return '';
    return ' ' + attr.name + '="' + escapeAttr(attr.value) + '"';
  }).join('');
  if (!insertion) return openHtml;
  return openHtml.replace(/>\s*$/, insertion + '>');
}

function expandShortcutHtml(html, defaultElements) {
  var holder = document.createElement('template');
  holder.innerHTML = html || '';

  for (var guard = 0; guard < 1200; guard++) {
    var cNode = holder.content.querySelector('c[name]');
    if (!cNode) break;
    var name = cNode.getAttribute('name') || '';
    var value = defaultElements && defaultElements[name];
    if (!value) {
      var fallback = document.createTextNode(cNode.textContent || '');
      cNode.replaceWith(fallback);
      continue;
    }
    var variantIndex = Number(cNode.getAttribute('type') || 0);
    if (!Number.isFinite(variantIndex)) variantIndex = 0;
    var pair = getVariant(value, variantIndex);
    var openHtml = mergeInheritedAttributes(pair[0], cNode);
    var wrapper = document.createElement('template');
    wrapper.innerHTML = openHtml + cNode.innerHTML + pair[1];
    cNode.replaceWith(wrapper.content.cloneNode(true));
  }

  return Array.from(holder.content.childNodes).map(function (node) {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || '';
    if (node.outerHTML != null) return node.outerHTML;
    var div = document.createElement('div');
    div.appendChild(node.cloneNode(true));
    return div.innerHTML;
  }).join('');
}

function transformToBottomElements(dataList, sourceType) {
  var result = {};
  if (!Array.isArray(dataList)) return result;
  dataList.forEach(function (item) {
    if (!item || typeof item !== 'object') return;
    var en = item.en || '';
    var cn = item.cn || '';
    if (cn) result[cn] = ['<' + en + '>', '</' + en + '>'];

    var parts = partsForSource(item, sourceType);
    if (parts.length) {
      parts.forEach(function (sub) {
        if (!sub || typeof sub !== 'object') return;
        if (sub.cn) result[sub.cn] = ['<' + (sub.en || '') + '>', '</' + (sub.en || '') + '>'];
      });
    }

    if (Array.isArray(item.epithet) && item.epithet.length) {
      var text = epithetText(item, '');
      if (text) result[text] = ['<' + en + '>', '</' + en + '>'];
    }

    if (!cn && en && !result[en]) result[en] = ['<' + en + '>', '</' + en + '>'];
  });
  return result;
}

function transformToChineseMap(dataList, sourceType) {
  var result = {};
  if (!Array.isArray(dataList)) return result;
  dataList.forEach(function (item) {
    if (!item || typeof item !== 'object') return;
    var en = String(item.en || '').toLowerCase();
    var cn = item.cn || '';
    var color = item.color || '';
    if (!en) return;

    var parts = partsForSource(item, sourceType);
    if (parts.length) {
      if (cn) {
        var itemPinyin = pinyinMeta(item);
        result[en] = {
          label: cn,
          color: color,
          py: itemPinyin.py,
          abbr: itemPinyin.abbr,
          semanticMode: 'children',
          irreplaceable: item.irreplaceable === true
        };
      }
      parts.forEach(function (sub) {
        if (!sub || typeof sub !== 'object') return;
        var partEn = String(sub.en || '').toLowerCase();
        var partCn = sub.cn || '';
        if (!partEn || !partCn) return;
        var partPinyin = pinyinMeta(sub, item);
        result[partEn] = {
          label: partCn,
          color: sub.termedPart ? String(color || '') + '60' : color,
          py: partPinyin.py,
          abbr: partPinyin.abbr,
          semanticMode: 'label',
          irreplaceable: sub.irreplaceable === true
        };
      });
    } else if (Array.isArray(item.epithet) && item.epithet.length) {
      var epithetPinyin = pinyinMeta(item);
      result[en] = {
        label: epithetText(item, cn),
        color: color,
        py: epithetPinyin.py,
        abbr: epithetPinyin.abbr,
        semanticMode: 'label',
        irreplaceable: item.irreplaceable === true
      };
    } else {
      var directPinyin = pinyinMeta(item);
      result[en] = {
        label: cn,
        color: color,
        py: directPinyin.py,
        abbr: directPinyin.abbr,
        semanticMode: 'label',
        irreplaceable: item.irreplaceable === true
      };
    }
  });
  return result;
}

function makeEntry(key, value, chineseMap, pinyinTable, source) {
  var variants = normalizeVariants(value);
  var html = variants.map(function (pair) { return String(pair[0] || '') + String(pair[1] || ''); }).join(' ');
  var plain = stripTags(html);
  var tagNames = htmlTagNames(html);
  var meta = chineseMap[tagNames[0]] || chineseMap[String(key).toLowerCase()] || {};
  var generatedPinyin = pinyinSearchParts(key + ' ' + plain, pinyinTable);
  var searchIndex = {
    names: normalizedSearchValues([key, plain]),
    english: normalizedSearchValues(tagNames),
    pinyin: normalizedSearchValues([meta.py, generatedPinyin.full, generatedPinyin.compact]),
    initials: normalizedSearchValues([meta.abbr, generatedPinyin.abbr])
  };
  return {
    key: key,
    value: value,
    source: source,
    hasVariant: variants.length > 1,
    searchIndex: searchIndex,
    searchText: [key, html, plain].concat(searchIndex.pinyin, searchIndex.initials).join(' ').toLowerCase()
  };
}

function pinyinSearchParts(text, pinyinTable) {
  var full = [];
  var compact = [];
  var abbr = [];
  String(text || '').split('').forEach(function (ch) {
    var py = pinyinTable[ch];
    if (py) {
      full.push(py);
      compact.push(py);
      abbr.push(py.charAt(0));
    } else if (/^[a-z0-9]$/i.test(ch)) {
      var lower = ch.toLowerCase();
      full.push(lower);
      compact.push(lower);
      abbr.push(lower);
    }
  });
  return { full: full.join(' '), compact: compact.join(''), abbr: abbr.join('') };
}

async function loadElementData() {
  var fixed = [];
  var dynamic = [];
  var cards = [];
  var skills = [];
  var staticData = await loadStaticEditorData();
  var compressedElements = staticData.compressedElements;
  var pinyinTable = staticData.pinyinTable;
  if (window.endpoints) {
    var data = await Promise.all([
      fetchList(window.endpoints.termFixed && window.endpoints.termFixed()),
      fetchList(window.endpoints.termDynamic && window.endpoints.termDynamic()),
      fetchList(window.endpoints.card && window.endpoints.card()),
      fetchList(window.endpoints.skill && window.endpoints.skill())
    ]);
    fixed = data[0] || [];
    dynamic = data[1] || [];
    cards = data[2] || [];
    skills = data[3] || [];
  }

  return buildElementData(fixed, dynamic, cards, skills, compressedElements, pinyinTable);
}

function matchingEntries(entries, input, limit, source) {
  if (source) entries = entries.filter(entry => entry.source === source);
  const query = String(input || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!query) return limit ? entries.slice(0, limit) : entries;
  const ascii = /^[a-z0-9\s_-]+$/.test(query) ? query.replace(/[^a-z0-9]/g, '') : '';
  const results = entries.map(entry => {
    let rank = (entry.searchText || '').includes(query) ? 29 : Infinity;
    const { names, english, pinyin, initials } = entry.searchIndex || {};
    [names, english, pinyin, initials].forEach((values, group) => {
      const needle = group < 2 ? query : ascii;
      if (!needle) return;
      for (const value of values || []) {
        const text = group < 2 ? value : value.replace(/[^a-z0-9]/g, '');
        if (text.includes(needle)) rank = Math.min(rank, group + (text === needle ? 0 : text.startsWith(needle) ? 10 : 20));
      }
    });
    return { entry, rank };
  }).filter(row => Number.isFinite(row.rank)).sort((a, b) => a.rank - b.rank).map(row => row.entry);
  return limit ? results.slice(0, limit) : results;
}

function buildElementData(fixed, dynamic, cards, skills, compressedElements, pinyinTable) {
  var bottomElements = Object.assign(
    {},
    transformToBottomElements(fixed, 'fixed'),
    transformToBottomElements(dynamic, 'dynamic'),
    transformToBottomElements(cards, 'card')
  );
  var defaultElements = Object.assign({}, bottomElements, compressedElements);
  var chineseMap = Object.assign(
    {},
    transformToChineseMap(fixed, 'fixed'),
    transformToChineseMap(dynamic, 'dynamic'),
    transformToChineseMap(cards, 'card')
  );

  var keys = Object.keys(defaultElements).sort(function (a, b) {
    return a.length === b.length ? a.localeCompare(b, 'zh-Hans-CN') : a.length - b.length;
  });
  var entries = keys.map(function (key) {
    return makeEntry(key, defaultElements[key], chineseMap, pinyinTable, Object.prototype.hasOwnProperty.call(compressedElements, key) ? 'snippet' : 'token');
  });

  var relationCorpus = [];
  if (Array.isArray(skills)) {
    skills.forEach(function (skill) {
      if (skill && skill.content) relationCorpus.push(String(skill.content));
    });
  }

  return { entries: entries, defaultElements: defaultElements, chineseMap: chineseMap, relationCorpus: relationCorpus };
}

function makeId() {
  return 'ed_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

function displayNameForTag(tag, chineseMap) {
  var meta = chineseMap && chineseMap[String(tag || '').toLowerCase()];
  return (meta && meta.label) || tag || '';
}

function nodeFromDom(domNode, chineseMap) {
  if (domNode.nodeType === Node.TEXT_NODE) {
    return { id: makeId(), element: false, text: domNode.nodeValue || '', tag: domNode.nodeValue || '', attrs: {}, children: [] };
  }
  if (domNode.nodeType !== Node.ELEMENT_NODE) return null;
  var tag = String(domNode.tagName || '').toLowerCase();
  var attrs = {};
  Array.from(domNode.attributes || []).forEach(function (attr) {
    attrs[attr.name] = attr.value;
  });
  var children = Array.from(domNode.childNodes).map(function (child) {
    return nodeFromDom(child, chineseMap);
  }).filter(Boolean);
  return {
    id: makeId(),
    element: true,
    text: displayNameForTag(tag, chineseMap),
    tag: tag,
    attrs: attrs,
    children: children,
    expanded: true
  };
}

function parseHtmlToNodes(html, defaultElements, chineseMap) {
  var expanded = expandShortcutHtml(String(html || '').replace(/\\"/g, '"'), defaultElements || {});
  var template = document.createElement('template');
  template.innerHTML = expanded;
  var nodes = Array.from(template.content.childNodes).map(function (node) {
    return nodeFromDom(node, chineseMap || {});
  }).filter(Boolean);
  return nodes;
}

function escapeAttr(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeText(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isSafeTag(tag) {
  var normalized = String(tag || '').trim().toLowerCase();
  return SAFE_TAG_RE.test(normalized) && !BLOCKED_HTML_TAGS.has(normalized);
}

function isSafeAttribute(tag, name, value) {
  var normalizedTag = String(tag || '').trim().toLowerCase();
  var normalizedName = String(name || '').trim().toLowerCase();
  if (!SAFE_ATTR_RE.test(normalizedName) || normalizedName.startsWith('on') || normalizedName === 'srcdoc' || normalizedName === 'style' || PROTOTYPE_ATTRS.has(normalizedName)) return false;
  if (normalizedTag === 'object' && OBJECT_RESOURCE_ATTRS.has(normalizedName)) return false;
  if (!URL_ATTRS.has(normalizedName) || value === true || value == null) return true;
  var compact = String(value).trim().replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  return !/^(javascript|vbscript):/.test(compact) && !/^data:(?!image\/(?:png|gif|jpeg|webp|svg\+xml);)/.test(compact);
}

function serializeNode(node) {
  if (!node) return '';
  if (!node.element) return escapeText(node.text || '');
  var tag = node.tag || 'span';
  var attrText = Object.keys(node.attrs || {}).map(function (attr) {
    var value = node.attrs[attr];
    if (value == null || value === false || !isSafeAttribute(tag, attr, value)) return '';
    return value === true || value === '' ? ' ' + attr : ' ' + attr + '="' + escapeAttr(value) + '"';
  }).join('');
  if (VOID_HTML_TAGS.has(String(tag).toLowerCase())) return '<' + tag + attrText + '>';
  var inner = (node.children || []).map(serializeNode).join('');
  return '<' + tag + attrText + '>' + inner + '</' + tag + '>';
}

function serializeNodes(nodes, escapeQuotes) {
  var html = (nodes || []).map(serializeNode).join('');
  return escapeQuotes ? html.replace(/"/g, '\\"') : html;
}

function refreshLabels(nodes, chineseMap) {
  (nodes || []).forEach(function (node) {
    if (node.element) node.text = displayNameForTag(node.tag, chineseMap || {});
    refreshLabels(node.children || [], chineseMap || {});
  });
}

function isVoidTag(tag) {
  return VOID_HTML_TAGS.has(String(tag || '').toLowerCase());
}

function editorNodeFromDocument(node, chineseMap, depth) {
  if (!node || typeof node !== 'object') return null;
  if (node.kind === 'text') {
    return { id: node.id || makeId(), element: false, text: String(node.text || ''), tag: String(node.text || ''), attrs: {}, children: [] };
  }
  if (node.kind !== 'element') return null;
  var tag = String(node.tag || 'span').toLowerCase();
  return {
    id: node.id || makeId(),
    element: true,
    text: displayNameForTag(tag, chineseMap || {}),
    tag: tag,
    attrs: Object.assign({}, node.attrs || {}),
    children: (node.children || []).map(function (child) { return editorNodeFromDocument(child, chineseMap, (depth || 0) + 1); }).filter(Boolean),
    expanded: (depth || 0) < 3
  };
}

function nodesFromDocument(documentNode, chineseMap) {
  if (!documentNode || documentNode.kind !== 'root') return { rootId: 'program-root', nodes: [] };
  return {
    rootId: documentNode.id || 'program-root',
    nodes: (documentNode.children || []).map(function (child) { return editorNodeFromDocument(child, chineseMap, 0); }).filter(Boolean)
  };
}

function documentNodeFromEditor(node) {
  if (!node) return null;
  if (!node.element) return { id: node.id || makeId(), kind: 'text', text: String(node.text || '') };
  return {
    id: node.id || makeId(),
    kind: 'element',
    tag: String(node.tag || 'span').toLowerCase(),
    attrs: Object.assign({}, node.attrs || {}),
    children: (node.children || []).map(documentNodeFromEditor).filter(Boolean)
  };
}

function documentFromNodes(nodes, rootId) {
  return {
    id: rootId || 'program-root',
    kind: 'root',
    children: (nodes || []).map(documentNodeFromEditor).filter(Boolean)
  };
}

function sourceLabel(source) {
  return source === 'snippet' ? t('editor.source.snippet') : t('editor.source.token');
}

ns.Data = {
  buildElementData: buildElementData,
  matchingEntries: matchingEntries,
  loadElementData: loadElementData,
  parseHtmlToNodes: parseHtmlToNodes,
  serializeNodes: serializeNodes,
  isVoidTag: isVoidTag,
  isSafeTag: isSafeTag,
  isSafeAttribute: isSafeAttribute,
  nodesFromDocument: nodesFromDocument,
  documentFromNodes: documentFromNodes,
  expandShortcutHtml: expandShortcutHtml,
  getVariant: getVariant,
  refreshLabels: refreshLabels,
  sourceLabel: sourceLabel,
  isVariantValue: isVariantValue,
  makeId: makeId
};
