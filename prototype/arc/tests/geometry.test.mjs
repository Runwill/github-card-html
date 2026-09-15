// Run: node --test prototype/arc/tests/geometry.test.mjs (no browser or server).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {geometry,ringPose,ringLocalPoint,ringPoint,identityPosition,identityOpacity,createSurface} from '../src/motion.js';

const sizes=[[917,849],[917,866],[1294,912],[1912,948],[1872,1086],[1180,692],[1180,734],[675,371],[371,675]];
const segments=128,innerRatio=.69,tolerance=1e-9;
const localCenter=v=>[-12/469*(1-v),-6/469*(1-v)];
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const localPoint=(u,v)=>{
  const angle=-Math.PI/2+u*2*Math.PI,radius=innerRatio+(1-innerRatio)*v;
  const [x,y]=localCenter(v);
  return [x+Math.cos(angle)*radius,y+Math.sin(angle)*radius];
};
const normalize=(point,pose)=>[(point[0]-pose.x)/pose.radius,(point[1]-pose.y)/pose.radius];
const landmarks=[[0,0],[0,1],[.071,.4],[.137,.83],[.25,0],[.25,1],[.318,.23],[.5,0],[.5,1],[.743,.62],[.91,.5],[1,1]];
const pairs=landmarks.flatMap((a,i)=>landmarks.slice(i+1).map((b,j)=>({i,j:i+j+1,length:distance(localPoint(...a),localPoint(...b))})));
const summary=[];
const boundarySummary=[];
const compositionSummary=[];
let rendererSummary;

test('wide-screen composition changes only the shared horizontal browse offset, never the read pose',()=>{
  const source=geometry(917,849);
  assert.equal(source.offset,0);
  assert.deepEqual(ringPose(source,0),{x:349,y:552,radius:469});
  for(const [width,height] of sizes){
    const g=geometry(width,height),legacy={...g,offset:width-917*g.scale};
    const delta=g.offset-legacy.offset;
    if(legacy.offset<=0)assert.ok(Math.abs(delta)<tolerance,'Narrower-than-source composition must not change');
    else assert.ok(delta<0&&-delta<ringPose(g,0).radius*.5,'Wide layout should reclaim space without shifting more than half a ring radius');
    assert.equal(g.compact,width<760,'Horizontal composition must not change compact-mode routing');
    const read=ringPose(g,1),radius=Math.min(width*.68,height*.8);
    const expectedRead={x:width*.5,y:Math.min(height*.346,340)-radius,radius};
    for(const key of ['x','y','radius'])assert.ok(Math.abs(read[key]-expectedRead[key])<tolerance,`Read ${key} drifted`);
    for(const p of [0,.17,.5,.83,1]){
      const next=ringPose(g,p),before=ringPose(legacy,p),shift=delta*(1-p);
      assert.ok(Math.abs(next.x-before.x-shift)<tolerance);
      assert.equal(next.y,before.y);assert.equal(next.radius,before.radius);
      for(let i=0;i<6;i++){
        const a=identityPosition(i,g,p),b=identityPosition(i,legacy,p);
        assert.ok(Math.abs(a[0]-b[0]-shift)<tolerance,`Identity ${i} detached from the shared horizontal shift`);
        assert.ok(Math.abs(a[1]-b[1])<tolerance,`Identity ${i} changed its vertical path`);
      }
    }
  }
});

test('browse composition gives the lead and selected identity distinct, balanced viewport positions',()=>{
  for(const [width,height,index,min,max] of [[1294,912,0,.36,.40],[1294,912,3,.67,.71],[1912,948,3,.73,.77]]){
    const x=identityPosition(index,geometry(width,height),0)[0],ratio=x/width;
    assert.ok(ratio>=min&&ratio<=max,`${width}x${height}: identity ${index} x=${ratio}, expected within ${min}–${max} viewport width`);
    compositionSummary.push({viewport:`${width}x${height}`,index,x,widthRatio:ratio});
  }
});

test('horizontal composition remains continuous across narrow, shared-space and capped-width regions',()=>{
  // Sweep adjacent viewport widths rather than duplicating production clamp thresholds.
  for(const height of [849,912,948])for(let width=760;width<=2000;width++){
    const a=geometry(width-1,height),b=geometry(width,height);
    for(const p of [0,.5,1]){
      const pa=ringPose(a,p),pb=ringPose(b,p);
      assert.ok(Math.abs(pa.x-pb.x)<2&&Math.abs(pa.y-pb.y)<2&&Math.abs(pa.radius-pb.radius)<2);
      for(let i=0;i<6;i++)assert.ok(distance(identityPosition(i,a,p),identityPosition(i,b,p))<2,`Viewport discontinuity at ${width}x${height}, p=${p}`);
    }
  }
});

