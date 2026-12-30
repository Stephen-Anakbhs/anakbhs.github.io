// The controls under the bus. They keep the input state. scene.js moves the bus.
import routes from "./records/routes.json"; // file name, line, where to, and the Chinese on the sign
const lines={
  all:"All seven motors sit inside the body, and the cabin keeps its seats, handrails, and driver’s area.",
  doors:"I hid three motors under the removable roof. Each one drives the toothed racks that swing its door open into the bus. The middle pair shares a single motor and shaft.",
  steering:"A servo I mounted under the driver’s area drives a rack and pinion across the front axle to turn both front wheels.",
  kneeling:"One long shaft carries the drive of a single motor to the linear actuators at both axles. As the two door-side wheels rise relative to the body, the bus leans toward the curb and all three doorways come down.",
  drive:"Behind the rear axle, I put two motors on one shaft to drive the rear wheels through a differential.",
  signs:"The front, side, and rear signs lift off as whole blocks, and I drew signs for eight Macau routes."
};
const all=(el,s)=>Array.from(el.querySelectorAll(s)),$=(el,s)=>el.querySelector(s);
function select(el,attr,val){
  for(const button of all(el,"[data-"+attr+"]"))button.setAttribute("aria-pressed",String(button.getAttribute("data-"+attr)===String(val)));
}

/** `el` is the cockpit, `picture` brings the picture of a sign, `start` starts the bus, `inView` says whether it is on the
 * screen, `used` is told once of each stick that somebody has moved. All listeners go with `signal`. */
