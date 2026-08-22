// tokens/ui/render
// 渲染类型导航、各集合区块与卡片；绑定操作；对接搜索/收起/展开状态
  const T = window.tokensAdmin;
  const { state } = T;
  const { esc, getAccent } = T;
  const { apiJson, COLLECTIONS, COLLECTION_TYPES, getAuth } = T;
  const { filterByQuery, HIDE_KEYS } = T;

  const isPlainObject = (value) => value && typeof value === 'object' && !Array.isArray(value);
  function isShallowObjectArray(value){
    return Array.isArray(value) && value.length > 0 && value.every(item =>
      isPlainObject(item) &&
      Object.values(item).every(field => field == null || typeof field !== 'object')
    );
  }
  function isShallowSegmentArray(key, value){
    return (key === 'part' || key === 'parts') && isShallowObjectArray(value);
  }
  function isShallowAliasArray(key, value){
    return key === 'epithet' && isShallowObjectArray(value);
  }

  function syncActiveTypeFromUrl(){
    if(state.__activeTypeUrlInitialized) return;
    state.__activeTypeUrlInitialized = true;
    try{
      const requested = new URL(window.location.href).searchParams.get('tokenType');
      state.activeType = requested && COLLECTIONS[requested] ? requested : null;
    }catch(_){ }
  }

  function syncActiveTypeUrl(){
    try{
      const url = new URL(window.location.href);
      if(state.activeType) url.searchParams.set('tokenType', state.activeType);
      else url.searchParams.delete('tokenType');
      window.history.replaceState(window.history.state, '', url);
    }catch(_){ }
  }

  // 以键值对树形形式渲染对象；支持缩略模式
  function renderKV(obj, accent=null, basePath='', hiddenRootKeys=null){
    const isObj=isPlainObject;
    if(!obj || typeof obj!=='object'){
      const bp=esc(basePath);
      return `<div class="kv-row" data-path="${bp}"><div class="kv-key">value</div><div class="kv-val" data-path="${bp}" data-type="${typeof obj}">${esc(obj)}</div><div class="kv-actions"><button class="btn-inline-action btn-del">删除</button></div></div>`;
    }
    
    // 缩略模式新规则：
    // 1. 默认全部展开（不再折叠数组/对象）
    // 2. 若当前层级包含 cn 或 epithet，则隐藏 en
    // 3. 始终隐藏 color
    // 4. 隐藏数组索引标识 (#n, [n])
    const hideEn = state.compactMode && (Object.prototype.hasOwnProperty.call(obj, 'cn') || Object.prototype.hasOwnProperty.call(obj, 'epithet'));

    const parts=[];
    for(const k of Object.keys(obj)){
      if(HIDE_KEYS.has(k)) continue;
      if(!basePath && hiddenRootKeys && hiddenRootKeys.has(k)) continue;
      
      if(state.compactMode){
        if(k === 'color') continue;
        if(hideEn && k === 'en') continue;
      }

      const v=obj[k];
      const curPath = basePath? `${basePath}.${k}`: k;
      
      // 缩略模式下隐藏特定键的标签/标题
      const hideLabel = state.compactMode && (k === 'epithet' || k === 'part' || k === 'parts');

      if(Array.isArray(v)){
        if(!basePath && isShallowSegmentArray(k, v)){
          const items = v.map((item, idx) => {
            const idxHtml = state.compactMode ? '' : `<div class="arr-index token-sequence__index">#${idx}</div>`;
            return `<div class="arr-item token-sequence__item">${idxHtml}<div class="token-card-enter token-sequence__enter"><div class="token-sequence__segment">${renderKV(item, accent, `${curPath}.${idx}`)}</div></div></div>`;
          }).join('');
          const style = accent? ` style="--token-accent:${esc(accent)}"`: '';
          const titleHtml = hideLabel ? '' : `<div class="nest-title token-sequence__title">${esc(k)} [${v.length}]</div>`;
          parts.push(`<div class="nest-block token-sequence"${style}>${titleHtml}<div class="nest-body token-sequence__track">${items}</div></div>`);
          continue;
        }
        if(!basePath && isShallowAliasArray(k, v)){
          const items = v.map((item, idx) =>
            `<div class="token-card-enter token-aliases__enter"><div class="token-aliases__item">${renderKV(item, accent, `${curPath}.${idx}`)}</div></div>`
          ).join('');
          const style = accent? ` style="--token-accent:${esc(accent)}"`: '';
          const titleHtml = hideLabel ? '' : `<div class="nest-title token-aliases__title">${esc(k)}</div>`;
          parts.push(`<div class="nest-block token-aliases"${style}>${titleHtml}<div class="nest-body token-aliases__track">${items}</div></div>`);
          continue;
        }
        // 缩略模式下也展开
        const items = v.map((it, idx)=>{
          if(isObj(it) || Array.isArray(it)){
            const style = accent? ` style=\"--token-accent:${esc(accent)}\"`: '';
            const idxHtml = state.compactMode ? '' : `<div class="arr-index">#${idx}</div>`;
            return `<div class="arr-item">${idxHtml}<div class="token-card-enter"><div class="token-card"${style}>${renderKV(it, accent, `${curPath}.${idx}`)}</div></div></div>`;
          }
          const keyHtml = state.compactMode ? '' : `<div class="kv-key">[${idx}]</div>`;
          return `<div class="kv-row" data-path="${esc(curPath)}.${idx}">${keyHtml}<div class="kv-val" data-path="${esc(curPath)}.${idx}" data-type="${typeof it}">${esc(it)}</div><div class="kv-actions"><button class="btn-inline-action btn-del">删除</button></div></div>`;
        }).join('');
        const style = accent? ` style=\"--token-accent:${esc(accent)}\"`: '';
        const emptyHtml = '<div class="kv-row"><div class="kv-key">(空)</div><div class="kv-val"></div></div>';
        const titleHtml = hideLabel ? '' : `<div class="nest-title">${esc(k)} [${v.length}]</div>`;
        parts.push(`<div class="nest-block"${style}>${titleHtml}<div class="nest-body">${items || emptyHtml}</div></div>`);
      } else if (isObj(v)){
        // 缩略模式下也展开
        const style = accent? ` style=\"--token-accent:${esc(accent)}\"`: '';
        const titleHtml = hideLabel ? '' : `<div class="nest-title">${esc(k)}</div>`;
        parts.push(`<div class="nest-block"${style}>${titleHtml}<div class="nest-body">${renderKV(v, accent, curPath)}</div></div>`);
      } else {
        const keyHtml = hideLabel ? '' : `<div class="kv-key">${esc(k)}</div>`;
        parts.push(`<div class="kv-row" data-path="${esc(curPath)}">${keyHtml}<div class="kv-val" data-path="${esc(curPath)}" data-type="${typeof v}">${esc(v)}</div><div class="kv-actions"><button class="btn-inline-action btn-del">删除</button></div></div>`);
      }
    }
    return parts.join('');
  }
  const tagAttrs=(coll, obj)=>` data-coll="${coll}" data-id="${esc(obj&&obj._id||'')}"`;
  function identityKey(obj){
    if(!obj || typeof obj!=='object') return '';
    return ['cn', 'name', 'en', 'id', '_id'].find(key => {
      const value = obj[key];
      return value !== undefined && value !== null && String(value).trim() !== '';
    }) || '';
  }
  function renderIdentityRow(coll, obj, key, canEdit){
    if(!key) return '';
    const value = obj[key];
    return `<div class="kv-row token-card__identity" data-path="${esc(key)}">
      <div class="kv-key">${esc(key)}</div>
      <div class="kv-val token-card__identity-value" data-path="${esc(key)}" data-type="${typeof value}">${esc(value)}</div>
      <div class="token-card__identity-actions">
        <button type="button" class="btn-inline-action btn-token-detail" data-i18n-attr="aria-label,title" data-i18n-aria-label="tokens.toolbar.detail" data-i18n-title="tokens.toolbar.detail" aria-label="查看详情" title="查看详情">↗</button>
        <span class="token-card__toolbar-advanced">
          <button class="btn btn--secondary btn--xs btn-go-doc" data-i18n="tokens.toolbar.go"></button>
          <button class="btn btn--secondary btn--xs btn-edit-doc" data-i18n="tokens.toolbar.editDoc"></button>
          <button class="btn btn--danger btn--lift btn--xs btn-del-doc${canEdit? '':' is-disabled'}" data-i18n="tokens.toolbar.deleteDoc"></button>
        </span>
      </div>
    </div>`;
  }
  function cardLayout(obj){
    if(!obj || typeof obj !== 'object') return 'compact';
    const visibleKeys = Object.keys(obj).filter(key => !HIDE_KEYS.has(key));
    const segmentKey = visibleKeys.find(key => isShallowSegmentArray(key, obj[key]));
    const aliasKey = visibleKeys.find(key => isShallowAliasArray(key, obj[key]));
    const hasStructuredValue = visibleKeys.some(key => {
      const value = obj[key];
      return value && typeof value === 'object' && key !== segmentKey && key !== aliasKey;
    });
    if(hasStructuredValue || visibleKeys.length > 6) return 'wide';
    if(segmentKey){
      const segmentCount = obj[segmentKey].length;
      if(segmentCount >= 3) return 'wide';
      if(segmentCount === 2) return 'medium';
    }
    return 'compact';
  }
  // 词元身份只在首行表达一次，其余区域继续渲染可编辑属性树。
  function cardShell(coll, obj, innerHtml){
    const col=getAccent(obj);
    const style= col? ` style="--token-accent:${esc(col)}"`: '';
    const { canEdit }=getAuth();
    const key = identityKey(obj);
    return `<div class="token-card" data-layout="${cardLayout(obj)}"${style}${tagAttrs(coll,obj)}>${renderIdentityRow(coll,obj,key,canEdit)}${innerHtml}</div>`;
  }
  const renderCollectionItem = (coll, doc)=> {
    const key = identityKey(doc);
    const layout = cardLayout(doc);
    return `<div class="token-card-enter" data-layout="${layout}">${cardShell(coll, doc, renderKV(doc, getAccent(doc), '', key ? new Set([key]) : null))}</div>`;
  };
  function hasLoadedDashboardData(){
    const data = state.data;
    if(!data) return false;
    return COLLECTION_TYPES.every(type => {
      if(type === 'skill') return ['s0','s1','s2'].every(key => Array.isArray(data[key]));
      const conf = COLLECTIONS[type];
      return conf && Array.isArray(data[conf.key]);
    });
  }
  // 拉取集合数据（含技能三强度合并）并缓存于 state
  async function getCollectionData(collection){
    try{
      const conf=COLLECTIONS[collection];
      if(!conf) return [];
      if(collection==='skill'){
        // unified single fetch
        if(!state.data.s0 || !state.data.s1 || !state.data.s2){
          const all = await apiJson('/skill');
          const bucket = (arr, n)=> (arr||[]).filter(s=> Number(s && s.strength)===n);
          state.data.s0 = bucket(all,0);
          state.data.s1 = bucket(all,1);
          state.data.s2 = bucket(all,2);
        }
        return [].concat(state.data.s0||[], state.data.s1||[], state.data.s2||[]);
      }
      if(!state.data[conf.key]){ const arr= await apiJson(conf.url); state.data[conf.key]=arr||[]; }
      return state.data[conf.key]||[];
    }catch(_){ return []; }
  }
  // 区段：抬头（数量、展开按钮）+ 列表（首屏+更多）
  function section(type,titleKey,items,renderItem){
    const id='sec-'+Math.random().toString(36).slice(2,8);
    const total=Array.isArray(items)? items.length: 0;
    const markedOpen = !!(state.openTypes && state.openTypes.has && state.openTypes.has(type));
    const shouldPreOpen= ((state.activeType===type) || markedOpen) && total>1;
    const allItemsHtml=(items||[]).map(renderItem).join('');
    const collapsedAreaHtml = (total>1)? '': (allItemsHtml || '<div class="tokens-empty" data-i18n="common.empty"></div>');
  return `<div class="tokens-section" data-type="${type}"><div class="tokens-section__header"><div class=\"tokens-section__title\"><span data-i18n="${titleKey}"></span> <span class=\"count-badge\">(${total})</span></div><div class=\"tokens-section__ops\"><button class=\"btn btn--secondary btn--sm\" onclick=\"window.tokensAdmin.tokensOpenCreate('${type}')\" data-i18n="tokens.section.new"></button>${total>1? `<button id=\"btn-${id}\" class=\"btn btn--secondary btn--sm expand-btn${shouldPreOpen? ' is-expanded':''}\" onclick=\"window.tokensAdmin.toggleTokensSection('${id}')\" data-i18n="${shouldPreOpen? 'common.collapse':'common.expand'}"></button>`: ''}</div></div><div id="${id}" data-type="${type}" data-expanded="${shouldPreOpen? '1':'0'}" class="tokens-section__body"><div class="token-list">${collapsedAreaHtml}</div>${total>1? `<div id=\"more-${id}\" class=\"js-more collapsible tokens-section__more${shouldPreOpen? ' is-open':''}\"><div class=\"token-list\">${allItemsHtml}</div></div>`: ''}</div></div>`;
  }
  let renderInFlight = null;

  async function renderTokensDashboard(forceReload=false){
    if(renderInFlight) return renderInFlight;
    const request = renderTokensDashboardPass(forceReload);
    renderInFlight = request;
    try{ return await request; }
    finally{ if(renderInFlight === request) renderInFlight = null; }
  }

  async function renderTokensDashboardPass(forceReload=false){
    const summaryEl=document.getElementById('tokens-summary');
    const contentEl=document.getElementById('tokens-content');
  if(!summaryEl||!contentEl) return;
  syncActiveTypeFromUrl();
  if(!summaryEl.__initialized||forceReload){ summaryEl.innerHTML='<div class="tokens-status tokens-status--loading" data-i18n="tokens.status.loading"></div>'; window.i18n?.applySafe?.(summaryEl); }
    contentEl.innerHTML='';
    const { canEdit }=getAuth();
    try{
      // 需要时并行拉取所有集合
      if(!hasLoadedDashboardData() || forceReload){
        const [termFixed, termDynamic, cards, characters, allSkills] = await Promise.all([
          apiJson('/term-fixed'),
          apiJson('/term-dynamic'),
          apiJson('/card'),
          apiJson('/character'),
          apiJson('/skill')
        ]);
        const bucket = (arr, n)=> (arr||[]).filter(s=> Number(s && s.strength)===n);
        state.data={
          termFixed,
          termDynamic,
          cards,
          characters,
          s0: bucket(allSkills,0),
          s1: bucket(allSkills,1),
          s2: bucket(allSkills,2)
        };
      }
  const { termFixed, termDynamic, cards, characters, s0, s1, s2 } = state.data;
  const skills = [].concat(s0 || [], s1 || [], s2 || []);
  const dataByType = {
    'term-fixed': termFixed,
    'term-dynamic': termDynamic,
    card: cards,
    character: characters,
    skill: skills
  };
  const collectionTiles = COLLECTION_TYPES.map(type => ({
    type,
    i18nKey: COLLECTIONS[type].summaryKey,
    value: Array.isArray(dataByType[type]) ? dataByType[type].length : 0
  }));
  const tiles = [{
    type: 'all',
    i18nKey: 'tokens.summary.all',
    value: collectionTiles.reduce((sum, tile) => sum + tile.value, 0)
  }, ...collectionTiles];
  const isTileActive = type => type === 'all' ? !state.activeType : state.activeType === type;
  if (!summaryEl.__initialized || forceReload) {
    summaryEl.innerHTML = tiles.map(tile => {
      const active = isTileActive(tile.type) ? ' is-active' : '';
      const dim = state.activeType && !isTileActive(tile.type) ? ' is-dim' : '';
      return `<button type="button" class="type-tile${active}${dim}" data-type="${tile.type}" aria-pressed="${isTileActive(tile.type)}"><span class="type-tile__label" data-i18n="${tile.i18nKey}"></span><span class="type-tile__value">${tile.value}</span></button>`;
    }).join('');
    window.i18n?.applySafe?.(summaryEl);
    summaryEl.__initialized = true;
  } else {
    const tileMap = new Map(tiles.map(tile => [tile.type, tile]));
    summaryEl.querySelectorAll('.type-tile').forEach(node => {
      const type = node.getAttribute('data-type');
      const conf = tileMap.get(type);
      if (!conf) return;
      const active = isTileActive(type);
      node.classList.toggle('is-active', active);
      node.classList.toggle('is-dim', Boolean(state.activeType && !active));
      node.setAttribute('aria-pressed', active ? 'true' : 'false');
      const value = node.querySelector('.type-tile__value');
      if (value) value.textContent = String(conf.value);
    });
  }
  const q = state.q;
  const visibleTypes = state.activeType && COLLECTIONS[state.activeType]
    ? [state.activeType]
    : COLLECTION_TYPES;
  contentEl.innerHTML = visibleTypes.map(type => {
    const collection = COLLECTIONS[type];
    const items = Array.isArray(dataByType[type]) ? filterByQuery(dataByType[type], q) : [];
    return section(type, collection.sectionKey, items, doc => renderCollectionItem(type, doc));
  }).join('') || '<div class="tokens-empty" data-i18n="common.empty"></div>';
  window.i18n?.applySafe?.(contentEl);
  try{
    contentEl.querySelectorAll('.token-card-enter').forEach((el, i) => {
      el.style.setProperty('--enter-delay', Math.min(i, 12) * 40 + 'ms');
    });
  }catch(_){ }

      // 点击区段抬头，等效于点击“展开/收起”按钮
      if(!contentEl.__sectionHeaderToggleBound){
        contentEl.__sectionHeaderToggleBound = true;
        contentEl.addEventListener('click', (ev)=>{
          try{
            const header = ev.target && ev.target.closest ? ev.target.closest('.tokens-section__header') : null;
            if(!header) return;
            // 若点在可交互元素上（按钮/链接/表单等），交由原逻辑处理
            const interactive = ev.target.closest('button, a, input, textarea, select');
            if(interactive) return;
            const section = header.closest('.tokens-section');
            if(!section) return;
            const body = section.querySelector('.tokens-section__body');
            if(!body || !body.id) return;
            // 触发展开/收起
            toggleTokensSection(body.id);
          }catch(_){ }
        });
      }
  // 搜索区初始化（刷新按钮和“详细/缩略”开关）
  window.tokensAdmin.setupSearch && window.tokensAdmin.setupSearch();
  if(!summaryEl.__bindTypeFilter){
    summaryEl.__bindTypeFilter=true;
    summaryEl.addEventListener('click', ev=>{
      const tile=ev.target && ev.target.closest ? ev.target.closest('.type-tile') : null;
      if(!tile) return;
      const type=tile.getAttribute('data-type');
      if(!type) return;
      state.activeType = type === 'all' || state.activeType === type ? null : type;
      syncActiveTypeUrl();
      renderTokensDashboard(false);
    });
  }
  // 行内删除、整卡删除（仅管理员）
  if(canEdit){
        window.tokensAdmin.bindInlineDelete?.(contentEl);
        window.tokensAdmin.bindDeleteDoc?.(contentEl);
      }
  // 行内编辑、Jump 与 编辑弹窗对所有角色开放
  window.tokensAdmin.bindInlineEdit?.(contentEl);
      window.tokensAdmin.bindGo?.(contentEl);
    window.tokensAdmin.bindEditDoc?.(contentEl);

    // 只读角色点击删除时给出提示（编辑允许打开但无法保存）
  if(!canEdit && !contentEl.__readonlyToolbarBound){
        contentEl.__readonlyToolbarBound = true;
        contentEl.addEventListener('click', (ev)=>{
          const delBtn = ev.target && ev.target.closest ? ev.target.closest('.btn-del-doc') : null;
      const inlineDel = ev.target && ev.target.closest ? ev.target.closest('.btn-del') : null;
      if(delBtn || inlineDel){
            ev.preventDefault();
            T.showToast(window.t('common.noPermission'));
          }
        });
      }
  }catch(e){ console.error('加载词元数据失败:', e); summaryEl.innerHTML='<div class="tokens-status tokens-status--error" data-i18n="tokens.status.loadFailedWithRefresh"></div>'; window.i18n?.applySafe?.(summaryEl); }
  }
  // 区段展开/收起（带动画 + 状态记忆）
  function toggleTokensSection(baseId){
    try{
      const root=document.getElementById(baseId);
      if(!root) return;
      const type = root.getAttribute('data-type') || (root.closest('.tokens-section') && root.closest('.tokens-section').getAttribute('data-type')) || '';
      const btn=document.getElementById('btn-'+baseId);
      const more=document.getElementById('more-'+baseId) || root.querySelector('.js-more');
      if(!more) return;
      const expanded=root.getAttribute('data-expanded')==='1';
  const setBtn=(isOpen)=>{ if(btn){ btn.setAttribute('data-i18n', isOpen? 'common.collapse':'common.expand'); window.i18n?.applySafe?.(btn); btn.classList.toggle('is-expanded', isOpen); } };
      if(!expanded){
        more.style.display='block';
        window.CollapsibleAnim.openCollapsible(more);
        root.setAttribute('data-expanded','1');
        setBtn(true);
        if(type){ try{ state.openTypes.add(type); }catch(_){ } }
      } else {
        window.CollapsibleAnim.closeCollapsible(more);
        window.CollapsibleAnim.onTransitionEnd(more, ()=>{ more.style.display='none'; }, 450);
        root.setAttribute('data-expanded','0');
        setBtn(false);
        if(type){ try{ state.openTypes.delete(type); }catch(_){ } }
      }
    }catch(_){ }
  }
  function tokensRefresh(){ state.data={}; renderTokensDashboard(true); }
  async function tokensOpenCreate(collection){ try{ const dataArr= await getCollectionData(collection); const variants= computeCollectionVariants(collection, dataArr||[]); if(variants && variants.length>0){ window.tokensAdmin.showCreateModal(collection, null, variants[0].tpl, variants); return; } const shape = await apiJson(`/tokens/shape?collection=${encodeURIComponent(collection)}`, { auth:true }); const tpl = window.tokensAdmin.buildTemplate(collection, shape); window.tokensAdmin.showCreateModal(collection, shape, tpl, null); }catch(e){ alert(e.message || '获取结构失败'); } }
  function computeCollectionVariants(collection, arr){ const map=new Map(); for(const doc of (Array.isArray(arr)? arr:[])){ const schema=window.tokensAdmin.deriveSchema(doc||{}); const sig=window.tokensAdmin.schemaSignature(schema); let cur=map.get(sig); if(!cur){ cur={schema, count:0, samples:[]}; map.set(sig, cur); } cur.count+=1; if(cur.samples.length<3) cur.samples.push(doc); } const list= Array.from(map.values()).map((it,idx)=>{ const base=window.tokensAdmin.skeletonFromSchema(it.schema); const tpl=base; const hints= window.tokensAdmin.flattenHintsFromSchema(it.schema); return { id:`scheme-${idx+1}`, count:it.count, schema:it.schema, tpl, hints, samples:it.samples }; }); list.sort((a,b)=>{ const ak=a.hints.length, bk=b.hints.length; if(bk!==ak) return bk-ak; return b.count-a.count; }); return list; }
  Object.assign(window.tokensAdmin, { renderTokensDashboard, toggleTokensSection, tokensRefresh, tokensOpenCreate });