test('local material coordinates preserve fixed circular profiles and restrained thickness variation',()=>{
  for(let i=0;i<=segments;i++)for(const v of [0,.23,.5,.83,1]){
    assert.ok(distance(ringLocalPoint(i/segments,v),localPoint(i/segments,v))<tolerance);
  }
  const top=(ringLocalPoint(0,0)[1]-ringLocalPoint(0,1)[1])*469;
  const right=(ringLocalPoint(.25,1)[0]-ringLocalPoint(.25,0)[0])*469;
  assert.ok(Math.abs(top-139.39)<tolerance,`Expected top thickness drifted to ${top}px`);
  assert.ok(Math.abs(right-157.39)<tolerance,`Expected right thickness drifted to ${right}px`);
  const spans=Array.from({length:segments},(_,i)=>distance(ringLocalPoint(i/segments,0),ringLocalPoint(i/segments,1))*469);
  assert.ok(Math.abs(Math.min(...spans)-131.97)<.01&&Math.abs(Math.max(...spans)-158.81)<.01);
  assert.ok(Math.max(...spans)/Math.min(...spans)<1.21,'Fixed thickness contrast must stay restrained');
});

for(const [width,height] of sizes){
  test(`${width}x${height}: one rigid annulus with fixed offset circles through 201 progress samples`,()=>{
    const g=geometry(width,height),originalGeometry=structuredClone(g);
    assert.equal(g.width,width);assert.equal(g.height,height);
    for(const key of ['scale','offset','band'])assert.ok(Number.isFinite(g[key]),`Invalid geometry.${key}`);
    assert.equal(typeof g.compact,'boolean');
    const browse=ringPose(g,0),read=ringPose(g,1);
    assert.ok(read.y<browse.y,'Opening must lift the whole ring, including compact viewports');
    assert.notDeepEqual(ringPose(g,.5),browse,'Intermediate pose must not lock to the browse endpoint');
    assert.notDeepEqual(ringPose(g,.5),read,'Intermediate pose must not lock to the read endpoint');

    let maxLocalError=0,maxRadiusError=0,maxCenterError=0,maxDistanceError=0,maxSeamError=0;
    let triangles=0,points=0,identities=0,minArea=Infinity,badTriangles=0;
    for(let frame=0;frame<=200;frame++){
      const p=frame/200,pose=ringPose(g,p),rings=[];
      assert.ok([pose.x,pose.y,pose.radius].every(Number.isFinite)&&pose.radius>0,`Invalid rigid pose at p=${p}`);
      for(const v of [0,.5,1]){
        const center=localCenter(v);
        const row=[];
        for(let i=0;i<=segments;i++){
          const u=i/segments,point=ringPoint(u,v,g,p);
          assert.ok(Array.isArray(point)&&point.length===2&&point.every(Number.isFinite),`Invalid vertex at p=${p}, u=${u}, v=${v}`);
          const local=normalize(point,pose);
          maxLocalError=Math.max(maxLocalError,distance(local,localPoint(u,v)));
          maxRadiusError=Math.max(maxRadiusError,Math.abs(distance(local,center)-(innerRatio+(1-innerRatio)*v)));
          row.push(point);points++;
        }
        maxSeamError=Math.max(maxSeamError,distance(row[0],row.at(-1))/pose.radius);
        for(let i=0;i<segments/2;i++){
          const opposite=row[i+segments/2],actualCenter=[(row[i][0]+opposite[0])/2,(row[i][1]+opposite[1])/2];
          const expectedCenter=[pose.x+center[0]*pose.radius,pose.y+center[1]*pose.radius];
          maxCenterError=Math.max(maxCenterError,distance(actualCenter,expectedCenter)/pose.radius);
        }
        rings.push(row);
      }
      const [inner,,outer]=rings;
      for(let i=0;i<segments;i++){
        // This is a useful topology gate, but no longer the definition of rigidity.
        for(const triangle of [[inner[i],inner[i+1],outer[i]],[outer[i],inner[i+1],outer[i+1]]]){
          const area=cross(...triangle)/(pose.radius*pose.radius);
          if(area>=-1e-7)badTriangles++;
          minArea=Math.min(minArea,Math.abs(area));triangles++;
        }
      }
      const actualLandmarks=landmarks.map(([u,v])=>ringPoint(u,v,g,p));
      for(const {i,j,length} of pairs){
        maxDistanceError=Math.max(maxDistanceError,Math.abs(distance(actualLandmarks[i],actualLandmarks[j])/pose.radius-length));
      }
      // Identity controls are independent UI, not engraved material coordinates.
      // They may leave the viewport while hidden; visibility/layout is a DOM gate.
      for(let i=0;i<6;i++)for(const selected of [false,true]){
        const point=identityPosition(i,g,p,selected);
        assert.ok(Array.isArray(point)&&point.length===2&&point.every(Number.isFinite),`Invalid identity ${i}, selected=${selected}, p=${p}`);
        identities++;
      }
    }
    assert.deepEqual(g,originalGeometry,'Sampling must not mutate the viewport geometry');
    for(const [name,error] of Object.entries({maxLocalError,maxRadiusError,maxCenterError,maxDistanceError,maxSeamError})){
      assert.ok(error<tolerance,`${name}=${error}: circular profiles and their fixed local centers must only undergo uniform whole-object scaling`);
    }
    assert.equal(badTriangles,0,'Front-face winding must remain nondegenerate');
    summary.push({viewport:`${width}x${height}`,frames:201,points,triangles,identities,badTriangles,
      maxLocalError,maxRadiusError,maxCenterError,maxDistanceError,maxSeamError,minimumNormalizedArea2:minArea});
  });
}

