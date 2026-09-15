// A complete rigid jade ring. Material coordinates never depend on the view state.
export const browsePoints = [[326,133],[493,167],[624,246],[700,406],[709,558],[671,697]];
const mix=(a,b,t)=>a+(b-a)*t;
const clamp=t=>Math.max(0,Math.min(1,t));
export const smooth=t=>{t=clamp(t);return t*t*t*(t*(t*6-15)+10);};
export function geometry(width,height) {
  const scale=height/849,compact=width<760;
  const extra=width-917*scale;
  // Share the extra width with the right margin, bounded by the object's scale.
  const offset=extra-Math.min(Math.max(extra,0)*.55,469*scale*.45);
  return {width,height,scale,compact,offset,band:Math.min(height*.346,340)};
}
export function ringPose(g,p) {
  const browse={x:g.offset+349*g.scale,y:552*g.scale,radius:469*g.scale};
  const radius=Math.min(g.width*.68,g.height*.8);
  return {x:mix(browse.x,g.width*.5,p),y:mix(browse.y,g.band-radius,p),radius:mix(browse.radius,radius,p)};
}
export function ringLocalPoint(u,v) {
  const angle=-Math.PI/2+u*Math.PI*2,radius=mix(.69,1,v);
  // A slight fixed offset gives depth without exaggerating the width difference.
  // Both edges remain circles, and this local profile never animates.
  return [Math.cos(angle)*radius-12/469*(1-v),Math.sin(angle)*radius-6/469*(1-v)];
}
export function ringPoint(u,v,g,p) {
  const pose=ringPose(g,p),[x,y]=ringLocalPoint(u,v);
  return [pose.x+x*pose.radius,pose.y+y*pose.radius];
}
export function identityPosition(index,g,p) {
  // Badges are an interface index, not carvings attached to the stone.
  const pose=ringPose(g,1),radius=pose.radius*.84;
  const header=Math.min(72,Math.max(58,g.height*.073));
  const badge=Math.min(66,Math.max(48,g.height*.0708));
  const limit=Math.acos(clamp((header+badge*.9-pose.y)/radius));
  const angle=Math.PI/2+mix(limit,-limit,index/5);
  const browse=ringPose(g,0),current=ringPose(g,p),[x,y]=browsePoints[index];
  if(index<2){
    // The upper UI anchors travel below the persistent header, not over the ring's hidden back half.
    const fromY=y*g.scale,toY=pose.y+Math.sin(angle)*radius;
    const controlY=Math.max(fromY,toY)+badge*.8;
    return [mix(g.offset+x*g.scale,pose.x+Math.cos(angle)*radius,p),(1-p)**2*fromY+2*(1-p)*p*controlY+p*p*toY];
  }
  const dx=g.offset+x*g.scale-browse.x,dy=y*g.scale-browse.y;
  const orbit=mix(Math.atan2(dy,dx),angle,p);
  const distance=mix(Math.hypot(dx,dy)/browse.radius,.84,p)*current.radius;
  return [current.x+Math.cos(orbit)*distance,current.y+Math.sin(orbit)*distance];
}
export function identityOpacity(p,selected) {
  return selected?1:1-smooth(p/.28)+smooth((p-.9)/.1);
}

// One immutable local mesh/UV upload; each frame changes only the whole-object pose.
export function createSurface(canvas,textureUrl) {
  const gl=canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:false});
  if(!gl)return {draw(){},dispose(){},ready:Promise.reject(new Error('WebGL unavailable'))};
  const shader=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s;};
  const vs=shader(gl.VERTEX_SHADER,'attribute vec2 pos; attribute vec2 uv; uniform vec2 center; uniform float radius; uniform vec2 viewport; varying vec2 tex; void main(){tex=uv;vec2 screen=(center+pos*radius)/viewport;gl_Position=vec4(screen.x*2.-1.,1.-screen.y*2.,0.,1.);}');
  const fs=shader(gl.FRAGMENT_SHADER,'precision mediump float; varying vec2 tex; uniform sampler2D image; void main(){gl_FragColor=texture2D(image,tex);}');
  const program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);gl.useProgram(program);
  const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  const segments=512,vertices=new Float32Array((segments+1)*2*4);
  let offset=0;
  for(let i=0;i<=segments;i++)for(let v=0;v<=1;v++){
    const u=i/segments,[x,y]=ringLocalPoint(u,v);
    vertices[offset++]=x;vertices[offset++]=y;
    vertices[offset++]=u;vertices[offset++]=v;
  }
  gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
  for(const [name,offset] of [['pos',0],['uv',8]]){const location=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,2,gl.FLOAT,false,16,offset);}
  const center=gl.getUniformLocation(program,'center'),radius=gl.getUniformLocation(program,'radius'),viewport=gl.getUniformLocation(program,'viewport');
  const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  let loaded=false;
  const ready=new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>{gl.bindTexture(gl.TEXTURE_2D,texture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);loaded=true;resolve();};image.onerror=reject;image.src=textureUrl;});
  return {
    ready,
    draw(g,p){
      if(!loaded)return;
      const density=Math.min(devicePixelRatio,2);
      if(canvas.width!==Math.round(g.width*density)||canvas.height!==Math.round(g.height*density)){
        canvas.width=Math.round(g.width*density);canvas.height=Math.round(g.height*density);gl.viewport(0,0,canvas.width,canvas.height);
      }
      const pose=ringPose(g,g.compact?1:p);
      gl.uniform2f(center,pose.x,pose.y);gl.uniform1f(radius,pose.radius);gl.uniform2f(viewport,g.width,g.height);
      gl.clear(gl.COLOR_BUFFER_BIT);gl.drawArrays(gl.TRIANGLE_STRIP,0,(segments+1)*2);
    },
    dispose(){gl.deleteBuffer(buffer);gl.deleteTexture(texture);gl.deleteProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);}
  };
}

// One bounded timeline; a reversal starts at the actual current progress.
export function createMotion(render) {
  let value=0,frame=0,finish=()=>{};
  return {
    get value(){return value;},
    to(target){
      cancelAnimationFrame(frame);finish();
      const from=value,start=performance.now(),distance=Math.abs(target-from);
      if(distance<.00001){value=target;render(value);return Promise.resolve();}
      const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:760*Math.max(.25,distance);
      return new Promise(resolve=>{
        finish=resolve;
        const tick=now=>{
          const t=duration?Math.min((now-start)/duration,1):1;
          value=mix(from,target,smooth(t));render(value);
          if(t<1)frame=requestAnimationFrame(tick);else {finish=()=>{};resolve();}
        };frame=requestAnimationFrame(tick);
      });
    },
    redraw(){render(value);},
    dispose(){cancelAnimationFrame(frame);finish();}
  };
}
