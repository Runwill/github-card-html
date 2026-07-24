  // tokens/api
  // 统一 API 封装：鉴权、JSON 序列化、错误处理

  window.tokensAdmin = window.tokensAdmin || {};

  // 获取认证信息（role/token）并判断是否可编辑
  function getAuth() {
    try {
      const role = localStorage.getItem('role');
      const token = localStorage.getItem('token');
      return { role, token, canEdit: !!token && role === 'admin' };
    } catch (_) {
      return { role: null, token: null, canEdit: false };
    }
  }

  const CLIENT_ID = (()=>{
    try{
      const k='tokens_client_id';
      let v=localStorage.getItem(k);
      if(!v){ v = 'web_' + Math.random().toString(36).slice(2,10) + '_' + Date.now(); localStorage.setItem(k, v); }
      return v;
    }catch(_){ return 'web_' + Math.random().toString(36).slice(2,10); }
  })();

  function handleUnauthorized(){
    try { endpoints.clearSession(); } catch (_) {}
    try {
      if (!/login\.html$/i.test(location.pathname)) {
        console.warn('登录已过期，请重新登录');
        location.href = window.ThemeState?.withTheme?.('login.html') || 'login.html';
      }
    } catch (_) {}
  }

  // 统一的 JSON 请求封装
  function apiJson(endpoint, opts) {
    const requestOpts = Object.assign({ defaultMessage: '请求失败', onUnauthorized: handleUnauthorized }, opts || {});
    requestOpts.headers = Object.assign({}, requestOpts.headers || {}, { 'x-client-id': CLIENT_ID });
    return endpoints.requestJson(endpoint, requestOpts);
  }

  // 拉取统一存储的日志
  async function fetchTokenLogs(params){
    const q = new URLSearchParams();
    if (params) {
      ['page','pageSize','since','until','collection','docId'].forEach(key => { if (params[key]) q.set(key, String(params[key])); });
      if (params.includeDeleted) q.set('includeDeleted', 'true');
    }
    return apiJson('/tokens/logs' + (q.toString()? ('?' + q.toString()) : ''), { auth: true });
  }

  async function fetchTokenDetail(collection, id) {
    const q = new URLSearchParams();
    q.set('collection', String(collection || ''));
    q.set('id', String(id || ''));
    return apiJson('/tokens/detail?' + q.toString(), { auth: true });
  }

  // 统一的集合元信息
  const COLLECTIONS = Object.freeze({
    'term-fixed': { key: 'termFixed', url: '/term-fixed', summaryKey: 'tokens.summary.termFixed', sectionKey: 'tokens.section.termFixed' },
    'term-dynamic': { key: 'termDynamic', url: '/term-dynamic', summaryKey: 'tokens.summary.termDynamic', sectionKey: 'tokens.section.termDynamic' },
    'card': { key: 'cards', url: '/card', summaryKey: 'tokens.summary.card', sectionKey: 'tokens.section.card' },
    'character': { key: 'characters', url: '/character', summaryKey: 'tokens.summary.character', sectionKey: 'tokens.section.character' },
    'skill': { key: 'skills', url: '/skill', summaryKey: 'tokens.summary.skill', sectionKey: 'tokens.section.skill' },
  });
  const COLLECTION_TYPES = Object.freeze(Object.keys(COLLECTIONS));

  Object.assign(window.tokensAdmin, { getAuth, apiJson, COLLECTIONS, COLLECTION_TYPES, CLIENT_ID, fetchTokenLogs, fetchTokenDetail });
