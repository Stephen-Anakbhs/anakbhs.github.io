import {T,v} from "./stage.js";
// Working sections only. No part position, part scale, or hinge is adjusted.
// The rear upright sweeps down to Studio Z = 6.193. The jamb extends
// to 6.450. A plane at 6.14 shows the movement without the fixed overlap.
// Keep local stops and the header beside the rack out of the section too.
const cuts=[
  ["rear","end",1,6.14,[603,952,1018,2674,2678,2693,2761,2762,2773,2774,2775,2776,2777,2778,2781,2782,2783,2785,2786,2787,2788,2796,2797,2798,2799,2800,2806,2807,2808,2809,2810,2811,2812,2813,2814,2815,2823,2824,2831,2876,2911,2912,2916,2981,2982]],
  ["rear","rackEnd",-1,-7.48,[2907,2908,2939,2970,2971]],
  ["front","end",-1,-69.68,[681,682,684,3508,3509]],
  ["front","rackEnd",1,68.40,[1288,1476,1568,1569,1571,1602,1737]],
  ["middle","post",1,29.24,[388]],
  ["middle","end",-1,-37.6,[1757]],
  ["middle","rackEnd",1,36.34,[462,485,487,488,489]],
  ["middle","rackStart",-1,-30.5,[475,476,505,506]],
];
export const sliceId=new Map();
for(const [bay,group,,,parts]of cuts)for(const n of parts)sliceId.set(n,bay+":cut"+group);
export const cutPlanes=()=>new Map(cuts.map(([bay,group,sign,c])=>[bay+":cut"+group,[new T.Plane(v(0,0,sign),c)]]));
