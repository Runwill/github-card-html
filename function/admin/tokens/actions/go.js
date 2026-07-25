  // tokens/actions/go
  // “跳转”按钮：优先滚动到各面板目标，失败再回退到 .html 链接

  const T = window.tokensAdmin;

  function tryScroll(method, ...args) {
    const actions = window.scrollActions;
    if (!actions || typeof actions[method] !== 'function') return false;
    actions[method](...args, { behavior: 'smooth', stop: true });
    return true;
  }

  function bindGo(rootEl) {
    if (rootEl.__goDocBound) return;
    rootEl.__goDocBound = true;

    rootEl.addEventListener('click', function (ev) {
      const detailBtn = ev.target && ev.target.closest ? ev.target.closest('.btn-token-detail') : null;
      if (detailBtn) {
        const card = detailBtn.closest('.token-card[data-coll][data-id]');
        if (!card) return;
        const coll = card.getAttribute('data-coll');
        const id = card.getAttribute('data-id');
        if (typeof window.openTokenDetail === 'function') {
          window.openTokenDetail(coll, id, { sourcePanel: 'panel_tokens' });
        } else if (typeof T.buildTokenDetailUrl === 'function') {
          const url = T.buildTokenDetailUrl(coll, id, { sourcePanel: 'panel_tokens' });
          const opened = window.open(url, '_blank');
          if (!opened) window.location.href = url;
        }
        return;
      }

      const btn = ev.target && ev.target.closest ? ev.target.closest('.btn-go-doc') : null;
      if (!btn) return;

      const card = btn.closest('.token-card[data-coll][data-id]');
      if (!card) return;

      const coll = card.getAttribute('data-coll');
      const id = card.getAttribute('data-id');
      const doc = T.findDocInState(coll, id) || {};

      // 1) 面板内定位（术语/牌/武将/技能）
      try {
        if (coll === 'term-fixed' || coll === 'term-dynamic') {
          const tag = (doc && typeof doc.en === 'string') ? doc.en : null;
          if (tag && tryScroll('scrollToTagAndFlash', 'panel_term', tag)) return;
        }

        if (coll === 'card') {
          const tagSel = (doc && typeof doc.en === 'string') ? (doc.en + '.scroll') : null;
          if (tagSel && tryScroll('scrollToSelectorAndFlash', 'panel_card', tagSel)) return;
        }

        if (coll === 'character') {
          const cls = (doc && (typeof doc.id === 'number' || typeof doc.id === 'string')) ? ('characterID' + String(doc.id)) : null;
          if (cls && tryScroll('scrollToClassWithCenter', 'panel_character', cls, '.container')) return;
        }

        if (coll === 'skill') {
          const skillClass = (doc && typeof doc.name === 'string') ? doc.name : null;
          if (skillClass && tryScroll('scrollToClassAndFlash', 'panel_skill', skillClass)) return;
        }
      } catch (_) {}

      // 2) 回退：打开 doc 中的 .html 链接
      const findHtml = (o) => {
        try {
          if (!o || typeof o !== 'object') return null;
          if (typeof o.html === 'string' && /\.html(\?|#|$)/i.test(o.html)) return o.html;
          const stack = [o];
          const seen = new Set();
          while (stack.length) {
            const cur = stack.pop();
            if (!cur || typeof cur !== 'object' || seen.has(cur)) continue;
            seen.add(cur);
            for (const k of Object.keys(cur)) {
              const v = cur[k];
              if (typeof v === 'string' && /\.html(\?|#|$)/i.test(v)) return v;
              if (v && typeof v === 'object') stack.push(v);
            }
          }
          return null;
        } catch (_) { return null; }
      };

      const hrefRaw = findHtml(doc);
      if (!hrefRaw) {
        try { T.showToast(window.t('tokens.go.notFound')); } catch (_) {}
        return;
      }

      try {
        let url = String(hrefRaw).trim();
        if (!/^https?:\/\//i.test(url)) {
          if (url.startsWith('./') || url.startsWith('/')) {
            // keep
          } else if (/^[\w-]+\.html(\?|#|$)/i.test(url)) {
            url = './pages/' + url;
          }
        }
        window.open(url, '_blank');
      } catch (e) {
        alert(e.message || window.t('tokens.go.openFailed'));
      }
    });
  }

  Object.assign(window.tokensAdmin, { bindGo });
