  const titles=['程序','技能','牌库','将池','草稿','词元','权限','对局'];
  const changeTitle=n=> document.title='Document丨'+(titles[n]||'');
  const isAdmin=()=> !!window.TokensPerm?.API?.isAdmin?.();
  const getTabPanelId=link=> link?.dataset?.tabsTarget || null;
  const isAdminPanel=panelId=> panelId==='panel_tokens' || panelId==='panel_permissions';
  const getActivePanelId=(fallback)=> document.querySelector('.tabs-panel.is-active')?.id || getTabPanelId(document.querySelector('#main-tabs .tabs-title.is-active a')) || fallback || null;
  const isPanelActive=(panelId)=>{ const activeId = panelId && getActivePanelId(); return !panelId || !activeId || activeId === (panelId[0] === '#' ? panelId.slice(1) : panelId); };
  const selectPanel=(panelId)=>{
    const id = String(panelId || '').replace(/^#/, '');
    if(!id) return false;
    const link = Array.from(document.querySelectorAll('#main-tabs a.title-a')).find(a=> getTabPanelId(a) === id);
    if(link){ link.click(); return true; }
    try{ $("#main-tabs").foundation('selectTab', id, 1); return true; }catch(_){ return false; }
  };
  const startupPanel=()=>{
    try { return new URL(window.location.href).searchParams.get('openPanel') || ''; } catch(_) { return ''; }
  };
  const syncNavIndicator=()=>{
    const tabs = document.getElementById('main-tabs');
    const indicator = tabs?.querySelector('.workspace-nav-indicator');
    const link = tabs?.querySelector('.tabs-title.is-active > .title-a');
    if(!tabs || !indicator || !link || getComputedStyle(link).display === 'none'){
      indicator?.classList.remove('is-ready');
      return;
    }
    const width = indicator.offsetWidth;
    const x = link.offsetLeft + (link.offsetWidth - width) / 2;
    tabs.style.setProperty('--nav-indicator-x', x.toFixed(2) + 'px');
    indicator.classList.add('is-ready');
  };
  const revealActiveTab=()=>{
    const tabs = document.getElementById('main-tabs');
    const sidebar = document.getElementById('sidebar');
    const link = tabs?.querySelector('.tabs-title.is-active > .title-a');
    if(!tabs || !sidebar || !link || sidebar.scrollWidth <= sidebar.clientWidth) return;
    const target = link.offsetLeft + link.offsetWidth / 2 - sidebar.clientWidth / 2;
    sidebar.scrollLeft = Math.max(0, Math.min(target, sidebar.scrollWidth - sidebar.clientWidth));
  };
  const scheduleNavIndicator=(reveal=false)=> requestAnimationFrame(()=> requestAnimationFrame(()=>{
    if(reveal) revealActiveTab();
    syncNavIndicator();
  }));

  whenReady(()=>{
    document.querySelectorAll('#main-tabs a.title-a').forEach((a,idx)=>{
      a.addEventListener('click',e=>{
        const panelId=getTabPanelId(a);
        if(isAdminPanel(panelId) && !isAdmin()) { e.preventDefault(); return; }
        if(panelId==='panel_tokens'){
          window.tokensAdmin?.renderTokensDashboard && window.tokensAdmin.renderTokensDashboard();
        }
        if(panelId==='panel_permissions'){
          // 打开权限面板时渲染列表：若已预渲染过且存在行，则不重复触发，避免二次动画/重排
          const list = document.getElementById('perm-list');
          const hasRow = !!(list && list.querySelector && list.querySelector('.approval-row'));
          if(window.TokensPerm?.renderPermissionsPanel && !hasRow){ window.TokensPerm.renderPermissionsPanel(''); }
        }
        if(panelId==='panel_character' || panelId==='panel_skill'){
          requestAnimationFrame(()=> window.SharedSearch?.mountToPanel?.('#' + panelId));
        }
        if(panelId==='panel_draft'){
          requestAnimationFrame(()=>{
            window.draftPanel?.autosize && window.draftPanel.autosize();
            window.CardEditor?.Panel?.renderAll && window.CardEditor.Panel.renderAll(false);
          });
        }
        changeTitle(idx);
        scheduleNavIndicator(true);
      });
    });
    const header = document.getElementById('header');
    const mainTabs = document.getElementById('main-tabs');
    if(header){
      let lastSwitch = 0;
      header.addEventListener('wheel', e => {
        const now = Date.now();
        if(now - lastSwitch < 150) return; 

        if(Math.abs(e.deltaY) < 10) return;

        e.preventDefault();

        const tabs = Array.from(document.querySelectorAll('#main-tabs .tabs-title'));
        const activeIndex = tabs.findIndex(tab => tab.classList.contains('is-active'));
        if(activeIndex === -1) return;

        const isTabAccessible = (tab) => {
          const link = tab.querySelector('a');
          if(!link) return false;
          // 简单的可见性检查，如果被display:none隐藏则跳过
          if(getComputedStyle(tab).display === 'none') return false;

          const panelId = getTabPanelId(link);
            if(isAdminPanel(panelId)) {
              return isAdmin();
          }
          return true;
        };

        const direction = e.deltaY > 0 ? 1 : -1;
        let nextIndex = activeIndex;
        
        // 查找下一个可用的 tab
        for(let i = 0; i < tabs.length; i++) {
          nextIndex = (nextIndex + direction + tabs.length) % tabs.length;
            
            if(isTabAccessible(tabs[nextIndex])) {
                break;
            }
        }

        if(nextIndex !== activeIndex) {
            const link = tabs[nextIndex].querySelector('a');
            if(link) {
                lastSwitch = now;
                link.click();
          }
        }
      }, { passive: false });

    }
    if(mainTabs && typeof jQuery !== 'undefined') jQuery(mainTabs).on('change.zf.tabs', scheduleNavIndicator);
    if(mainTabs && typeof ResizeObserver !== 'undefined') new ResizeObserver(scheduleNavIndicator).observe(mainTabs);
    window.addEventListener('resize', scheduleNavIndicator);
    window.addEventListener('i18n:changed', scheduleNavIndicator);
    scheduleNavIndicator();
    requestAnimationFrame(()=>{
      const panelId = startupPanel();
      if(panelId) selectPanel(panelId);
    });
  });
  window.TabsUI = Object.assign(window.TabsUI || {}, { changeTitle, getTabPanelId, getActivePanelId, isPanelActive, selectPanel, syncNavIndicator });
