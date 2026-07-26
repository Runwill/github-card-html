  // tokens/utils
  // 常用工具：HTML 转义、按路径设置/删除、颜色工具
import { esc } from '../log_utils.js?v=202607261639';

  window.tokensAdmin = window.tokensAdmin || {};

  function showToast(message, type) {
    if (typeof window.showToast === 'function') window.showToast(message, type);
  }

  // 通过 a.b.c 或 a.0.b 路径设置值
  function setByPath(obj, path, value) {
    if (!obj || !path) return;
    const segs = String(path).split('.');
    let cur = obj;
    for (let i = 0; i < segs.length; i++) {
      const k = segs[i];
      const last = i === segs.length - 1;
      const isIdx = /^\d+$/.test(k);
      if (last) {
        if (isIdx) { if (!Array.isArray(cur)) return; cur[Number(k)] = value; }
        else { cur[k] = value; }
      } else {
        const nextKey = segs[i + 1];
        const nextIsIdx = /^\d+$/.test(nextKey);
        if (isIdx) {
          const idx = Number(k);
          if (!Array.isArray(cur)) return;
          if (cur[idx] == null) cur[idx] = nextIsIdx ? [] : {};
          cur = cur[idx];
        } else {
          if (cur[k] == null) cur[k] = nextIsIdx ? [] : {};
          cur = cur[k];
        }
      }
    }
  }

  // 通过路径删除字段/元素
  function deleteFieldInDocByPath(obj, path) {
    if (!obj || !path) return;
    const segs = String(path).split('.');
    let cur = obj;
    for (let i = 0; i < segs.length - 1; i++) {
      const k = segs[i];
      const isIdx = /^\d+$/.test(k);
      cur = isIdx ? cur[Number(k)] : cur[k];
      if (cur == null) return;
    }
    const last = segs[segs.length - 1];
    if (/^\d+$/.test(last)) {
      if (Array.isArray(cur)) cur.splice(Number(last), 1);
    } else {
      if (cur && Object.prototype.hasOwnProperty.call(cur, last)) delete cur[last];
    }
  }

  // 颜色获取与亮色混合
  const getAccent = (o) => {
    const v = (o && typeof o.color === 'string') ? o.color.trim() : '';
    if (!v) return null;
    if (/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(v)) return v;
    if (/^[a-zA-Z]+$/.test(v)) return v;
    return null;
  };

  const HIDE_KEYS = new Set(['_id', '__v', '_v', 'py', 'pyAbbr', 'pyLabel', 'pyLabelAbbr']);
  function stripHidden(v){
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(stripHidden);
    const o = {};
    for (const k of Object.keys(v)) { if (!HIDE_KEYS.has(k)) o[k] = stripHidden(v[k]); }
    return o;
  }

  Object.assign(window.tokensAdmin, { esc, showToast, setByPath, deleteFieldInDocByPath, getAccent, HIDE_KEYS, stripHidden });
