// 登录与注册页逻辑（独立于首页）

function revealLoginPanel() {
  const panel = document.getElementById('login-container');
  if (!panel || panel.classList.contains('show')) return;
  requestAnimationFrame(() => panel.classList.add('show'));
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', revealLoginPanel, { once: true });
} else {
  revealLoginPanel();
}

function applyMessageType(el, type) {
  el.className = type ? 'modal-message ' + type : 'modal-message';
}

function setMessage(text, type) {
  const el = document.getElementById('login-message');
  if (!el) return;
  try { delete el.dataset.i18nKey; delete el.dataset.i18nParams; } catch(_){}
  el.textContent = text || '';
  applyMessageType(el, type);
}

function setMessageKey(key, params, type){
  const el = document.getElementById('login-message');
  if (!el) return;
  try {
    el.dataset.i18nKey = String(key || '');
    if (params) { el.dataset.i18nParams = JSON.stringify(params); } else { delete el.dataset.i18nParams; }
  } catch(_){}
  try { el.textContent = window.t(key, params); } catch(_) { el.textContent = String(key || ''); }
  applyMessageType(el, type);
}

// 监听语言切换，若当前消息基于 i18n 键，则自动刷新
try{
  window.addEventListener('i18n:changed', ()=>{
    const el = document.getElementById('login-message');
    if (!el) return;
    const key = el.dataset && el.dataset.i18nKey;
    if (!key) return;
    let params = undefined;
    try { if (el.dataset.i18nParams) params = JSON.parse(el.dataset.i18nParams); } catch(_){}
    try { el.textContent = window.t(key, params); } catch(_){}
  });
}catch(_){}

function shakePanel() {
  const panel = document.getElementById('login-container');
  if (panel) { panel.classList.remove('shake'); void panel.offsetWidth; panel.classList.add('shake'); }
}

// 通用表单提交：发送 POST 请求，处理成功/失败/异常/shake
async function postForm(path, body, onOk, failKey, errorKey) {
  const loginBtn = document.getElementById('login-button');
  const registerBtn = document.getElementById('register-button');
  loginBtn.disabled = true; registerBtn.disabled = true;
  try {
    await onOk(await window.endpoints.requestJson(path, { method: 'POST', body }));
  } catch (err) {
    if (err && err.status) {
      if (err.data && err.data.message) { setMessage(err.data.message, 'error'); }
      else { setMessageKey(failKey, null, 'error'); }
      shakePanel();
    } else {
      console.error(err);
      setMessageKey(errorKey, null, 'error');
    }
  } finally {
    loginBtn.disabled = false; registerBtn.disabled = false;
  }
}

// 登录功能
const loginForm = document.getElementById('login-form');
if (loginForm) {
  loginForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    setMessageKey('login.loggingIn');
    await postForm('/login', { username, password }, async (data) => {
      localStorage.setItem('token', data.token);
      localStorage.setItem('id', data.user.id);
      localStorage.setItem('username', data.user.username);
      localStorage.setItem('role', data.user.role);
      ['createdAt','intro','avatar'].forEach(k => { if (data.user[k] !== undefined) localStorage.setItem(k, data.user[k] || ''); });
      setMessageKey('login.success', null, 'success');
      try { await new Promise(r => setTimeout(r, 60)); } catch(_){}
      window.location.href = window.ThemeState?.withTheme?.('index.html') || 'index.html';
    }, 'login.failed', 'login.failedRetry');
  });
}

// 注册功能
const registerBtn = document.getElementById('register-button');
if (registerBtn) {
  registerBtn.addEventListener('click', async function () {
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    if (!username || !password) { setMessageKey('register.needUserPass', null, 'error'); return; }
    await postForm('/register', { username, password }, (data) => {
      if (data && data.message) { setMessage(data.message, 'success'); }
      else { setMessageKey('register.success', null, 'success'); }
    }, 'register.fail', 'register.failRetry');
  });
}
