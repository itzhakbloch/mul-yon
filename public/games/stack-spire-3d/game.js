import * as THREE from "../../vendor/three/build/three.module.js";
function clamp(v,min,max){return Math.max(min,Math.min(max,v));}
function makeAudio(){ let ctx=null, muted=false; function ensure(){ if(muted) return null; if(!ctx){ const C=window.AudioContext||window.webkitAudioContext; if(!C) return null; ctx=new C(); } if(ctx.state==="suspended") ctx.resume().catch(()=>{}); return ctx; } function beep(f=440,d=0.08,t="sine",g=0.04){ const c=ensure(); if(!c) return; const o=c.createOscillator(); const ga=c.createGain(); o.type=t; o.frequency.value=f; ga.gain.value=g; o.connect(ga); ga.connect(c.destination); o.start(); ga.gain.exponentialRampToValueAtTime(0.0001,c.currentTime+d); o.stop(c.currentTime+d);} return {unlock(){ const c=ensure(); if(!c) return false; if(c.state==="suspended") c.resume().catch(()=>{}); return c.state==="running"; },setMuted(v){muted=!!v;},isMuted(){return muted;},drop(){beep(520,0.06,"triangle",0.04);},perfect(){beep(920,0.1,"sine",0.05);},fail(){beep(150,0.25,"sawtooth",0.05);} }; }