test('every desktop text-choice path fits conservative single-line bounds, including its keyboard outline',()=>{
  // Read the actual CSS sizing contract; changed units/selectors require review,
  // not silently retaining the removed circular badge/selected-scale model.
  const css=readFileSync(new URL('../src/styles.css',import.meta.url),'utf8');
  const size=(name,height)=>{
    const match=css.match(new RegExp(`${name}:\\s*clamp\\(([\\d.]+)px,\\s*([\\d.]+)vh,\\s*([\\d.]+)px\\)`));
    assert.ok(match,`Review changed CSS sizing contract: ${name}`);
    return Math.min(Number(match[3]),Math.max(Number(match[1]),height*Number(match[2])/100));
  };
  const choiceRule=css.match(/(?:^|\n)\.identity-choice\s*\{([^}]+)\}/)?.[1];
  const controlRule=css.match(/(?:^|\n)button,a,input\s*\{([^}]+)\}/)?.[1];
  const maxWidthEm=Number(choiceRule?.match(/max-width:\s*([\d.]+)em/)?.[1]);
  const minHeightEm=Number(choiceRule?.match(/min-height:\s*([\d.]+)em/)?.[1]);
  const padding=choiceRule?.match(/padding:\s*([\d.]+)em\s+([\d.]+)em\s+([\d.]+)em\s+([\d.]+)em\s*;/);
  const paddingTopEm=Number(padding?.[1]),paddingRightEm=Number(padding?.[2]);
  const paddingBottomEm=Number(padding?.[3]),paddingLeftEm=Number(padding?.[4]);
  const lineHeight=Number(choiceRule?.match(/line-height:\s*([\d.]+)\s*;/)?.[1]);
  const outlineWidth=Number(controlRule?.match(/outline:\s*([\d.]+)px\s+solid/)?.[1]);
  const outlineOffset=Number(controlRule?.match(/outline-offset:\s*([\d.]+)em/)?.[1]);
  assert.ok([maxWidthEm,minHeightEm,paddingTopEm,paddingRightEm,paddingBottomEm,paddingLeftEm,lineHeight,outlineWidth,outlineOffset].every(Number.isFinite),'Review changed text-choice sizing/keyboard-outline CSS contract');
  assert.match(choiceRule,/font-size:\s*var\(--name-fs\)\s*;/);
  assert.match(choiceRule,/width:\s*max-content\s*;/);
  assert.match(choiceRule,/transform:\s*translate\(-50%,\s*-50%\)\s*;/,'Text choices must stay centered without the removed badge scale');
  assert.match(css,/\*\s*\{box-sizing:\s*border-box;\}/);
  // The selected-name arrow occupies the larger right padding, inside the same
  // 7em outer cap. Both longest names fit in the remaining content width even
  // when every character, including the slash, is budgeted one em. Actual font metrics,
  // longer future records and wrapping still require the browser rect gate.
  const currentLongestNames=['陈胜/吴广','田忌/孙膑'];
  const maxNameEm=Math.max(...currentLongestNames.map(name=>Array.from(name).length));
  assert.ok(maxNameEm<=maxWidthEm-paddingLeftEm-paddingRightEm,'Current longest names exceed the single-line CPU model');
  for(const [width,height] of sizes){
    const g=geometry(width,height);
    // Compact DOM uses a scrollable normal-flow list, not identityPosition.
    if(g.compact)continue;
    const header=size('--header-h',height),font=size('--name-fs',height);
    const minContentHeight=lineHeight*font;
    const singleLineHeight=Math.max(minHeightEm*font,minContentHeight+(paddingTopEm+paddingBottomEm)*font);
    const outlineExtent=outlineWidth+outlineOffset*font;
    const halfWidth=maxWidthEm*font/2+outlineExtent,halfHeight=singleLineHeight/2+outlineExtent;
    let minimumTop=Infinity,minimumHorizontal=Infinity,minimumBottom=Infinity;
    for(let index=0;index<6;index++)for(let frame=0;frame<=200;frame++){
      const p=frame/200,[x,y]=identityPosition(index,g,p);
      // Width uses the CSS cap rather than guessing individual glyph advances.
      const margins=[y-halfHeight-header,x-halfWidth,width-x-halfWidth,height-y-halfHeight];
      assert.equal(identityOpacity(p,true),1,'Selected identity must not hide an unsafe path');
      assert.ok(margins.every(m=>Number.isFinite(m)&&m>=-tolerance),`${width}x${height}: selected index=${index}, p=${p}, margins [header,left,right,bottom]=${margins}`);
      minimumTop=Math.min(minimumTop,margins[0]);
      minimumHorizontal=Math.min(minimumHorizontal,margins[1],margins[2]);
      minimumBottom=Math.min(minimumBottom,margins[3]);
    }
    boundarySummary.push({viewport:`${width}x${height}`,selectedSamples:6*201,font,maxWidthEm,minContentHeight,singleLineHeight,halfWidth,halfHeight,outlineWidth,outlineOffsetEm:outlineOffset,minimumTop,minimumHorizontal,minimumBottom});
  }
});

