// The stage the bus stands on: camera, pointer and light. It never runs a permanent render loop. Camera input and motion
// invalidate it.
import * as T from "three";
export {T};
export const v=(...x)=>new T.Vector3(...x);
export const rad=Math.PI/180, deg=180/Math.PI;
export const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export function rotationAround(origin,axis,angle){
  const r=new T.Matrix4().makeRotationAxis(axis,angle);
  return r.setPosition(origin.clone().sub(origin.clone().applyMatrix4(r)));
}

export function partGeometry(meta,typed,key,code){
  const mesh=meta.meshes[key];
  const at=typed(mesh.v),indices=typed(mesh.f,Uint32Array),triColors=mesh.c&&typed(mesh.c,Uint16Array);
  const out=new T.BufferGeometry();
  // LDraw is winding-independent. Different adjacent face directions are handled by DoubleSide.
  // Preserve the square corners of beams while smoothing only the small facets of cylindrical parts.
  const pos=new Float32Array(indices.length*3),normal=new Float32Array(indices.length*3);
  const colors=triColors?new Float32Array(indices.length*3):null;
  const palette={};
  for(const [id,rgb] of Object.entries(meta.palette))palette[id]=new T.Color("#"+rgb);
  const a=v(),b=v(),c=v(),n=v(),d=v(),sum=v();
  const heads=new Int32Array(at.length/3).fill(-1),next=new Int32Array(indices.length);
  for(let i=0;i<indices.length;i+=3){
    a.fromArray(at,indices[i]*3);b.fromArray(at,indices[i+1]*3);c.fromArray(at,indices[i+2]*3);
    n.subVectors(b,a).cross(d.subVectors(c,a)).normalize();
    const co=triColors?palette[triColors[i/3]===16?code:triColors[i/3]]:null;
    for(let j=i;j<i+3;j++){
      const fi=indices[j],k=3*fi;
      pos[3*j]=at[k];pos[3*j+1]=at[k+1];pos[3*j+2]=at[k+2];n.toArray(normal,3*j);
      if(co)co.toArray(colors,3*j);
      next[j]=heads[fi];heads[fi]=j;
    }
  }
  const raw=normal.slice();
  for(let i=0;i<indices.length;i++){
    n.fromArray(raw,3*i);sum.set(0,0,0);
    for(let j=heads[indices[i]];j!==-1;j=next[j]){
      d.fromArray(raw,3*j);const cos=d.dot(n);
      if(Math.abs(cos)>.855)sum.addScaledVector(d,Math.sign(cos));
    }
    sum.normalize().toArray(normal,3*i);
  }
  out.setAttribute("position",new T.BufferAttribute(pos,3));
  out.setAttribute("normal",new T.BufferAttribute(normal,3));
  if(colors)out.setAttribute("color",new T.BufferAttribute(colors,3));
  out.computeBoundingBox();out.computeBoundingSphere();
  return out;
}
export function plastic(rgb,painted=false){
  return new T.MeshStandardMaterial({color:painted?0xffffff:"#"+rgb,
    roughness:.36,metalness:.055,side:T.DoubleSide,vertexColors:painted,
    polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:0});
}
function addLights(scene){
  scene.add(new T.HemisphereLight(0xf9fcff,0x989ca5,1.75));
  for(const [x,y,z,hue,power] of [[-2.5,4,2.2,0xfff9f1,2.25],[2,.6,2,0xdcecff,1.05],[1,3,-2,0xffffff,2.4],[-2,-1,-1,0xb1bdd5,.46]]){
    const l=new T.DirectionalLight(hue,power);l.position.set(x,y,z);scene.add(l);
  }
}
function release(scene){
  const items=new Set();
  scene.traverse(object=>{
    if(object.geometry)items.add(object.geometry);
    if(object.material){items.add(object.material);if(object.material.map)items.add(object.material.map);}
  });
  for(const item of items)item.dispose();
}

/** A scene in `mat`, drawn on a canvas in `stage`. `large` says whether the view fills the screen, `margin` how much more than
 * was asked for is to be seen. `home` puts the camera back, `lost` is told when the browser has taken the drawing away. */
