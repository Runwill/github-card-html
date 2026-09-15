import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,List,MagnifyingGlass,User,SunDim,Translate,X} from '@phosphor-icons/react';
import {initializeLegacy,loadCollection,buildCharacterMarkup,buildSummaryMarkup,characterSkills,enhanceRoot,installLocatorAdapter} from './legacy.js';
import {createSurface,createMotion,geometry,identityPosition,identityOpacity,ringPose,smooth} from './motion.js';
import {copy} from './copy.js';

const asset=name=>`${import.meta.env.BASE_URL}${name}`;
const themes=['light','dark','suya','elegant'];
const normalize=value=>String(value||'').toLowerCase().replace(/[\s/·，,]+/g,'');
async function prepare(data) {
  const records=await Promise.all(data.characters.map(async character=>{
    const detail=document.createElement('div');detail.className='character-document';detail.innerHTML=buildCharacterMarkup(character,data.skills);
    const summary=document.createElement('div');summary.className='identity-copy';
    summary.innerHTML=`<div class="identity-name"><characterName class="characterID${character.id}"></characterName></div><div class="identity-meta"><div class="identity-health"><health epithet="0"></health> ${Number(character.health)||0}</div><div class="identity-skills">${buildSummaryMarkup(character,data.skills)}</div></div>`;
    const epithet=document.createElement('div');epithet.innerHTML=character.title||'';
    await Promise.all([enhanceRoot(detail,data.skillUrl),enhanceRoot(summary,data.skillUrl),enhanceRoot(epithet,data.skillUrl)]);
    const search=normalize([character.id,character.name,character.title,character.py,character.pyAbbr,detail.textContent,...characterSkills(character,data.skills).flatMap(({skill})=>[skill.name,skill.pyLabel,skill.pyLabelAbbr])].join(' '));
    return {character,detail,summary,epithet,search};
  }));
  return {...data,records};
}
function HtmlIsland({node,className=''}) {
  const ref=useRef(null);
  useLayoutEffect(()=>{if(ref.current){ref.current.replaceChildren(...(node?[node]:[]));if(node)window.i18n?.apply?.(node);}},[node]);
  return <div className={className} ref={ref}/>;
}
export function App() {
  const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [selected,setSelected]=useState(null),[query,setQuery]=useState(''),[reading,setReading]=useState(false);
  const [language,setLanguage]=useState(localStorage.getItem('lang')==='en'?'en':'zh');
  const [theme,setTheme]=useState(new URL(location.href).searchParams.get('theme')||localStorage.getItem('theme')||'system');
  const [epoch,setEpoch]=useState(0),[surfaceFailed,setSurfaceFailed]=useState(false);
  const stage=useRef(null),canvas=useRef(null),motion=useRef(null),surface=useRef(null),layout=useRef(null);
  const ids=useRef([]),live=useRef({}),searchRef=useRef(null),request=useRef(0),navigation=useRef(0),pendingFocus=useRef(null);
  const t=copy(language),filtered=data?.records.filter(r=>r.search.includes(normalize(query)))||[];
  const selectedIndex=filtered.length?Math.max(0,filtered.findIndex(r=>r.character.id===selected)):-1,current=filtered[selectedIndex];
  const page=Math.floor(Math.max(0,selectedIndex)/6),visible=filtered.slice(page*6,page*6+6);
  live.current={data,current,filtered,reading,query};
  const noSkills=current&&!characterSkills(current.character,data.skills).length;
  useEffect(()=>{
    let active=true;setError('');
    initializeLegacy().then(()=>loadCollection(Number(localStorage.getItem('strength'))||0)).then(prepare).then(result=>{
      if(active){setData(result);setSelected(result.records[0]?.character.id);}
    }).catch(()=>{if(active)setError('failed');});
    return ()=>{active=false;};
  },[epoch]);
  useEffect(()=>{
    const render=p=>{
      const g=layout.current;if(!g||!stage.current)return;
      const pose=ringPose(g,g.compact?1:p);
      stage.current.style.setProperty('--progress',p);
      stage.current.style.setProperty('--browse-opacity',Math.max(0,1-p*2.4));
      stage.current.style.setProperty('--reader-opacity',smooth((p-.6)/.4));
      stage.current.style.setProperty('--reader-shift',`${Math.max(0,pose.y+pose.radius-g.band)+(1-p)*44}px`);
      stage.current.style.setProperty('--reader-display',p===0?'none':'block');
      surface.current?.draw(g,p);
      stage.current.style.setProperty('--ring-x',`${pose.x-pose.radius}px`);
      stage.current.style.setProperty('--ring-y',`${pose.y-pose.radius}px`);
      stage.current.style.setProperty('--ring-size',`${pose.radius*2}px`);
      const footer=stage.current.querySelector('.arc-footer'),secondaryOpacity=identityOpacity(p,false);
      footer.style.opacity=secondaryOpacity;
      footer.inert=secondaryOpacity<.08;
      ids.current.forEach((element,i)=>{
        if(!element)return;
        const selected=element.dataset.selected==='true';
        const position=selected?p:smooth((p-.28)/.36);
        const opacity=g.compact?1:identityOpacity(p,selected);
        const [x,y]=identityPosition(i,g,position);element.style.transform=g.compact?'none':`translate(${x}px,${y}px)`;
        element.style.opacity=opacity;
        element.inert=opacity<.08;
      });
    };
    motion.current=createMotion(render);
    surface.current=createSurface(canvas.current,asset('jade-ring-uv.png'));
    surface.current.ready.then(()=>motion.current?.redraw()).catch(()=>setSurfaceFailed(true));
    const resize=()=>{
      layout.current=geometry(stage.current.clientWidth,window.innerHeight);
      const g=layout.current,pose=ringPose(g,g.compact?1:0),size=g.compact?Math.min(48,Math.max(24,g.height*.073)):Math.min(92,Math.max(48,g.height*.095));
      const gutter=parseFloat(getComputedStyle(stage.current.querySelector('.arc-footer')).paddingLeft);
      const x=g.compact?(g.height>g.width?g.width-gutter-size*1.75:pose.x+pose.radius*.28):pose.x+pose.radius*.12;
      const y=g.compact?pose.y+Math.sqrt(Math.max(0,pose.radius**2-(x+size*.575-pose.x)**2))-size*.45:pose.y-pose.radius*.72;
      stage.current.style.setProperty('--epithet-size',`${size}px`);
      stage.current.style.setProperty('--epithet-x',`${x}px`);
      stage.current.style.setProperty('--epithet-y',`${y}px`);
      stage.current.style.setProperty('--read-band',`${layout.current.band}px`);
      stage.current.dataset.compact=String(layout.current.compact);motion.current.redraw();
    };
    const observer=new ResizeObserver(resize);observer.observe(document.documentElement);resize();
    return ()=>{observer.disconnect();motion.current?.dispose();surface.current?.dispose();};
  },[]);
  useLayoutEffect(()=>motion.current?.redraw(),[data,query,page,selected]);
  useLayoutEffect(()=>{
    if(pendingFocus.current===null)return;
    stage.current.querySelector(`[data-testid="badge-${pendingFocus.current}"]`)?.focus({preventScroll:true});
    pendingFocus.current=null;
  },[page,selected]);
  useLayoutEffect(()=>{
    if(!layout.current?.compact||!current)return;
    const track=stage.current.querySelector('.identity-track'),item=stage.current.querySelector(`[data-character-id="${current.character.id}"]`);
    if(item){
      const padding=parseFloat(getComputedStyle(track).paddingLeft);
      track.scrollTo({left:reading?Math.max(0,item.offsetLeft+item.offsetWidth+padding-track.clientWidth):item.offsetLeft-padding,behavior:'instant'});
    }
  },[data,query,page,reading,selected]);
  useEffect(()=>{motion.current?.to(reading?1:0);},[reading]);
  useEffect(()=>{
    if(!data)return;
    return installLocatorAdapter(async id=>{
      if(!live.current.data.records.some(r=>r.character.id===id))return false;
      const generation=++navigation.current;
      if(!live.current.filtered.some(r=>r.character.id===id))setQuery('');
      setSelected(id);setReading(true);
      if(!live.current.reading)window.scrollTo({top:0,behavior:'instant'});
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      if(generation!==navigation.current||!live.current.reading||live.current.current?.character.id!==id)return false;
      await motion.current.to(1);return generation===navigation.current;
    });
  },[data]);
  const select=(id,focus=false)=>{
    if(!live.current.filtered.some(r=>r.character.id===id))return;
    navigation.current++;
    window.scrollActions?.cancel?.();
    pendingFocus.current=focus?id:null;
    if(focus&&id===live.current.current?.character.id){
      stage.current.querySelector(`[data-testid="badge-${id}"]`)?.focus({preventScroll:true});pendingFocus.current=null;
    }
    setSelected(id);
    if(live.current.reading)window.scrollTo({top:0,behavior:'instant'});
  };
  const move=(direction,focus=false)=>{
    const {filtered,current}=live.current,index=filtered.indexOf(current),next=filtered[index+direction];
    if(next)select(next.character.id,focus);
  };
  const open=()=>{navigation.current++;window.scrollTo({top:0,behavior:'instant'});setReading(true);};
  const back=()=>{
    navigation.current++;
    window.scrollActions?.cancel?.();
    window.scrollTo({top:0,behavior:'instant'});setReading(false);
    stage.current.querySelector(`[data-testid="badge-${current?.character.id}"]`)?.focus({preventScroll:true});
  };
  const changeQuery=value=>{
    navigation.current++;
    window.scrollActions?.cancel?.();
    setQuery(value);
    const matches=live.current.data?.records.filter(r=>r.search.includes(normalize(value)))||[];
    if(matches.length&&!matches.some(r=>r.character.id===selected))setSelected(matches[0].character.id);
  };
  useEffect(()=>{
    const handler=e=>{
      if(e.target.closest('input,textarea,select,[contenteditable]'))return;
      if(e.key==='Escape'&&live.current.reading){e.preventDefault();back();}
      else if(e.target.closest('.identity-track')&&['ArrowRight','ArrowLeft','ArrowDown','ArrowUp','Home','End'].includes(e.key)){
        e.preventDefault();
        if(e.key==='Home'||e.key==='End')select((e.key==='Home'?live.current.filtered[0]:live.current.filtered.at(-1))?.character.id,true);
        else move(['ArrowRight','ArrowDown'].includes(e.key)?1:-1,true);
      }
      else if(e.key==='/'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();searchRef.current?.focus();}
    };
    document.addEventListener('keydown',handler);return()=>document.removeEventListener('keydown',handler);
  });
  useEffect(()=>{
    // A wheel gesture changes one identity. Inertia never runs through the whole collection.
    let last=0,total=0,handled=false;
    const wheel=e=>{
      if(layout.current?.compact||live.current.reading||e.ctrlKey||e.metaKey||e.target.closest('header,footer,input,a,[data-token-detail-id]'))return;
      if(e.target.closest('button')&&!e.target.closest('.identity-track'))return;
      if(document.documentElement.scrollHeight>innerHeight+2||!live.current.filtered.length)return;
      const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1);
      if(Math.abs(delta)<Math.abs(e.deltaX))return;
      const now=performance.now();
      if(now-last>180){total=0;handled=false;}last=now;
      e.preventDefault();total+=delta;
      if(!handled&&Math.abs(total)>=32){handled=true;move(Math.sign(total));}
    };
    const element=stage.current;element.addEventListener('wheel',wheel,{passive:false});
    return()=>element.removeEventListener('wheel',wheel);
  },[]);
  const changeEra=async()=>{
    if(busy||!data)return;
    const serial=++request.current;setBusy(true);setError('');
    try{
      const next=await prepare(await loadCollection((Number(data.strength)+1)%3));
      if(serial!==request.current)return;
      const matches=next.records.filter(r=>r.search.includes(normalize(live.current.query)));
      if(!matches.some(r=>r.character.id===live.current.current?.character.id)){
        setSelected(matches[0]?.character.id??live.current.current?.character.id);
        setReading(false);
      }
      localStorage.setItem('strength',String(next.strength));setData(next);
      window.dispatchEvent(new CustomEvent('strength:changed',{detail:{strength:next.strength}}));
    }catch{setError('eraFailed');}finally{if(serial===request.current)setBusy(false);}
  };
  const changeTheme=()=>{
    const next=themes[(themes.indexOf(theme)+1)%themes.length];setTheme(next);window.setTheme?.(next);
    const url=new URL(location.href);url.searchParams.set('theme',next);history.replaceState(null,'',url);
  };
  const changeLanguage=()=>{const next=language==='zh'?'en':'zh';setLanguage(next);window.i18n?.setLang?.(next);};
  const oldUrl=panel=>`/index.html?theme=${theme}&openPanel=panel_${panel}`;
  const nav=[['program','term'],['skill','skill'],['card','card'],['collection','character'],['draft','draft'],['tokens','tokens'],['permissions','permissions'],['game','game']];
  return <main id="panel_character" className="arc-stage tabs-panel" data-mode={reading?'read':'browse'} ref={stage}>
    <div className="arc-atmosphere" aria-hidden="true"/>
    <div className="epithet-layer" aria-hidden="true" inert>
      <HtmlIsland key={`${current?.character.id}-${data?.strength}`} node={current?.epithet} className="epithet-text"/>
    </div>
    <div className="arc-surface-frame" aria-hidden="true">
      <canvas className="arc-surface" ref={canvas}/>
      {surfaceFailed&&<img className="arc-surface-fallback" src={asset('jade-ring.png')} alt=""/>}
    </div>
    <header className="arc-header">
      <a className="icon-control" href={oldUrl('character')} aria-label={t.menu}><List weight="thin"/></a>
      <nav aria-label={t.menu}>{nav.map(([key,panel])=>key==='collection'?<button type="button" key={key} className="nav-link" aria-current="page" onClick={back}>{t[key]}</button>:<a key={key} className="nav-link" href={oldUrl(panel)}>{t[key]}</a>)}</nav>
      <div className="global-actions"><button className="era-control" data-testid="era" onClick={changeEra} disabled={busy||!data} aria-busy={busy}>{t.eras[Number(data?.strength)||0]}</button><a className="icon-control" href={`/login.html?theme=${theme}`} aria-label={t.account}><User weight="thin"/></a></div>
    </header>
    <form className="collection-search" role="search" onSubmit={e=>e.preventDefault()}><MagnifyingGlass weight="thin" aria-hidden="true"/><input ref={searchRef} data-testid="search" value={query} onChange={e=>{changeQuery(e.target.value);if(reading)setReading(false);}} placeholder={t.search} aria-label={t.search}/>{query&&<button type="button" className="clear-search icon-control" onClick={()=>changeQuery('')} aria-label={t.clear}><X weight="thin"/></button>}</form>
    <section className="identity-track" aria-label={t.collection}>
      {visible.map((record,index)=><div className="arc-identity" data-character-id={record.character.id} data-selected={record===current} key={record.character.id} ref={node=>{ids.current[index]=node;}}>
        <button className="identity-choice" data-testid={`badge-${record.character.id}`} aria-label={`${record===current&&!reading?t.read:t.select} ${record.character.name}`} title={record===current&&!reading?t.read:undefined} aria-pressed={record===current} tabIndex={record===current?0:-1} onClick={()=>record===current&&!reading?open():select(record.character.id)}><span>{record.character.name}</span><ArrowRight weight="thin" aria-hidden="true"/></button>
      </div>)}
    </section>
    {!!filtered.length&&<p className="identity-track-hint">{t.indexHint} · {filtered.length} {t.people}</p>}
    <section className="collection-intro" aria-hidden={reading} inert={reading?true:undefined}>
      <div className="collection-heading"><h1>{t.collection}</h1><p>{filtered.length} {t.people}</p></div>
      {current&&<section className="character-preview" data-character-id={current.character.id} aria-label={t.preview}>
        <div className="preview-content" key={`${current.character.id}-${data.strength}`}>
          <span className="identity-symbol" role="img" aria-label={`${current.character.position}${current.character.dominator?` · ${t.dominator}`:''}`} style={{'--identity-mask':`url("/source/${encodeURIComponent(current.character.position)}${current.character.dominator?'_君主':''}.png")`}}/>
          <HtmlIsland node={current.summary}/>
          <span className="sr-only">{current.epithet.textContent}</span>
          {noSkills&&<p className="empty-skills">{t.noSkills}</p>}
        </div>
        <div className="result-controls"><div><button className="icon-control" data-testid="previous" onClick={()=>move(-1)} disabled={selectedIndex<=0} aria-label={t.previous}><ArrowLeft weight="thin"/></button><p aria-live="polite" aria-atomic="true"><span className="sr-only">{t.selected}</span><strong>{String(Math.max(0,selectedIndex)+1).padStart(2,'0')}</strong><span> / {String(filtered.length).padStart(2,'0')}</span></p><button className="icon-control" data-testid="next" onClick={()=>move(1)} disabled={selectedIndex>=filtered.length-1} aria-label={t.next}><ArrowRight weight="thin"/></button></div></div>
      </section>}
      {filtered.length>6&&<div className="index-pages"><span>{t.showing} {page*6+1}–{Math.min(page*6+6,filtered.length)}</span><button className="text-control" disabled={!page} onClick={()=>select(filtered[(page-1)*6].character.id)}>{t.previousPage}</button><button className="text-control" disabled={(page+1)*6>=filtered.length} onClick={()=>select(filtered[(page+1)*6].character.id)}>{t.nextPage}</button></div>}
    </section>
    {!data&&!error&&<p className="collection-message" role="status">{t.loading}</p>}
    {data&&!filtered.length&&<div className="collection-message" data-testid="empty-state"><p>{t.empty}</p><button className="text-control" onClick={()=>changeQuery('')}>{t.clear}</button></div>}
    {error&&<div className="collection-error" role="alert"><p>{t[error]}</p>{!data?<button className="text-control" onClick={()=>setEpoch(n=>n+1)}>{t.retry}</button>:<button className="icon-control" aria-label={t.clear} onClick={()=>setError('')}><X/></button>}</div>}
    <article id="arc-reader" data-character-id={current?.character.id} className="arc-reader" aria-hidden={!reading} inert={!reading?true:undefined}>
      <div className="reader-navigation"><button type="button" className="text-control" data-testid="return-collection" onClick={back}><ArrowLeft weight="thin"/>{t.back}</button><div><button className="icon-control" onClick={()=>move(-1)} disabled={selectedIndex<=0} aria-label={t.previous}><ArrowLeft weight="thin"/></button><button className="icon-control" onClick={()=>move(1)} disabled={selectedIndex>=filtered.length-1} aria-label={t.next}><ArrowRight weight="thin"/></button></div></div>
      <HtmlIsland node={current?.detail}/>
      {noSkills&&<p className="empty-skills">{t.noSkills}</p>}
    </article>
    <footer className="arc-footer"><a href={oldUrl('character')}>{t.oldSite}</a><div><button className="icon-control" onClick={changeLanguage} aria-label={t.language}><Translate weight="thin"/></button><button className="icon-control" onClick={changeTheme} aria-label={`${t.theme} · ${t.themes[themes.indexOf(theme)]||''}`}><SunDim weight="thin"/></button></div></footer>
  </main>;
}
