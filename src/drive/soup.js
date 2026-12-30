// The whole bus as a few merged meshes. Each keeps every facet of the saved parts, in one fixed order that
// media/bus/bus-seen.bin also uses to say from where a facet can be seen.
import {busRig} from "./rig.js";

export const isGlass=code=>code===47||code===40;
export function busSoup(meta){
  const rig=busRig(meta),{m}=rig,still=[],bodies=new Map(),rank=new Map(),seen=new Set();
  // Where two colors share a plane the later one shows, so the colors keep the order in which the parts bring them.
  for(const i of m.items){
    const key=rig.keyOf(i[2],i[3],i[0],i[1]);if(key===null)continue;
    const pid=m.profiles?.[i[2]]??i[0],entry={id:i[2],pid,code:i[1],extra:i[3],at:i[4],turn:i[5],painted:!!m.meshes[pid].c};
    const mesh=pid+"/"+i[1]+"/"+key,ink=key+":"+(entry.painted?"print":i[1]);
    if(!seen.has(mesh)){seen.add(mesh);if(!rank.has(ink))rank.set(ink,rank.size);}
    entry.rank=rank.get(ink);
    if(/^(body|roof)/.test(key))still.push(entry);
    if(!/^(body|roof)$/.test(key)){if(!bodies.has(key))bodies.set(key,[]);bodies.get(key).push(entry);}
  }
  const order=(a,b)=>a.rank-b.rank||(a.pid<b.pid?-1:a.pid>b.pid?1:a.id-b.id);
  still.sort(order);for(const list of bodies.values())list.sort(order);
  return {rig,still,bodies};
}
