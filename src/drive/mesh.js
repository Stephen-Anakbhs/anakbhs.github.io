// Puts the saved parts together as one still body and one mesh per moving body. No facet is simplified. Each picture
// draws only the facets that can be seen from its side. media/bus/bus-seen.bin lists them, from renderings around the bus.
import {T,partGeometry} from "./stage.js";
import {busSoup} from "./soup.js";
import {unpack} from "./unpack.js";

export const sides=9,under=8;
// "joints" is what shows of the see-through body over its own depth, with the fine lines between the bricks.
const modes=["solid","roof","clear","joints"];

/** The saved bus: what it consists of, and its numbers. */
export async function readBus(file){
  const bin=await unpack(file),header=new DataView(bin);
  if(header.getUint32(0)!==0x42424131)throw Error("This is not the bus");
  const length=header.getUint32(4,true),base=8+length;
  const meta=JSON.parse(new TextDecoder().decode(new Uint8Array(bin,8,length)));
  return {meta,typed:([o,n],Type=Float32Array)=>new Type(bin,base+o,n)};
}

// Three wheels of the saved bus wear a cover with six holes (part 4185), which the finished one does not have. They stay in
// the list, so that every facet keeps its number, and are not drawn. What was behind them was never seen in the
// renderings: of those wheels every facet is drawn.
const covers=new Set([80,271,352]);
// The end of the axle in the rear wheel by the doors, red in the saved bus, is light gray on the finished one.
const repainted=new Map([[76,71]]);
const every={side:()=>0x1ff,small:()=>0,alone:()=>1};

export async function readSeen(file){
  const b=new Uint8Array(await unpack(file));
  const [still,moving]=new Uint32Array(b.buffer,0,2);
  let at=8;const plane=n=>b.subarray(at,at+=n);
  // Four low bytes, then one byte with the ninth direction of each mode and the single marks.
  const set=n=>{const a=modes.map(()=>plane(n)),rest=plane(n),ninth=[0,1,2,7];return {side:(k,i)=>a[k][i]|(rest[i]>>ninth[k]&1)<<8,small:i=>rest[i]>>3&7,alone:i=>rest[i]>>6&1};};
  return {still:set(still),moving:set(moving),count:[still,moving]};
}

