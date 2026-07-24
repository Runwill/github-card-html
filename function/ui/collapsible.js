// 程序页阅读/编辑投影共用的折叠标题
// - 在投影容器内的 H1/H2/H3 前添加切换按钮（小三角）
// - 将标题后连续的兄弟块（indent/padding 等）包裹进可折叠容器
// - 折叠状态只属于界面，不写入程序页 AST

  const HEADING_TAGS = ['H1', 'H2', 'H3'];

  function getLevel(el) {
    const t = el.tagName;
    if (t === 'H1') return 1;
    if (t === 'H2') return 2;
    if (t === 'H3') return 3;
    return 99;
  }

  function isHeading(el) {
    return el && HEADING_TAGS.includes(el.tagName);
  }

  function nextElement(el) {
    // 跳过文本节点等非元素节点，返回下一个元素节点
    let n = el.nextSibling;
    while (n && n.nodeType !== 1) n = n.nextSibling;
    return n;
  }

  function collectSectionSiblings(startHeading) {
    const level = getLevel(startHeading);
    const items = [];
    let cur = nextElement(startHeading);
    while (cur) {
      if (isHeading(cur) && getLevel(cur) <= level) break;
      items.push(cur);
      cur = nextElement(cur);
    }
    return items;
  }

  // 仅识别“术语段落”相关的块，避免把无关元素（如首页的固定按钮容器）也包裹进去
  function isSectionContentNode(n) {
    if (!n || n.nodeType !== 1) return false;
    if (isHeading(n)) return false;
    const tag = (n.tagName || '').toLowerCase();
    // panel_term 中用于内容结构的自定义标签/类
    if (tag === 'padding') return true;
    if (n.classList && (n.classList.contains('indent') || n.classList.contains('h'))) return true;
    // 容器型节点，内部包含上述内容时也允许（例如某些生成的包裹层）
    if (n.querySelector && n.querySelector('padding, .indent, .h')) return true;
    return false;
  }

  function hasLowerOrSameHeading(nodes, currentLevel) {
    const selector = currentLevel <= 1 ? 'h1, h2, h3' : currentLevel === 2 ? 'h2, h3' : 'h3';
    return nodes.some(n => n.querySelector && n.querySelector(selector));
  }

  function ensureButton(h, content, index) {
    // 避免重复创建按钮
    if (h.querySelector('.collapsible__toggle')) return h.querySelector('.collapsible__toggle');

    const btn = document.createElement('button');
    btn.className = 'collapsible__toggle';
    btn.type = 'button';
    btn.setAttribute('aria-expanded', 'true');
  // 添加下拉小三角图标
    const icon = document.createElement('span');
    icon.className = 'collapsible__chevron';
    icon.textContent = '▾';
    btn.appendChild(icon);

    // 生成唯一ID用于存储状态
    // 优先使用标题文本，如果文本为空(可能尚未渲染)，则使用索引
    let titleText = h.textContent.trim();
    // 移除可能已存在的按钮文本对 textContent 的影响(虽然 insertBefore 在后，但防万一)
    // 这里简单处理：如果文本为空，使用索引
    const legacyKey = titleText ? ('term_panel_collapse_' + titleText) : ('term_panel_collapse_idx_' + index);
    const nodeKey = h.dataset.programNodeId ? ('term_panel_collapse_node_' + h.dataset.programNodeId) : '';
    const storageKey = nodeKey || legacyKey;

  // 插入到标题内容最前面
    h.insertBefore(btn, h.firstChild);

    // 恢复保存的状态
    const savedState = localStorage.getItem(storageKey) || (nodeKey ? localStorage.getItem(legacyKey) : '');
    if (nodeKey && savedState && !localStorage.getItem(nodeKey)) localStorage.setItem(nodeKey, savedState);
    if (savedState === 'collapsed') {
      content.classList.add('is-collapsed');
      btn.classList.add('is-collapsed');
      btn.setAttribute('aria-expanded', 'false');
    }

    btn.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      if (content.classList.contains('is-collapsed')) {
        CollapsibleTransition.expand(content, btn);
        btn.setAttribute('aria-expanded', 'true');
        localStorage.setItem(storageKey, 'expanded');
      } else {
        CollapsibleTransition.collapse(content, btn);
        btn.setAttribute('aria-expanded', 'false');
        localStorage.setItem(storageKey, 'collapsed');
      }
    });

    return btn;
  }

  function wrapContent(nodes) {
    const wrapper = document.createElement('div');
    wrapper.className = 'collapsible__content';
    if (nodes.length && nodes[0].parentNode) {
      const parent = nodes[0].parentNode;
      parent.insertBefore(wrapper, nodes[0]);
      nodes.forEach(n => wrapper.appendChild(n));
    }
    return wrapper;
  }

  function setup(container) {
    const headings = Array.from(container.querySelectorAll('h1, h2, h3'));
    if (!headings.length) return false;

    // 按 DOM 顺序处理
    headings.forEach((h, index) => {
      if (h.querySelector('.collapsible__toggle')) return;
      // 收集当前标题后属于该段落的兄弟节点
      const sectionNodesAll = collectSectionSiblings(h);
      // 过滤仅保留 panel_term 的“段落内容”节点，避免误包裹到其他页面的按钮/容器，造成遮挡
      const sectionNodes = sectionNodesAll.filter(isSectionContentNode);
      if (!sectionNodes.length) return; // 无可折叠内容

      const lvl = getLevel(h);
  // 仅在该段内容内存在“同级或更低级标题”时，才添加折叠容器（否则折叠没有意义）
  if (!hasLowerOrSameHeading(sectionNodes, lvl)) return;

      const wrapper = wrapContent(sectionNodes);
      ensureButton(h, wrapper, index);

      // 默认：全部展开（不加 'is-collapsed'）
    });

    return true;
  }

  window.applyProgramCollapsible = setup;
