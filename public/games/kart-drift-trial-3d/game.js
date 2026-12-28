import * as THREE from "../../vendor/three/build/three.module.js";
function clamp(v,min,max){return Math.max(min,Math.min(max,v));}
function makeAudio(){ let ctx=null, muted=false; function ensure(){ if(muted) return null; if(!ctx){ const C=window.AudioContext||window.webkitAudioContext; if(!C) return null; ctx=new C(); } if(ctx.state==="suspended") ctx.resume().catch(()=>{}); return ctx; } function beep(f=440,d=0.08,t="sine",g=0.04){ const c=ensure(); if(!c) return; const o=c.createOscillator(); const ga=c.createGain(); o.type=t; o.frequency.value=f; ga.gain.value=g; o.connect(ga); ga.connect(c.destination); o.start(); ga.gain.exponentialRampToValueAtTime(0.0001,c.currentTime+d); o.stop(c.currentTime+d);} return {setMuted(v){muted=!!v;},isMuted(){return muted;},boost(){beep(660,0.08,"square",0.03);},lap(){beep(880,0.12,"triangle",0.05);} }; }

export function createGame(){
  const state={score:0,best:0,lap:1,time:0,paused:false,running:false,car:{x:0,z:5,a:-Math.PI/2,speed:0},input:{left:false,right:false,up:false,down:false},check:0,lastLapTime:0};
  let container=null,canvas=null,renderer=null,scene=null,camera=null,raf=0,lastTs=0,disposed=false,onState=null;
  let carMesh=null,boostMeshes=[];
  const audio=makeAudio();
  const track={innerR:3.2, outerR:5.4};
  function emit(){ if(typeof onState==="function") onState(getState()); }
  function getState(){ return {score:state.score,best:state.best,lap:state.lap,time:state.time,paused:state.paused,running:state.running}; }
  function loadBest(){ try{ const n=Number(window.localStorage.getItem("mul-yon:classic-3d:kart-drift-trial-3d:best:v1")); if(Number.isFinite(n)&&n>=0) state.best=Math.floor(n);}catch{} }
  function saveBest(){ try{ window.localStorage.setItem("mul-yon:classic-3d:kart-drift-trial-3d:best:v1", String(state.best)); }catch{} }

  function makeScene(){
    scene=new THREE.Scene(); scene.background=new THREE.Color(0x15202b); scene.fog=new THREE.Fog(0x15202b,12,35);
    camera=new THREE.PerspectiveCamera(55,1,0.1,80); camera.position.set(0,10,10); camera.lookAt(0,0,0);
    scene.add(new THREE.AmbientLight(0xffffff,0.75));
    const d=new THREE.DirectionalLight(0xfff0cc,0.9); d.position.set(5,10,4); scene.add(d);
    const grass=new THREE.Mesh(new THREE.CircleGeometry(10,64), new THREE.MeshStandardMaterial({color:0x284436, roughness:1}));
    grass.rotation.x=-Math.PI/2; grass.position.y=-0.02; scene.add(grass);
    const road=new THREE.Mesh(new THREE.RingGeometry(track.innerR,track.outerR,64), new THREE.MeshStandardMaterial({color:0x50585f, roughness:0.9, metalness:0.05}));
    road.rotation.x=-Math.PI/2; road.position.y=0.01; scene.add(road);
    const inner=new THREE.Mesh(new THREE.RingGeometry(track.innerR-0.12,track.innerR,64), new THREE.MeshBasicMaterial({color:0xfff2aa, side:THREE.DoubleSide}));
    inner.rotation.x=-Math.PI/2; inner.position.y=0.02; scene.add(inner);
    const outer=new THREE.Mesh(new THREE.RingGeometry(track.outerR,track.outerR+0.12,64), new THREE.MeshBasicMaterial({color:0xfff2aa, side:THREE.DoubleSide}));
    outer.rotation.x=-Math.PI/2; outer.position.y=0.02; scene.add(outer);
    const start=new THREE.Mesh(new THREE.BoxGeometry(1.8,0.05,0.4), new THREE.MeshBasicMaterial({color:0xffffff}));
    start.position.set(0,0.03,4.3); scene.add(start);

    carMesh=new THREE.Group();
    const body=new THREE.Mesh(new THREE.BoxGeometry(0.8,0.35,1.3), new THREE.MeshStandardMaterial({color:0xff5f6d, roughness:0.4, metalness:0.2, emissive:0x661122, emissiveIntensity:0.2}));
    body.position.y=0.28; carMesh.add(body);
    const cabin=new THREE.Mesh(new THREE.BoxGeometry(0.55,0.28,0.5), new THREE.MeshStandardMaterial({color:0x8fd7ff, roughness:0.2, metalness:0.3}));
    cabin.position.set(0,0.52,-0.05); carMesh.add(cabin);
    scene.add(carMesh);

    boostMeshes=[];
    const boostPos=[{x:4.3,z:0},{x:-4.3,z:0}];
    for(const p of boostPos){ const m=new THREE.Mesh(new THREE.BoxGeometry(0.8,0.05,1.2), new THREE.MeshStandardMaterial({color:0x5ee7ff, emissive:0x3bc0dd, emissiveIntensity:0.8})); m.position.set(p.x,0.03,p.z); scene.add(m); boostMeshes.push(m); }
  }

  function reset(full=false){
    if(full){ state.score=0; state.lap=1; state.time=0; state.lastLapTime=0; state.check=0; }
    state.paused=false; state.car={x:0,z:4.3,a:-Math.PI/2,speed:0}; state.time = full?0:state.time; state.check=0; emit();
  }
  function setInput(inp){ state.input={...state.input,...inp}; }

  function update(dt){
    if(!state.running||state.paused) return;
    state.time += dt;
    const c=state.car; const inp=state.input;
    if(inp.up) c.speed += dt * 6;
    if(inp.down) c.speed -= dt * 5;
    c.speed *= inp.up ? 0.99 : 0.975;
    c.speed = clamp(c.speed, -2, 7.5);
    const steer = (inp.left?1:0) - (inp.right?1:0);
    if(Math.abs(c.speed)>0.2) c.a += steer * dt * 2.2 * Math.sign(c.speed);
    c.x += Math.cos(c.a) * c.speed * dt;
    c.z += Math.sin(c.a) * c.speed * dt;
    // keep on track-ish
    const r=Math.hypot(c.x,c.z);
    if(r < track.innerR+0.35){ const nx=c.x/r, nz=c.z/r; c.x=nx*(track.innerR+0.35); c.z=nz*(track.innerR+0.35); c.speed *= 0.8; }
    if(r > track.outerR-0.35){ const nx=c.x/r, nz=c.z/r; c.x=nx*(track.outerR-0.35); c.z=nz*(track.outerR-0.35); c.speed *= 0.8; }
    // boost pads
    for(const b of boostMeshes){ if(Math.abs(c.x-b.position.x)<0.7 && Math.abs(c.z-b.position.z)<0.8 && c.speed>1){ c.speed = Math.min(9, c.speed + 2.2); audio.boost(); state.score += 5; if(state.score>state.best){state.best=state.score; saveBest();} } }
    // lap checkpoints
    const angle = Math.atan2(c.z,c.x);
    if(state.check===0 && angle>1.2) state.check=1;
    if(state.check===1 && angle<-1.2) state.check=2;
    if(state.check===2 && Math.abs(c.z-4.3)<0.7 && Math.abs(c.x)<1.2 && c.speed>0.5){
      state.check=0; state.lap += 1; state.score += 100; if(state.score>state.best){state.best=state.score; saveBest();} audio.lap(); emit();
    }
    // score over time
    if(inp.up && c.speed>1){ state.score += dt*2; if(state.score>state.best){state.best=state.score; saveBest();} }
    // camera follow
    const camTarget = new THREE.Vector3(c.x - Math.cos(c.a)*6, 5.5, c.z - Math.sin(c.a)*6);
    camera.position.lerp(camTarget, 0.08);
    camera.lookAt(c.x,0.2,c.z);
    if(carMesh){ carMesh.position.set(c.x,0, c.z); carMesh.rotation.y = -c.a + Math.PI/2; }
    emit();
  }
  function render(){ if(renderer&&scene&&camera) renderer.render(scene,camera); }
  function loop(ts){ if(disposed) return; const dt=Math.min(0.05,(ts-lastTs)/1000||0.016); lastTs=ts; update(dt); render(); raf=window.requestAnimationFrame(loop); }
  function resize(w,h){ if(!renderer||!camera) return; renderer.setSize(Math.max(1,Math.floor(w)),Math.max(1,Math.floor(h)),false); camera.aspect=Math.max(1,w)/Math.max(1,h); camera.updateProjectionMatrix(); }
  function mount(mountContainer, opts={}){ container=mountContainer; canvas=opts.canvas||container.querySelector("canvas"); onState=typeof opts.onState==="function"?opts.onState:null; loadBest(); try{ renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false}); } catch { return {ok:false,error:"WebGL unavailable"}; } if(!renderer||!renderer.getContext()){ renderer=null; return {ok:false,error:"WebGL unavailable"}; } renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2)); makeScene(); reset(true); resize(container.clientWidth||800, container.clientHeight||450); render(); state.running=true; lastTs=performance.now(); raf=window.requestAnimationFrame(loop); emit(); return {ok:true}; }
  function dispose(){ disposed=true; state.running=false; if(raf) window.cancelAnimationFrame(raf); if(scene) scene.traverse((obj)=>{ if(obj.geometry) obj.geometry.dispose(); if(obj.material) obj.material.dispose(); }); if(renderer){ renderer.dispose(); renderer.forceContextLoss(); } renderer=null; scene=null; camera=null; }
  return { mount, update, resize, setPaused(v){state.paused=!!v; emit();}, reset:()=>reset(true), dispose, togglePause(){state.paused=!state.paused; emit();}, setInput, setMuted(v){audio.setMuted(v);}, isMuted(){return audio.isMuted();}, getState, getScore(){return state.score;}, getBest(){return state.best;} };
}

