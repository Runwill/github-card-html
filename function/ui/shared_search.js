  // 将池与技能共享同一个搜索输入；输入值与筛选状态跨面板保留。
  const SEARCH_PANELS = new Set(['#panel_character', '#panel_skill']);

  const createSearchBox = () => {
    const container = document.createElement('div');
    container.className = 'search-container';
    container.hidden = true;

    const input = Object.assign(document.createElement('input'), {
      type: 'text',
      id: 'search-input',
      placeholder: '检索',
      autocomplete: 'off',
      inputMode: 'search'
    });
    input.setAttribute('aria-label', '检索');
    input.addEventListener('input', () => { try { applyPanelFilter(mountedPanel); } catch(_) {} });

    container.appendChild(input);
    return container;
  };

  let searchContainer = null;
  let mountedPanel = null;

  function applyPanelFilter(panelSelector) {
    if (panelSelector === '#panel_character') window.filterParagraphs?.();
    else if (panelSelector === '#panel_skill') window.filterSkills?.();
  }

  function ensureSearchOnce() {
    if (!searchContainer) {
      searchContainer = createSearchBox();
      attachAnimation(searchContainer);
    }
    return searchContainer;
  }

  function attachAnimation(container) {
    const input = container.querySelector('#search-input');
    let isFocused = false;
    let isShowingAnimation = false;
    let isDropped = false;
    let timers = [];
    const clear = () => { timers.forEach(timer => clearTimeout(timer)); timers = []; };
    const lift = () => { input.classList.add('is-lifted'); isDropped = false; };
    const drop = () => { input.classList.remove('is-lifted'); isDropped = true; };
    const show = () => {
      clear();
      isShowingAnimation = true;
      lift();
      timers.push(
        setTimeout(() => input.classList.add('is-shown'), 200),
        setTimeout(() => { isShowingAnimation = false; if (isFocused) drop(); }, 1200)
      );
    };
    const hide = () => {
      if (isFocused) return;
      clear();
      isShowingAnimation = false;
      const delay = isDropped ? 200 : 0;
      if (isDropped) lift();
      timers.push(
        setTimeout(() => input.classList.remove('is-shown'), delay),
        setTimeout(drop, 1200)
      );
    };
    container.addEventListener('mouseenter', show);
    container.addEventListener('mouseleave', hide);
    input.addEventListener('focus', () => {
      isFocused = true;
      input.classList.add('is-shown');
      if (!isShowingAnimation) drop();
    });
    input.addEventListener('blur', () => { isFocused = false; hide(); });
  }

  function mountToPanel(panelSelector) {
    const selector = String(panelSelector || '');
    if (!SEARCH_PANELS.has(selector)) return false;
    const container = ensureSearchOnce();
    const panel = document.querySelector(selector);
    if (!panel) return false;
    const under = panel.querySelector('#block-under-search');
    const target = panel.querySelector('.standardCharactersBlock, .standardCharacterSkillsBlock, padding') || panel;
    if (under?.parentElement) under.parentElement.insertBefore(container, under);
    else if (target.firstChild) target.insertBefore(container, target.firstChild);
    else target.appendChild(container);

    mountedPanel = selector;
    container.hidden = false;
    container.dataset.searchPanel = selector.slice(1);
    try { applyPanelFilter(selector); } catch(_) {}
    return true;
  }

  function syncToActivePanel(panelId) {
    const id = String(panelId || '').replace(/^#/, '');
    return SEARCH_PANELS.has('#' + id) ? mountToPanel('#' + id) : mountToPanel('');
  }

  whenReady(()=>{
    ensureSearchOnce();
    const activePanel = document.querySelector('.tabs-panel.is-active')?.id || '';
    if (!syncToActivePanel(activePanel)) mountToPanel('#panel_character');
  });

  function makeFilter(selector, afterToggle) {
    return function() {
      try {
        const input = document.getElementById('search-input');
        if (!input) return;
        const kw = String(input.value || '').trim().toLowerCase();
        const items = document.querySelectorAll(selector);
        if (!items.length) return;
        items.forEach(el => {
          const show = !kw || (el.textContent || el.innerText || '').toLowerCase().includes(kw);
          el.style.display = show ? '' : 'none';
          if (afterToggle) afterToggle(el, show);
        });
      } catch(_){}
    };
  }

  function toggleTrailingBrs(row, show) {
    let n = row.nextSibling, count = 0;
    while (n && count < 2) {
      if (n.nodeType === 1 && n.nodeName === 'BR') { n.style.display = show ? '' : 'none'; count++; }
      if (n.nodeType === 1 && n.classList && n.classList.contains('skill-row')) break;
      n = n.nextSibling;
    }
  }

  window.filterParagraphs = makeFilter('#panel_character .standardCharactersBlock .characterParagraph');
  window.filterSkills = makeFilter('#panel_skill .standardCharacterSkillsBlock .skill-row', toggleTrailingBrs);
  window.SharedSearch = Object.assign(window.SharedSearch || {}, { mountToPanel, syncToActivePanel });
