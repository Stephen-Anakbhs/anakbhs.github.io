// The whole August 2022 assembly on its wheels. Every part keeps its saved place and moves with its own mechanism.
import {T,frameScene,v,rad,deg,rotationAround,partGeometry,plastic} from "./stage.js";
import {busMesh,readBus,readSeen,under} from "./mesh.js";
import {evaluateDoor} from "./door-math.js";
import {solveChassis} from "./chassis-math.js";
import {cutPlanes} from "./door-cuts.js";
import {signSwap} from "./sign-swap.js";
import {steering as S,drive as D} from "./parts.js";
import cutFaces from "./records/cut-faces.json";
import prints from "./records/prints.json";

const X=v(1,0,0),Y=v(0,1,0),Z=v(0,0,1),axes=[X,Y,Z];
const axleY=-5.304,frontZ=-56.99,rearZ=-18.94,radius=3.09,base=rearZ-frontZ;
const crown=1; // The ring gear faces the shaft from this side.
// Percent of the sketch's stroke. The tires rise .27 stud into the arches, as they do in my film of the
// finished bus, and stay clear of the bodywork at every steering angle.
const travel=35;
const tint={doors:0xa892ff,steering:0x3aa3f2,kneeling:0xf6892b,drive:0x2fc7a1};
const backdrop=0x12171c;
const views={
  all:{at:[5.1,-.1,-36.6],size:[86,35],yaw:-127,pitch:-13},
  doors:{at:[4,2.4,-38.5],size:[73,30],yaw:-112,pitch:-27},
  steering:{at:[5.2,-4.6,-59],size:[25,18],yaw:-140,pitch:-31},
  kneeling:{at:[5,-4.8,-37],size:[62,26],yaw:-118,pitch:-31},
  drive:{at:[5,-5,-14.5],size:[31,20],yaw:-52,pitch:-34}
};
// Where the destination signs are changed, from the front corner or from behind.
const signViews={front:{at:[1.6,4.5,-64.5],size:[42,23.5],yaw:-138,pitch:-7},rear:{at:[5,5.6,-2],size:[32,19],yaw:-33,pitch:-8}};
// Prints from my sticker sheets, in the places they have on the finished bus: x, y, z, width, height, side.
const placed=[
  ["badge",5.1,-4.59,-71.862,1.65,1.65,"front"],["plate",5.1,-6.49,-72.061,2.988,.992,"front"],["model",9.53,-4.107,-72.062,1.028,.459,"front"],
  ["logo",-2.935,-2.957,-43.56,8.64,2.912,"door"],
  ["railA",-2.912,9.485,-63.78,10.79,1.08,"door",0,1],["railB",-2.912,9.485,-3.87,5.52,.975,"door",0,1],["info",-2.93,-6.565,-50.23,2.075,1.087,"door"],
  ["railC",13.112,9.485,-64.49,9.21,1.12,"road",0,1],["railB",13.112,9.485,-3.87,5.52,.975,"road",0,1],["logo",13.132,-2.98,-27.95,8.64,2.912,"road"],["info",13.135,-6.56,-52.12,2.075,1.087,"road"],
  ["back",5.1,-.325,.596,2.19,2.19,"back"],["vent",5.1,1.85,.6,11.44,.696,"back"],
  ["plate",5.1,-5.613,.635,3.016,1,"back"],["redL",1.19,-5.61,.632,4.67,.934,"back"],["redR",9.01,-5.61,.632,4.67,.934,"back"],["model",-1.89,-.17,.629,1.028,.459,"back"]];
// These sit on the three sign blocks and leave the bus with them. The wheelchair symbol is on the front block.
const onSigns={front:[["sign",5.06,8.396,-71.475,11.29,1.622,"front",.95],["access",-.987,8.004,-71.482,.827,.83,"front"]],
  side:[["side",-2.918,4.596,-57.924,9.082,2.032,"door",.95]],rear:[["tail",5.094,8,.567,10.035,1.622,"back",.95]]};
const facing={front:[-1,0,0],back:[1,0,0],door:[0,0,1],road:[0,0,-1]};

