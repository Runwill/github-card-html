// 管理面板共享工作区切换：管理与日志是互斥任务，不在同一文档流中堆叠。

const VALID_VIEWS = new Set(['manage', 'logs']);

function initWorkspace(root) {
  if (!root || root.__adminWorkspaceReady) return;
  const tabs = Array.from(root.querySelectorAll('[data-admin-workspace-tab]'));
  const views = Array.from(root.querySelectorAll('[data-admin-workspace-view]'));
  if (!tabs.length || !views.length) return;

  root.__adminWorkspaceReady = true;
  const queryKey = root.getAttribute('data-query-key') || '';
  const fallback = root.getAttribute('data-default-view') || 'manage';

  const activate = (requested, options = {}) => {
    const viewName = VALID_VIEWS.has(requested) ? requested : fallback;
    root.setAttribute('data-active-view', viewName);

    tabs.forEach(tab => {
      const active = tab.getAttribute('data-admin-workspace-tab') === viewName;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.tabIndex = active ? 0 : -1;
    });
    let activeView = null;
    views.forEach(view => {
      const shouldShow = view.getAttribute('data-admin-workspace-view') === viewName;
      if (!shouldShow && !view.hidden) window.textAnimationController?.finishAnimations?.(view);
      view.hidden = !shouldShow;
      if (shouldShow) activeView = view;
    });
    root.querySelectorAll('[data-admin-workspace-tools]').forEach(tools => {
      tools.hidden = tools.getAttribute('data-admin-workspace-tools') !== viewName;
    });

    if (queryKey && options.syncUrl !== false) {
      const url = new URL(window.location.href);
      if (viewName === fallback) url.searchParams.delete(queryKey);
      else url.searchParams.set(queryKey, viewName);
      window.history.replaceState(window.history.state, '', url);
    }

    if (options.animate !== false && activeView) {
      window.textAnimationController?.replayAnimations?.(activeView);
    }

  };

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activate(tab.getAttribute('data-admin-workspace-tab')));
    tab.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      let nextIndex = index;
      if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
      if (event.key === 'Home') nextIndex = 0;
      if (event.key === 'End') nextIndex = tabs.length - 1;
      const next = tabs[nextIndex];
      activate(next.getAttribute('data-admin-workspace-tab'));
      next.focus();
    });
  });

  let initial = fallback;
  if (queryKey) {
    try { initial = new URL(window.location.href).searchParams.get(queryKey) || fallback; } catch (_) { }
  }
  activate(initial, { syncUrl: false, animate: false });
}

whenDOMReady().then(() => whenPartialsReady()).then(() => {
  document.querySelectorAll('[data-admin-workspace]').forEach(initWorkspace);
});