export function createGame(){
  const state={score:0,best:0,paused:false,running:false,gameOver:false,stack:[],active:null,dir:1,speed:2.2,perfect:0,time:0,cameraY:4};
  let container=null,canvas=null,renderer=null,scene=null,camera=null,raf=0,lastTs=0,disposed=false,group=null,activeMesh=null,baseMesh=null,onState=null;
  const audio=makeAudio();
  const palette=[0xff7ad9,0x7ae7ff,0xffd166,0x9dffb0,0xb59dff,0xff9f7a];
  function emit(){ if(typeof onState==="function") onState(getState()); }
  function getState(){ return {score:state.score,best:state.best,height:state.stack.length,perfect:state.perfect,paused:state.paused,running:state.running,gameOver:state.gameOver}; }
  function loadBest(){ try{ const n=Number(window.localStorage.getItem("mul-yon:classic-3d:stack-spire-3d:best:v1")); if(Number.isFinite(n)&&n>=0) state.best=Math.floor(n);}catch{} }
  function saveBest(){ try{ window.localStorage.setItem("mul-yon:classic-3d:stack-spire-3d:best:v1", String(state.best)); }catch{} }
  function clearGroup(g){ if(!g) return; for(let i=g.children.length-1;i>=0;i-=1){ const o=g.children[i]; g.remove(o); if(o.geometry) o.geometry.dispose(); if(o.material) o.material.dispose(); } }
  function makeScene(){
    scene=new THREE.Scene(); scene.background=new THREE.Color(0x1a1430); scene.fog=new THREE.Fog(0x1a1430,8,30);
    camera=new THREE.PerspectiveCamera(50,1,0.1,80); camera.position.set(6,6,6); camera.lookAt(0,1,0);
    scene.add(new THREE.AmbientLight(0xffffff,0.75));
    const d=new THREE.DirectionalLight(0xffffff,0.9); d.position.set(5,10,4); scene.add(d);
    const p=new THREE.PointLight(0xff7ad9,0.8,30); p.position.set(-4,8,3); scene.add(p);
    group=new THREE.Group(); scene.add(group);
    baseMesh=new THREE.Mesh(new THREE.BoxGeometry(4,0.6,4), new THREE.MeshStandardMaterial({color:0x3a2e63, roughness:0.7}));
    baseMesh.position.y=-0.3; scene.add(baseMesh);
  }
  function addBlockMesh(b){ const m=new THREE.Mesh(new THREE.BoxGeometry(b.w,b.h,b.d), new THREE.MeshStandardMaterial({color:b.color, roughness:0.35, metalness:0.15, emissive:new THREE.Color(b.color), emissiveIntensity:0.18})); m.position.set(b.x,b.y,b.z); group.add(m); b.mesh=m; }
  function spawnActive(){
    const prev = state.stack[state.stack.length-1];
    const y = prev.y + prev.h;
    const axis = state.stack.length % 2 === 0 ? "x" : "z";
    const start = state.dir>0 ? -4 : 4;
    state.active = {x: axis==="x"?start:prev.x, z: axis==="z"?start:prev.z, w:prev.w, d:prev.d, h:0.5, y, axis, color: palette[state.stack.length % palette.length]};
    if(activeMesh){ group.remove(activeMesh); activeMesh.geometry.dispose(); activeMesh.material.dispose(); }
    activeMesh = new THREE.Mesh(new THREE.BoxGeometry(state.active.w,state.active.h,state.active.d), new THREE.MeshStandardMaterial({color:state.active.color, roughness:0.3, metalness:0.2, emissive:new THREE.Color(state.active.color), emissiveIntensity:0.28}));
    activeMesh.position.set(state.active.x,state.active.y,state.active.z); group.add(activeMesh);
  }
  function reset(full=false){
    if(full){ state.score=0; state.perfect=0; }
    state.paused=false; state.gameOver=false; state.speed=2.2; state.dir=1; state.time=0; state.cameraY=4;
    clearGroup(group); state.stack=[{x:0,z:0,w:2.8,d:2.8,h:0.5,y:0.25,color:0x7ae7ff,mesh:null}];
    addBlockMesh(state.stack[0]); spawnActive(); syncCamera(); emit();
  }
  function loadBest(){ try{ const n=Number(window.localStorage.getItem("mul-yon:classic-3d:stack-spire-3d:best:v1")); if(Number.isFinite(n)&&n>=0) state.best=Math.floor(n);}catch{} }
  function saveBest(){ try{ window.localStorage.setItem("mul-yon:classic-3d:stack-spire-3d:best:v1", String(state.best)); }catch{} }
  function syncCamera(){ const targetY=Math.max(4, state.stack.length*0.5 + 2.2); state.cameraY += (targetY-state.cameraY)*0.08; camera.position.set(6,state.cameraY+2.5,6); camera.lookAt(0,state.cameraY-2.2,0); }

  function place(){
    if(!state.active || state.paused || state.gameOver) return;
    const prev = state.stack[state.stack.length-1];
    const axis = state.active.axis;
    const delta = state.active[axis] - prev[axis];
    const overlap = (axis==="x"?state.active.w:state.active.d) - Math.abs(delta);
    if(overlap <= 0){
      state.gameOver=true; audio.fail(); if(state.score>state.best){state.best=state.score; saveBest();} emit(); return;
    }
    const perfect = Math.abs(delta) < 0.12;
    const newSize = perfect ? (axis==="x"?state.active.w:state.active.d) : overlap;
    const newPos = perfect ? prev[axis] : prev[axis] + delta/2;
    const placed = {x:state.active.x,z:state.active.z,w:state.active.w,d:state.active.d,h:state.active.h,y:state.active.y,color:state.active.color,mesh:null};
    placed[axis]=newPos; if(axis==="x") placed.w=newSize; else placed.d=newSize;
    state.stack.push(placed); addBlockMesh(placed);
    if(activeMesh){ group.remove(activeMesh); activeMesh.geometry.dispose(); activeMesh.material.dispose(); activeMesh=null; }
    state.score += perfect ? 2 : 1; if(perfect) state.perfect += 1;
    if(state.score>state.best){state.best=state.score; saveBest();}
    state.speed = Math.min(5.2, 2.2 + state.stack.length*0.08);
    state.dir *= -1;
    audio.drop(); if(perfect) audio.perfect();
    spawnActive(); emit();
  }

  function update(dt){
    if(!state.running||state.paused||state.gameOver||!state.active) { syncCamera(); return; }
    state.time += dt;
    state.active[state.active.axis] += state.dir * state.speed * dt;
    const limit=4.2;
    if(state.active[state.active.axis] > limit){ state.active[state.active.axis]=limit; state.dir=-1; }
    if(state.active[state.active.axis] < -limit){ state.active[state.active.axis]=-limit; state.dir=1; }
    if(activeMesh){ activeMesh.position.set(state.active.x,state.active.y,state.active.z); }
    syncCamera();
  }
  function render(){ if(renderer&&scene&&camera) renderer.render(scene,camera); }
  function loop(ts){ if(disposed) return; const dt=Math.min(0.05,(ts-lastTs)/1000||0.016); lastTs=ts; update(dt); render(); raf=window.requestAnimationFrame(loop); }
  function resize(w,h){ if(!renderer||!camera) return; renderer.setSize(Math.max(1,Math.floor(w)),Math.max(1,Math.floor(h)),false); camera.aspect=Math.max(1,w)/Math.max(1,h); camera.updateProjectionMatrix(); }
  function mount(mountContainer, opts={}){ container=mountContainer; canvas=opts.canvas||container.querySelector("canvas"); onState=typeof opts.onState==="function"?opts.onState:null; loadBest(); try{ renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false}); } catch { return {ok:false,error:"WebGL unavailable"}; } if(!renderer||!renderer.getContext()){ renderer=null; return {ok:false,error:"WebGL unavailable"}; } renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2)); makeScene(); reset(true); resize(container.clientWidth||800, container.clientHeight||450); render(); state.running=true; lastTs=performance.now(); raf=window.requestAnimationFrame(loop); emit(); return {ok:true}; }
  function dispose(){ disposed=true; state.running=false; if(raf) window.cancelAnimationFrame(raf); if(scene) scene.traverse((obj)=>{ if(obj.geometry) obj.geometry.dispose(); if(obj.material) obj.material.dispose(); }); if(renderer){ renderer.dispose(); renderer.forceContextLoss(); } renderer=null; scene=null; camera=null; }
  return { mount, update, resize, setPaused(v){state.paused=!!v; emit();}, reset:()=>reset(true), dispose, togglePause(){state.paused=!state.paused; emit();}, place, setMuted(v){audio.setMuted(v);}, isMuted(){return audio.isMuted();}, unlockAudio(){return audio.unlock();}, getState, getScore(){return state.score;}, getBest(){return state.best;} };
}

