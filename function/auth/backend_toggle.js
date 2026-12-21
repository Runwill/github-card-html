// 登录页后端切换（公网 / 本地）控制器
  var btn = document.getElementById('backend-toggle');
  var status = document.getElementById('backend-current') || document.getElementById('login-message');

  function applyStyle() {
    var publicBase = endpoints.getBackendMode() === 'public';
    var key = publicBase ? 'login.backend.publicSelected' : 'login.backend.localSelected';
    btn.classList.remove('login-backend--public', 'login-backend--local');
    btn.classList.add(publicBase ? 'login-backend--public' : 'login-backend--local');
    btn.dataset.backend = publicBase ? 'public' : 'local';
    try { btn.setAttribute('data-i18n', key); btn.textContent = window.t(key); } catch (_) { btn.textContent = publicBase ? '公网后端 (已选)' : '本地后端 (已选)'; }
  }

  function currentBase() { try { return endpoints.getBase(); } catch (e) { return ''; } }

  function refreshMessage() {
    var b = currentBase();
    if (status) {
      status.textContent = window.t('login.backend.currentPrefix', { url: String(b || '').replace(/\/$/, '') });
    }
  }

  function init() {
    applyStyle();
    refreshMessage();
  }

  if (btn) {
    btn.addEventListener('click', function () {
      endpoints.toggleBackend();
      applyStyle();
      refreshMessage();
    });
  }

  function boot() {
    window.i18n?.applySafe?.(document);
    init();
    try { window.addEventListener('i18n:changed', function () { applyStyle(); refreshMessage(); }); } catch (_) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
