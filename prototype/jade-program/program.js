(function () {
  "use strict";

  var shell = document.getElementById("program-shell");
  var params = new URLSearchParams(window.location.search);
  var previewMode = params.has("preview") || params.has("review");
  var sessionToken = localStorage.getItem("token") || "";
  var previewStorageKey = "jade-program-preview-document-v3";
  var renderer = null;
  var toastTimer = 0;
  var scrollFrame = 0;
  var locateTimer = 0;

  if (!sessionToken && !previewMode) {
    window.location.replace("../jade-login/#login");
    return;
  }

  var ui = {
    sourceLabel: document.getElementById("source-label"),
    revisionLabel: document.getElementById("revision-label"),
    accountLabel: document.getElementById("account-label"),
    openSearch: document.getElementById("open-search"),
    openEditor: document.getElementById("open-editor"),
    signOut: document.getElementById("sign-out"),
    overview: document.getElementById("index-overview"),
    outline: document.getElementById("document-outline"),
    searchPanel: document.getElementById("index-search"),
    searchInput: document.getElementById("document-search"),
    searchSummary: document.getElementById("search-summary"),
    searchResults: document.getElementById("search-results"),
    currentSection: document.getElementById("current-section"),
    readingProgress: document.getElementById("reading-progress"),
    readingPercent: document.getElementById("reading-percent"),
    documentScroll: document.getElementById("document-scroll"),
    documentContent: document.getElementById("document-content"),
    termNote: document.getElementById("term-note"),
    termCategory: document.getElementById("term-category"),
    termTitle: document.getElementById("term-title"),
    termKey: document.getElementById("term-key"),
    termDescription: document.getElementById("term-description"),
    closeTerm: document.getElementById("close-term"),
    locateTerm: document.getElementById("locate-term"),
    revisionBar: document.getElementById("revision-bar"),
    revisionStatus: document.getElementById("revision-status"),
    addParagraph: document.getElementById("add-paragraph"),
    cancelEditor: document.getElementById("cancel-editor"),
    saveEditor: document.getElementById("save-editor"),
    toast: document.getElementById("program-toast")
  };

  var state = {
    source: "preview",
    revision: 0,
    document: null,
    terms: {},
    headings: [],
    searchEntries: [],
    activeHeadingId: "",
    selectedTermKey: "",
    editingAnchorId: "",
    editing: false,
    editorSnapshot: null,
    dirty: false,
    canEdit: false
  };

  var fallbackLabels = {
    preparing: "准备阶段进行时",
    dealing: "判定阶段进行时",
    getting: "摸牌阶段进行时",
    acting: "出牌阶段进行时",
    throwing: "弃牌阶段进行时",
    concluding: "结束阶段进行时",
    ingamebool: "局内状态",
    objectinarea: "区域内对象",
    pronoun1: "甲",
    pronoun2: "乙",
    pronoun3: "丙"
  };

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function attrsOf(node) {
    return node && node.attrs && typeof node.attrs === "object" ? node.attrs : {};
  }

  function normalizeDocument(value) {
    var candidate = value;
    if (typeof candidate === "string") {
      try {
        candidate = JSON.parse(candidate);
      } catch (error) {
        return null;
      }
    }
    if (!candidate || candidate.kind !== "root" || !Array.isArray(candidate.children)) return null;
    return candidate;
  }

  function termFor(key) {
    return state.terms[String(key || "").toLowerCase()] || null;
  }

  function labelForTerm(key, attrs) {
    var normalized = String(key || "").toLowerCase();
    var term = termFor(normalized);
    if (term) {
      var epithetIndex = Number(attrs && attrs.epithet);
      if (Number.isInteger(epithetIndex) && term.aliases[epithetIndex]) return term.aliases[epithetIndex];
      return term.label || term.key;
    }
    return fallbackLabels[normalized] || key;
  }

  function isTermNode(node) {
    if (!node || node.kind !== "element") return false;
    var attrs = attrsOf(node);
    var tag = String(node.tag || "");
    return Boolean(attrs["data-term"] || termFor(tag) || String(attrs.class || "").split(/\s+/).indexOf("scroll") >= 0);
  }

  function termKeyFor(node) {
    var attrs = attrsOf(node);
    return String(attrs["data-term"] || node.tag || "");
  }

  function nodeText(node) {
    if (!node) return "";
    if (node.kind === "text") return String(node.text || "");
    var copy = (node.children || []).map(nodeText).join("");
    if (!copy && isTermNode(node)) return labelForTerm(termKeyFor(node), attrsOf(node));
    return copy;
  }

  function hasBlockDescendant(node) {
    return (node.children || []).some(function inspect(child) {
      if (!child || child.kind !== "element") return false;
      var tag = String(child.tag || "").toLowerCase();
      if (/^h[1-6]$/.test(tag) || ["p", "div", "blockquote", "li", "padding"].indexOf(tag) >= 0) return true;
      return (child.children || []).some(inspect);
    });
  }

  function readableLabel(value, fallback) {
    var clean = String(value || "").replace(/\s+/g, " ").trim();
    return clean || fallback || "未命名规则";
  }

  function hasEditPermission() {
    if (previewMode) return true;
    var role = String(localStorage.getItem("role") || "").toLowerCase();
    if (["admin", "administrator", "root"].indexOf(role) >= 0) return true;
    try {
      var permissions = JSON.parse(localStorage.getItem("permissions") || "[]");
      return Array.isArray(permissions) && permissions.some(function (permission) {
        return ["program:write", "program.edit", "admin"].indexOf(String(permission)) >= 0;
      });
    } catch (error) {
      return false;
    }
  }

  function previewPayload() {
    var base = clone(window.JadeProgramPreview);
    try {
      var saved = JSON.parse(localStorage.getItem(previewStorageKey) || "null");
      var savedDocument = saved && normalizeDocument(saved.document);
      if (savedDocument) {
        base.document = savedDocument;
        base.revision = Number(saved.revision || base.revision || 0);
      }
    } catch (error) {}
    return base;
  }

  function displayLabel(row) {
    if (row.cn) return row.cn;
    if (Array.isArray(row.epithet) && row.epithet.length && row.epithet[0].cn) return row.epithet[0].cn;
    return fallbackLabels[String(row.en || "").toLowerCase()] || row.en || "";
  }

  function registerTerm(terms, row, collection, parentLabel) {
    if (!row || !row.en) return;
    var label = displayLabel(row);
    var aliases = (Array.isArray(row.epithet) ? row.epithet : []).map(function (item) {
      return item && item.cn || "";
    }).filter(Boolean);
    terms[String(row.en).toLowerCase()] = {
      key: row.en,
      label: label,
      aliases: aliases,
      category: parentLabel ? parentLabel + " · 组成词元" : collection === "dynamic" ? "动态规则词元" : "固定规则词元",
      description: parentLabel
        ? "“" + label + "”是“" + parentLabel + "”中的组成部分，含义随所在规则一起成立。"
        : "“" + label + "”是程序正文中的规则词元；它的适用条件与结果由所在上下文共同确定。"
    };
    (Array.isArray(row.part) ? row.part : []).forEach(function (part) {
      registerTerm(terms, part, collection, label);
    });
  }

  async function readTerms() {
    var sources = [
      { endpoint: window.endpoints.termFixed(), collection: "fixed" },
      { endpoint: window.endpoints.termDynamic(), collection: "dynamic" }
    ];
    var settled = await Promise.allSettled(sources.map(function (source) {
      return window.endpoints.requestJson(source.endpoint, { timeoutMs: 6500 });
    }));
    var terms = {};
    settled.forEach(function (result, index) {
      if (result.status !== "fulfilled" || !Array.isArray(result.value)) return;
      result.value.forEach(function (row) {
        registerTerm(terms, row, sources[index].collection, "");
      });
    });
    return terms;
  }

  async function readProgram() {
    if (previewMode || !sessionToken) return { payload: previewPayload(), source: "preview" };
    try {
      var results = await Promise.all([
        window.endpoints.requestJson(window.endpoints.programPanel(), {
          auth: true,
          timeoutMs: 6500,
          defaultMessage: "暂时无法读取程序"
        }),
        readTerms()
      ]);
      results[0].terms = results[1];
      return { payload: results[0], source: "live" };
    } catch (error) {
      showToast("权威规则库暂不可用，已切换为本地演示文本");
      return { payload: previewPayload(), source: "preview" };
    }
  }

  function adoptPayload(payload, source) {
    var programDocument = normalizeDocument(payload && payload.document);
    if (!programDocument) throw new Error("程序文档格式不可读取");
    state.source = source;
    if (payload.terms) state.terms = clone(payload.terms);
    else if (!Object.keys(state.terms).length && source === "preview") state.terms = clone(window.JadeProgramPreview.terms || {});
    state.revision = Number(payload.revision || 0);
    state.document = clone(programDocument);
    state.canEdit = hasEditPermission();
    updateProvenance();
  }

  function updateProvenance() {
    ui.sourceLabel.textContent = state.source === "live" ? "权威规则库" : "本地演示文本";
    ui.revisionLabel.textContent = "r" + state.revision;
    ui.openEditor.hidden = !state.canEdit;
    var username = localStorage.getItem("username") || "";
    ui.accountLabel.textContent = username ? username + " · 退出" : "退出";
  }

  function createTextNode(node) {
    if (!state.editing) return document.createTextNode(String(node.text || ""));
    var editable = document.createElement("span");
    editable.className = "editable-text";
    editable.contentEditable = "true";
    editable.spellcheck = false;
    editable.textContent = String(node.text || "");
    editable.addEventListener("beforeinput", function (event) {
      if (event.inputType === "insertParagraph" || event.inputType === "insertLineBreak") event.preventDefault();
    });
    editable.addEventListener("input", function () {
      node.text = editable.textContent || "";
      markDirty();
    });
    return editable;
  }

  function createInline(node) {
    if (!node) return document.createTextNode("");
    if (node.kind === "text") return createTextNode(node);

    var sourceTag = String(node.tag || "span").toLowerCase();
    if (sourceTag === "br") return document.createElement("br");
    var safeTag = ["span", "strong", "em", "b", "i", "small", "sup", "sub", "a"].indexOf(sourceTag) >= 0 ? sourceTag : "span";
    var element = document.createElement(safeTag);
    var termKey = isTermNode(node) ? termKeyFor(node) : "";

    if (termKey) {
      element.className = "program-term";
      element.dataset.termKey = termKey;
      element.tabIndex = state.editing ? -1 : 0;
      element.setAttribute("role", "button");
      if (state.editing) element.contentEditable = "false";
    } else if (safeTag === "a") {
      var href = String(attrsOf(node).href || "");
      if (/^(https?:|\/|\.\/|\.\.\/)/i.test(href)) element.href = href;
    }

    (node.children || []).forEach(function (child) {
      element.appendChild(createInline(child));
    });
    if (termKey && !element.textContent) element.textContent = labelForTerm(termKey, attrsOf(node));
    return element;
  }

  function createHeading(node, level) {
    var heading = document.createElement("h" + level);
    heading.className = "doc-heading doc-heading--" + level;
    heading.dataset.nodeId = node.id || "";
    heading.dataset.level = String(level);
    heading.id = "rule-" + (node.id || Math.random().toString(36).slice(2));
    var label = document.createElement("span");
    label.className = "doc-heading__label";
    (node.children || []).forEach(function (child) {
      label.appendChild(createInline(child));
    });
    if (!label.textContent.trim()) label.textContent = readableLabel(nodeText(node), "未命名规则");
    heading.appendChild(label);
    state.searchEntries.push({
      nodeId: node.id || "",
      kind: "heading",
      level: level,
      text: readableLabel(nodeText(node), label.textContent)
    });
    return heading;
  }

  function createBlock(node, sourceTag) {
    var tag = sourceTag === "blockquote" ? "blockquote" : sourceTag === "li" ? "li" : "p";
    var block = document.createElement(tag);
    block.className = "doc-block" + (String(attrsOf(node).class || "").split(/\s+/).indexOf("lead") >= 0 ? " doc-block--lead" : "");
    block.dataset.nodeId = node.id || "";
    (node.children || []).forEach(function (child) {
      block.appendChild(createInline(child));
    });
    var text = readableLabel(nodeText(node), "");
    if (text) state.searchEntries.push({ nodeId: node.id || "", kind: "body", level: 0, text: text });
    return block;
  }

  function collapseKey(node) {
    return "jade-program-collapse-" + (node.id || "group");
  }

  function prepareGroup(group, node) {
    var heading = Array.from(group.children).find(function (child) {
      return child.classList && child.classList.contains("doc-heading");
    });
    if (!heading || group.children.length < 2) return;
    group.classList.add("is-collapsible");
    heading.classList.add("is-toggle-heading");
    var control = document.createElement("button");
    control.className = "doc-heading__toggle";
    control.type = "button";
    control.setAttribute("aria-label", "折叠或展开本节");
    control.setAttribute("title", "折叠或展开本节");
    control.setAttribute("aria-expanded", "true");
    control.innerHTML = '<span aria-hidden="true"></span>';
    heading.insertBefore(control, heading.firstChild);

    if (!state.editing && localStorage.getItem(collapseKey(node)) === "collapsed") {
      group.classList.add("is-collapsed");
      control.setAttribute("aria-expanded", "false");
    }
    control.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      var collapsed = group.classList.toggle("is-collapsed");
      control.setAttribute("aria-expanded", String(!collapsed));
      localStorage.setItem(collapseKey(node), collapsed ? "collapsed" : "expanded");
      window.requestAnimationFrame(updateReadingState);
    });
  }

  function createElement(node, depth) {
    var sourceTag = String(node.tag || "").toLowerCase();
    if (/^h[1-6]$/.test(sourceTag)) return createHeading(node, Math.min(3, Number(sourceTag.slice(1))));
    if (sourceTag === "padding" || sourceTag === "main" || sourceTag === "section") {
      var group = document.createElement("section");
      group.className = "doc-group";
      group.dataset.nodeId = node.id || "";
      group.dataset.depth = String(Math.min(depth, 6));
      (node.children || []).forEach(function (child) {
        group.appendChild(renderNode(child, depth + 1));
      });
      prepareGroup(group, node);
      return group;
    }
    if (["p", "div", "blockquote", "li"].indexOf(sourceTag) >= 0 && !hasBlockDescendant(node)) {
      return createBlock(node, sourceTag);
    }
    if (["div", "article", "ul", "ol"].indexOf(sourceTag) >= 0) {
      var container = document.createElement(sourceTag === "article" ? "section" : sourceTag);
      container.className = "doc-container";
      container.dataset.nodeId = node.id || "";
      (node.children || []).forEach(function (child) {
        container.appendChild(renderNode(child, depth + 1));
      });
      return container;
    }
    return createInline(node);
  }

  function renderNode(node, depth) {
    if (!node) return document.createTextNode("");
    if (node.kind === "text") return createTextNode(node);
    if (node.kind === "root") {
      var fragment = document.createDocumentFragment();
      (node.children || []).forEach(function (child) {
        fragment.appendChild(renderNode(child, depth));
      });
      return fragment;
    }
    return createElement(node, depth || 0);
  }

  function renderDocument(options) {
    options = options || {};
    var previousTop = ui.documentScroll.scrollTop;
    state.searchEntries = [];
    state.headings = [];
    ui.documentContent.replaceChildren(renderNode(state.document, 0));
    state.headings = Array.from(ui.documentContent.querySelectorAll(".doc-heading"));
    var firstPrimaryHeading = state.headings.find(function (heading) {
      return heading.dataset.level === "1";
    });
    if (firstPrimaryHeading) firstPrimaryHeading.classList.add("doc-heading--first");
    buildOutline();
    if (options.preserveScroll) ui.documentScroll.scrollTop = previousTop;
    else ui.documentScroll.scrollTop = 0;
    window.requestAnimationFrame(updateReadingState);
  }

  function buildOutline() {
    ui.outline.replaceChildren();
    var outlineHeadings = state.headings.filter(function (heading) {
      return heading.dataset.level === "1";
    });
    if (!outlineHeadings.length) {
      outlineHeadings = state.headings.filter(function (heading) {
        return heading.dataset.level === "2";
      });
    }
    outlineHeadings.forEach(function (heading, index) {
      var button = document.createElement("button");
      button.className = "outline-item outline-item--" + heading.dataset.level;
      button.type = "button";
      button.dataset.targetId = heading.dataset.nodeId;
      button.innerHTML = '<span class="outline-item__index"></span><span class="outline-item__label"></span>';
      button.querySelector(".outline-item__index").textContent = String(index + 1).padStart(2, "0");
      button.querySelector(".outline-item__label").textContent = readableLabel(heading.querySelector(".doc-heading__label").textContent, "规则");
      button.addEventListener("click", function () {
        scrollToNode(heading.dataset.nodeId);
      });
      ui.outline.appendChild(button);
    });
  }

  function openCollapsedAncestors(target) {
    var groups = [];
    var current = target && target.parentElement;
    while (current && current !== ui.documentContent) {
      if (current.classList.contains("doc-group") && current.classList.contains("is-collapsed")) groups.push(current);
      current = current.parentElement;
    }
    groups.forEach(function (group) {
      group.classList.remove("is-collapsed");
      var control = group.querySelector(":scope > .doc-heading .doc-heading__toggle");
      if (control) control.setAttribute("aria-expanded", "true");
    });
  }

  function scrollToNode(nodeId) {
    if (!nodeId) return;
    var target = ui.documentContent.querySelector('[data-node-id="' + CSS.escape(nodeId) + '"]');
    if (!target) return;
    openCollapsedAncestors(target);
    var scrollRect = ui.documentScroll.getBoundingClientRect();
    var top = target.getBoundingClientRect().top - scrollRect.top + ui.documentScroll.scrollTop - Math.min(72, scrollRect.height * 0.12);
    ui.documentScroll.scrollTo({
      top: Math.max(0, top),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
    });
    window.clearTimeout(locateTimer);
    target.classList.remove("is-located");
    window.requestAnimationFrame(function () {
      target.classList.add("is-located");
      locateTimer = window.setTimeout(function () {
        target.classList.remove("is-located");
      }, 1200);
    });
  }

  function updateReadingState() {
    scrollFrame = 0;
    var scrollTop = ui.documentScroll.scrollTop;
    var maxScroll = Math.max(1, ui.documentScroll.scrollHeight - ui.documentScroll.clientHeight);
    var progress = Math.max(0, Math.min(1, scrollTop / maxScroll));
    var scrollRect = ui.documentScroll.getBoundingClientRect();
    var threshold = scrollRect.top + Math.min(140, scrollRect.height * 0.22);
    var active = state.headings[0] || null;
    state.headings.forEach(function (heading) {
      if (heading.getBoundingClientRect().top <= threshold) active = heading;
    });
    state.activeHeadingId = active && active.dataset.nodeId || "";
    var outlineHeading = active;
    var outlineTargets = Array.from(ui.outline.children).map(function (button) {
      return button.dataset.targetId;
    });
    if (outlineHeading && outlineTargets.indexOf(outlineHeading.dataset.nodeId) < 0) {
      var outlineIndex = state.headings.indexOf(outlineHeading);
      outlineHeading = state.headings.slice(0, outlineIndex).reverse().find(function (heading) {
        return outlineTargets.indexOf(heading.dataset.nodeId) >= 0;
      }) || outlineHeading;
    }
    var topHeading = active;
    while (topHeading && topHeading.dataset.level !== "1") {
      var activeIndex = state.headings.indexOf(topHeading);
      topHeading = state.headings.slice(0, activeIndex).reverse().find(function (heading) {
        return heading.dataset.level === "1";
      }) || topHeading;
      break;
    }
    ui.currentSection.textContent = topHeading ? readableLabel(topHeading.querySelector(".doc-heading__label").textContent, "程序") : "程序";
    ui.readingProgress.style.transform = "scaleX(" + progress.toFixed(4) + ")";
    ui.readingPercent.textContent = String(Math.round(progress * 100)).padStart(2, "0");
    Array.from(ui.outline.children).forEach(function (button) {
      if (outlineHeading && button.dataset.targetId === outlineHeading.dataset.nodeId) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    });
    moveRing(progress, false);
  }

  function scheduleReadingState() {
    if (!scrollFrame) scrollFrame = window.requestAnimationFrame(updateReadingState);
  }

  function ringPose(progress) {
    var mobile = window.innerWidth <= 640;
    var compact = window.innerWidth <= 1000;
    var pose = mobile
      ? [1.58, -2.38, 0, 0.1, 0.05, -0.46 + progress * 0.22, 1.2]
      : compact
        ? [2.82, -1.92, 0, 0.11, 0.07, -0.48 + progress * 0.26, 1.42]
        : [2.72, -1.58, 0, 0.11, 0.08, -0.52 + progress * 0.28, 1.58];
    if (shell.dataset.mode === "search") pose[0] += mobile ? 0.08 : 0.18;
    if (shell.dataset.mode === "term") pose[1] -= 0.1;
    if (shell.dataset.mode === "editing") pose[5] -= 0.06;
    return pose;
  }

  function moveRing(progress, immediate) {
    if (!renderer) return;
    var maxScroll = Math.max(1, ui.documentScroll.scrollHeight - ui.documentScroll.clientHeight);
    var currentProgress = Number.isFinite(progress) ? progress : ui.documentScroll.scrollTop / maxScroll;
    renderer.setPose(ringPose(Math.max(0, Math.min(1, currentProgress))), Boolean(immediate));
  }

  function openSearch() {
    if (state.editing) return;
    closeTerm();
    var opening = ui.searchPanel.hidden;
    ui.searchPanel.hidden = !opening;
    ui.overview.hidden = opening;
    ui.openSearch.setAttribute("aria-pressed", String(opening));
    shell.dataset.mode = opening ? "search" : "reading";
    if (opening) window.requestAnimationFrame(function () { ui.searchInput.focus(); });
    moveRing(undefined, false);
  }

  function closeSearch() {
    if (ui.searchPanel.hidden) return;
    ui.searchPanel.hidden = true;
    ui.overview.hidden = false;
    ui.openSearch.setAttribute("aria-pressed", "false");
    shell.dataset.mode = state.editing ? "editing" : ui.termNote.hidden ? "reading" : "term";
    moveRing(undefined, false);
  }

  function snippet(text, query) {
    var clean = text.replace(/\s+/g, " ").trim();
    var index = clean.toLowerCase().indexOf(query.toLowerCase());
    var start = Math.max(0, index - 24);
    var end = Math.min(clean.length, start + 76);
    return (start ? "…" : "") + clean.slice(start, end) + (end < clean.length ? "…" : "");
  }

  function searchProgram() {
    var query = ui.searchInput.value.trim();
    ui.searchResults.replaceChildren();
    if (!query) {
      ui.searchSummary.textContent = "输入后立即查找当前程序";
      return;
    }
    var allMatches = state.searchEntries.filter(function (entry) {
      return entry.text.toLowerCase().indexOf(query.toLowerCase()) >= 0;
    });
    var matches = allMatches.slice(0, 8);
    ui.searchSummary.textContent = allMatches.length
      ? "找到 " + allMatches.length + " 条相关内容" + (allMatches.length > matches.length ? "，显示前 " + matches.length + " 条" : "")
      : "没有找到相关内容";
    matches.forEach(function (match) {
      var result = document.createElement("button");
      result.type = "button";
      result.className = "search-result";
      result.innerHTML = '<span class="search-result__kind"></span><span class="search-result__copy"></span><span aria-hidden="true">→</span>';
      result.querySelector(".search-result__kind").textContent = match.kind === "heading" ? "定义" : "正文";
      result.querySelector(".search-result__copy").textContent = snippet(match.text, query);
      result.addEventListener("click", function () {
        closeSearch();
        scrollToNode(match.nodeId);
      });
      ui.searchResults.appendChild(result);
    });
  }

  function showTerm(termKey, visibleLabel) {
    var normalized = String(termKey || "").toLowerCase();
    var term = termFor(normalized) || {
      key: termKey,
      label: visibleLabel || labelForTerm(termKey, {}),
      category: "规则词元",
      description: "这是程序中的可定位词元，其具体含义由当前规则上下文共同确定。"
    };
    closeSearch();
    state.selectedTermKey = termKey;
    ui.termCategory.textContent = term.category || "规则词元";
    ui.termTitle.textContent = term.label || visibleLabel || termKey;
    ui.termKey.textContent = term.key || termKey;
    ui.termDescription.textContent = term.description || "暂无补充说明。";
    ui.termNote.hidden = false;
    shell.dataset.mode = "term";
    moveRing(undefined, false);
  }

  function closeTerm() {
    if (ui.termNote.hidden) return;
    ui.termNote.hidden = true;
    state.selectedTermKey = "";
    shell.dataset.mode = state.editing ? "editing" : ui.searchPanel.hidden ? "reading" : "search";
    moveRing(undefined, false);
  }

  function locateSelectedTerm() {
    if (!state.selectedTermKey) return;
    var selector = '[data-term-key="' + CSS.escape(state.selectedTermKey) + '"]';
    var candidates = Array.from(ui.documentContent.querySelectorAll(selector));
    var target = candidates.find(function (candidate) {
      return Boolean(candidate.closest(".doc-heading"));
    }) || candidates[0];
    if (!target) {
      showToast("正文中没有找到该词元的主定义");
      return;
    }
    var block = target.closest("[data-node-id]") || target;
    closeTerm();
    scrollToNode(block.dataset.nodeId || "");
  }

  function markDirty() {
    state.dirty = true;
    ui.revisionStatus.textContent = "有尚未保存的修改";
  }

  async function openEditor() {
    if (!state.canEdit || state.editing) return;
    closeSearch();
    closeTerm();
    ui.openEditor.disabled = true;
    if (state.source === "live") {
      try {
        var payload = await window.endpoints.requestJson(window.endpoints.programPanelEditor(), {
          auth: "always",
          timeoutMs: 6500,
          defaultMessage: "无法载入最新修订版"
        });
        adoptPayload(payload, "live");
      } catch (error) {
        showToast(error.message || "无法载入最新修订版");
        ui.openEditor.disabled = false;
        return;
      }
    }
    state.editorSnapshot = clone(state.document);
    state.editing = true;
    state.dirty = false;
    state.editingAnchorId = state.activeHeadingId;
    shell.dataset.mode = "editing";
    ui.revisionBar.hidden = false;
    ui.revisionStatus.textContent = "选择正文即可修改文字";
    ui.openEditor.disabled = false;
    renderDocument({ preserveScroll: true });
    moveRing(undefined, false);
  }

  function finishEditor() {
    state.editing = false;
    state.dirty = false;
    state.editorSnapshot = null;
    state.editingAnchorId = "";
    shell.dataset.mode = "reading";
    ui.revisionBar.hidden = true;
    renderDocument({ preserveScroll: true });
    moveRing(undefined, false);
  }

  function cancelEditor() {
    if (!state.editing) return;
    if (state.editorSnapshot) state.document = clone(state.editorSnapshot);
    finishEditor();
    showToast("本次修订已撤销");
  }

  function findNode(node, targetId, parentChildren) {
    if (!node) return null;
    if (node.id === targetId) return { node: node, parentChildren: parentChildren };
    var children = Array.isArray(node.children) ? node.children : [];
    for (var index = 0; index < children.length; index += 1) {
      var found = findNode(children[index], targetId, children);
      if (found) return found;
    }
    return null;
  }

  function addParagraph() {
    if (!state.editing) return;
    var anchorId = state.editingAnchorId || state.activeHeadingId;
    var found = findNode(state.document, anchorId, state.document.children);
    var parent = found && found.parentChildren || state.document.children;
    var anchorIndex = found ? parent.indexOf(found.node) : parent.length - 1;
    var stamp = Date.now();
    var paragraph = {
      id: "draft-paragraph-" + stamp,
      kind: "element",
      tag: "div",
      attrs: { class: "indent" },
      children: [{ id: "draft-text-" + stamp, kind: "text", text: "新增规则段落" }]
    };
    parent.splice(anchorIndex + 1, 0, paragraph);
    state.editingAnchorId = paragraph.id;
    markDirty();
    renderDocument({ preserveScroll: true });
    var editable = ui.documentContent.querySelector('[data-node-id="' + CSS.escape(paragraph.id) + '"] .editable-text');
    if (editable) {
      scrollToNode(paragraph.id);
      editable.focus();
      document.getSelection().selectAllChildren(editable);
    }
  }

  async function saveEditor() {
    if (!state.editing) return;
    if (!state.dirty) {
      finishEditor();
      showToast("没有需要保存的修改");
      return;
    }
    ui.saveEditor.disabled = true;
    ui.revisionStatus.textContent = "正在保存修订";
    try {
      if (state.source === "preview") {
        state.revision += 1;
        localStorage.setItem(previewStorageKey, JSON.stringify({ revision: state.revision, document: state.document }));
      } else {
        var payload = await window.endpoints.requestJson(window.endpoints.programPanelEditor(), {
          method: "PUT",
          auth: "always",
          timeoutMs: 10000,
          body: { panelId: "panel_term", revision: state.revision, document: state.document },
          defaultMessage: "程序修订保存失败"
        });
        state.revision = Number(payload.revision == null ? state.revision + 1 : payload.revision);
      }
      updateProvenance();
      finishEditor();
      showToast(state.source === "preview" ? "演示修订已保存在此浏览器" : "程序修订已保存");
    } catch (error) {
      if (error.status === 409) {
        ui.revisionStatus.textContent = "规则库已产生新版本，请退出修订后重新载入";
        showToast("保存被拒绝：当前修订基于较旧版本");
      } else {
        ui.revisionStatus.textContent = error.message || "保存失败，请稍后重试";
        showToast(error.message || "程序修订保存失败");
      }
    } finally {
      ui.saveEditor.disabled = false;
    }
  }

  function showToast(message) {
    window.clearTimeout(toastTimer);
    ui.toast.textContent = message;
    ui.toast.classList.add("is-visible");
    toastTimer = window.setTimeout(function () {
      ui.toast.classList.remove("is-visible");
    }, 3200);
  }

  function signOut() {
    if (window.endpoints && typeof window.endpoints.clearSession === "function") window.endpoints.clearSession();
    else localStorage.removeItem("token");
    window.location.assign("../jade-login/#login");
  }

  function initializeRing() {
    try {
      renderer = window.JadeRingRenderer.create(document.getElementById("jade-ring"), {
        textureUrl: "../arc/public/jade-ring-uv.png",
        pose: ringPose(0)
      });
      if (!renderer) return;
      renderer.ready.then(function () {
        moveRing(0, true);
      }).catch(function () {});
    } catch (error) {}
  }

  function bindEvents() {
    ui.openSearch.addEventListener("click", openSearch);
    ui.openEditor.addEventListener("click", openEditor);
    ui.signOut.addEventListener("click", signOut);
    ui.searchInput.addEventListener("input", searchProgram);
    ui.closeTerm.addEventListener("click", closeTerm);
    ui.locateTerm.addEventListener("click", locateSelectedTerm);
    ui.addParagraph.addEventListener("click", addParagraph);
    ui.cancelEditor.addEventListener("click", cancelEditor);
    ui.saveEditor.addEventListener("click", saveEditor);
    ui.documentScroll.addEventListener("scroll", scheduleReadingState, { passive: true });
    ui.documentContent.addEventListener("click", function (event) {
      var node = event.target.closest("[data-node-id]");
      if (state.editing && node) state.editingAnchorId = node.dataset.nodeId || state.editingAnchorId;
      var term = event.target.closest("[data-term-key]");
      if (term && !state.editing) showTerm(term.dataset.termKey, term.textContent.trim());
    });
    ui.documentContent.addEventListener("keydown", function (event) {
      var term = event.target.closest("[data-term-key]");
      if (term && !state.editing && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        showTerm(term.dataset.termKey, term.textContent.trim());
      }
    });
    window.addEventListener("keydown", function (event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (ui.searchPanel.hidden) openSearch();
        else ui.searchInput.focus();
        return;
      }
      if (event.key !== "Escape") return;
      if (!ui.searchPanel.hidden) closeSearch();
      else if (!ui.termNote.hidden) closeTerm();
    });
    window.addEventListener("resize", function () {
      moveRing(undefined, true);
      scheduleReadingState();
    }, { passive: true });
  }

  async function start() {
    bindEvents();
    initializeRing();
    var result = await readProgram();
    adoptPayload(result.payload, result.source);
    renderDocument();
    shell.dataset.ready = "true";
  }

  start().catch(function (error) {
    console.error(error);
    showToast("程序暂时无法打开，请返回登录页后重试");
    shell.dataset.ready = "true";
  });
})();
