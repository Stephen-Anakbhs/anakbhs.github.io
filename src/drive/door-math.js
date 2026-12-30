// In Studio X is across the aisle and Z points to the front. Y points down.
// A slides in X. B slides in Z. Keep AB constant and take the assembly branch containing the closed pose.
export function forward(leaf,s){
  const [x,z]=leaf.a, h=leaf.b[0]-x,k=leaf.b[1]-z;
  const square=h*h+k*k-(h-s)*(h-s);
  if(square<0)throw new RangeError("Stroke exceeds the reach of the door arm");
  const q=Math.sign(k)*Math.sqrt(square),theta=Math.atan2(q,h-s)-Math.atan2(k,h);
  const cos=Math.cos(theta),sin=Math.sin(theta);
  const map=([xx,zz])=>[x+s+(xx-x)*cos-(zz-z)*sin,z+(xx-x)*sin+(zz-z)*cos];
  return {theta,travel:s,slide:q-k,map,A:[x+s,z],B:[leaf.b[0],z+q],edge:map(leaf.end)};
}
// A leaf stands square to the doorway when A has travelled the sum of its two offsets from B.
// On the finished bus every leaf opens that far.
export const reach=leaf=>Math.abs(leaf.b[0]-leaf.a[0])+Math.abs(leaf.b[1]-leaf.a[1]);
export function evaluateDoor(record,percent){
  // The saved drawing sets the two middle leaves 0.05 stud apart, less than the play between
  // a rack and its pinion. Let each finish square and turn the shared shaft by their mean.
  const each=record.leaves.map(reach),s=each.reduce((a,b)=>a+b)/each.length*percent/100;
  // Ten teeth on four pitches of rack. One turn of the 8T final pinion passes eight teeth.
  const pinion=2*Math.PI*s/3.2;
  return {s,pinion,shafts:record.shaft.map(row=>pinion*row.ratio),panels:record.leaves.map((x,i)=>forward(x,each[i]*percent/100))};
}