test('rigid pose and independent identity paths survive reversal and interleaved viewport calls',()=>{
  for(const [width,height] of sizes){
    const g=geometry(width,height),other=geometry(height,width);
    for(const p of [0,.13,.48,.93,1,.73,.27,0]){
      const before={pose:ringPose(g,p),point:ringPoint(.73,.4,g,p),identities:Array.from({length:6},(_,i)=>identityPosition(i,g,p,i===3))};
      ringPose(other,1-p);ringPoint(.73,.4,other,1-p);
      for(let i=0;i<6;i++)identityPosition(i,other,1-p,i===3);
      for(const next of [g,geometry(width,height)]){
        assert.deepEqual(ringPose(next,p),before.pose);
        assert.deepEqual(ringPoint(.73,.4,next,p),before.point);
        assert.deepEqual(Array.from({length:6},(_,i)=>identityPosition(i,next,p,i===3)),before.identities);
      }
    }
  }
});

test('renderer keeps one immutable local mesh/UV buffer and changes only whole-object uniforms',async()=>{
  const oldImage=globalThis.Image,oldRatio=globalThis.devicePixelRatio;
  const uploads=[],attributes={},uniforms={};
  let subUploads=0,draws=0,lastDraw,surface;
  globalThis.Image=class{set src(value){queueMicrotask(()=>this.onload());}};
  globalThis.devicePixelRatio=1;
  const gl=new Proxy({
    getShaderParameter:()=>true,getProgramParameter:()=>true,
    getAttribLocation:(_,name)=>name,getUniformLocation:(_,name)=>name,
    vertexAttribPointer:(name,size,type,normalized,stride,offset)=>{attributes[name]={size,type,normalized,stride,offset};},
    bufferData:(target,source,usage)=>uploads.push({target,source,usage,snapshot:Array.from(source)}),
    bufferSubData:()=>{subUploads++;},
    uniform1f:(name,value)=>{uniforms[name]=value;},
    uniform2f:(name,x,y)=>{uniforms[name]=[x,y];},
    uniform2fv:(name,value)=>{uniforms[name]=Array.from(value);},
    drawArrays:(mode,first,count)=>{draws++;lastDraw={mode,first,count,uniforms:structuredClone(uniforms)};}
  },{get:(target,key)=>target[key]??(key===String(key).toUpperCase()?key:()=>({}))});
  const canvas={width:0,height:0,getContext:()=>gl};
  try{
    surface=createSurface(canvas,'test-texture');
    await surface.ready;
    surface.draw(geometry(917,849),0);
    assert.equal(uploads.length,1,'Mesh must be allocated/uploaded once');
    const mesh=uploads[0],values=mesh.snapshot;
    assert.equal(mesh.target,gl.ARRAY_BUFFER);assert.equal(mesh.usage,gl.STATIC_DRAW);
    assert.ok(mesh.source instanceof Float32Array&&values.length>=24&&values.length%8===0);
    for(const [name,offset] of [['pos',0],['uv',8]]){
      assert.deepEqual(attributes[name],{size:2,type:gl.FLOAT,normalized:false,stride:16,offset});
    }
    const rows=values.length/8;
    for(let row=0;row<rows;row++)for(const v of [0,1]){
      const offset=row*8+v*4;
      assert.ok(distance(values.slice(offset,offset+2),localPoint(row/(rows-1),v))<1e-6,'Uploaded positions must be local circular coordinates');
      assert.ok(values.slice(offset+2,offset+4).every(Number.isFinite),'UVs must remain finite');
    }
    assert.ok(distance(values.slice(0,2),values.slice(-8,-6))<1e-6,'Inner seam must close');
    assert.ok(distance(values.slice(4,6),values.slice(-4,-2))<1e-6,'Outer seam must close');
    const poses=new Set();
    for(const [width,height] of sizes){
      const g=geometry(width,height);
      for(let frame=0;frame<=200;frame++){
        const p=frame/200,pose=ringPose(g,g.compact?1:p),before=draws;
        surface.draw(g,p);
        assert.equal(draws,before+1);assert.equal(lastDraw.mode,gl.TRIANGLE_STRIP);
        assert.equal(lastDraw.first,0);assert.equal(lastDraw.count,rows*2);
        assert.deepEqual(lastDraw.uniforms.center,[pose.x,pose.y]);
        assert.equal(lastDraw.uniforms.radius,pose.radius);
        assert.deepEqual(lastDraw.uniforms.viewport,[width,height]);
        assert.equal(canvas.width,width);assert.equal(canvas.height,height);
        if(!g.compact)poses.add(JSON.stringify([pose.x,pose.y,pose.radius]));
      }
    }
    assert.ok(poses.size>201,'Desktop draws must update their whole-ring pose');
    assert.equal(uploads.length,1,'Neither animation nor viewport changes may re-upload vertices/UVs');
    assert.equal(subUploads,0,'Animation must not patch local material geometry');
    assert.deepEqual(Array.from(mesh.source),values,'Original local vertex/UV array must remain unchanged');
    globalThis.devicePixelRatio=3;
    surface.draw(geometry(917,849),.5);
    assert.equal(canvas.width,1834);assert.equal(canvas.height,1698);
    assert.deepEqual(lastDraw.uniforms.viewport,[917,849],'DPR must not change CSS-space geometry');
    assert.equal(uploads.length,1);assert.equal(subUploads,0);
    rendererSummary={vertices:rows*2,staticUploads:uploads.length,dynamicUploads:subUploads,draws,
      compactPolicy:'Renderer deliberately holds p=1 below the compact breakpoint; CPU motion samples do not claim compact animation.'};
  }finally{
    surface?.dispose();
    if(oldImage===undefined)delete globalThis.Image;else globalThis.Image=oldImage;
    if(oldRatio===undefined)delete globalThis.devicePixelRatio;else globalThis.devicePixelRatio=oldRatio;
  }
});

test.after(()=>console.log(JSON.stringify({scope:'CPU geometry, numeric composition, conservative CSS-sized desktop single-line text-choice bounds and renderer-call capture only. Does not execute a GPU or validate actual DOM rects, font metrics/wrapping, compact list bounds, material appearance, visual balance, interaction timing or frame rate.',segments,summary,boundarySummary,compositionSummary,rendererSummary},null,2)));
