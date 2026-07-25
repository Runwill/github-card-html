  // tokens/state
  // 全局状态容器与常量

  window.tokensAdmin = window.tokensAdmin || {};

  const state = {
    data: {},
    q: '',
    timer: null,
    // null 表示显示全部集合；再次点击已选分类会回到该状态。
    activeType: null,
    openTypes: new Set(),
    compactMode: false,
  };

  const SEARCH_DELAY_MS = 350;

  window.tokensAdmin.state = state;
  window.tokensAdmin.SEARCH_DELAY_MS = SEARCH_DELAY_MS;
