// Shared authentication owner. UI controllers consume this service and own presentation only.
(function (window) {
  'use strict';

  var USER_FIELDS = ['id', 'username', 'role', 'createdAt', 'intro', 'avatar'];

  function api() {
    if (!window.endpoints || typeof window.endpoints.requestJson !== 'function') {
      throw new Error('认证服务尚未就绪');
    }
    return window.endpoints;
  }

  function persistSession(data) {
    if (!data || !data.token || !data.user) {
      var error = new Error('登录响应缺少身份信息');
      error.code = 'INVALID_AUTH_RESPONSE';
      throw error;
    }

    localStorage.setItem('token', data.token);
    USER_FIELDS.forEach(function (key) {
      if (data.user[key] !== undefined) localStorage.setItem(key, data.user[key] || '');
    });
    return data;
  }

  async function login(credentials) {
    return persistSession(await api().requestJson('/login', {
      method: 'POST',
      body: credentials,
      timeoutMs: 12000
    }));
  }

  function register(credentials) {
    return api().requestJson('/register', {
      method: 'POST',
      body: credentials,
      timeoutMs: 12000
    });
  }

  window.authService = Object.freeze({
    login: login,
    register: register
  });
})(window);
