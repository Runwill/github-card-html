const STORAGE_KEY = 'card_token_detail_close_on_return';
const TOGGLE_ID = 'token-detail-close-toggle';

function shouldCloseOnReturn() {
  try { return localStorage.getItem(STORAGE_KEY) === 'true'; } catch (_) { return false; }
}

function setCloseOnReturn(enabled) {
  const value = enabled === true;
  try { localStorage.setItem(STORAGE_KEY, String(value)); } catch (_) {}
  syncToggle();
}

function translated(key, fallback) {
  try { return typeof window.t === 'function' ? window.t(key) : fallback; } catch (_) { return fallback; }
}

function syncToggle() {
  const button = document.getElementById(TOGGLE_ID);
  if (!button) return;
  const enabled = shouldCloseOnReturn();
  const value = translated(enabled ? 'common.yes' : 'common.no', enabled ? '是' : '否');
  button.textContent = value;
  button.setAttribute('aria-pressed', String(enabled));
}

function bindToggle() {
  const button = document.getElementById(TOGGLE_ID);
  if (!button) return;
  button.addEventListener('click', () => setCloseOnReturn(!shouldCloseOnReturn()));
  syncToggle();
}

window.TokenDetailPreferences = Object.assign(window.TokenDetailPreferences || {}, {
  shouldCloseOnReturn,
  setCloseOnReturn
});

window.addEventListener('i18n:changed', syncToggle);
window.addEventListener('storage', event => event.key === STORAGE_KEY && syncToggle());

const ready = window.partialsReady instanceof Promise ? window.partialsReady : Promise.resolve();
ready.then(bindToggle);