export function frameScene({mat,stage,large,margin,home,lost}){
  const scene=new T.Scene();addLights(scene);
  const canvas=document.createElement("canvas");
  canvas.setAttribute("aria-hidden","true");
  const context=canvas.getContext("webgl2",{antialias:true,alpha:false,powerPreference:"low-power",preserveDrawingBuffer:false});
  if(!context)throw Error("WebGL 2 unavailable");
  const renderer=new T.WebGLRenderer({canvas,context,antialias:true,alpha:false});
  renderer.outputColorSpace=T.SRGBColorSpace;renderer.localClippingEnabled=true;
  const camera=new T.PerspectiveCamera(26,1,.1,5000);
  const root=new T.Group();scene.add(root);
  const center=v(),target=v(),base=v(),pointer=new Map();
  let enabled=true,eased=false,lens=-1,yaw=0,pitch=0,panX=0,panY=0,distance=860,zoom=1;
  let height=200,width=220,cssW=0,cssH=0,span=1,lastView=null,paint=null;
  const over=new AbortController();
  const listen=(t,name,fn,opts)=>t.addEventListener(name,fn,{...opts,signal:over.signal});
  let gone=false;
  listen(canvas,"webglcontextlost",e=>{e.preventDefault();gone=true;lost();});
  function project(point){
    const p=point.clone().project(camera);return [(p.x+1)*cssW/2,(1-p.y)*cssH/2];
  }
  // A computer without a graphics card draws on its processor. While something moves there, the picture gets only as
  // many pixels as it can keep up with. It returns to full size as soon as the motion stops.
  const steps=[1,.8,.64,.5,.4];
  let pace=0,sized=0,late=0,quick=0,wait=20,before=0,rest=0;
  function sharpen(){rest=0;if(enabled&&sized)draw();}
  function keepUp(moving){
    if(!eased)return 0;
    const t=performance.now(),gap=t-before;before=t;
    clearTimeout(rest);rest=0;
    if(!moving)return 0;
    if(gap<1500){
      // One long frame is a shader or a new view being prepared. Several in a row are the computer's own speed.
      if(gap>42){
        quick=0;
        if(++late>=(gap>110?2:4)){late=0;if(pace<steps.length-1)wait=Math.min(600,wait*2);pace=Math.min(steps.length-1,pace+(gap>110?2:1));}
      }else{late=0;if(gap<24&&++quick>wait&&pace){quick=0;pace--;}}
    }
    if(pace)rest=setTimeout(sharpen,170);
    return pace;
  }
  function draw(moving=false){
    // A picture that was still waiting for its turn is this one.
    if(lens!==-1)cancelAnimationFrame(lens);
    lens=-1;
    if(!enabled)return;
    const pacing=keepUp(moving===true||pointer.size>0);
    const w=Math.round(mat.clientWidth),h=Math.round(mat.clientHeight);
    if(!w||!h)return;
    if(w!==cssW||h!==cssH||pacing!==sized){
      cssW=w;cssH=h;sized=pacing;
      const whole=Math.min(window.devicePixelRatio||1,2.15,2140/Math.max(w,h)),ratio=Math.min(whole,Math.max(whole*steps[pacing],.7));
      renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);
    }
    span=Math.max(height,width*h/w)*margin()/zoom;
    camera.aspect=w/h;
    camera.fov=2*deg*Math.atan(span/(2*distance));
    camera.quaternion.setFromEuler(new T.Euler(pitch,yaw,0,"YXZ"));
    target.copy(center).add(v(-panX*span/h,panY*span/h,0).applyQuaternion(camera.quaternion));
    camera.position.copy(target).add(base.set(0,0,distance).applyQuaternion(camera.quaternion));
    camera.updateProjectionMatrix();camera.updateMatrixWorld();
    if(paint)paint(renderer,scene,camera);else renderer.render(scene,camera);
  }
  function render(){if(enabled&&lens===-1)lens=requestAnimationFrame(()=>draw());}
  function view(options){
    if(options)lastView=options;
    if(!lastView)return;
    const {angle=[0,0],at=[0,0,0],size=[225,210],reach=860}=lastView;
    yaw=angle[0]*rad;pitch=angle[1]*rad;
    center.set(...at);[width,height]=size;distance=reach;
    panX=0;panY=0;zoom=1;render();
  }
  function move(da,db){yaw+=da;pitch=clamp(pitch+db,-1.57,1.57);render();}
  function scroll(dx,dy){panX+=dx;panY+=dy;render();}
  function magnify(amount){zoom=clamp(zoom*amount,.5,5);render();}
  function gap(){
    const [a,b]=Array.from(pointer.values());
    return b?Math.max(10,Math.hypot(a[0]-b[0],a[1]-b[1])):0;
  }
  listen(canvas,"pointerdown",e=>{
    if(e.button!==0&&e.button!==1&&e.button!==2)return;
    canvas.setPointerCapture(e.pointerId);pointer.set(e.pointerId,[e.clientX,e.clientY]);
    if(e.pointerType==="mouse")stage.focus({preventScroll:true});
  });
  listen(canvas,"pointermove",e=>{
    const old=pointer.get(e.pointerId);if(!old)return;
    const dx=e.clientX-old[0],dy=e.clientY-old[1],g=gap();
    pointer.set(e.pointerId,[e.clientX,e.clientY]);
    if(pointer.size>1){magnify(gap()/g);scroll(dx*.5,dy*.5);}
    else if(e.shiftKey||e.buttons===2||e.buttons===4)scroll(dx,dy);
    else move(-dx*.009,-dy*.009);
  });
  for(const event of ["lostpointercapture","pointercancel","pointerup"])
    listen(canvas,event,e=>pointer.delete(e.pointerId));
  listen(canvas,"contextmenu",e=>e.preventDefault());
  // Two quick taps on the picture enlarge the whole page on an iPhone or iPad. From a finger's touch until a moment after it has
  // gone, the next touch belongs to the picture alone; a finger that moves on scrolls the sheet as ever. (To hold touchend back
  // stops it too, but then Safari 18 is late with the second of two taps on a lever as well, since the levers lie over the picture.)
  if(CSS.supports("-webkit-touch-callout","none")){
    let from=null,later;
    const free=()=>{from=null;clearTimeout(later);canvas.style.touchAction="";};
    listen(canvas,"pointerdown",e=>{
      const seen=window.visualViewport;clearTimeout(later);
      if(e.pointerType!=="touch"||seen&&document.documentElement.clientWidth>=1.05*seen.width)return; // enlarged: two taps make it small
      from=[e.clientX,e.clientY];canvas.style.touchAction="none";
    });
    listen(canvas,"pointermove",e=>{if(from&&Math.hypot(e.clientX-from[0],e.clientY-from[1])>8)free();});
    listen(canvas,"pointercancel",free);
    listen(canvas,"pointerup",()=>{clearTimeout(later);later=setTimeout(free,400);});
  }
  // Inside the project's sheet the wheel scrolls the sheet, also after the view has been turned.
  listen(canvas,"wheel",e=>{
    if(!large()&&!e.ctrlKey&&!e.metaKey)return;
    e.preventDefault();magnify(Math.exp(clamp(-e.deltaY*.002,-.32,.32)));
  },{passive:false});
  listen(stage,"keydown",e=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    const key=e.key,x=+(key==="ArrowRight")-+(key==="ArrowLeft"),y=+(key==="ArrowDown")-+(key==="ArrowUp");
    if(x||y){
      if(e.shiftKey)scroll(x*20,y*20);else move(-x*10*rad,-y*10*rad);
    }else if(key==="Home")home();
    else if(key==="+"||key==="="||key==="-")magnify(key==="-"?1/1.2:1.2);
    else return;
    e.preventDefault();e.stopPropagation();
  });
  stage.append(canvas);
  const observer=new ResizeObserver(render);observer.observe(mat);
  // A scene that moves its own camera reads the lens here and sets what it needs.
  function pose(next){
    if(next){
      if(next.at)center.copy(next.at);
      if(next.size)[width,height]=next.size;
      if(next.yaw!==undefined)yaw=next.yaw;
      if(next.pitch!==undefined)pitch=clamp(next.pitch,-1.57,1.57);
      if(next.zoom!==undefined)zoom=next.zoom;
      if(next.pan)[panX,panY]=next.pan;
      render();
    }
    return {yaw,pitch,zoom,size:[width,height],pan:[panX,panY]};
  }
  return {scene,root,canvas,view,draw,project,renderer,pose,get held(){return pointer.size>0;},
    get lost(){return gone||context.isContextLost();},
    painter(fn){paint=fn;},
    // Let the browser prepare the materials in the background before the first picture.
    prepare(){return renderer.compileAsync(scene,camera);},
    // Let the picture follow the speed of the computer.
    ease(){eased=true;},
    // How far this picture is reduced while it moves, 0 for full size.
    get reduced(){return sized;},
    active(on){enabled=on;if(on)render();},
    control(cmd){if(cmd==="minus")magnify(1/1.25);if(cmd==="plus")magnify(1.25);},
    destroy(){
      enabled=false;clearTimeout(rest);observer.disconnect();cancelAnimationFrame(lens);
      over.abort();release(scene);renderer.dispose();renderer.forceContextLoss();canvas.remove();
    }
  };
}