const inkFor=(texture,lit=0)=>{
  const m=new T.MeshStandardMaterial({map:texture,transparent:true,roughness:.42,metalness:0,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,depthWrite:false});
  if(lit){m.color.setScalar(.3);m.emissiveMap=texture;m.emissive.set(0xffffff);m.emissiveIntensity=lit;}
  return m;
};
// One print as a flat piece on the bus. The same piece can show another part of another sheet later.
function sticker([name,x,y,z,w,h,side],material){
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),material),uv=mesh.geometry.attributes.uv,home=uv.clone(),right=v(...facing[side]);
  mesh.userData.crop=([px,py,pw,ph],[W,H])=>{for(let i=0;i<4;i++)uv.setXY(i,(px+home.getX(i)*pw)/W,1-(py+(1-home.getY(i))*ph)/H);uv.needsUpdate=true;};
  mesh.userData.crop(prints[name],prints.size);
  mesh.matrixAutoUpdate=false;mesh.matrix.makeBasis(right,Y,right.clone().cross(Y)).setPosition(x,y,z);
  mesh.renderOrder=2;return mesh;
}
function decals(root,texture){
  const groups=[0,1].map(()=>new T.Group()),ink=inkFor(texture);root.add(...groups);
  for(const row of placed)groups[row[8]??0].add(sticker(row,ink));
  return groups;
}
// A softbox room for the plastic to reflect.
function studio(renderer){
  const room=new T.Scene();room.background=new T.Color(0x20262b);
  const box=(x,y,z,w,h,d,hue,power)=>{
    const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshBasicMaterial({color:new T.Color(hue).multiplyScalar(power)}));
    m.position.set(x,y,z);room.add(m);
  };
  box(0,14,0,18,.2,10,0xffffff,5.2);box(-16,5,-4,.2,7,17,0xf4f8ff,3.6);box(15,4,3,.2,5,12,0xdfeaff,1.7);
  box(-3,4,-17,13,6,.2,0xffffff,2.6);box(4,3,17,12,4,.2,0xfff1de,1.3);box(0,-8,0,50,.2,50,0x3a4249,1);
  const maker=new T.PMREMGenerator(renderer),map=maker.fromScene(room,.035).texture;
  maker.dispose();room.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
  return map;
}
const floorShader={
  vertexShader:"varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}",
  fragmentShader:`varying vec3 w;uniform vec2 at;uniform vec2 heading;
float seam(vec2 p,float size,float wide){vec2 g=abs(fract(p/size-.5)-.5)*size;vec2 d=fwidth(p);vec2 l=1.-smoothstep(vec2(wide),vec2(wide)+d*1.4,g);return max(l.x,l.y)*(1.-smoothstep(size*.16,size*.42,max(d.x,d.y)));}
void main(){
 vec2 r=w.xz-at;float far=length(r);
 vec2 q=vec2(dot(r,vec2(heading.y,-heading.x)),dot(r,heading));
 vec2 b=max(abs(q)-vec2(7.2,36.),0.);float shade=exp(-dot(b,b)/9.);
 vec3 c=mix(vec3(.062,.073,.085),vec3(.0056,.0084,.0114),smoothstep(18.,150.,far));
 c+=vec3(.05,.062,.072)*(seam(w.xz,24.,.05)+.28*seam(w.xz,8.,.03))*(1.-smoothstep(50.,135.,far));
 c*=1.-.82*shade;
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
}`};
const ghostShader={
  vertexShader:`varying vec3 n;void main(){mat4 m=modelViewMatrix;
#ifdef USE_INSTANCING
 m=m*instanceMatrix;
#endif
 n=normalize(mat3(m)*normal);gl_Position=projectionMatrix*m*vec4(position,1.);}`,
  fragmentShader:`varying vec3 n;void main(){float f=pow(1.-abs(normalize(n).z),1.7);
 gl_FragColor=vec4(mix(vec3(.30,.40,.48),vec3(.74,.86,.94),f),.045+.30*f);
 #include <colorspace_fragment>
}`};
const smooth=(now,to,rate,dt)=>now+(to-now)*(1-Math.exp(-rate*dt));
const toward=(now,to,step)=>now<to?Math.min(to,now+step):Math.max(to,now-step);
const ease=t=>t*t*(3-2*t);