/** `check` throws when nobody wants the bus any more. */
export async function busMesh({meta,typed},seen,check){
  // Let the page scroll and play while the parts come together.
  let since=performance.now();
  const breathe=()=>performance.now()-since<16?null:(globalThis.scheduler?.yield?scheduler.yield():new Promise(done=>setTimeout(done))).then(()=>{check();since=performance.now();});
  const {rig,still,bodies}=busSoup(meta),{m}=rig;
  const inks=[],inkAt=new Map(),ink=(rgb,printed)=>{const k=rgb.map(x=>x.toFixed(4)).join()+printed;if(!inkAt.has(k)){inkAt.set(k,inks.length);inks.push([...rgb,printed]);}return inkAt.get(k);};
  const solid={},plainInk=code=>solid[code]??=ink(new T.Color("#"+m.palette[code]).toArray(),0);
  // One indexed copy of each part. Corners with the same point, direction and print share a vertex.
  const shapes=new Map();
  function shape(pid,code){
    const painted=!!m.meshes[pid].c,key=painted?pid+":"+code:pid;
    if(shapes.has(key))return shapes.get(key);
    const g=partGeometry(m,typed,pid,code),P=g.attributes.position.array,N=g.attributes.normal.array,C=g.attributes.color?.array,from=typed(m.meshes[pid].f,Uint32Array);
    const n=from.length,index=new Uint32Array(n),first=new Int32Array(m.meshes[pid].v[1]/3).fill(-1),next=[],corner=[],inkOf=C?[]:null;
    for(let j=0;j<n;j++){
      const c=C?ink([C[3*j],C[3*j+1],C[3*j+2]],1):0;let v=first[from[j]];
      while(v>=0){const o=3*corner[v];if(N[o]*N[3*j]+N[o+1]*N[3*j+1]+N[o+2]*N[3*j+2]>.9995&&(!C||inkOf[v]===c))break;v=next[v];}
      if(v<0){v=corner.length;corner.push(j);next.push(first[from[j]]);first[from[j]]=v;inkOf?.push(c);}
      index[j]=v;
    }
    const V=new Float32Array(3*corner.length),D=new Float32Array(3*corner.length);
    corner.forEach((j,v)=>{for(let d=0;d<3;d++){V[3*v+d]=P[3*j+d];D[3*v+d]=N[3*j+d];}});
    const s={V,D,index,inkOf,facets:n/3,count:corner.length,mark:new Int32Array(corner.length).fill(-1),to:new Uint32Array(corner.length)};
    shapes.set(key,s);return s;
  }
  let stamp=0;
  // `marks` tells what to keep. Facets keep the order of bus-soup.js.
  async function merge(list,marks,start){
    const kept=[];let vertices=0,facets=0,at=start;
    if(list.some(i=>covers.has(i.id)))marks=every;
    for(const i of list){
      const s=shape(i.pid,i.code),wait=breathe();if(wait)await wait;
      if(covers.has(i.id)){at+=s.facets;continue;}
      stamp++;let any=false;
      for(let t=0;t<s.facets;t++){
        const f=at+t;if(!(marks.side(0,f)|marks.side(1,f)|marks.side(2,f)|marks.side(3,f)|marks.small(f)|marks.alone(f)))continue;
        any=true;facets++;for(let k=3*t;k<3*t+3;k++){const v=s.index[k];if(s.mark[v]!==stamp){s.mark[v]=stamp;vertices++;}}
      }
      if(any)kept.push([i,s,at]);at+=s.facets;
    }
    const V=new Float32Array(3*vertices),N=new Int8Array(4*vertices),C=new Uint16Array(4*vertices).fill(65535),inkOf=new Uint8Array(vertices),I=new Uint32Array(3*facets);
    const bits=modes.map(()=>new Uint16Array(facets)),small=new Uint8Array(facets),alone=new Uint8Array(facets);
    let nv=0,nf=0;
    for(const [i,s,base] of kept){
      const wait=breathe();if(wait)await wait;
      const [a,b,c,d,e,f,g,h,l]=i.turn,[x,y,z]=i.at,own=plainInk(repainted.get(i.id)??i.code);stamp++;
      for(let t=0;t<s.facets;t++){
        const q=base+t,m0=marks.side(0,q),m1=marks.side(1,q),m2=marks.side(2,q),m3=marks.side(3,q),sm=marks.small(q),al=marks.alone(q);
        if(!(m0|m1|m2|m3|sm|al))continue;
        bits[0][nf]=m0;bits[1][nf]=m1;bits[2][nf]=m2;bits[3][nf]=m2|m3;small[nf]=sm;alone[nf]=al;
        for(let k=0;k<3;k++){
          const v=s.index[3*t+k];
          if(s.mark[v]!==stamp){
            s.mark[v]=stamp;s.to[v]=nv;const X=s.V[3*v],Y=s.V[3*v+1],Z=s.V[3*v+2],p=s.D[3*v],r=s.D[3*v+1],w=s.D[3*v+2];
            V[3*nv]=a*X+b*Y+c*Z+x;V[3*nv+1]=d*X+e*Y+f*Z+y;V[3*nv+2]=g*X+h*Y+l*Z+z;
            const n0=a*p+b*r+c*w,n1=d*p+e*r+f*w,n2=g*p+h*r+l*w,len=127/(Math.hypot(n0,n1,n2)||1);
            N[4*nv]=Math.round(n0*len);N[4*nv+1]=Math.round(n1*len);N[4*nv+2]=Math.round(n2*len);
            inkOf[nv++]=s.inkOf?s.inkOf[v]:own;
          }
          I[3*nf+k]=s.to[v];
        }
        nf++;
      }
    }
    const position=new T.BufferAttribute(V,3),normal=new T.BufferAttribute(N,4,true),color=new T.BufferAttribute(C,4,true),box=new T.Box3().setFromBufferAttribute(position),ball=box.getBoundingSphere(new T.Sphere());
    const views=new Map();let tinted=null;
    // The facets to draw for a mode and a side, with the smallest ones too for a close look. "alone" is the body with
    // nothing in front of it.
    function pick(mode,side,fine){
      const key=mode+side+fine;if(views.has(key))return views.get(key);
      const k=modes.indexOf(mode),b=bits[k],bit=1<<side,sm=1<<Math.min(k,2),on=k<0?t=>alone[t]:fine?t=>b[t]&bit||small[t]&sm:t=>b[t]&bit;
      let n=0;for(let t=0;t<facets;t++)if(on(t))n++;
      const out=vertices<65536?new Uint16Array(3*n):new Uint32Array(3*n);let q=0;
      for(let t=0;t<facets;t++)if(on(t)){out[q++]=I[3*t];out[q++]=I[3*t+1];out[q++]=I[3*t+2];}
      const a=new T.BufferAttribute(out,1);views.set(key,a);return a;
    }
    function geometry(){
      const g=new T.BufferGeometry();g.setAttribute("position",position);g.setAttribute("normal",normal);g.setAttribute("color",color);
      g.boundingBox=box;g.boundingSphere=ball;return g;
    }
    function tint(hue,amount){
      const key=hue+"/"+amount;if(key===tinted)return;tinted=key;
      const t=new T.Color(hue??0).toArray(),mix=inks.map(([r,g,b,printed])=>[r,g,b].map((x,d)=>Math.round(65535*(printed?x*(1+(t[d]-1)*amount):x+(t[d]-x)*amount))));
      for(let v=0;v<vertices;v++){const c=mix[inkOf[v]];C[4*v]=c[0];C[4*v+1]=c[1];C[4*v+2]=c[2];}
      color.needsUpdate=true;
    }
    tint(null,0);
    return {geometry,pick,tint,facets,vertices,end:at};
  }
  const body=await merge(still,seen.still,0),parts=new Map();
  if(body.end!==seen.count[0])throw Error("Bus views do not match the model");
  let at=0;for(const [key,list] of bodies){const s=await merge(list,seen.moving,at);at=s.end;parts.set(key,s);}
  if(at!==seen.count[1])throw Error("Bus views do not match the model");
  shapes.clear();
  return {rig,body,parts};
}
