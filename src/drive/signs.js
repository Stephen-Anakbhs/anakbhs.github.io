// The three destination signs lift off the bus as whole blocks. Numbers are positions in my Studio file.
export const signs={
  front:[1072,1073,1079,1080,...Array.from({length:11},(_,i)=>1438+i)],
  side:Array.from({length:11},(_,i)=>3424+i),
  rear:Array.from({length:7},(_,i)=>1368+i)
};
const black=new Set(Object.values(signs).flat());
// The finished bus differs from the August 2022 file in a few parts. The sign blocks are black, three 1 x 3 tiles
// back the side sign so that it leaves its window, and the two bars of the middle door sit higher in their clips,
// where they pass each other. The other clips and pin ends move by less than half a millimeter.
const swap={3424:["63864",[-1.5,4.696,-60.912]],3425:["63864",[-1.5,4.696,-54.912]]};
const slide={537:[0,.783,-.623,.75],597:[0,.804,.595,.4],539:[-1,0,0,.045],561:[1,0,0,.06],564:[0,0,-1,.06],565:[0,0,-1,.06],648:[0,0,-1,.05],1835:[0,0,-1,.05]};
export function finished(items){
  const back=items.find(i=>i[2]===3434);
  return items.map(i=>{
    let [part,code,id,extra,at,turn]=i;
    if(swap[id]){[part,at]=swap[id];turn=back[5];}
    if(slide[id]){const [x,y,z,by]=slide[id];at=[at[0]+x*by,at[1]+y*by,at[2]+z*by];}
    if(black.has(id))code=0;
    return part===i[0]&&code===i[1]&&at===i[4]?i:[part,code,id,extra,at,turn];
  });
}