export function driveControls(el,{picture,start,inView,used,signal}){
  const p={system:"all",body:"solid",steering:0,drive:0,front:0,back:0,kneel:0,view:0,shot:false,route:routes[0][0],touched:false};
  const wake=()=>{p.touched=true;if(p.wake)p.wake();else start();};
  const note=$(el,"[data-system-note]");
  const picker=$(el,"[data-signs]"),opener=$(el,"[data-sign-list]"),list=$(el,".drive-sign-list");
  // The list opens down where all of it fits there, else to the side that has more room, and what does not fit is scrolled to.
  // It keeps some room to the edge of the picture.
  function place(){
    const [frame,seen,at]=[$(el,".drive-screen"),el.closest(".project-detail,.drive-shell"),picker].map(x=>x.getBoundingClientRect());
    const above=at.top-Math.max(seen.top,frame.top)-16,below=Math.min(seen.bottom,frame.bottom)-at.bottom-14;
    list.style.maxHeight=list.style.left="";
    const down=list.offsetHeight<=below||below>above;
    list.toggleAttribute("data-down",down);list.style.maxHeight=Math.max(90,Math.floor(down?below:above))+"px";
    const over=Math.ceil(list.getBoundingClientRect().right+10-frame.right);if(over>0)list.style.left=`calc(50% - ${over}px)`;
  }
  function open(on){
    if(on===!list.hidden)return;
    list.hidden=!on;opener.setAttribute("aria-expanded",String(on));picker.toggleAttribute("data-open",on);
    if(!on)return;
    p.ahead();place();
    const chosen=$(list,'[aria-pressed="true"]');
    list.scrollTop=chosen.offsetTop-(list.clientHeight-chosen.offsetHeight)/2;chosen.focus({preventScroll:true});
  }
  document.addEventListener("pointerdown",e=>{if(!list.hidden&&!picker.contains(e.target))open(false);},{signal});
  picker.addEventListener("keydown",e=>{if(e.key==="Escape"&&!list.hidden){e.preventDefault();e.stopPropagation();open(false);opener.focus({preventScroll:true});}});
  // Only Tab closes the list by moving on. In Safari a tap on a button takes the focus out of the list before the click.
  picker.addEventListener("keydown",e=>{if(e.key==="Tab")setTimeout(()=>{if(!picker.contains(document.activeElement))open(false);});});
  const sheets=new Map();
  p.sheet=id=>{
    if(!sheets.has(id)){
      const sheet=picture("signs/"+id+".webp");
      sheets.set(id,sheet);sheet.catch(()=>sheets.delete(id));
    }
    return sheets.get(id);
  };
  // All of them come in once somebody reaches for the signs, so the bus answers a choice at once.
  p.ahead=()=>{for(const [id] of routes.slice(1))p.sheet(id).catch(()=>{});};
  for(const type of ["pointerenter","focusin"])picker.addEventListener(type,p.ahead,{once:true});
  // Bring the signs into view. The visitor's own view stays while it shows a sign.
  function sign(id){
    p.route=id;p.ahead();
    if(p.system!=="all"||p.body==="clear"||p.body==="off"){p.system="all";p.body="solid";p.shot=false;}
    if(p.sees&&!p.sees())p.shot=false;
    if(!p.shot){p.shot=true;p.view++;}
  }
  function show(){
    select(el,"system",p.system);select(el,"body",p.body);
    const line=lines[p.shot?"signs":p.system];if(note.textContent!==line)note.textContent=line;
    select(el,"route",p.route);
    const n=routes.findIndex(r=>r[0]===p.route),[,no,name]=routes[n];
    picker.style.setProperty("--n",n);opener.setAttribute("aria-label",`Destination sign, ${no} to ${name}. Choose another`);
    for(const b of all(el,"[data-act]")){
      const [key,to]=b.dataset.act.split(":");
      b.setAttribute("aria-pressed",String(p[key]===+to));
    }
  }
  // Steering springs back when it is let go. Drive stays where it is put, so one hand can set the speed and then steer.
  // Close to the middle it falls into a notch, and the bus stops.
  const told=new Set(),ways={ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1};
  const sticks=all(el,"[data-stick]").map(stick=>{
    const key=stick.dataset.stick,upright=key==="drive",stays=upright,knob=$(stick,"i");
    let held=null,grip=0,notch=.06,timer;
    function set(x){
      x=Math.max(-1,Math.min(1,x));if(Math.abs(x)<notch)x=0;
      if(x&&!told.has(key)){told.add(key);used(key);}
      p[key]=x;stick.toggleAttribute("data-home",!x);
      const k=upright?knob.offsetHeight:knob.offsetWidth,run=((upright?stick.clientHeight:stick.clientWidth)-k)/2;
      knob.style.transform=x?upright?`translateY(${(-x*run).toFixed(1)}px)`:`translateX(${(x*run).toFixed(1)}px)`:"";
      stick.setAttribute("aria-valuenow",String(Math.round(x*100)));
      stick.setAttribute("aria-valuetext",!x?(stays?"Stopped":"Centered"):Math.round(Math.abs(x)*100)+"% "+(upright?(x>0?"forward":"backward"):(x>0?"right":"left")));
      wake();
    }
    function at(e){
      const r=stick.getBoundingClientRect(),k=upright?knob.offsetHeight:knob.offsetWidth,run=((upright?r.height:r.width)-k)/2;
      return {x:(upright?r.top+r.height/2-e.clientY:e.clientX-r.left-r.width/2)/run,reach:k/2/run,run};
    }
    const holding=on=>{stick.toggleAttribute("data-held",on);el.toggleAttribute("data-holding",sticks.some(s=>s.holds()));};
    stick.addEventListener("pointerdown",e=>{
      if(e.button)return;
      held=e.pointerId;stick.setPointerCapture(held);holding(true);stick.dataset.by="hand";clearTimeout(timer);
      // Take the knob where it is touched. A touch beside it calls it over.
      const {x,reach,run}=at(e),off=x-p[key];
      grip=Math.abs(off)<reach?off:0;notch=stays?Math.max(.17,11/run):.06;set(x-grip);e.preventDefault();stick.focus({preventScroll:true});
    });
    stick.addEventListener("pointermove",e=>{if(e.pointerId===held)set(at(e).x-grip);});
    const drop=e=>{if(e.pointerId!==held)return;held=null;holding(false);if(!stays)set(0);};
    for(const type of ["pointerup","pointercancel","lostpointercapture"])stick.addEventListener(type,drop);
    if(stays)stick.addEventListener("dblclick",()=>set(0));
    stick.addEventListener("keydown",e=>{
      if(e.altKey||e.ctrlKey||e.metaKey)return;
      delete stick.dataset.by;
      const way=ways[e.key];
      if(way){e.preventDefault();e.stopPropagation();clearTimeout(timer);notch=.06;set(stays?(Math.round(p[key]*4)+way)/4:way);}
      else if(e.key==="Home"||e.key===" "){e.preventDefault();set(0);}
    });
    if(!stays)stick.addEventListener("keyup",e=>{if(ways[e.key])timer=setTimeout(()=>{if(p[key])set(0);},60);});
    stick.addEventListener("blur",()=>{delete stick.dataset.by;if(!stays&&held===null&&p[key])set(0);});
    return {key,stays,set,holds:()=>held!==null,place(){if(p[key])set(p[key]);},release(){held=null;holding(false);set(0);}};
  });
  const stick=key=>sticks.find(s=>s.key===key);
  // W A S D drive the bus while it is on the screen. A key moves only its own stick, so A and D steer a bus that the stick
  // keeps driving.
  const down=new Set();
  const keys=code=>{
    if(code==="KeyW"||code==="KeyS")stick("drive").set((down.has("KeyW")?1:0)-(down.has("KeyS")?1:0));
    else stick("steering").set((down.has("KeyD")?1:0)-(down.has("KeyA")?1:0));
  };
  window.addEventListener("keydown",e=>{
    if(!["KeyW","KeyA","KeyS","KeyD"].includes(e.code)||e.ctrlKey||e.metaKey||e.altKey||e.repeat&&!down.has(e.code))return;
    if(!inView()||e.target.closest?.("input,textarea,select"))return;
    e.preventDefault();if(!down.has(e.code)){down.add(e.code);keys(e.code);}
  },{signal});
  window.addEventListener("keyup",e=>{if(down.delete(e.code))keys(e.code);},{signal});
  const still=()=>{down.clear();for(const s of sticks)if(p[s.key])s.release();};
  window.addEventListener("blur",()=>{const driven=down.has("KeyW")||down.has("KeyS");down.clear();for(const s of sticks)if(p[s.key]&&(!s.stays||driven))s.release();},{signal});
  show();
  return {p,
    /** The bus stops: it has left the screen. */
    pause(){still();p.halt?.();},
    /** The cockpit has another size: the knobs go where they belong, and the list. */
    fit(){for(const s of sticks)s.place();if(!list.hidden)place();},
    /** Open the doors once by itself, so it is plain that this one moves. */
    hello(){if(p.touched)return;p.back=1;show();p.wake?.();},
    click(b){
      if(b.hasAttribute("data-sign-list")){open(list.hidden);return;}
      if(b.dataset.route){const near=list.contains(document.activeElement);sign(b.dataset.route);open(false);if(near)opener.focus({preventScroll:true});}
      else if(b.dataset.turn){const n=routes.findIndex(r=>r[0]===p.route);sign(routes[(n+ +b.dataset.turn+routes.length)%routes.length][0]);}
      else if(b.dataset.act){const [key,to]=b.dataset.act.split(":");p[key]=+to;}
      else if(b.dataset.system){
        p.system=b.dataset.system;p.shot=false;p.view++;
        if(p.system!=="all"&&(p.body==="solid"||p.body==="roof"))p.body="clear";
        else if(p.system==="all"&&p.body!=="roof")p.body="solid";
      }else if(b.dataset.body)p.body=b.dataset.body;
      else return;
      show();wake();
    }};
}
