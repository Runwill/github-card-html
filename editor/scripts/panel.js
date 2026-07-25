var ns = window.CardEditor = window.CardEditor || {};
var STORAGE_KEY = 'cardEditorTreeStructure';
var state = {
  nodes: [],
  documentRootId: 'draft-root',
  sourceMode: 'draft',
  programRevision: 0,
  programBaseline: '',
  programDirty: false,
  programMigrationPending: false,
  programLoading: false,
  programError: '',
  programTextSelection: null,
  programTextHistoryId: '',
  selectedId: null,
  entries: [],
  defaultElements: {},
  chineseMap: {},
  variantMode: false,
  escapeQuotes: true,
  lastInsertedKey: '',
  dropTargetId: null,
  dropMode: '',
  draggingNodeId: '',
  draggingEntryKey: '',
  suppressClick: false,
  relationIndex: null,
  relationCorpus: [],
  bidirectionalMode: true,
  logs: [],
  editingNodeId: '',
  lastRecommendationLogSignature: '',
  activeView: 'editor',
  relationGraphVersion: 0,
  renderedRelationGraphVersion: -1,
  undoStack: [],
  redoStack: []
};
var els = {};
var pointerDrag = null;
var POINTER_DRAG_THRESHOLD = 6;
var HISTORY_LIMIT = 80;
var GUIDE_COLOR_COUNT = 5;
var EDGE_SCROLL_ACCELERATION = 0.25;
var EDGE_SCROLL_FRICTION = 0.82;
var EDGE_SCROLL_MAX_SPEED = 18;
var EDGE_SCROLL_ZONE_RATIO = 0.08;
var EDGE_SCROLL_MIN_ZONE = 12;
var EDGE_SCROLL_MAX_ZONE = 28;

function t(key, params) {
  return window.t ? window.t(key, params) : key;
}

function logEditor(key, params) {
  var text = t(key, params || {});
  var stamp = new Date().toLocaleTimeString('zh-CN', { hour12: false });
  state.logs.push(stamp + ' ' + text);
  if (state.logs.length > 80) state.logs = state.logs.slice(state.logs.length - 80);
  renderLog();
}

function byId(id) {
  return document.getElementById(id);
}

function createEl(tag, className, text) {
  var el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function isEditorActive() {
  var activePanel = window.TabsUI?.getActivePanelId?.() || '';
  if (isProgramSource()) return activePanel === 'panel_term' && isProgramEditorMounted();
  return activePanel === 'panel_draft';
}

function isProgramSource() {
  return state.sourceMode === 'program';
}

function isProgramEditorMounted() {
  return !!(els.programWorkspace && els.programToolbar && els.programWorkspace.classList.contains('is-editing') && !els.programToolbar.hidden);
}

function canEditProgram() {
  try {
    if (window.TokensPerm?.API?.isAdmin?.()) return true;
  } catch (_) {}
  var role = window.endpoints?.storageGet?.('role') || localStorage.getItem('role') || '';
  return role === 'admin';
}

function dispatchProgramEditorChange() {
  try { window.dispatchEvent(new Event('program-editor:changed')); } catch (_) {}
}

function isTypingTarget(target) {
  var tagName = (target && target.tagName || '').toLowerCase();
  return tagName === 'input' || tagName === 'textarea' || tagName === 'select' || !!(target && target.isContentEditable);
}

function applyLoadedElementData(loaded) {
  state.entries = loaded.entries;
  state.defaultElements = loaded.defaultElements;
  state.chineseMap = loaded.chineseMap;
  state.relationCorpus = loaded.relationCorpus || [];
  state.relationIndex = null;
  state.relationGraphVersion += 1;
  state.renderedRelationGraphVersion = -1;
}

function walk(nodes, callback, parent, list) {
  nodes = nodes || [];
  for (var i = 0; i < nodes.length; i++) {
    var node = nodes[i];
    if (callback(node, parent || null, list || nodes, i) === false) return false;
    if (walk(node.children || [], callback, node, node.children || []) === false) return false;
  }
  return true;
}

function findNodeInfo(id) {
  var found = null;
  walk(state.nodes, function (node, parent, list, index) {
    if (node.id === id) {
      found = { node: node, parent: parent, list: list, index: index };
      return false;
    }
    return true;
  });
  return found;
}

function findNodePath(id) {
  if (!id) return [];
  var path = [];
  function visit(nodes) {
    for (var i = 0; i < (nodes || []).length; i++) {
      path.push(nodes[i]);
      if (nodes[i].id === id || visit(nodes[i].children || [])) return true;
      path.pop();
    }
    return false;
  }
  return visit(state.nodes) ? path.slice() : [];
}

function getSelectedInfo() {
  return state.selectedId ? findNodeInfo(state.selectedId) : null;
}

function isDescendant(sourceId, possibleChildId) {
  var source = findNodeInfo(sourceId);
  if (!source) return false;
  var hit = false;
  walk(source.node.children || [], function (node) {
    if (node.id === possibleChildId) {
      hit = true;
      return false;
    }
    return true;
  });
  return hit;
}

function selectNode(id) {
  state.selectedId = id || null;
  state.editingNodeId = '';
  if (isProgramSource()) renderProgramToolbar();
  else {
    renderTree();
    renderInspector();
  }
  syncProgramSelectionHighlight();
}

function removeNode(id) {
  var info = findNodeInfo(id);
  if (!info) return null;
  var removed = info.list.splice(info.index, 1)[0];
  if (state.selectedId === id) state.selectedId = null;
  return removed;
}

function treeSnapshot() {
  return JSON.stringify({
    nodes: state.nodes,
    selectedId: state.selectedId || null,
    lastInsertedKey: state.lastInsertedKey || ''
  });
}

function pushTreeHistory() {
  var snapshot = treeSnapshot();
  if (state.undoStack[state.undoStack.length - 1] === snapshot) return;
  state.undoStack.push(snapshot);
  if (state.undoStack.length > HISTORY_LIMIT) state.undoStack.shift();
  state.redoStack = [];
}

function restoreTreeSnapshot(snapshot) {
  var parsed = JSON.parse(snapshot || '{}');
  state.nodes = Array.isArray(parsed.nodes) ? parsed.nodes : [];
  state.selectedId = parsed.selectedId || null;
  state.editingNodeId = '';
  state.lastInsertedKey = parsed.lastInsertedKey || '';
  ns.Data.refreshLabels(state.nodes, state.chineseMap);
  renderAll(true);
}

function undoTreeChange() {
  if (!state.undoStack.length) return;
  state.redoStack.push(treeSnapshot());
  restoreTreeSnapshot(state.undoStack.pop());
  logEditor('editor.log.undone', {});
}

function redoTreeChange() {
  if (!state.redoStack.length) return;
  state.undoStack.push(treeSnapshot());
  restoreTreeSnapshot(state.redoStack.pop());
  logEditor('editor.log.redone', {});
}

function canContainChildren(node) {
  return !!(node && node.element && !(ns.Data.isVoidTag && ns.Data.isVoidTag(node.tag)));
}

function insertNodes(nodes, targetId, mode) {
  if (!Array.isArray(nodes) || nodes.length === 0) return;
  var target = targetId ? findNodeInfo(targetId) : null;
  if (!target) {
    Array.prototype.push.apply(state.nodes, nodes);
    state.selectedId = nodes[0].id;
    return;
  }
  if (mode !== 'before' && mode !== 'after' && !canContainChildren(target.node)) {
    mode = 'after';
  }
  if (mode === 'before' || mode === 'after') {
    var at = target.index + (mode === 'after' ? 1 : 0);
    target.list.splice.apply(target.list, [at, 0].concat(nodes));
  } else {
    target.node.children = target.node.children || [];
    Array.prototype.push.apply(target.node.children, nodes);
    target.node.expanded = true;
  }
  state.selectedId = nodes[0].id;
}

function dropClassName(mode) {
  return 'is-drop-' + (mode === 'child' ? 'inside' : mode);
}

function makeTextNode(text) {
  return { id: ns.Data.makeId(), element: false, text: text || '', tag: text || '', attrs: {}, children: [] };
}

function addEntryByKey(key, targetId, mode, exactTarget) {
  var entry = state.entries.find(function (item) { return item.key === key; });
  if (!entry) return;
  pushTreeHistory();
  var variantIndex = state.variantMode && entry.hasVariant ? 1 : 0;
  var pair = ns.Data.getVariant(entry.value, variantIndex);
  var nodes = ns.Data.parseHtmlToNodes(pair[0] + pair[1], state.defaultElements, state.chineseMap);
  var insertTargetId = exactTarget ? (targetId || null) : (targetId || state.selectedId || null);
  insertNodes(nodes, insertTargetId, insertTargetId ? mode || 'child' : 'child');
  state.lastInsertedKey = key;
  logEditor('editor.log.inserted', { key: key });
  renderAll(true);
}

function insertEntryFromButton(button) {
  if (!button || !button.dataset.key) return;
  addEntryByKey(button.dataset.key, state.selectedId, 'child');
}

function addText(mode) {
  pushTreeHistory();
  insertNodes([makeTextNode('')], state.selectedId, mode || 'child');
  renderAll(true);
  startInlineEdit(state.selectedId);
}

function setAllExpanded(expanded) {
  walk(state.nodes, function (node) {
    if (node.element) node.expanded = expanded;
    return true;
  });
  renderTree();
  saveState();
}

function saveState() {
  if (isProgramSource()) {
    state.programDirty = JSON.stringify(ns.Data.documentFromNodes(state.nodes, state.documentRootId)) !== state.programBaseline;
    renderSourceStatus();
    return;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      nodes: state.nodes,
      documentRootId: state.documentRootId,
      escapeQuotes: state.escapeQuotes
    }));
  } catch (_) {}
}

function loadState() {
  state.nodes = [];
  state.documentRootId = 'draft-root';
  state.escapeQuotes = true;
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    var parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.nodes)) state.nodes = parsed.nodes;
    if (parsed && parsed.documentRootId) state.documentRootId = parsed.documentRootId;
    if (parsed && parsed.escapeQuotes === false) state.escapeQuotes = false;
  } catch (_) {}
  ns.Data.refreshLabels(state.nodes, state.chineseMap);
}

function resetTreeSession() {
  state.selectedId = null;
  state.programTextSelection = null;
  state.editingNodeId = '';
  state.lastInsertedKey = '';
  state.undoStack = [];
  state.redoStack = [];
}

function sourceStatusText() {
  if (!isProgramSource()) return t('editor.sourceMode.draftStatus');
  if (state.programLoading) return t('editor.sourceMode.loading');
  if (state.programError) return state.programError;
  if (state.programMigrationPending) return t('editor.document.migrationPending');
  return t(state.programDirty ? 'editor.document.unsaved' : 'editor.document.saved');
}

