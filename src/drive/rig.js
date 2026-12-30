// Which mechanism each saved part belongs to, and which parts move as one body.
import {sliceId} from "./door-cuts.js";
import {front as F,rear as R,steering as S,drive as D,kneel as K} from "./parts.js";
import {signs,finished} from "./signs.js";
import trains from "./records/kneel-train.json";

export function busRig(meta){
  const m={...meta,items:finished([...meta.items,...meta.earlierGears,...meta.differential])};
  const [steerGear,driveGear]=meta.earlierGears.map(g=>g[2]);
  const spec=new Map(),info=new Map();
  const put=(ids,key,systems,kind="mech")=>{info.set(key,{systems,kind});for(const id of ids)spec.set(id,key);};
  const color=new Map(m.items.map(i=>[i[2],i[1]]));
  for(const [bay,r] of Object.entries(m.doors)){
    put([r.motor,r.guide],bay+"-fixed",["doors"]);
    r.shaft.forEach((row,j)=>{for(const id of row.ids)put([id],bay+"-shaft"+j+"-"+id,["doors"]);});
    r.leaves.forEach((l,i)=>{
      put(l.panel.filter(id=>color.get(id)!==47),bay+"-leaf"+i,["doors"],"leaf");
      put(l.panel.filter(id=>color.get(id)===47),bay+"-pane"+i,["doors"],"pane");
      put(l.ornament.filter(id=>id!==1359),bay+"-rail"+i,["doors"],"rail");
      put(l.rack,bay+"-rack"+i,["doors"]);put(l.slide,bay+"-slide"+i,["doors"]);
    });
  }
  put([168,1995],"front-sill",["doors"]);
  put(S.servo,"servo",["steering"]);
  for(const id of S.pinion)put([id],"pinion-"+id,["steering"]);
  for(const id of [...S.bevel,steerGear])put([id],"bevel-"+id,["steering"]);
  put(F.rack,"rack",["steering"]);put(F.tie,"tie",["steering"]);
  put(F.near,"front-near",["steering","kneeling"]);put(F.far,"front-far",["steering"]);
  put(F.nearWheel,"front-near-wheel",["steering","kneeling"],"wheel");put(F.farWheel,"front-far-wheel",["steering"],"wheel");
  put(F.arm,"front-arm",["kneeling"]);put(R.arm,"rear-arm",["kneeling"]);
  put(R.joint,"rear-joint",["drive"]);put(R.nearWheel,"rear-near-wheel",["drive","kneeling"],"wheel");put(R.farWheel,"rear-far-wheel",["drive"],"wheel");
  put(D.motors,"drive-motors",["drive"]);put(m.differential.map(i=>i[2]),"differential",["drive"]);
  for(const id of [...D.motorA,...D.motorB])put([id],"drive-pinion-"+id,["drive"]);
  put([...D.shaft,driveGear],"drive-shaft",["drive"]);
  put(K.motor,"kneel-motor",["kneeling"]);
  trains.forEach((t,i)=>put(t.ids,"train-"+i,["kneeling"]));
  for(const [place,ids] of Object.entries(signs))put(ids,"sign-"+place,["signs"],"sign");
  const skip=new Set([...K.bodies,1359]);
  function keyOf(no,extra,pid,code){
    if(skip.has(no))return null;
    if(spec.has(no))return spec.get(no);
    const cut=sliceId.get(no);
    return cut?"cut:"+cut:(extra===1?"roof":"body")+(code===47||code===40?"-glass":"");
  }
  const kindOf=key=>info.get(key)?.kind??(key.startsWith("cut:")?"body":key.includes("glass")?"glass":key.startsWith("roof")?"roof":"body");
  return {m,info,keyOf,kindOf,steerGear,driveGear,trains};
}
