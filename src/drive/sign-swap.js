// Changes the three destination signs as I do it by hand. The front and rear blocks come straight out. The side block
// turns out of its window at the tail end first and then comes away. The next block goes in the same way.
import {T,v,rad,rotationAround} from "./stage.js";
import routes from "./records/routes.json";

// Where each sign is on a route's sheet, and the size of the sheet.
const sheet={sign:[0,0,1058,150],side:[0,156,850,189],tail:[0,351,945,151]},sheetSize=[1058,502];
const out=5.4,swing=-30*rad,hinge=v(-2.9,4.6,-62.41),Y=v(0,1,0);
const clamp=x=>Math.max(0,Math.min(1,x)),ease=t=>t*t*(3-2*t),leave=t=>1-(1-t)**3,arrive=t=>1-(1-t)**2.4;
// The way out of the bus, 0 in place and 1 clear of it.
const paths={
  front:k=>new T.Matrix4().makeTranslation(0,0,-out*k),
  rear:k=>new T.Matrix4().makeTranslation(0,0,out*k),
  side:k=>rotationAround(hinge,Y,swing*ease(clamp(k/.5))).premultiply(new T.Matrix4().makeTranslation(-out*ease(clamp((k-.34)/.66)),0,0))
};
const lapse={out:.56,hand:.44,back:.64,gap:.1},whole=lapse.out+lapse.hand+lapse.back;

export function signSwap({root,movers,texture,renderer,prints,sheetOf,wake,still,stickers,inkFor}){
  const files=new Map([[routes[0][0],Promise.resolve(texture)]]);
  const load=id=>{
    if(!files.has(id)){
      const file=sheetOf(id).then(async image=>{
        await image.decode?.().catch(()=>{});
        const t=new T.Texture(image);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;t.needsUpdate=true;renderer.initTexture(t);return t;
      });
      files.set(id,file);file.catch(()=>files.delete(id));
    }
    return files.get(id);
  };
  // Three copies of a sign's face: on the bus, on the block that leaves and on the block that comes.
  function face(key,holder,fades){
    return stickers(key).map(({name,mesh,lit})=>{
      const ink=inkFor(texture,lit),m=mesh(ink);holder.add(m);
      return {name,m,ink,paint(id,t){
        if(name==="access")return;
        const own=id===routes[0][0];m.userData.crop(own?prints[name]:sheet[name],own?prints.size:sheetSize);
        ink.map=t;ink.emissiveMap=t;
      }};
    });
  }
  const sides=Object.keys(paths).map((key,i)=>{
    const mover=movers.get("sign-"+key),fixed=new T.Group();root.add(fixed);
    const loose=()=>{
      const g=new T.Group(),skin=mover.ink.clone();skin.transparent=true;
      const block=new T.Mesh(mover.mesh.geometry.clone(),skin);block.geometry.setIndex(mover.data.pick("alone",0,false));block.renderOrder=1;
      g.add(block);g.matrixAutoUpdate=false;g.visible=false;root.add(g);
      const prints=face(key,g);
      return {g,prints,fade(a){skin.opacity=a;for(const x of prints){x.ink.opacity=a;}},dispose(){block.geometry.dispose();skin.dispose();}};
    };
    return {key,i,mover,fixed,on:face(key,fixed),old:loose(),fresh:loose(),path:paths[key]};
  });
  // `going` is the change under way. Its picture `t` may still be on the way while the old block comes out.
  let shown=routes[0][0],going=null,failed=null,time=0,seen=true;
  const paintAll=(which,id,t)=>{for(const s of sides)for(const x of which(s))x.paint(id,t);};
  function finish(){
    if(going.t){paintAll(s=>s.on,going.id,going.t);shown=going.id;}
    going=null;
    for(const s of sides){s.old.g.visible=s.fresh.g.visible=false;s.fixed.visible=seen;s.mover.away=false;}
  }
  function bring(id){
    const job=going={id,t:null};
    load(id).then(t=>{if(going!==job)return;job.t=t;paintAll(s=>s.fresh.prints,id,t);wake();},
      // Without its picture the old block goes back in.
      ()=>{if(going!==job)return;failed=id;setTimeout(()=>{failed=null;},4000);bring(shown);});
  }
  function move(){
    for(const s of sides){
      const t=time-s.i*lapse.gap,a=clamp(t/lapse.out),h=(t-lapse.out)/lapse.hand,b=clamp((t-lapse.out-lapse.hand)/lapse.back);
      const begun=t>0,done=b===1;
      s.mover.away=begun&&!done;s.fixed.visible=!begun||done;
      if(done&&!s.changed){s.changed=true;for(const x of s.on)x.paint(going.id,going.t);}
      s.old.g.visible=begun&&h<1;s.fresh.g.visible=h>0&&!done;
      if(s.old.g.visible){
        const k=clamp(h);s.old.g.matrix.copy(s.path(leave(a))).premultiply(new T.Matrix4().makeTranslation(0,-7*k*k,0));
        s.old.fade(1-clamp((k-.3)/.6));s.old.g.matrixWorldNeedsUpdate=true;
      }
      if(s.fresh.g.visible){
        const k=arrive(clamp(h));s.fresh.g.matrix.copy(s.path(1-ease(b))).premultiply(new T.Matrix4().makeTranslation(0,5.2*(1-k),0));
        s.fresh.fade(clamp(h/.45));s.fresh.g.matrixWorldNeedsUpdate=true;
      }
    }
  }
  return {
    // Moves the signs on by one picture. True while there is more to come.
    step(want,dt,clear){
      if(want===failed)want=going?going.id:shown;
      if(!going){
        if(want===shown||!clear)return false;
        time=0;
        for(const s of sides){s.changed=false;s.on.forEach((x,j)=>{const o=s.old.prints[j];o.m.geometry.attributes.uv.copy(x.m.geometry.attributes.uv).needsUpdate=true;o.ink.map=x.ink.map;o.ink.emissiveMap=x.ink.emissiveMap;});}
        bring(want);
      }else if(want!==going.id&&time<=lapse.out)bring(want); // the next block is not in sight yet
      if(still()||!seen){if(!going.t)return false;finish();return true;}
      // The old block waits outside until the next picture is here. After a new choice the current change hurries.
      time+=Math.min(dt,.05)*(want===going.id?1:2.6);if(!going.t)time=Math.min(time,lapse.out);
      const held=!going.t&&time===lapse.out;
      move();
      if(time>=whole+lapse.gap*(sides.length-1))finish();
      return !held;
    },
    // A sign chosen while the bus was loading is on it from the start.
    async begin(id){
      if(id===shown)return;
      const t=await Promise.race([load(id).catch(()=>null),new Promise(ok=>setTimeout(ok,1500))]);
      if(t){paintAll(s=>s.on,id,t);shown=id;}
    },
    // With the body see-through or gone the signs are plain blocks, and a change under way is finished at once.
    show(on){
      if(on===seen)return;
      seen=on;if(going)finish();else for(const s of sides)s.fixed.visible=on;
    },
    // Shown once out of sight so that their materials are ready before the first change.
    rehearse(on){for(const s of sides)s.old.g.visible=on;},
    destroy(){for(const [id,t] of files)if(id!==routes[0][0])t.then(x=>x.dispose(),()=>{});for(const s of sides){s.old.dispose();s.fresh.dispose();}}
  };
}