function hasUnsavedProgramChanges() {
  return isProgramSource() && (state.programDirty || state.programMigrationPending);
}

function hasDiscardableProgramChanges() {
  return hasUnsavedProgramChanges();
}

function canSaveProgram() {
  return isProgramSource() && !state.programLoading && hasUnsavedProgramChanges();
}

function renderSourceStatus() {
  var text = sourceStatusText();
  if (els.sourceStatus) {
    els.sourceStatus.textContent = text;
    els.sourceStatus.classList.toggle('is-error', !!state.programError);
  }
  if (els.programSaveStatus) {
    els.programSaveStatus.textContent = text;
    els.programSaveStatus.classList.toggle('is-error', !!state.programError);
    els.programSaveStatus.classList.toggle('is-dirty', !!state.programDirty || !!state.programMigrationPending);
  }
  if (els.saveProgramButton) els.saveProgramButton.disabled = !canSaveProgram();
  if (els.reloadProgramButton) els.reloadProgramButton.disabled = !isProgramSource() || state.programLoading;
  if (els.closeProgramButton) els.closeProgramButton.disabled = state.programLoading;
}

function renderSourceMode() {
  Array.from((els.editorShell && els.editorShell.querySelectorAll('[data-editor-source-only]')) || []).forEach(function (element) {
    element.hidden = element.dataset.editorSourceOnly !== 'draft';
  });
  if (isProgramSource()) renderProgramToolbar();
  renderSourceStatus();
}

function updateOutput() {
  if (!isProgramSource() || !els.programContent || !isProgramEditorMounted()) return;
  renderProgramDocumentEditor();
}

