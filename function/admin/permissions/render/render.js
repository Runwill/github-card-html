const w = window;
  // 命名空间与状态
  const ns = (w.TokensPerm = w.TokensPerm || {});
  ns.state = ns.state || { permMode: 'partial', renderSeq: 0 };
  const S = ns.state;

  // 依赖
  const UI = ns.UI || {};
  const API = ns.API || {};
  const { toggleSection } = UI;

  // 工具：i18n/文本/提示
  const t = (key, fallback) => {
    try { return (w.t && w.t(key)) || fallback; } catch { return fallback; }
  };
  const setI18nAttr = (el, key, fallbackText) => {
    if (!el) return;
    try {
      el.setAttribute('data-i18n', key);
      w.i18n?.applySafe?.(el);
    } catch { if (fallbackText != null) el.textContent = fallbackText; }
  };
  const setText = (el, key, fallback) => {
    if (!el) return;
    try { el.textContent = (w.t && w.t(key)) || fallback || ''; }
    catch { el.textContent = fallback || ''; }
  };
  const toast = (keyOrText, type) => {
    let message = keyOrText || '';
    try { message = (w.t && w.t(keyOrText)) || message; } catch {}
    try { w.showToast(message, type); } catch {}
  };

  // 预加载用户列表与权限清单，避免面板首次打开时短暂空白导致布局抖动
  const DEFAULT_SEARCH_KEY = '__default__';
  const prefetchState = S.prefetch = S.prefetch || { users: new Map(), master: {} };
  if (!(prefetchState.users instanceof Map)) prefetchState.users = new Map();
  if (!prefetchState.master || typeof prefetchState.master !== 'object') prefetchState.master = {};
  const searchKeyFromInput = (raw)=>{
    try {
      const trimmed = (raw == null ? '' : String(raw)).trim();
      return trimmed ? trimmed : DEFAULT_SEARCH_KEY;
    } catch { return DEFAULT_SEARCH_KEY; }
  };
  const searchValueFromKey = (key)=> key === DEFAULT_SEARCH_KEY ? '' : key;
  const loadPrefetch = (entry, forceRefresh, fetcher, normalize, save)=>{
    if (!forceRefresh) {
      if (entry.data) return Promise.resolve(entry.data);
      if (entry.promise) return entry.promise;
    }
    const promise = Promise.resolve().then(fetcher).then(normalize).catch(()=>[]).then(data => { save({ data }); return data; });
    save({ ...entry, promise });
    return promise;
  };
  const getUsersData = (key, forceRefresh)=>{
    try {
      const store = prefetchState.users;
      const entry = store.get(key) || {};
      const query = searchValueFromKey(key);
      return loadPrefetch(entry, forceRefresh,
        () => API.fetchUsers ? API.fetchUsers(query) : [],
        users => Array.isArray(users) ? users : [],
        value => store.set(key, value));
    } catch {
      prefetchState.users.set(key, { data: [] });
      return Promise.resolve([]);
    }
  };
  const getMasterData = (forceRefresh)=>{
    try {
      const entry = prefetchState.master || {};
      return loadPrefetch(entry, forceRefresh,
        () => API.getMasterPermissions ? API.getMasterPermissions() : [],
        perms => Array.isArray(perms) ? perms.map(String) : [],
        value => { prefetchState.master = value; });
    } catch {
      prefetchState.master = { data: [] };
      return Promise.resolve([]);
    }
  };

  // 暴露刷新用户列表的方法（供审批通过后调用）
  ns.refreshUsers = (force) => getUsersData(DEFAULT_SEARCH_KEY, force !== false);

  // 提前启动默认查询的预加载
  try { getUsersData(DEFAULT_SEARCH_KEY, false); } catch {}
  try { getMasterData(false); } catch {}

  // 绑定搜索/切换模式控件（仅一次）
  function ensureSearchBindings(){
    try {
      const btn = document.getElementById('perm-search-btn');
      const input = document.getElementById('perm-search-input');
      const toggle = document.getElementById('perm-mode-toggle');
      const syncModeToggle = ()=>{
        if (!toggle) return;
        setI18nAttr(toggle, (S.permMode === 'partial') ? 'permissions.mode.partial' : 'permissions.mode.all', (S.permMode === 'partial') ? 'permissions.mode.partial' : 'permissions.mode.all');
        toggle.classList.toggle('is-active', S.permMode === 'all');
      };
      if (btn && !btn.__permBound) {
        btn.__permBound = true;
        btn.addEventListener('click', ()=> ns.renderPermissionsPanel((input?.value || '').trim(), { forceRefresh: true }));
      }
      if (input && !input.__permBound) {
        input.__permBound = true;
        input.addEventListener('keydown', (e)=>{
          if (e.key === 'Enter') ns.renderPermissionsPanel((input.value || '').trim(), { forceRefresh: true });
        });
      }
      if (toggle && !toggle.__permBound) {
        toggle.__permBound = true;
        toggle.addEventListener('click', ()=>{
          S.permMode = (S.permMode === 'partial') ? 'all' : 'partial';
          syncModeToggle();
          ns.renderPermissionsPanel((input?.value || '').trim(), { forceRefresh: true });
        });
      }
      syncModeToggle();

      // 点击空白处：收起全部编辑器（仅绑定一次）
      if (!S.__docClickBound) {
        S.__docClickBound = true;
        document.addEventListener('click', (e)=>{
          const panel = document.getElementById('perm-list');
          if (!panel) return;
          const target = e.target;
          // 如果点击在任一编辑器内部，忽略
          if (target && (target.closest && (target.closest('.perm-editor, .perm-editor-stack')))) return;
          // 如果点击在触发器上（编辑按钮/修改密码按钮/角色值），忽略，避免立刻被折叠
          if (target && (target.closest && target.closest('[data-perm-trigger]'))) return;
          // 其它区域（包括面板外部或行空白处）则收起全部编辑器
          const stacks = panel.querySelectorAll('.perm-editor-stack');
          stacks.forEach(stack => {
            try {
              if (typeof stack.__closeEditorStack === 'function') stack.__closeEditorStack();
              else toggleSection(stack, false);
            } catch {}
          });
          const editors = panel.querySelectorAll('.perm-editor');
          editors.forEach(ed => {
            if (ed.closest && ed.closest('.perm-editor-stack')) return;
            try { toggleSection(ed, false); } catch {}
          });
        });

        
      }
    } catch {}
  }
  

  function isVisible(el, fallbackVisible){
    try{
      if (!el) return fallbackVisible !== false;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }catch(_){ return fallbackVisible !== false ? true : !!(el && el.offsetParent); }
  }

  // ── 暴露内部 API 供 render_content.js 使用 ──
  ns._RenderUI = {
    ensureSearchBindings,
    isVisible,
    t, setI18nAttr, setText, toast,
    getUsersData, getMasterData,
    searchKeyFromInput, DEFAULT_SEARCH_KEY,
  };