async function picture(file){
  const src=URL.createObjectURL(file);
  try{return await new T.TextureLoader().loadAsync(src);}finally{URL.revokeObjectURL(src);}
}
/** `on` is where it stands (frameScene), `lift` how far it is moved up in the picture, clear of the controls, `signs` is the box
 * they are changed with, `file` brings a file of the bus, `controls` holds what the visitor wants, `signal` says that the
 * cockpit has gone. The canvas comes last: a browser gives a page only a few to draw on. */
export async function openScene({on,lift,signs,file,controls,signal}){
  let scene;
  const check=x=>{
    if(signal.aborted)throw Error("The cockpit has gone");
    if(scene?.lost)throw Error("The browser has taken the drawing away");
    return x;
  };
  const bring=(name,read)=>file(name).then(check).then(read);
  const [source,seen,texture]=await Promise.all([bring("bus.bin",readBus),bring("bus-seen.bin",readSeen),bring("prints.webp",picture)]);
  const mesh=await busMesh(source,seen,check);
  scene=frameScene(on);
  try{return await furnish({scene,source,mesh,texture,lift,signs,controls,check});}
  catch(error){scene.destroy();throw error;}
}
async function furnish({scene,source,mesh:{rig,body,parts},texture,lift,signs,controls,check}){
  const {p}=controls,{renderer,root}=scene;
  scene.ease();
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=8;
  scene.scene.background=null;renderer.setClearColor(backdrop,1);
  renderer.toneMapping=T.NeutralToneMapping??T.NoToneMapping;renderer.toneMappingExposure=1.02;
  scene.scene.environment=studio(renderer);scene.scene.environmentIntensity=.86;
  scene.scene.traverse(o=>{if(o.isLight){o.intensity*=.5;o.layers.enableAll();}});
  const calm=matchMedia("(prefers-reduced-motion: reduce)");

  // ---- One still body, and one mesh for each part of a mechanism that moves by itself ----
  const {m,info,kindOf,steerGear,driveGear,trains}=rig;
  const paint=plastic(null,true),glaze=opacity=>Object.assign(plastic(null,true),{transparent:true,opacity,depthWrite:false,forceSinglePass:true});
  const glass=glaze(.3),pane=glaze(.34),movers=new Map();
  const hull=new T.Mesh(body.geometry(),paint),haze=new T.Mesh(body.geometry(),paint);
  haze.layers.set(1);root.add(hull,haze);
  for(const [key,data] of parts){
    const mesh=new T.Mesh(data.geometry(),key.startsWith("cut:")?paint.clone():paint);mesh.matrixAutoUpdate=false;root.add(mesh);
    movers.set(key,{mesh,data,ink:mesh.material,mode:"solid"});
  }
  function pose(key,at){const {mesh}=movers.get(key);mesh.matrix.copy(at);mesh.matrixWorldNeedsUpdate=true;}
  const at=no=>v(...m.items.find(i=>i[2]===no)[4]);
  const place=new Map([...S.pinion,...S.bevel,steerGear,...D.motorA,...D.motorB,...D.shaft,driveGear].map(id=>[id,at(id)]));
  for(const r of Object.values(m.doors))for(const row of r.shaft)for(const id of row.ids)place.set(id,at(id));
  for(const t of trains)t.at=at(t.ids[0]);
  const [reds,rails]=decals(root,texture);
  const swap=signSwap({root,movers,texture,renderer,prints,sheetOf:p.sheet,wake:()=>p.wake?.(),still:()=>calm.matches,
    stickers:key=>onSigns[key].map(row=>({name:row[0],mesh:ink=>sticker(row,ink),lit:row[7]??0})),inkFor});

  // The two halves of each actuator, and the ball-jointed link that the saved drawing leaves out.
  const extra=(systems,make)=>{const o=make();o.matrixAutoUpdate=false;root.add(o);return {o,systems};};
  const plain=(geo,color)=>{geo.deleteAttribute?.("color");return new T.Mesh(geo,plastic(color,false));};
  const housing=partGeometry(m,source.typed,"la-housing",71),piston=partGeometry(m,source.typed,"la-rod",71);
  const jacks=["front","rear"].map(end=>({end,body:extra(["kneeling"],()=>plain(housing,"b9bfc3")),rod:extra(["kneeling"],()=>plain(piston,"8d9499"))}));
  const link=extra(["steering"],()=>plain(new T.CylinderGeometry(.19,.19,1,18),"30383d"));
  const balls=[0,1].map(()=>extra(["steering"],()=>plain(new T.SphereGeometry(.36,20,14),"30383d")));
  const extras=[...jacks.flatMap(j=>[j.body,j.rod]),link,...balls];

  // Bricks are hollow. Where an opening door needs a section, close the sliced bricks with a solid face.
  const lids=[];
  for(const [key,{z,n,faces}] of Object.entries(cutFaces))for(const [code,shapes] of Object.entries(faces)){
    if(+code===47||+code===40)continue;
    const xyz=[];
    for(const f of shapes)for(let i=2;i<f.length/2;i++)for(const k of [0,i-1,i])xyz.push(f[2*k],f[2*k+1],z-n*.004);
    const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(xyz,3));g.computeVertexNormals();
    const o=new T.Mesh(g,plastic(m.palette[code],false));o.material.side=T.DoubleSide;o.visible=false;root.add(o);lids.push({o,bay:key.split(":")[0]});
  }

  // Draw what this side of the bus shows, and the smallest facets too once the reader comes close.
  const gaze=v(),level=new T.Matrix4();
  let side=0,close=false;
  const show=(mesh,index)=>{if(mesh.geometry.index!==index)mesh.geometry.setIndex(index);mesh.visible=index.count>0;};
  function aim(renderer,camera){
    camera.getWorldDirection(gaze).negate().transformDirection(level.copy(root.matrixWorld).invert());
    const pitch=Math.asin(gaze.y)*deg,yaw=Math.atan2(gaze.x,gaze.z)*deg;
    if(pitch<(side===under?0:-1.5))side=under;
    else{
      const off=Math.abs(((yaw-45*side)%360+540)%360-180);
      if(side===under||off>27)side=(Math.round(yaw/45)+8)%8;
    }
    const span=2*Math.tan(camera.fov*rad/2)*170,fine=!scene.reduced&&renderer.domElement.height/span>34;
    close=fine;
    if(p.body==="solid"||p.body==="roof")show(hull,body.pick(p.body,side,fine));else hull.visible=false;
    haze.visible=false;
    for(const x of movers.values()){
      if(x.on&&!x.see&&!x.away)show(x.mesh,x.data.pick(fine?"alone":x.mode,x.mode==="alone"||fine?0:side,false));else x.mesh.visible=false;
    }
  }
  // The see-through part is drawn twice, first its depth and then its color with the lines between the bricks.
  function veil(mode){
    show(haze,body.pick(mode,side,close));
    for(const x of movers.values())if(x.on&&x.see)show(x.mesh,x.data.pick(mode,side,close));
  }

  const floor=new T.Mesh(new T.PlaneGeometry(900,900).rotateX(-Math.PI/2),new T.ShaderMaterial({...floorShader,uniforms:{at:{value:new T.Vector2()},heading:{value:new T.Vector2(0,-1)}}}));
  scene.scene.add(floor);

  // ---- What is solid, see-through or gone ----
  const depthOnly=new T.MeshBasicMaterial({colorWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:1.4,polygonOffsetUnits:2});
  const ghost=new T.ShaderMaterial({...ghostShader,transparent:true,depthWrite:false,side:T.DoubleSide});
  let look="",ghosts=false;
  const layer=(objects,n)=>{for(const o of objects)o.layers.set(n);};
  function dress(){
    const stamp=p.system+"/"+p.body;if(look===stamp)return;look=stamp;
    const xray=p.body==="clear"||p.body==="off",every=p.system==="all";
    ghosts=p.body==="clear";
    const chosen=list=>every?list[0]:list.includes(p.system)?p.system:undefined;
    for(const [key,x] of movers){
      const kind=kindOf(key),own=info.get(key),mine=own&&kind!=="sign"&&chosen(own.systems),clear=kind==="glass"||kind==="pane";
      let hue=null,amount=0,see=false;
      x.on=true;x.mode=p.body;x.mesh.material=clear?glass:x.ink;
      if(xray&&!mine){
        // The haze already holds the fixed windows.
        x.on=ghosts&&kind!=="glass";x.mode="clear";see=true;
      }else if(xray){
        x.mode="alone";
        if(kind==="mech"){hue=tint[mine];amount=/motor|servo|fixed/.test(key)?.62:.9;}
        else if(kind==="pane"){hue=0x9ad4e6;amount=.6;x.mesh.material=pane;}
        else if(kind==="leaf"){hue=0x77818c;amount=.62;}
        else if(kind==="rail"){hue=0x77818c;amount=.3;}
      }else if(clear){
        x.mode="alone";x.on=!(p.body==="roof"&&key.startsWith("roof"));hue=0x9fb4bf;amount=.35;
      }
      x.see=see;x.data.tint(hue,amount);x.mesh.layers.set(see?1:0);
    }
    for(const {o,systems} of extras){
      const mine=chosen(systems);
      o.visible=!xray||!!mine||ghosts;layer([o],xray&&!mine?1:0);
      o.userData.ink??=o.material.color.clone();
      o.material.color.copy(o.userData.ink);if(xray&&mine)o.material.color.lerp(new T.Color(tint[mine]),.7);
    }
    reds.visible=!xray;rails.visible=p.body==="solid";swap.show(!xray);
  }
  scene.painter((r,world,camera)=>{
    aim(r,camera);
    r.autoClear=true;camera.layers.set(0);r.render(world,camera);
    if(ghosts){
      r.autoClear=false;camera.layers.set(1);
      veil("clear");world.overrideMaterial=depthOnly;r.render(world,camera);
      veil("joints");world.overrideMaterial=ghost;r.render(world,camera);
      world.overrideMaterial=null;r.autoClear=true;
    }
    camera.layers.set(0);
  });

  // ---- Where everything is ----
  const now={steer:0,speed:0,rolled:0,x:0,z:0,heading:0,front:0,back:0,kneel:0,roll:0};
  const planes=cutPlanes(),cutHome=new Map();
  for(const [key,pair] of planes){cutHome.set(key,pair[0].clone());movers.get("cut:"+key).ink.clippingPlanes=pair;}
  const turned=(matrix,angle)=>matrix.clone().multiply(angle);
  const cache={};
  const fresh=(name,...x)=>{const k=x.map(a=>a.toFixed(5)).join();if(cache[name]===k)return false;cache[name]=k;return true;};
  function doors(bay,percent){
    if(!fresh(bay,percent))return;
    const rec=m.doors[bay],q=evaluateDoor(rec,percent);
    rec.shaft.forEach(({ids,clock},j)=>{for(const id of ids)pose(bay+"-shaft"+j+"-"+id,rotationAround(place.get(id),Z,q.shafts[j]-clock));});
    q.panels.forEach((s,i)=>{
      const [x,z]=rec.leaves[i].a,turn=rotationAround(v(x,8.92,-z),Y,s.theta);turn.elements[12]+=s.travel;
      for(const part of ["leaf","pane","rail"])if(movers.has(bay+"-"+part+i))pose(bay+"-"+part+i,turn);
      const along=new T.Matrix4().makeTranslation(s.travel,0,0);
      pose(bay+"-rack"+i,along);if(bay==="front")pose("front-sill",along);
      pose(bay+"-slide"+i,new T.Matrix4().makeTranslation(0,0,-s.slide));
    });
  }
  // Lowest point of a wheel whose axle leans by `tip`, in the frame of the body rolled by `roll`.
  const bottom=(center,tip,roll,half)=>center.x*Math.sin(roll)+center.y*Math.cos(roll)-radius*Math.abs(Math.cos(roll+tip))-half*Math.abs(Math.sin(roll+tip));
  const place3=new T.Matrix4();
  function chassis(){
    const q=solveChassis(now.steer*100,now.kneel*travel);
    const P=v(...q.front.center),U=v(...q.rear.center);P.z=frontZ;U.z=rearZ;
    const wheel=-now.rolled/radius;
    const tiltF=rotationAround(P,Z,-q.front.beta),tiltR=rotationAround(U,Z,-q.rear.beta);
    const nearHub=v(0,axleY,frontZ),farHub=v(10,axleY,frontZ),back=v(5,axleY,rearZ);
    const spin=(hub)=>rotationAround(hub,X,wheel);
    const nearTurn=turned(tiltF,rotationAround(nearHub,Y,q.ties[0].angle)),farTurn=rotationAround(farHub,Y,q.ties[1].angle);
    if(fresh("chassis",now.steer,now.kneel)){
      pose("front-arm",tiltF);pose("rear-arm",tiltR);
      pose("front-near",nearTurn);pose("front-far",farTurn);
      const along=new T.Matrix4().makeTranslation(q.travel,0,0);
      pose("rack",along);
      for(const id of S.pinion)pose("pinion-"+id,rotationAround(place.get(id),Z,q.gear+m.clocks.pinion));
      for(const id of [...S.bevel,steerGear])pose("bevel-"+id,rotationAround(place.get(id),X,-q.gear+m.clocks.bevel));
      // The road-side link keeps its length between a pin on the rack and a pin on the steering arm.
      const pin=v(6.07,-3.3,-59.95),end=v(10.02,-3.3,-59.98),a=pin.clone().applyMatrix4(along),b=end.clone().applyMatrix4(farTurn);
      const yaw=Math.atan2(end.z-pin.z,end.x-pin.x)-Math.atan2(b.z-a.z,b.x-a.x);
      const tie=rotationAround(pin,Y,yaw);tie.elements[12]+=a.x-pin.x;pose("tie",tie);
      const one=v(.01,-3.24,-60).applyMatrix4(nearTurn),two=v(5.07,-3.24,-60.02).applyMatrix4(along),mid=one.clone().lerp(two,.5),run=two.clone().sub(one);
      link.o.matrix.compose(mid,new T.Quaternion().setFromUnitVectors(Y,run.clone().normalize()),v(1,run.length(),1));
      balls[0].o.matrix.makeTranslation(one.x,one.y,one.z);balls[1].o.matrix.makeTranslation(two.x,two.y,two.z);
      for(const {end:side,body,rod} of jacks){
        const {tip,fixed}=q[side],D1=v(...tip),E=v(...fixed),dir=E.clone().sub(D1).normalize(),bore=v(0,0,-1);
        const basis=new T.Matrix4().makeBasis(bore,dir.clone().cross(bore),dir);
        body.o.matrix.copy(basis).setPosition(E);rod.o.matrix.copy(basis).setPosition(D1);
      }
      for(const {o} of extras)o.matrixWorldNeedsUpdate=true;
      const motor=now.kneel*Math.PI*2*4.5;
      trains.forEach((t,i)=>{
        let turn=rotationAround(t.at,axes[t.axis],motor*t.ratio+t.clock);
        if(t.jack){
          // This bevel gear sits in the swinging actuator.
          const {tip,fixed}=q[t.jack];
          turn=rotationAround(v(...fixed),Z,Math.atan2(fixed[1]-tip[1],fixed[0]-tip[0])).multiply(turn);
        }
        pose("train-"+i,turn);
      });
      let lo=0,hi=.12;
      const nearF=v(-1.59*Math.cos(q.ties[0].angle),axleY,0).applyMatrix4(tiltF),nearR=v(-1.96,axleY,0).applyMatrix4(tiltR);
      const lean=(q.front.beta+q.rear.beta)/2,near=nearF.lerp(nearR,.5),far=v(11.8,axleY,0);
      for(let i=0;i<26;i++){const mid=(lo+hi)/2;if(bottom(near,-lean,mid,.95)>bottom(far,0,mid,.95))lo=mid;else hi=mid;}
      now.roll=q.front.beta<1e-5?0:lo;now.drop=bottom(far,0,now.roll,.95);
    }
    if(fresh("wheels",now.steer,now.kneel,now.rolled)){
      pose("front-near-wheel",turned(nearTurn,spin(nearHub)));pose("front-far-wheel",turned(farTurn,spin(farHub)));
      pose("rear-near-wheel",turned(tiltR,spin(back)));pose("rear-far-wheel",spin(back));
      pose("rear-joint",turned(rotationAround(U,Z,-q.rear.beta/2),spin(back)));
      const turns=wheel*28/20*crown;
      for(const id of D.motorA)pose("drive-pinion-"+id,rotationAround(place.get(id),Z,-turns*20/12+m.clocks.motorA));
      for(const id of D.motorB)pose("drive-pinion-"+id,rotationAround(place.get(id),Z,-turns*20/12+m.clocks.motorB));
      pose("drive-shaft",rotationAround(place.get(driveGear),Z,turns));pose("differential",spin(back));
    }
    now.turn=(q.ties[0].angle+q.ties[1].angle)/2;
    // Stand the body on its tires, then put it on the floor at the rear axle.
    root.matrixAutoUpdate=false;
    root.matrix.makeTranslation(now.x,0,now.z).multiply(place3.makeRotationY(now.heading)).multiply(new T.Matrix4().makeTranslation(-5,-now.drop,-rearZ))
      .multiply(new T.Matrix4().makeRotationZ(now.roll));
    root.matrixWorldNeedsUpdate=true;root.updateMatrixWorld(true);
  }
  // ---- Camera ----
  const cam={at:v(),size:[86,35]};
  let glide=null,seenView=-1;
  function target(first){
    const view=p.shot?signViews[!first&&Math.cos(scene.pose().yaw-now.heading)>.3?"rear":"front"]:views[p.system];
    return {local:v(...view.at),size:view.size,yaw:view.yaw*rad+now.heading,pitch:view.pitch*rad};
  }
  function moveCamera(dt){
    if(seenView!==p.view){
      const first=seenView<0;seenView=p.view;
      const to=target(first),from=scene.pose();
      if(first){scene.view({size:to.size,angle:[to.yaw/rad,to.pitch/rad,0],perspective:true,reach:170});cam.local=to.local;cam.size=to.size;}
      else{
        let turn=to.yaw-from.yaw;turn-=Math.round(turn/Math.PI/2)*Math.PI*2;
        glide={t:calm.matches?1:0,from:{...from,local:cam.local.clone()},to:{...to,yaw:from.yaw+turn}};
      }
    }
    if(glide&&scene.held&&glide.t>0)glide={...glide,free:true};
    let next={};
    if(glide){
      glide.t=Math.min(1,glide.t+dt/.85);
      const k=ease(glide.t),{from,to}=glide,mix=(a,b)=>a+(b-a)*k;
      cam.local=from.local.clone().lerp(to.local,k);cam.size=[mix(from.size[0],to.size[0]),mix(from.size[1],to.size[1])];
      next={size:cam.size,zoom:mix(from.zoom,1),pan:[mix(from.pan[0],0),mix(from.pan[1],0)]};
      if(!glide.free)Object.assign(next,{yaw:mix(from.yaw,to.yaw),pitch:mix(from.pitch,to.pitch)});
      if(glide.t===1)glide=null;
    }
    // Follow the bus over the floor without copying its lean.
    const c=Math.cos(now.heading),s=Math.sin(now.heading),lx=cam.local.x-5,lz=cam.local.z-rearZ;
    next.at=v(now.x+lx*c+lz*s,cam.local.y+8.394-cam.size[1]*lift(),now.z-lx*s+lz*c);
    scene.pose(next);
    floor.position.set(now.x,0,now.z);
    const mid=v(0,0,-36-rearZ);
    floor.material.uniforms.at.value.set(now.x+mid.z*s,now.z+mid.z*c);
    floor.material.uniforms.heading.value.set(-s,-c);
  }
  function settle(){
    doors("front",ease(now.front)*100);doors("middle",ease(now.back)*100);doors("rear",ease(now.back)*100);
    chassis();
    for(const [key,[plane]] of planes){
      const open=key.startsWith("front")?now.front:now.back;
      plane.copy(cutHome.get(key));if(open<.02)plane.constant=1e5;else plane.applyMatrix4(root.matrixWorld);
    }
  }
  const cover=()=>{const shown=p.body==="solid"||p.body==="roof";for(const {o,bay} of lids)o.visible=shown&&(bay==="front"?now.front:now.back)>=.02;};
  let frame=0,last=0,alive=true;
  function step(t){
    frame=0;if(!alive)return;
    const dt=Math.min(.12,(t-last)/1000||.016);last=t;
    now.steer=smooth(now.steer,p.steering,7,dt);
    if(Math.abs(now.steer-(p.steering))<.002)now.steer=p.steering;
    const want=p.drive*(p.drive<0?15:27);
    now.speed=smooth(now.speed,want,want?2.4:4.2,dt);if(!want&&Math.abs(now.speed)<.06)now.speed=0;
    now.front=toward(now.front,p.front,dt/2.1);now.back=toward(now.back,p.back,dt/2.1);now.kneel=toward(now.kneel,p.kneel,dt/2.6);
    if(now.speed){
      const d=now.speed*dt;now.rolled+=d;
      now.heading+=d/base*Math.tan(now.turn??0);
      now.x-=Math.sin(now.heading)*d;now.z-=Math.cos(now.heading)*d;
    }
    dress();settle();cover();moveCamera(dt);const swapping=swap.step(p.route,dt,!glide||glide.t>.35);scene.draw(true);
    const busy=now.speed||want||now.steer!==(p.steering)||now.front!==p.front||now.back!==p.back||now.kneel!==p.kneel||glide||swapping;
    if(busy)frame=requestAnimationFrame(step);
  }
  const wake=()=>{if(alive&&!frame){last=performance.now();frame=requestAnimationFrame(step);}};
  // Is one of the three signs turned to the reader and clear of the controls?
  const sees=()=>{
    const turn=scene.pose().yaw-now.heading,{top,width:w,height}=renderer.domElement.getBoundingClientRect();
    const h=Math.min(height,signs.getBoundingClientRect().top-top);
    return [["front",-Math.cos(turn)],["side",-Math.sin(turn)],["rear",Math.cos(turn)]].some(([key,toward])=>{
      if(toward<.3)return false;
      const [x,y]=scene.project(v(...onSigns[key][0].slice(1,4)).applyMatrix4(root.matrixWorld));
      return x>0&&x<w&&y>0&&y<h;
    });
  };
  dress();settle();cover();moveCamera(0);
  const samples=[depthOnly,ghost].map(m=>{const o=new T.Mesh(floor.geometry,m);o.visible=false;scene.scene.add(o);return o;});
  swap.rehearse(true);await Promise.all([scene.prepare(),swap.begin(p.route)]);check();swap.rehearse(false);
  scene.scene.remove(...samples);
  p.wake=wake;p.halt=()=>{now.speed=0;};p.sees=sees;
  step(performance.now());
  const hello=setTimeout(()=>{if(!calm.matches)controls.hello();},900);
  return {...scene,
    active(on){alive=on;scene.active(on);if(on)wake();else{cancelAnimationFrame(frame);frame=0;}},
    destroy(){alive=false;clearTimeout(hello);cancelAnimationFrame(frame);delete p.wake;delete p.halt;delete p.sees;scene.scene.environment?.dispose();depthOnly.dispose();ghost.dispose();glass.dispose();pane.dispose();swap.destroy();texture.dispose();scene.destroy();}};
}
