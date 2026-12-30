// Functional sketch in stud pitches, +X away from the curb, +Y up. The slider
// sets equal actuator contraction at the two ends. The illustrated travel is
// deliberately separate from the limits of the finished bus.
import seats from "./records/actuators.json";
export const limits={rack:.67,stroke:.40};
export function jack(end,stroke){
  // The rod eye is seated on the actual cross pin, one stud beyond the
  // library's contracted position. The barrel pivots at its fixed mount.
  const data=seats[end];
  const [pivot,y0]=data.pivot,[mount,my]=data.mount;
  const r=data.eye[0]-pivot,h=y0-data.eye[1],e=y0-my;
  const at=a=>[pivot+r*Math.cos(a)+h*Math.sin(a),h*Math.cos(a)-r*Math.sin(a)];
  const length=([x,y])=>Math.hypot(x-mount,y-e);
  let lo=0,hi=.35;
  for(let i=0;i<40;i++){
    const a=(lo+hi)/2;
    if(length(at(a))>data.reach-stroke)lo=a;else hi=a;
  }
  const beta=stroke===0?0:(lo+hi)/2,eye=at(beta);
  const tip=[eye[0],eye[1]-y0,-data.mount[2]],fixed=[mount,-my,-data.mount[2]];
  return {pivot,mount,beta,eye,crank:[pivot+r*Math.cos(beta),-r*Math.sin(beta)],length:length(eye),tip,fixed,
          center:[pivot,-y0,-data.pivot[2]],pin:data.pin,extension:length(eye)-6};
}
export function solveChassis(steering,kneel){
  const travel=steering*limits.rack/100,stroke=kneel*limits.stroke/100;
  const front=jack("front",stroke),rear=jack("rear",stroke);
  const {beta,eye,length}=front,lift=4*Math.sin(beta),hub=[4-4*Math.cos(beta),lift];
  // The rack point moves in the body frame. Project the fixed-length tie into
  // the steering plane, then intersect it with the circle of the steering arm.
  function solveTie(side,base,arm,anchor){
    const r=3,k=anchor[0]-base[0],h=anchor[2]-base[2],t=anchor[1]-base[1];
    const d=Math.hypot(k,h),radius2=arm*arm-t*t;
    const x=(r*r+d*d-radius2)/(2*d),y=Math.sqrt(Math.max(0,r*r-x*x))*side;
    const end=[base[0]+(x*k-y*h)/d,base[1],base[2]+(x*h+y*k)/d];
    const angle=Math.atan2(base[0]-end[0],base[2]-end[2]);
    return {base,end,anchor,angle,arm};
  }
  const ties=[
    solveTie(-1,[hub[0],1.5+hub[1],0],5,[5+travel,1.5,-3]),
    solveTie(1,[10,1.5,0],4,[6+travel,1.5,-3])];
  // The road view is the front cross section. Account for the wheel centres
  // outboard of the kingpins when changing frames. Never use roll to drive a jack.
  const curb=hub[0]-1.59*Math.cos(ties[0].angle),far=10+1.53*Math.cos(ties[1].angle);
  const roll=Math.atan2(hub[1],far-curb);
  return {travel,stroke,front,rear,lift,beta,hub,eye,length,ties,roll,curb,far,
    rearNear:-1.96,rearFar:12.05,gear:travel*2*Math.PI/(12*.4)};
}