function cssColorValue(value) {
  var color = String(value || '').trim();
  if (!color) return '';
  if (/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(color)) return color;
  if (/^[a-zA-Z]+$/.test(color)) return color;
  if (/^(rgb|rgba|hsl|hsla)\(/i.test(color)) return color;
  return '';
}

function nodeAutoLabel(node) {
  if (!node) return '';
  return node.element ? (node.text || node.tag || '') : (node.text || '');
}

function nodeValueText(node) {
  if (!node) return '';
  return node.element ? (node.tag || '') : (node.text || '');
}

function nodeClassNames(node) {
  return String(node && node.attrs && node.attrs.class || '').split(/\s+/).filter(Boolean);
}

function nodeSemanticText(node) {
  if (!node) return '';
  if (!node.element) return String(node.text || '');
  var meta = state.chineseMap[String(node.tag || '').toLowerCase()];
  var preserveChildren = nodeClassNames(node).indexOf('irreplaceable') !== -1 || (meta && meta.irreplaceable);
  if (meta && meta.semanticMode === 'label' && !preserveChildren) return meta.label || '';
  var childText = (node.children || []).map(nodeSemanticText).join('');
  if (childText) return childText;
  return (meta && meta.label) || '';
}

function makeElementNode(tag, attrs, children) {
  var safeTag = String(tag || 'div').toLowerCase();
  return {
    id: ns.Data.makeId(),
    element: true,
    tag: safeTag,
    text: (state.chineseMap[safeTag] || {}).label || safeTag,
    attrs: Object.assign({}, attrs || {}),
    children: children || [],
    expanded: true
  };
}

function syncProgramSelectionHighlight() {
  if (!els.programContent) return;
  var selected = getSelectedInfo();
  var highlightId = selected && selected.node.element
    ? selected.node.id
    : selected && selected.parent
      ? selected.parent.id
      : null;
  Array.from(els.programContent.querySelectorAll('[data-program-node-id]')).forEach(function (element) {
    element.classList.toggle('is-program-editor-selected', !!highlightId && element.dataset.programNodeId === highlightId);
  });
}

function programEntryResults(input, source) {
  var query = (input && input.value || '').trim().toLowerCase();
  if (!query) return [];
  return matchingEntries(query, 16, source);
}

function firstTokenTextParent(nodes) {
  var current = (nodes || []).find(function (node) { return node.element && canContainChildren(node); });
  if (!current) return null;
  while ((current.children || []).length === 1 && current.children[0].element && canContainChildren(current.children[0])) {
    current = current.children[0];
  }
  return current;
}

var PROGRAM_NATIVE_TAGS = new Set([
  'a', 'article', 'aside', 'blockquote', 'br', 'div', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'hr', 'li', 'ol', 'p', 'padding', 'section', 'span', 'strong', 'sub', 'sup', 'ul'
]);
var PROGRAM_BLOCK_TAGS = new Set(['blockquote', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'p']);

function programNodeHasClass(node, className) {
  return nodeClassNames(node).indexOf(className) !== -1;
}

function setProgramNodeClass(node, className, active) {
  if (!node || !node.element) return;
  var classes = nodeClassNames(node).filter(function (name) { return name !== className; });
  if (active) classes.push(className);
  node.attrs = node.attrs || {};
  if (classes.length) node.attrs.class = classes.join(' ');
  else delete node.attrs.class;
}

function isProgramTokenNode(node) {
  if (!node || !node.element) return false;
  var tag = String(node.tag || '').toLowerCase();
  return !!state.chineseMap[tag] || !PROGRAM_NATIVE_TAGS.has(tag);
}

function programBlockInfoFor(id) {
  var path = findNodePath(id);
  for (var i = path.length - 1; i >= 0; i--) {
    if (!path[i].element || !PROGRAM_BLOCK_TAGS.has(String(path[i].tag || '').toLowerCase())) continue;
    return findNodeInfo(path[i].id);
  }
  var info = id ? findNodeInfo(id) : null;
  return info && info.node.element ? info : null;
}

function copyProgramAttributes(element, node) {
  Object.keys(node.attrs || {}).forEach(function (name) {
    var value = node.attrs[name];
    if (!ns.Data.isSafeAttribute(node.tag, name, value)) return;
    if (value === true || value === '') element.setAttribute(name, '');
    else element.setAttribute(name, String(value));
  });
}

function renderProgramTokenChild(node) {
  if (!node) return document.createTextNode('');
  if (!node.element) return document.createTextNode(node.text || '');
  var tag = ns.Data.isSafeTag(node.tag) ? String(node.tag).toLowerCase() : 'span';
  var element = document.createElement(tag);
  copyProgramAttributes(element, node);
  (node.children || []).forEach(function (child) { element.appendChild(renderProgramTokenChild(child)); });
  return element;
}

function renderProgramEditorNode(node) {
  if (!node) return document.createTextNode('');
  if (!node.element) {
    var text = createEl('span', 'program-text-node', node.text || '');
    text.dataset.programNodeId = node.id;
    text.dataset.programTextId = node.id;
    text.setAttribute('contenteditable', 'true');
    text.setAttribute('role', 'textbox');
    text.setAttribute('aria-label', t('editor.document.editText'));
    text.spellcheck = true;
    return text;
  }

  var tag = ns.Data.isSafeTag(node.tag) ? String(node.tag).toLowerCase() : 'span';
  var element = document.createElement(tag);
  copyProgramAttributes(element, node);
  element.dataset.programNodeId = node.id;
  if (isProgramTokenNode(node)) {
    element.classList.add('program-token-object');
    element.setAttribute('contenteditable', 'false');
    (node.children || []).forEach(function (child) { element.appendChild(renderProgramTokenChild(child)); });
    if (!element.textContent) element.textContent = nodeSemanticText(node) || node.tag || '';
    return element;
  }

  if (PROGRAM_BLOCK_TAGS.has(tag)) element.classList.add('program-document-block');
  (node.children || []).forEach(function (child) { element.appendChild(renderProgramEditorNode(child)); });
  return element;
}

function renderProgramDocumentEditor() {
  if (!els.programContent || !isProgramEditorMounted()) return;
  var fragment = document.createDocumentFragment();
  state.nodes.forEach(function (node) { fragment.appendChild(renderProgramEditorNode(node)); });
  els.programContent.replaceChildren(fragment);
  els.programContent.setAttribute('aria-label', t('editor.document.canvas'));
  if (els.programPanel) {
    els.programPanel.dataset.programPanelMode = 'editing';
    els.programPanel.dataset.programPanelSource = 'editor';
    delete els.programPanel.dataset.programPanelError;
  }
  syncProgramSelectionHighlight();
  renderProgramToolbar();
  window.applyProgramCollapsible?.(els.programContent);
  window.runTextReplacers?.(els.programContent, { observe: false });
}

function programBlockStyle(info) {
  var block = info || programBlockInfoFor(state.selectedId);
  if (!block) return 'paragraph';
  var tag = String(block.node.tag || '').toLowerCase();
  return /^h[1-3]$/.test(tag) ? tag : 'paragraph';
}

function renderProgramTokenMatches() {
  if (!els.programTokenResults || !els.programTokenSearch) return;
  var results = programEntryResults(els.programTokenSearch, 'token').slice(0, 12);
  els.programTokenResults.hidden = !results.length;
  els.programTokenResults.replaceChildren.apply(els.programTokenResults, results.map(function (entry) {
    return renderEntryButton(entry, 'program-document-token');
  }));
}

function renderProgramToolbar() {
  if (!els.programToolbar) return;
  var selected = getSelectedInfo();
  var block = programBlockInfoFor(state.selectedId);
  if (els.programBlockStyle) {
    els.programBlockStyle.value = programBlockStyle(block);
    els.programBlockStyle.disabled = !block;
  }
  if (els.programIndentButton) els.programIndentButton.disabled = !block || programNodeHasClass(block.node, 'indent');
  if (els.programOutdentButton) els.programOutdentButton.disabled = !block || !programNodeHasClass(block.node, 'indent');
  if (els.programDeleteButton) els.programDeleteButton.disabled = !block;
  var token = selected && isProgramTokenNode(selected.node) ? selected.node : null;
  if (els.programScrollButton) {
    els.programScrollButton.disabled = !token;
    els.programScrollButton.textContent = t(token && programNodeHasClass(token, 'scroll')
      ? 'editor.document.unsetEntry'
      : 'editor.document.setEntry');
    els.programScrollButton.classList.toggle('is-active', !!(token && programNodeHasClass(token, 'scroll')));
  }
  renderProgramTokenMatches();
  renderSourceStatus();
}

function textOffsetWithin(element, node, offset) {
  try {
    var range = document.createRange();
    range.selectNodeContents(element);
    range.setEnd(node, offset);
    return range.toString().length;
  } catch (_) {
    return 0;
  }
}

function rememberProgramDocumentSelection() {
  if (!isProgramEditorMounted()) return;
  var selection = window.getSelection?.();
  if (!selection || !selection.anchorNode || !selection.focusNode) return;
  var anchor = selection.anchorNode.nodeType === 1 ? selection.anchorNode : selection.anchorNode.parentElement;
  var focus = selection.focusNode.nodeType === 1 ? selection.focusNode : selection.focusNode.parentElement;
  var anchorText = anchor && anchor.closest && anchor.closest('[data-program-text-id]');
  var focusText = focus && focus.closest && focus.closest('[data-program-text-id]');
  if (!anchorText || anchorText !== focusText) return;
  var start = textOffsetWithin(anchorText, selection.anchorNode, selection.anchorOffset);
  var end = textOffsetWithin(anchorText, selection.focusNode, selection.focusOffset);
  state.programTextSelection = {
    id: anchorText.dataset.programTextId,
    start: Math.min(start, end),
    end: Math.max(start, end)
  };
}

function focusProgramText(id, offset) {
  if (!els.programContent) return;
  var text = Array.from(els.programContent.querySelectorAll('[data-program-text-id]')).find(function (element) {
    return element.dataset.programTextId === id;
  });
  if (!text) return;
  state.programTextHistoryId = id;
  text.focus({ preventScroll: true });
  var node = text.firstChild || text.appendChild(document.createTextNode(''));
  var at = Math.max(0, Math.min(Number(offset) || 0, node.nodeValue.length));
  var range = document.createRange();
  range.setStart(node, at);
  range.collapse(true);
  var selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  rememberProgramDocumentSelection();
  text.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function onProgramDocumentFocusIn(event) {
  var text = event.target.closest?.('[data-program-text-id]');
  if (!text) return;
  var id = text.dataset.programTextId;
  state.selectedId = id;
  rememberProgramDocumentSelection();
  syncProgramSelectionHighlight();
  renderProgramToolbar();
}

function onProgramDocumentFocusOut(event) {
  if (!event.target.closest?.('[data-program-text-id]')) return;
  state.programTextHistoryId = '';
}

function onProgramDocumentInput(event) {
  var text = event.target.closest?.('[data-program-text-id]');
  if (!text) return;
  var info = findNodeInfo(text.dataset.programTextId || '');
  if (!info || info.node.element) return;
  if (state.programTextHistoryId !== info.node.id) {
    pushTreeHistory();
    state.programTextHistoryId = info.node.id;
  }
  info.node.text = text.textContent || '';
  info.node.tag = info.node.text;
  state.selectedId = info.node.id;
  rememberProgramDocumentSelection();
  saveState();
  renderProgramToolbar();
}

function splitProgramChildrenAtText(nodes, textId, offset, pathIds) {
  var left = [];
  var right = [];
  var found = false;
  var rightTextId = '';
  (nodes || []).forEach(function (node) {
    if (found) {
      right.push(node);
      return;
    }
    if (!node.element && node.id === textId) {
      var value = node.text || '';
      var at = Math.max(0, Math.min(Number(offset) || 0, value.length));
      node.text = value.slice(0, at);
      node.tag = node.text;
      left.push(node);
      var rightText = makeTextNode(value.slice(at));
      rightTextId = rightText.id;
      right.push(rightText);
      found = true;
      return;
    }
    if (node.element && pathIds.has(node.id)) {
      var split = splitProgramChildrenAtText(node.children || [], textId, offset, pathIds);
      node.children = split.left;
      left.push(node);
      var clone = makeElementNode(node.tag, node.attrs, split.right);
      right.push(clone);
      rightTextId = split.rightTextId;
      found = split.found;
      return;
    }
    left.push(node);
  });
  return { left: left, right: right, found: found, rightTextId: rightTextId };
}

function splitProgramParagraph(textId, start, end) {
  var block = programBlockInfoFor(textId);
  var textInfo = findNodeInfo(textId);
  if (!block) return false;
  pushTreeHistory();
  if (textInfo && !textInfo.node.element && end > start) {
    var value = textInfo.node.text || '';
    textInfo.node.text = value.slice(0, start) + value.slice(end);
    textInfo.node.tag = textInfo.node.text;
  }
  var pathIds = new Set(findNodePath(textId).map(function (node) { return node.id; }));
  var split = splitProgramChildrenAtText(block.node.children || [], textId, start, pathIds);
  if (!split.found) return false;
  block.node.children = split.left.length ? split.left : [makeTextNode('')];
  var tag = /^h[1-6]$/i.test(block.node.tag || '') ? 'div' : block.node.tag;
  var attrs = /^h[1-6]$/i.test(block.node.tag || '') ? { class: 'indent' } : Object.assign({}, block.node.attrs || {});
  var next = makeElementNode(tag || 'div', attrs, split.right.length ? split.right : [makeTextNode('')]);
  block.list.splice(block.index + 1, 0, next);
  var focusId = split.rightTextId || (next.children[0] && next.children[0].id);
  state.selectedId = focusId;
  renderAll(true);
  focusProgramText(focusId, 0);
  return true;
}

function addProgramParagraph() {
  var block = programBlockInfoFor(state.selectedId);
  var text = makeTextNode('');
  var paragraph = makeElementNode('div', { class: 'indent' }, [text]);
  pushTreeHistory();
  if (block) block.list.splice(block.index + 1, 0, paragraph);
  else state.nodes.push(paragraph);
  state.selectedId = text.id;
  renderAll(true);
  focusProgramText(text.id, 0);
}

function setProgramBlockStyle(value) {
  var block = programBlockInfoFor(state.selectedId);
  if (!block) return;
  var tag = value === 'h1' || value === 'h2' || value === 'h3' ? value : 'div';
  if (String(block.node.tag || '').toLowerCase() === tag && (tag !== 'div' || programNodeHasClass(block.node, 'indent'))) return;
  pushTreeHistory();
  block.node.tag = tag;
  block.node.text = (state.chineseMap[tag] || {}).label || tag;
  setProgramNodeClass(block.node, 'indent', tag === 'div');
  renderAll(true);
}

function setProgramIndent(active) {
  var block = programBlockInfoFor(state.selectedId);
  if (!block || programNodeHasClass(block.node, 'indent') === active) return;
  pushTreeHistory();
  setProgramNodeClass(block.node, 'indent', active);
  renderAll(true);
}

function deleteProgramBlock() {
  var block = programBlockInfoFor(state.selectedId);
  if (!block) return;
  pushTreeHistory();
  var next = block.list[block.index + 1] || block.list[block.index - 1] || block.parent || null;
  block.list.splice(block.index, 1);
  state.selectedId = next && next.id || null;
  state.programTextSelection = null;
  renderAll(true);
}

function toggleProgramEntryMarker() {
  var info = getSelectedInfo();
  if (!info || !isProgramTokenNode(info.node)) return;
  pushTreeHistory();
  setProgramNodeClass(info.node, 'scroll', !programNodeHasClass(info.node, 'scroll'));
  renderAll(true);
}

function insertProgramToken(entry) {
  if (!entry || entry.source !== 'token') return false;
  var selection = state.programTextSelection;
  var textInfo = selection && findNodeInfo(selection.id);
  if (!textInfo || textInfo.node.element) return false;
  var text = textInfo.node.text || '';
  var start = Math.max(0, Math.min(selection.start, text.length));
  var end = Math.max(start, Math.min(selection.end, text.length));
  var pair = ns.Data.getVariant(entry.value, state.variantMode && entry.hasVariant ? 1 : 0);
  var tokenNodes = ns.Data.parseHtmlToNodes(pair[0] + pair[1], state.defaultElements, state.chineseMap);
  var textParent = firstTokenTextParent(tokenNodes);
  if (!textParent) return false;
  textParent.children = [makeTextNode(text.slice(start, end))];
  var replacement = [makeTextNode(text.slice(0, start))];
  Array.prototype.push.apply(replacement, tokenNodes);
  replacement.push(makeTextNode(text.slice(end)));
  if (!replacement.length) return false;
  pushTreeHistory();
  textInfo.list.splice.apply(textInfo.list, [textInfo.index, 1].concat(replacement));
  var selectedToken = tokenNodes.find(function (node) { return node.element; }) || textParent;
  state.selectedId = selectedToken.id;
  state.lastInsertedKey = entry.key;
  state.programTextSelection = null;
  if (els.programTokenSearch) els.programTokenSearch.value = '';
  renderAll(true);
  return true;
}

function onProgramDocumentKeydown(event) {
  var text = event.target.closest?.('[data-program-text-id]');
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key) {
    var key = event.key.toLowerCase();
    if (key === 'z' || key === 'y') {
      event.preventDefault();
      if ((key === 'z' && event.shiftKey) || key === 'y') redoTreeChange();
      else undoTreeChange();
      return;
    }
  }
  if (text && event.key === 'Enter') {
    event.preventDefault();
    rememberProgramDocumentSelection();
    var selection = state.programTextSelection;
    var start = selection ? selection.start : (text.textContent || '').length;
    var end = selection ? selection.end : start;
    splitProgramParagraph(text.dataset.programTextId, start, end);
    return;
  }
  if (text && event.key === 'Tab') {
    event.preventDefault();
    setProgramIndent(!event.shiftKey);
    return;
  }
  if (!text && event.key === 'Delete' && state.selectedId) {
    var info = getSelectedInfo();
    if (info && isProgramTokenNode(info.node)) {
      event.preventDefault();
      pushTreeHistory();
      var parent = info.parent;
      removeNode(info.node.id);
      if (parent && !(parent.children || []).length) {
        var empty = makeTextNode('');
        parent.children = [empty];
        state.selectedId = empty.id;
      }
      renderAll(true);
    }
  }
}

function applyTreeColumns() {
  if (!els.tree) return;
  var rows = Array.from(els.tree.querySelectorAll('.editor-node-row'));
  if (rows.length > 600) {
    els.tree.style.setProperty('--editor-node-name-w', '18em');
    return;
  }
  var treeFontSize = 0;
  var rowFontSize = 0;
  try { treeFontSize = parseFloat(window.getComputedStyle(els.tree).fontSize) || 0; } catch(_){ }
  try {
    var sampleRow = els.tree.querySelector('.editor-node-row');
    rowFontSize = sampleRow ? (parseFloat(window.getComputedStyle(sampleRow).fontSize) || 0) : 0;
  } catch(_){ }
  rowFontSize = rowFontSize || treeFontSize || 12;
  var indentStep = 0;
  try {
    var childList = els.tree.querySelector('.editor-node .editor-node-list');
    if (childList) {
      var listStyle = window.getComputedStyle(childList);
      indentStep = (parseFloat(listStyle.marginLeft) || 0) +
        (parseFloat(listStyle.paddingLeft) || 0) +
        (parseFloat(listStyle.borderLeftWidth) || 0);
    }
  } catch(_){ }
  if (!indentStep) indentStep = treeFontSize ? (treeFontSize * 1.506 + 1) : (rowFontSize * 1.506 + 1);
  var dividerGap = 0;
  try {
    var sampleSide = els.tree.querySelector('.editor-node-side');
    dividerGap = sampleSide ? (parseFloat(window.getComputedStyle(sampleSide).paddingLeft) || 0) : 0;
  } catch(_){ }
  var maxWidth = 0;
  rows.forEach(function(row){
    var depth = Number(row.style.getPropertyValue('--node-depth')) || 0;
    row.style.setProperty('--node-layout-indent', depth ? (depth * indentStep).toFixed(2) + 'px' : '0px');
    var main = row.querySelector('.editor-node-main');
    var label = main && main.querySelector('.editor-node-label');
    if (!main || !label) return;
    var labelWidth = label.scrollWidth;
    try {
      var range = document.createRange();
      range.selectNodeContents(label);
      labelWidth = range.getBoundingClientRect().width || labelWidth;
      range.detach();
    } catch(_){ }
    var mainStyle = window.getComputedStyle(main);
    var gap = parseFloat(mainStyle.columnGap || mainStyle.gap) || 0;
    var mainWidth = (parseFloat(mainStyle.paddingLeft) || 0) + (parseFloat(mainStyle.paddingRight) || 0) + labelWidth + dividerGap;
    var toggle = main.querySelector('.editor-node-toggle');
    if (toggle) mainWidth += toggle.getBoundingClientRect().width + gap;
    maxWidth = Math.max(maxWidth, depth * indentStep + mainWidth);
  });
  els.tree.style.setProperty('--editor-node-name-w', Math.max(rowFontSize * 2.35, maxWidth).toFixed(2) + 'px');
}

function scheduleTreeColumns() {
  if (window.requestAnimationFrame) window.requestAnimationFrame(applyTreeColumns);
  else setTimeout(applyTreeColumns, 0);
}

function colorForNode(node) {
  if (!node || !node.element) return '';
  var meta = state.chineseMap[String(node.tag || '').toLowerCase()];
  var accent = meta && cssColorValue(meta.color);
  var seed = 0;
  var text = String(node.tag || node.text || '');
  for (var i = 0; i < text.length; i++) seed = ((seed << 5) - seed + text.charCodeAt(i)) | 0;
  if (!accent) accent = 'hsl(' + (Math.abs(seed) % 360) + ' 54% 52%)';
  return accent;
}

function renderTree() {
  if (!els.tree) return;
  if (!state.nodes.length) {
    els.tree.replaceChildren(createEl('div', 'editor-empty', t('editor.tree.empty')));
    return;
  }
  els.tree.replaceChildren(renderNodeList(state.nodes, 0));
  scheduleTreeColumns();
}

function renderNodeList(nodes, depth) {
  var list = createEl('ul', 'editor-node-list');
  list.setAttribute('role', depth ? 'group' : 'tree');
  if (depth) {
    list.style.setProperty('--editor-node-guide-color', 'var(--editor-node-guide-' + (((depth - 1) % GUIDE_COLOR_COUNT) + 1) + ')');
  }
  nodes.forEach(function (node) {
    list.appendChild(renderNode(node, depth));
  });
  return list;
}

function renderNode(node, depth) {
  var item = createEl('li', 'editor-node');
  item.dataset.id = node.id;

  var row = createEl('div', 'editor-node-row'
    + (node.id === state.selectedId ? ' is-selected' : '')
    + (node.id === state.editingNodeId ? ' is-editing' : '')
    + (!node.element ? ' is-text' : '')
    + (node.id === state.dropTargetId && state.dropMode ? ' ' + dropClassName(state.dropMode) : ''));
  row.dataset.id = node.id;
  row.draggable = false;
  row.style.setProperty('--node-depth', String(depth));
  var color = colorForNode(node);
  if (color) row.style.setProperty('--node-accent', color);

  var hasToggle = !!(node.element && node.children && node.children.length);

  var main = createEl('span', 'editor-node-main');
  if (!hasToggle) main.style.setProperty('--node-toggle-space', '1.4em');
  if (hasToggle) {
    var toggle = createEl('button', 'editor-node-toggle', node.expanded === false ? '▸' : '▾');
    toggle.type = 'button';
    toggle.dataset.action = 'toggle';
    toggle.setAttribute('aria-label', t('editor.action.toggleNode'));
    main.append(toggle);
  }

  var side = createEl('span', 'editor-node-side');

  if (state.editingNodeId === node.id) {
    var editingLabel = createEl('span', 'editor-node-label', nodeAutoLabel(node));
    main.append(editingLabel);

    var editInput = createEl('input', 'editor-node-edit admin-input');
    editInput.type = 'text';
    editInput.value = nodeValueText(node);
    editInput.dataset.id = node.id;
    side.append(editInput);
  } else {
    var label = createEl('span', 'editor-node-label', nodeAutoLabel(node) || t('editor.node.textEmpty'));
    main.append(label);

    var tag = createEl('span', 'editor-node-tag', nodeValueText(node) || t('editor.node.textEmpty'));
    side.append(tag);
  }

  var attr = createEl('span', 'editor-node-attrs');
  var attrParts = Object.keys(node.attrs || {}).map(function (name) {
    var value = node.attrs[name];
    if (name === 'class') return '.' + String(value || '').trim().replace(/\s+/g, '.');
    return value === '' || value === true ? name : name + '=' + value;
  });
  attr.textContent = attrParts.join(' ');
  side.append(attr);
  row.append(main, side);

  item.append(row);
  if (node.element && node.children && node.children.length && node.expanded !== false) {
    item.append(renderNodeList(node.children, depth + 1));
  }
  return item;
}

function renderPalette() {
  if (!els.palette) return;
  var query = (els.search && els.search.value || '').trim().toLowerCase();
  var results = matchingEntries(query);
  els.palette.replaceChildren.apply(els.palette, results.map(function (entry) { return renderEntryButton(entry, 'palette'); }));
}

function continuousMatchRank(values, query, groupRank, asciiOnly) {
  var best = Infinity;
  (values || []).forEach(function (value) {
    var candidate = String(value || '').toLowerCase();
    if (asciiOnly) candidate = candidate.replace(/[^a-z0-9]/g, '');
    if (!candidate || !query) return;
    var matchRank = candidate === query ? 0 : candidate.indexOf(query) === 0 ? 10 : candidate.indexOf(query) !== -1 ? 20 : Infinity;
    best = Math.min(best, matchRank + groupRank);
  });
  return best;
}

function entrySearchRank(entry, query) {
  var normalized = String(query || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized) return 0;
  var index = entry.searchIndex || {};
  var rank = Math.min(
    continuousMatchRank(index.names, normalized, 0, false),
    continuousMatchRank(index.english, normalized, 1, false)
  );
  var asciiQuery = /^[a-z0-9\s_-]+$/i.test(normalized) ? normalized.replace(/[^a-z0-9]/g, '') : '';
  if (asciiQuery) {
    rank = Math.min(
      rank,
      continuousMatchRank(index.pinyin, asciiQuery, 2, true),
      continuousMatchRank(index.initials, asciiQuery, 3, true)
    );
  }
  if (rank !== Infinity) return rank;
  return String(entry.searchText || '').indexOf(normalized) !== -1 ? 29 : Infinity;
}

function matchingEntries(query, limit, source) {
  var normalized = String(query || '').trim().toLowerCase();
  var scored = state.entries.map(function (entry, index) {
    return { entry: entry, index: index, rank: entrySearchRank(entry, normalized) };
  }).filter(function (item) {
    return (!source || item.entry.source === source) && item.rank !== Infinity;
  }).sort(function (a, b) {
    return a.rank - b.rank || a.index - b.index;
  });
  var results = scored.map(function (item) { return item.entry; });
  return limit ? results.slice(0, limit) : results;
}

function renderEntryButton(entry, area) {
  var recommendation = arguments.length > 2 && arguments[2] !== undefined ? arguments[2] : null;
  var button = createEl('button', 'editor-entry'
    + (area === 'program-document-token' ? ' program-token-option' : '')
    + (entry.hasVariant ? ' has-variant' : '')
    + (entry.hasVariant && state.variantMode ? ' is-variant-active' : ''));
  button.type = 'button';
  button.dataset.key = entry.key;
  button.dataset.area = area;
  if (recommendation) button.dataset.score = String(recommendation.score || 0);
  button.draggable = false;

  var name = createEl('span', 'editor-entry__name', entry.key);

  var metaParts = [];
  // 普通词元已经由元素库上下文表达来源，不再为每一项重复显示“词元”。
  if (area === 'recommendation' && entry.source !== 'token') metaParts.push(ns.Data.sourceLabel(entry.source));
  if (entry.hasVariant) metaParts.push(t('editor.variant.short'));
  if (recommendation) {
    metaParts.push(t('editor.recommendation.scoreDetail', {
      score: recommendation.score || 0,
      nested: recommendation.nested || 0,
      adjacent: recommendation.adjacent || 0
    }));
  }
  button.append(name);
  if (metaParts.length) button.append(createEl('span', 'editor-entry__meta', metaParts.join(' · ')));
  return button;
}

function buildRelationIndex() {
  if (!ns.Recommendations) return { patterns: {}, corpus: [], cache: {} };
  state.relationIndex = ns.Recommendations.buildIndex(state.entries, state.defaultElements, state.relationCorpus);
  logEditor('editor.log.relationReady', { count: state.relationIndex.corpus.length });
  return state.relationIndex;
}

function refreshRelationGraph(force) {
  if (!ns.RelationGraph || !els.relationView) return;
  if (!force && state.renderedRelationGraphVersion === state.relationGraphVersion) {
    ns.RelationGraph.activate();
    return;
  }
  var index = state.relationIndex || buildRelationIndex();
  ns.RelationGraph.update({
    root: els.relationView,
    index: index,
    entries: state.entries
  });
  state.renderedRelationGraphVersion = state.relationGraphVersion;
}

function setEditorView(view) {
  view = view === 'relations' ? 'relations' : 'editor';
  if (!els.panel) return;
  state.activeView = view;
  if (view !== 'editor') setVariantMode(false);
  if (els.draftPage) els.draftPage.dataset.editorView = view;
  if (els.editorView) els.editorView.hidden = view !== 'editor';
  if (els.relationView) els.relationView.hidden = view !== 'relations';
  (els.viewTabs || []).forEach(function (button) {
    var active = button.dataset.editorView === view;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  if (view === 'relations') {
    window.requestAnimationFrame(function () { refreshRelationGraph(false); });
  }
  var targetView = view === 'relations' ? els.relationView : els.editorView;
  if (targetView && window.textAnimationController && window.textAnimationController.replay) {
    window.requestAnimationFrame(function () { window.textAnimationController.replay(targetView); });
  }
}

function recommendationForKey(key) {
  var index = state.relationIndex || buildRelationIndex();
  return ns.Recommendations ? ns.Recommendations.getForKey(index, state.entries, key, state.bidirectionalMode, 30) : [];
}

function renderRecommendations() {
  if (!els.recommendations || !els.recommendationList) return;
  var key = state.lastInsertedKey;
  if (!key) {
    els.recommendationList.replaceChildren();
    els.recommendations.hidden = true;
    return;
  }
  var scored = recommendationForKey(key);
  var signature = key + '|' + (state.bidirectionalMode ? 'both' : 'one') + '|' + scored.length;
  if (signature !== state.lastRecommendationLogSignature) {
    state.lastRecommendationLogSignature = signature;
    logEditor(scored.length ? 'editor.log.recommendations' : 'editor.log.noRecommendations', {
      count: scored.length,
      mode: t(state.bidirectionalMode ? 'editor.recommendation.modeBidirectional' : 'editor.recommendation.modeDirected')
    });
  }
  if (!scored.length) {
    els.recommendations.hidden = true;
    return;
  }
  els.recommendationList.replaceChildren.apply(els.recommendationList, scored.map(function (item) { return renderEntryButton(item.entry, 'recommendation', item); }));
  els.recommendations.hidden = false;
}

function renderInspector() {
  if (!els.inspector) return;
  var info = getSelectedInfo();
  var disabled = !info;
  els.inspector.classList.toggle('is-empty', disabled);
  var attrDisabled = disabled || !info.node.element;
  renderAttributeList(info, attrDisabled, els.attributeList);
  if (els.addAttributeButton) els.addAttributeButton.disabled = attrDisabled;
  Array.from(els.inspector.querySelectorAll('[data-needs-selection]')).forEach(function (button) {
    button.disabled = disabled;
  });
  if (els.convertButton) {
    els.convertButton.textContent = info && info.node.element ? t('editor.action.convertText') : t('editor.action.convertElement');
  }
  renderRecommendationMode();
  renderLog();
}

function renderAttributeList(info, disabled, targetList) {
  targetList = targetList || els.attributeList;
  if (!targetList) return;
  if (disabled) {
    targetList.replaceChildren(createEl('div', 'editor-attribute-empty', t('editor.attributes.selectElement')));
    return;
  }
  var attrs = info.node.attrs || {};
  var names = Object.keys(attrs);
  if (!names.length) {
    targetList.replaceChildren(createEl('div', 'editor-attribute-empty', t('editor.attributes.empty')));
    return;
  }
  targetList.replaceChildren.apply(targetList, names.map(function (name) {
    var row = createEl('div', 'editor-attribute-row');
    row.dataset.attrName = name;
    var nameInput = createEl('input', 'ui-field admin-input editor-attribute-name');
    nameInput.type = 'text';
    nameInput.value = name;
    nameInput.dataset.attrField = 'name';
    nameInput.setAttribute('aria-label', t('editor.attributes.name'));
    var valueInput = createEl('input', 'ui-field admin-input editor-attribute-value');
    valueInput.type = 'text';
    valueInput.value = attrs[name] === true ? '' : String(attrs[name] == null ? '' : attrs[name]);
    valueInput.dataset.attrField = 'value';
    valueInput.setAttribute('aria-label', t('editor.attributes.value'));
    var remove = createEl('button', 'btn btn--xs btn--danger editor-attribute-remove', '×');
    remove.type = 'button';
    remove.dataset.attrAction = 'remove';
    remove.setAttribute('aria-label', t('editor.attributes.remove'));
    row.append(nameInput, valueInput, remove);
    return row;
  }));
}

function renderRecommendationMode() {
  if (!els || !els.recommendationDirection) return;
  els.recommendationDirection.textContent = t(state.bidirectionalMode ? 'editor.recommendation.modeBidirectional' : 'editor.recommendation.modeDirected');
  els.recommendationDirection.classList.toggle('is-active', !!state.bidirectionalMode);
  els.recommendationDirection.setAttribute('aria-pressed', state.bidirectionalMode ? 'true' : 'false');
}

function renderEscapeToggle() {
  if (!els || !els.escapeToggle) return;
  els.escapeToggle.textContent = t('editor.action.escapeQuotes');
  els.escapeToggle.classList.toggle('is-active', !!state.escapeQuotes);
  els.escapeToggle.setAttribute('aria-pressed', state.escapeQuotes ? 'true' : 'false');
}

function renderLog() {
  if (!els || !els.logList) return;
  if (!state.logs.length) {
    els.logList.replaceChildren(createEl('div', 'editor-log__empty', t('editor.log.empty')));
    return;
  }
  els.logList.replaceChildren.apply(els.logList, state.logs.slice().reverse().map(function (line) { return createEl('div', 'editor-log__entry', line); }));
}

function setupEdgeScroll(element) {
  if (!element || element.dataset.editorEdgeScroll === '1') return;
  element.dataset.editorEdgeScroll = '1';
  element.classList.add('editor-edge-scroll');
  var frameId = null;
  var velocityX = 0;
  var velocityY = 0;
  var directionX = 0;
  var directionY = 0;
  var acceleration = EDGE_SCROLL_ACCELERATION;
  var friction = EDGE_SCROLL_FRICTION;
  var maxSpeed = EDGE_SCROLL_MAX_SPEED;

  function canScrollX() {
    return element.scrollWidth > element.clientWidth + 1;
  }

  function canScrollY() {
    return element.scrollHeight > element.clientHeight + 1;
  }

  function stepScroll() {
    if (directionX) velocityX += directionX * acceleration;
    else velocityX *= friction;
    if (directionY) velocityY += directionY * acceleration;
    else velocityY *= friction;

    velocityX = Math.max(-maxSpeed, Math.min(maxSpeed, velocityX));
    velocityY = Math.max(-maxSpeed, Math.min(maxSpeed, velocityY));
    if (Math.abs(velocityX) < 0.1) velocityX = 0;
    if (Math.abs(velocityY) < 0.1) velocityY = 0;

    if (velocityX) element.scrollLeft += velocityX;
    if (velocityY) element.scrollTop += velocityY;

    if (directionX || directionY || velocityX || velocityY) {
      frameId = requestAnimationFrame(stepScroll);
    } else {
      frameId = null;
    }
  }

  function ensureRunning() {
    if (!frameId) frameId = requestAnimationFrame(stepScroll);
  }

  element.addEventListener('mousemove', function (event) {
    var rect = element.getBoundingClientRect();
    var edge = Math.max(EDGE_SCROLL_MIN_ZONE, Math.min(EDGE_SCROLL_MAX_ZONE, Math.min(rect.width, rect.height) * EDGE_SCROLL_ZONE_RATIO));
    var pointerX = event.clientX - rect.left;
    var pointerY = event.clientY - rect.top;
    directionX = 0;
    directionY = 0;

    if (canScrollX()) {
      if (pointerX >= 0 && pointerX < edge) directionX = -1;
      else if (pointerX > rect.width - edge && pointerX <= rect.width) directionX = 1;
    }
    if (canScrollY()) {
      if (pointerY >= 0 && pointerY < edge) directionY = -1;
      else if (pointerY > rect.height - edge && pointerY <= rect.height) directionY = 1;
    }
    if (directionX || directionY) ensureRunning();
  });

  element.addEventListener('mouseleave', function () {
    directionX = 0;
    directionY = 0;
  });
}

function bindEdgeScrollAreas() {
  [els.draftInput, els.draftPreview, els.workspace, els.palette, els.recommendationList, els.tree, els.logList,
    els.programTokenResults].forEach(setupEdgeScroll);
}

function renderVariantState() {
  if (els.variantBadge) els.variantBadge.hidden = !state.variantMode;
  [els.palette, els.recommendationList].forEach(function (list) {
    if (!list) return;
    Array.from(list.querySelectorAll('.editor-entry.has-variant')).forEach(function (button) {
      button.classList.toggle('is-variant-active', state.variantMode);
    });
  });
}

function bindEntryList(list) {
  if (!list) return;
  list.addEventListener('click', function (event) {
    if (state.suppressClick) {
      state.suppressClick = false;
      return;
    }
    var button = event.target.closest('.editor-entry');
    if (button) insertEntryFromButton(button);
  });
  list.addEventListener('pointerdown', onEntryPointerDown);
}

function renderAll(persist) {
  if (isProgramSource()) {
    renderProgramToolbar();
  } else {
    renderTree();
    renderInspector();
    renderPalette();
    renderRecommendations();
  }
  renderVariantState();
  renderEscapeToggle();
  updateOutput();
  if (state.activeView === 'relations') refreshRelationGraph(false);
  if (persist) saveState();
  renderSourceMode();
}

function bindEvents() {
  if (els.search) els.search.addEventListener('input', renderPalette);
  bindEntryList(els.palette);
  bindEntryList(els.recommendationList);
  if (els.tree) {
    els.tree.addEventListener('click', onTreeClick);
    els.tree.addEventListener('dblclick', onTreeDoubleClick);
    els.tree.addEventListener('keydown', onTreeEditKeydown);
    els.tree.addEventListener('focusout', onTreeEditFocusOut);
    els.tree.addEventListener('pointerdown', onTreePointerDown);
  }
  if (els.programTokenSearch) {
    els.programTokenSearch.addEventListener('pointerdown', rememberProgramDocumentSelection);
    els.programTokenSearch.addEventListener('input', renderProgramTokenMatches);
    els.programTokenSearch.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter') return;
      var entry = programEntryResults(els.programTokenSearch, 'token')[0];
      if (!entry) return;
      event.preventDefault();
      insertProgramToken(entry);
    });
  }
  if (els.programTokenResults) {
    els.programTokenResults.addEventListener('pointerdown', rememberProgramDocumentSelection);
    els.programTokenResults.addEventListener('click', function (event) {
      var button = event.target.closest('.editor-entry');
      var entry = button && state.entries.find(function (item) { return item.key === button.dataset.key; });
      if (entry) insertProgramToken(entry);
    });
  }
  if (els.programBlockStyle) {
    els.programBlockStyle.addEventListener('change', function () { setProgramBlockStyle(els.programBlockStyle.value); });
  }
  if (els.escapeToggle) {
    renderEscapeToggle();
    els.escapeToggle.addEventListener('click', function () {
      state.escapeQuotes = !state.escapeQuotes;
      renderEscapeToggle();
      renderAll(true);
    });
  }
  bindButton('editor-add-child', function () { addText('child'); });
  bindButton('editor-add-sibling', function () { addText('after'); });
  bindButton('editor-convert-node', toggleSelectedElement);
  bindButton('editor-expand-all', function () { setAllExpanded(true); });
  bindButton('editor-collapse-all', function () { setAllExpanded(false); });
  bindButton('editor-clear-selection', function () { selectNode(null); });
  bindButton('editor-clear-tree', clearTree);
  bindButton('editor-apply-output', applyOutputToDraft);
  bindButton('editor-import-draft', importFromDraft);
  bindButton('editor-reload-palette', reloadPalette);
  bindButton('editor-save-program', saveProgramDocument);
  bindButton('editor-reload-program', function () { loadProgramDocument(true); });
  bindButton('editor-close-program', closeProgramEditor);
  bindButton('editor-add-attribute', function () { addSelectedAttribute(els.attributeList); });
  bindButton('program-outdent', function () { setProgramIndent(false); });
  bindButton('program-indent', function () { setProgramIndent(true); });
  bindButton('program-add-paragraph', addProgramParagraph);
  bindButton('program-delete-block', deleteProgramBlock);
  bindButton('program-toggle-scroll', toggleProgramEntryMarker);
  if (els.recommendationDirection) {
    els.recommendationDirection.addEventListener('click', function () {
      state.bidirectionalMode = !state.bidirectionalMode;
      state.lastRecommendationLogSignature = '';
      logEditor('editor.log.modeChanged', { mode: t(state.bidirectionalMode ? 'editor.recommendation.modeBidirectional' : 'editor.recommendation.modeDirected') });
      renderRecommendationMode();
      renderRecommendations();
    });
  }
  (els.viewTabs || []).forEach(function (button) {
    button.addEventListener('click', function () { setEditorView(button.dataset.editorView || 'editor'); });
  });
  if (els.clearLogButton) {
    els.clearLogButton.addEventListener('click', function () {
      state.logs = [];
      state.lastRecommendationLogSignature = '';
      renderLog();
    });
  }
  if (els.attributeList) {
    els.attributeList.addEventListener('focusin', onAttributeFocusIn);
    els.attributeList.addEventListener('focusout', onAttributeFocusOut);
    els.attributeList.addEventListener('input', updateSelectedAttr);
    els.attributeList.addEventListener('change', updateSelectedAttr);
    els.attributeList.addEventListener('click', removeSelectedAttribute);
  }
  if (els.programContent) {
    els.programContent.addEventListener('click', onProgramContentClick);
    els.programContent.addEventListener('focusin', onProgramDocumentFocusIn);
    els.programContent.addEventListener('focusout', onProgramDocumentFocusOut);
    els.programContent.addEventListener('input', onProgramDocumentInput);
    els.programContent.addEventListener('keydown', onProgramDocumentKeydown);
    els.programContent.addEventListener('keyup', rememberProgramDocumentSelection);
    els.programContent.addEventListener('pointerup', rememberProgramDocumentSelection);
  }
  bindEdgeScrollAreas();
  document.addEventListener('keydown', handleKeydown);
  document.addEventListener('keydown', handleProgramShortcut);
  document.addEventListener('keyup', handleKeyup);
  if (els.mainTabs) {
    els.mainTabs.addEventListener('click', handleTabNavigation, true);
    if (typeof jQuery !== 'undefined') {
      jQuery(els.mainTabs).on('change.zf.tabs.cardEditor', handleTabChanged);
    }
  }
  window.addEventListener('blur', function () { setVariantMode(false); });
  window.addEventListener('i18n:changed', function () { renderAll(false); });
  window.addEventListener('resize', scheduleTreeColumns);
  window.addEventListener('hashchange', scheduleTreeColumns);
  window.addEventListener('beforeunload', function (event) {
    if (!hasDiscardableProgramChanges()) return;
    event.preventDefault();
    event.returnValue = '';
  });
}

function bindButton(id, handler) {
  var button = byId(id);
  if (button) button.addEventListener('click', handler);
}

function onProgramContentClick(event) {
  if (!isProgramSource() || !isProgramEditorMounted()) return;
  var target = event.target && event.target.closest ? event.target.closest('[data-program-node-id]') : null;
  if (!target || !target.dataset.programNodeId) return;
  if (target.dataset.programTextId) {
    state.selectedId = target.dataset.programTextId;
    rememberProgramDocumentSelection();
    renderProgramToolbar();
    return;
  }
  selectNode(target.dataset.programNodeId);
}

function modeForDropEvent(event, row) {
  if (!row) return 'child';
  if (event.shiftKey) return 'before';
  if (event.altKey) return 'after';
  var rect = row.getBoundingClientRect();
  var offset = event.clientY - rect.top;
  if (offset < rect.height * 0.28) return 'before';
  if (offset > rect.height * 0.72) return 'after';
  return 'child';
}

function normalizeDropMode(targetId, mode) {
  if (mode === 'before' || mode === 'after') return mode;
  var info = targetId ? findNodeInfo(targetId) : null;
  return info && !canContainChildren(info.node) ? 'after' : 'child';
}

function dropTargetForRow(event, row, mode) {
  var targetId = row && row.dataset ? row.dataset.id || null : null;
  return { targetId: targetId, mode: normalizeDropMode(targetId, mode || modeForDropEvent(event, row)) };
}

function getNearestRowDropTarget(event) {
  if (!els.tree || !state.nodes.length) return null;
  var treeRect = els.tree.getBoundingClientRect();
  if (event.clientX < treeRect.left || event.clientX > treeRect.right || event.clientY < treeRect.top || event.clientY > treeRect.bottom) return null;
  var rows = Array.from(els.tree.querySelectorAll('.editor-node-row'));
  if (!rows.length) return null;
  var pointerY = event.clientY;
  for (var rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    var rowRect = rows[rowIndex].getBoundingClientRect();
    if (pointerY >= rowRect.top && pointerY <= rowRect.bottom) return dropTargetForRow(event, rows[rowIndex]);
  }
  var firstRect = rows[0].getBoundingClientRect();
  if (pointerY < firstRect.top) return dropTargetForRow(event, rows[0], 'before');
  for (var gapIndex = 0; gapIndex < rows.length - 1; gapIndex++) {
    var previousRect = rows[gapIndex].getBoundingClientRect();
    var nextRect = rows[gapIndex + 1].getBoundingClientRect();
    if (pointerY > previousRect.bottom && pointerY < nextRect.top) {
      return pointerY - previousRect.bottom <= nextRect.top - pointerY
        ? dropTargetForRow(event, rows[gapIndex], 'after')
        : dropTargetForRow(event, rows[gapIndex + 1], 'before');
    }
  }
  return dropTargetForRow(event, rows[rows.length - 1], 'after');
}

function isInvalidDrop(sourceId, targetId) {
  return !!(sourceId && targetId && (sourceId === targetId || isDescendant(sourceId, targetId)));
}

function clearDropIndicator() {
  state.dropTargetId = null;
  state.dropMode = '';
  if (!els.tree) return;
  els.tree.classList.remove('is-drop-root');
  Array.from(document.querySelectorAll('.editor-context .is-drop-before, .editor-context .is-drop-after, .editor-context .is-drop-inside')).forEach(function (row) {
    row.classList.remove('is-drop-before', 'is-drop-after', 'is-drop-inside');
  });
}

function setDropIndicator(targetId, mode) {
  if (state.dropTargetId === targetId && state.dropMode === mode) return;
  clearDropIndicator();
  state.dropTargetId = targetId || null;
  state.dropMode = mode || 'child';
  if (!els.tree) return;
  if (!targetId) {
    els.tree.classList.add('is-drop-root');
    return;
  }
  var row = els.tree.querySelector('.editor-node-row[data-id="' + targetId + '"]');
  if (row) row.classList.add(dropClassName(mode));
}

function applyDropPayload(entryKey, sourceId, target) {
  if (!target) return false;
  clearDropIndicator();
  if (entryKey) {
    addEntryByKey(entryKey, target.targetId, target.targetId ? target.mode : 'child');
    return true;
  }
  if (!sourceId || isInvalidDrop(sourceId, target.targetId)) return false;
  if (!findNodeInfo(sourceId)) return false;
  pushTreeHistory();
  var moved = removeNode(sourceId);
  if (!moved) return false;
  insertNodes([moved], target.targetId, target.targetId ? target.mode : 'child');
  renderAll(true);
  return true;
}

function onEntryPointerDown(event) {
  var button = event.target.closest('.editor-entry');
  if (!button || event.button !== 0) return;
  startPointerDrag(event, { type: 'entry', key: button.dataset.key || '', source: button });
}

function onTreePointerDown(event) {
  if (event.button !== 0 || event.target.closest('.editor-node-toggle, .editor-node-edit')) return;
  var row = event.target.closest('.editor-node-row');
  if (!row) return;
  startPointerDrag(event, { type: 'node', id: row.dataset.id || '', source: row });
}

function startPointerDrag(event, payload) {
  if (!payload || pointerDrag) return;
  pointerDrag = {
    type: payload.type,
    key: payload.key || '',
    id: payload.id || '',
    source: payload.source || null,
    startX: event.clientX,
    startY: event.clientY,
    active: false
  };
  syncPointerDragListeners('addEventListener');
}

function removePointerDragListeners() {
  syncPointerDragListeners('removeEventListener');
}

function syncPointerDragListeners(method) {
  [
    ['pointermove', onDocumentPointerMove],
    ['pointerup', onDocumentPointerUp],
    ['pointercancel', cancelPointerDrag]
  ].forEach(function (item) { document[method](item[0], item[1]); });
}

function activatePointerDrag() {
  if (!pointerDrag || pointerDrag.active) return;
  pointerDrag.active = true;
  state.draggingEntryKey = pointerDrag.type === 'entry' ? pointerDrag.key : '';
  state.draggingNodeId = pointerDrag.type === 'node' ? pointerDrag.id : '';
}

function getPointerDropTarget(event, preferIndicator, dragType) {
  var element = document.elementFromPoint(event.clientX, event.clientY);
  var row = element && element.closest && element.closest('.editor-node-row');
  if (row && els.tree && els.tree.contains(row)) {
    return dropTargetForRow(event, row);
  }
  if (element && els.treeDropRoot && els.treeDropRoot.contains(element)) {
    var nearest = getNearestRowDropTarget(event);
    if (nearest) return nearest;
    if (preferIndicator && state.dropMode) return { targetId: state.dropTargetId || null, mode: state.dropMode || 'child' };
    return { targetId: null, mode: 'child' };
  }
  if (preferIndicator && state.dropMode) return { targetId: state.dropTargetId || null, mode: state.dropMode || 'child' };
  return null;
}

function onDocumentPointerMove(event) {
  if (!pointerDrag) return;
  if (!pointerDrag.active) {
    var dx = event.clientX - pointerDrag.startX;
    var dy = event.clientY - pointerDrag.startY;
    if (Math.sqrt(dx * dx + dy * dy) < POINTER_DRAG_THRESHOLD) return;
    activatePointerDrag();
  }
  event.preventDefault();
  var target = getPointerDropTarget(event, false, pointerDrag.type);
  if (!target || isInvalidDrop(state.draggingNodeId, target.targetId)) {
    clearDropIndicator();
    return;
  }
  setDropIndicator(target.targetId, target.mode);
}

function onDocumentPointerUp(event) {
  if (!pointerDrag) return;
  var drag = pointerDrag;
  pointerDrag = null;
  removePointerDragListeners();
  if (!drag.active) return;
  event.preventDefault();
  var target = getPointerDropTarget(event, true, drag.type);
  var dropped = applyDropPayload(
    drag.type === 'entry' ? drag.key : '',
    drag.type === 'node' ? drag.id : '',
    target
  );
  state.draggingEntryKey = '';
  state.draggingNodeId = '';
  state.suppressClick = dropped;
  if (dropped) setTimeout(function () { state.suppressClick = false; }, 0);
  clearDropIndicator();
}

function cancelPointerDrag() {
  pointerDrag = null;
  removePointerDragListeners();
  state.draggingEntryKey = '';
  state.draggingNodeId = '';
  clearDropIndicator();
}

function onTreeClick(event) {
  if (state.suppressClick) {
    state.suppressClick = false;
    return;
  }
  if (event.target.closest('.editor-node-edit')) return;
  var toggle = event.target.closest('[data-action="toggle"]');
  var row = event.target.closest('.editor-node-row');
  if (!row) return;
  var info = findNodeInfo(row.dataset.id);
  if (!info) return;
  if (toggle && info.node.children && info.node.children.length) {
    info.node.expanded = info.node.expanded === false;
    renderAll(true);
    return;
  }
  if (info.node.id === state.selectedId && event.target.closest('.editor-node-tag')) {
    startInlineEdit(info.node.id);
    return;
  }
  selectNode(info.node.id);
}

function onTreeDoubleClick(event) {
  var row = event.target.closest('.editor-node-row');
  if (!row || event.target.closest('.editor-node-toggle')) return;
  startInlineEdit(row.dataset.id || '');
}

function startInlineEdit(id) {
  if (!id || !findNodeInfo(id)) return;
  state.selectedId = id;
  state.editingNodeId = id;
  renderTree();
  renderInspector();
  window.requestAnimationFrame(function () {
    if (!els.tree) return;
    var input = els.tree.querySelector('.editor-node-edit[data-id="' + id + '"]');
    if (input) {
      input.focus();
      input.select();
    }
  });
}

function commitInlineEdit(id, value) {
  var info = findNodeInfo(id);
  if (!info) return;
  var nextValue = info.node.element ? (value.trim() || 'span') : value;
  if (nodeValueText(info.node) === nextValue) {
    state.editingNodeId = '';
    if (isProgramSource()) renderProgramToolbar();
    else {
      renderTree();
      renderInspector();
    }
    return;
  }
  if (info.node.element && ns.Data.isSafeTag && !ns.Data.isSafeTag(nextValue)) {
    notify(t('editor.node.unsafeTag'), 'error');
    state.editingNodeId = '';
    if (isProgramSource()) renderProgramToolbar();
    else {
      renderTree();
      renderInspector();
    }
    return;
  }
  if (info.node.element && ns.Data.isSafeAttribute && Object.keys(info.node.attrs || {}).some(function (name) {
    return !ns.Data.isSafeAttribute(nextValue, name, info.node.attrs[name]);
  })) {
    notify(t('editor.node.unsafeTagAttributes'), 'error');
    state.editingNodeId = '';
    if (isProgramSource()) renderProgramToolbar();
    else {
      renderTree();
      renderInspector();
    }
    return;
  }
  if (info.node.element && ns.Data.isVoidTag && ns.Data.isVoidTag(nextValue) && (info.node.children || []).length) {
    notify(t('editor.node.voidChildren'), 'error');
    state.editingNodeId = '';
    if (isProgramSource()) renderProgramToolbar();
    else {
      renderTree();
      renderInspector();
    }
    return;
  }
  pushTreeHistory();
  if (info.node.element) {
    info.node.tag = nextValue;
    info.node.text = (state.chineseMap[String(info.node.tag).toLowerCase()] || {}).label || info.node.tag;
  } else {
    info.node.text = nextValue;
    info.node.tag = nextValue;
  }
  state.editingNodeId = '';
  renderAll(true);
}

function cancelInlineEdit() {
  state.editingNodeId = '';
  renderTree();
  renderInspector();
}

function onTreeEditKeydown(event) {
  var input = event.target.closest('.editor-node-edit');
  if (!input) return;
  if (event.key === 'Enter') {
    event.preventDefault();
    commitInlineEdit(input.dataset.id || '', input.value || '');
  } else if (event.key === 'Escape') {
    event.preventDefault();
    cancelInlineEdit();
  }
}

function onTreeEditFocusOut(event) {
  var input = event.target.closest('.editor-node-edit');
  if (!input || state.editingNodeId !== input.dataset.id) return;
  commitInlineEdit(input.dataset.id || '', input.value || '');
}

function updateSelectedAttr(event) {
  var info = getSelectedInfo();
  if (!info || !info.node.element) return;
  info.node.attrs = info.node.attrs || {};
  var input = event && event.target && event.target.closest('[data-attr-field]');
  var row = input && input.closest('.editor-attribute-row');
  if (!input || !row) return;
  var oldName = row.dataset.attrName || '';
  if (input.dataset.attrField === 'name') {
    var nextName = input.value.trim();
    if (!ns.Data.isSafeAttribute(info.node.tag, nextName, info.node.attrs[oldName]) || (nextName !== oldName && Object.prototype.hasOwnProperty.call(info.node.attrs, nextName))) {
      notify(t('editor.attributes.invalidName'), 'error');
      input.value = oldName;
      return;
    }
    if (nextName !== oldName) {
      var valueInput = row.querySelector('[data-attr-field="value"]');
      delete info.node.attrs[oldName];
      info.node.attrs[nextName] = valueInput ? valueInput.value : '';
      row.dataset.attrName = nextName;
    }
  } else if (oldName) {
    if (!ns.Data.isSafeAttribute(info.node.tag, oldName, input.value)) {
      notify(t('editor.attributes.unsafeValue'), 'error');
      input.value = info.node.attrs[oldName] === true ? '' : String(info.node.attrs[oldName] == null ? '' : info.node.attrs[oldName]);
      return;
    }
    info.node.attrs[oldName] = input.value;
  }
  updateOutput();
  saveState();
}

function onAttributeFocusIn(event) {
  var row = event.target.closest('.editor-attribute-row');
  if (!row || row.dataset.historyStarted === '1') return;
  pushTreeHistory();
  row.dataset.historyStarted = '1';
}

function onAttributeFocusOut(event) {
  var row = event.target.closest('.editor-attribute-row');
  if (!row || (event.relatedTarget && row.contains(event.relatedTarget))) return;
  delete row.dataset.historyStarted;
  renderTree();
}

function addSelectedAttribute(targetList) {
  var info = getSelectedInfo();
  if (!info || !info.node.element) return;
  info.node.attrs = info.node.attrs || {};
  pushTreeHistory();
  var index = 1;
  var name = 'data-attribute';
  while (Object.prototype.hasOwnProperty.call(info.node.attrs, name)) name = 'data-attribute-' + (++index);
  info.node.attrs[name] = '';
  renderAll(true);
  window.requestAnimationFrame(function () {
    var list = targetList && targetList.querySelector ? targetList : els.attributeList;
    var input = list && list.querySelector('.editor-attribute-row[data-attr-name="' + name + '"] [data-attr-field="name"]');
    if (input) { input.focus(); input.select(); }
  });
}

function removeSelectedAttribute(event) {
  var button = event.target.closest('[data-attr-action="remove"]');
  var row = button && button.closest('.editor-attribute-row');
  var info = getSelectedInfo();
  if (!row || !info || !info.node.element) return;
  pushTreeHistory();
  delete info.node.attrs[row.dataset.attrName || ''];
  renderAll(true);
}

function deleteSelected() {
  if (!state.selectedId) return;
  pushTreeHistory();
  removeNode(state.selectedId);
  logEditor('editor.log.deleted', {});
  renderAll(true);
}

function toggleSelectedElement() {
  var info = getSelectedInfo();
  if (!info) return;
  pushTreeHistory();
  var node = info.node;
  node.element = !node.element;
  if (node.element) {
    node.tag = (node.text || node.tag || 'span').trim() || 'span';
    node.text = (state.chineseMap[String(node.tag).toLowerCase()] || {}).label || node.tag;
    node.children = node.children || [];
    node.attrs = node.attrs || {};
  } else {
    node.text = node.tag || node.text || '';
  }
  renderAll(true);
}

function clearTree() {
  if (state.nodes.length && !window.confirm(t('editor.confirm.clear'))) return;
  if (state.nodes.length) pushTreeHistory();
  state.nodes = [];
  state.selectedId = null;
  state.editingNodeId = '';
  state.lastInsertedKey = '';
  logEditor('editor.log.clearedTree', {});
  renderAll(true);
}

function applyOutputToDraft() {
  if (isProgramSource()) return;
  var text = ns.Data.serializeNodes(state.nodes, state.escapeQuotes);
  if (window.draftPanel && typeof window.draftPanel.setContent === 'function') {
    window.draftPanel.setContent(text);
  } else {
    var input = byId('htmlInput');
    if (!input) return;
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  logEditor('editor.log.applied', {});
  if (window.showToast) window.showToast(t('editor.toast.appliedToDraft'));
}

function importFromDraft() {
  if (isProgramSource()) return;
  var input = byId('htmlInput');
  var raw = input ? input.value : '';
  if (!raw.trim()) return;
  pushTreeHistory();
  state.nodes = ns.Data.parseHtmlToNodes(raw, state.defaultElements, state.chineseMap);
  state.selectedId = state.nodes[0] ? state.nodes[0].id : null;
  state.editingNodeId = '';
  state.lastInsertedKey = '';
  logEditor('editor.log.imported', { count: state.nodes.length });
  renderAll(true);
  if (window.showToast) window.showToast(t('editor.toast.imported'));
}

async function reloadPalette() {
  var loaded = await ns.Data.loadElementData();
  applyLoadedElementData(loaded);
  ns.Data.refreshLabels(state.nodes, state.chineseMap);
  logEditor('editor.log.paletteReloaded', { count: state.entries.length });
  renderAll(true);
}

function notify(message, type) {
  if (window.showToast) window.showToast(message, type);
}

function applyProgramResponse(data) {
  if (!data || !data.document) throw new Error(t('editor.program.invalidData'));
  var parsed = ns.Data.nodesFromDocument(data.document, state.chineseMap);
  state.nodes = parsed.nodes;
  state.documentRootId = parsed.rootId;
  state.programRevision = Number(data.revision || 0);
  state.programBaseline = JSON.stringify(data.document);
  state.programDirty = false;
  state.programMigrationPending = !!data.migratedFrom;
  state.programError = '';
  state.escapeQuotes = false;
  resetTreeSession();
}

async function loadProgramDocument(force) {
  if (state.programLoading) return false;
  if (hasDiscardableProgramChanges() && force && !window.confirm(t('editor.confirm.discardProgram'))) return false;
  if (!window.endpoints || typeof window.endpoints.requestJson !== 'function') {
    notify(t('editor.program.apiMissing'), 'error');
    return false;
  }
  var previousMode = state.sourceMode;
  if (!isProgramSource()) saveState();
  state.sourceMode = 'program';
  state.programLoading = true;
  state.programError = '';
  renderSourceMode();
  try {
    var suffix = force ? '&_=' + Date.now() : '';
    var data = await window.endpoints.requestJson('/program-panel/editor?id=panel_term' + suffix, { auth: 'always' });
    applyProgramResponse(data);
    renderAll(false);
    return true;
  } catch (error) {
    state.programError = error && error.message ? error.message : t('editor.program.loadFailed');
    notify(state.programError, 'error');
    if (previousMode === 'draft') {
      state.sourceMode = 'draft';
      loadState();
      resetTreeSession();
      renderAll(false);
    }
    renderSourceStatus();
    return false;
  } finally {
    state.programLoading = false;
    renderSourceStatus();
  }
}

function loadDraftSource(skipConfirm) {
  if (!isProgramSource()) return true;
  if (!skipConfirm && hasDiscardableProgramChanges() && !window.confirm(t('editor.confirm.discardProgram'))) return false;
  state.sourceMode = 'draft';
  state.programError = '';
  state.programMigrationPending = false;
  loadState();
  resetTreeSession();
  renderAll(false);
  return true;
}

async function saveProgramDocument() {
  if (!canSaveProgram()) return false;
  state.programLoading = true;
  state.programError = '';
  renderSourceStatus();
  try {
    var data = await window.endpoints.requestJson('/program-panel/editor', {
      method: 'PUT',
      auth: 'always',
      body: {
        panelId: 'panel_term',
        revision: state.programRevision,
        document: ns.Data.documentFromNodes(state.nodes, state.documentRootId)
      }
    });
    applyProgramResponse(data);
    renderAll(false);
    if (!isProgramEditorMounted()) {
      try { await window.summonProgramPanel?.(); } catch (_) {}
    }
    return true;
  } catch (error) {
    state.programError = error && error.message ? error.message : t('editor.program.saveFailed');
    if (error && error.status === 409) state.programError = t('editor.program.conflict');
    notify(state.programError, 'error');
    renderSourceStatus();
    return false;
  } finally {
    state.programLoading = false;
    renderSourceStatus();
  }
}

async function openProgramEditor() {
  if (isProgramEditorMounted()) return closeProgramEditor();
  if (!canEditProgram()) return false;
  var loaded = await loadProgramDocument(false);
  if (!loaded || !mountProgramEditor()) return false;
  renderAll(false);
  return true;
}

function mountProgramEditor() {
  if (isProgramEditorMounted()) return true;
  if (!els.programWorkspace || !els.programToolbar) return false;
  els.programToolbar.hidden = false;
  els.programWorkspace.classList.add('is-editing');
  dispatchProgramEditorChange();
  return true;
}

function restoreEditorHome() {
  if (els.programToolbar) els.programToolbar.hidden = true;
  if (els.programWorkspace) els.programWorkspace.classList.remove('is-editing');
}

function closeProgramEditor() {
  if (!isProgramEditorMounted()) return true;
  if (state.programLoading) return false;
  if (hasDiscardableProgramChanges() && !window.confirm(t('editor.confirm.discardProgram'))) return false;
  state.programLoading = true;
  renderSourceStatus();
  Promise.resolve(window.summonProgramPanel?.()).catch(function () { return false; }).then(function () {
    state.programLoading = false;
    loadDraftSource(true);
    restoreEditorHome();
    dispatchProgramEditorChange();
  });
  return true;
}

function handleTabNavigation(event) {
  if (!isProgramEditorMounted()) return;
  var link = event.target && event.target.closest ? event.target.closest('#main-tabs a[href^="#panel_"]') : null;
  if (!link || link.getAttribute('href') === '#panel_term') return;
  if (closeProgramEditor()) return;
  event.preventDefault();
  event.stopPropagation();
  if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
}

function handleTabChanged() {
  if (!isProgramEditorMounted() || window.TabsUI?.isPanelActive?.('panel_term')) return;
  if (closeProgramEditor()) return;
  window.TabsUI?.selectPanel?.('panel_term');
}

function setVariantMode(active) {
  active = !!active;
  if (state.variantMode === active) return;
  state.variantMode = active;
  renderVariantState();
}

function handleVariantKey(event, active) {
  if (!isEditorActive() || state.activeView !== 'editor') return false;
  var keySettings = window.KeySettings;
  if (!(keySettings && typeof keySettings.checkBinding === 'function' ? keySettings.checkBinding(event, 'editor_variant_mode') : event.key === 'Control')) return false;
  setVariantMode(active);
  event.preventDefault();
  return true;
}

function handleProgramShortcut(event) {
  if (!(event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && event.key === 'F8')) return;
  var activePanel = window.TabsUI?.getActivePanelId?.() || '';
  if (activePanel !== 'panel_term' || !canEditProgram()) return;
  event.preventDefault();
  openProgramEditor();
}

function handleKeydown(event) {
  if (!isEditorActive()) return;
  if (state.activeView !== 'editor') return;
  if (handleVariantKey(event, true)) return;
  if (isTypingTarget(event.target)) return;
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key) {
    var shortcutKey = event.key.toLowerCase();
    if (shortcutKey === 'z' || (!event.shiftKey && shortcutKey === 'y')) {
      event.preventDefault();
      if (event.shiftKey && shortcutKey === 'z') redoTreeChange();
      else if (shortcutKey === 'z') undoTreeChange();
      else redoTreeChange();
      return;
    }
  }
  var keySettings = window.KeySettings;
  var matches = keySettings && typeof keySettings.checkBinding === 'function'
    ? function (action) { return keySettings.checkBinding(event, action); }
    : function () { return false; };
  var key = event.key || '';
  var lowerKey = key.toLowerCase();
  var shortcuts = [
    ['editor_focus_search', !keySettings && lowerKey === 'f', function () { if (els.search) els.search.focus(); }],
    ['editor_clear_selection', !keySettings && lowerKey === 'q', function () { selectNode(null); }],
    ['editor_delete_selected', !keySettings && key === 'Delete', deleteSelected],
    ['editor_add_child', !keySettings && lowerKey === 'z', function () { addText('child'); }],
    ['editor_add_sibling', !keySettings && lowerKey === 'x', function () { addText('after'); }],
    ['editor_edit_selected', !keySettings && key === '/', function () { startInlineEdit(state.selectedId); }]
  ];
  for (var i = 0; i < shortcuts.length; i++) {
    if (!matches(shortcuts[i][0]) && !shortcuts[i][1]) continue;
    event.preventDefault();
    shortcuts[i][2]();
    return;
  }
}

function handleKeyup(event) {
  handleVariantKey(event, false);
}

function collectElements() {
  els = {
    panel: byId('panel_draft'),
    draftPage: document.querySelector('#panel_draft .draft-page'),
    editorShell: document.querySelector('#panel_draft .editor-shell'),
    editorAnchor: byId('editor-shell-anchor'),
    programPanel: byId('panel_term'),
    programWorkspace: byId('program-workspace'),
    programToolbar: byId('program-editor-toolbar'),
    programContent: document.querySelector('#panel_term [data-program-content]'),
    mainTabs: byId('main-tabs'),
    title: byId('editor-title'),
    sourceStatus: byId('editor-source-status'),
    programSaveStatus: byId('program-save-status'),
    saveProgramButton: byId('editor-save-program'),
    reloadProgramButton: byId('editor-reload-program'),
    closeProgramButton: byId('editor-close-program'),
    advancedActions: Array.from(document.querySelectorAll('#panel_draft [data-editor-advanced-action]')),
    viewTabs: Array.from(document.querySelectorAll('#panel_draft .draft-module-tab[data-editor-view]')),
    editorView: byId('draft-editor-view'),
    relationView: byId('draft-relations-view'),
    search: byId('editor-search'),
    palette: byId('editor-palette-list'),
    recommendations: byId('editor-recommendations'),
    recommendationDirection: byId('editor-recommend-direction'),
    recommendationList: byId('editor-recommendation-list'),
    tree: byId('editor-tree'),
    treeDropRoot: byId('editor-tree-pane'),
    workspace: document.querySelector('#panel_draft .editor-workspace'),
    programBlockStyle: byId('program-block-style'),
    programOutdentButton: byId('program-outdent'),
    programIndentButton: byId('program-indent'),
    programDeleteButton: byId('program-delete-block'),
    programTokenSearch: byId('program-token-search'),
    programTokenResults: byId('program-token-results'),
    programScrollButton: byId('program-toggle-scroll'),
    inspector: byId('editor-inspector'),
    attributeList: byId('editor-attribute-list'),
    addAttributeButton: byId('editor-add-attribute'),
    convertButton: byId('editor-convert-node'),
    variantBadge: byId('editor-variant-badge'),
    logList: byId('editor-log-list'),
    clearLogButton: byId('editor-clear-log'),
    draftInput: byId('htmlInput'),
    draftPreview: document.querySelector('#panel_draft .draftBlock'),
    escapeToggle: byId('editor-escape-toggle')
  };
}

async function init() {
  collectElements();
  if (!els.panel || !ns.Data) return;
  if (els.paletteStatus) els.paletteStatus.textContent = t('editor.palette.loading');
  var loaded = await ns.Data.loadElementData();
  applyLoadedElementData(loaded);
  loadState();
  bindEvents();
  setEditorView(state.activeView);
  logEditor('editor.log.paletteReady', { count: state.entries.length, corpus: state.relationCorpus.length });
  renderAll(false);
}

function boot() {
  var ready = window.partialsReady && typeof window.partialsReady.then === 'function'
    ? window.partialsReady.catch(function () {})
    : Promise.resolve();
  ready.then(init);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}

ns.Panel = {
  init: init,
  renderAll: renderAll,
  reloadPalette: reloadPalette,
  openProgram: openProgramEditor,
  closeProgram: closeProgramEditor,
  saveProgram: saveProgramDocument,
  isProgramOpen: isProgramEditorMounted,
  hasUnsavedProgramChanges: hasDiscardableProgramChanges
};
