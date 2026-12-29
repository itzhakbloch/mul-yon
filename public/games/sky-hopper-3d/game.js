import * as THREE from "../../vendor/three/build/three.module.js";

function clamp(v,min,max){return Math.max(min,Math.min(max,v));}
function makeAudio(){
  let ctx=null; let muted=false;
  function ensure(){ if(muted) return null; if(!ctx){ const C=window.AudioContext||window.webkitAudioContext; if(!C) return null; ctx=new C(); } if(ctx.state==="suspended") ctx.resume().catch(()=>{}); return ctx; }
  function beep(freq=440,dur=0.08,type="sine",gain=0.04){ const c=ensure(); if(!c) return; const o=c.createOscillator(); const g=c.createGain(); o.type=type; o.frequency.value=freq; g.gain.value=gain; o.connect(g); g.connect(c.destination); o.start(); g.gain.exponentialRampToValueAtTime(0.0001,c.currentTime+dur); o.stop(c.currentTime+dur); }
  return { unlock(){ const c=ensure(); if(!c) return false; if(c.state==="suspended") c.resume().catch(()=>{}); return c.state==="running"; }, setMuted(v){muted=!!v;}, isMuted(){return muted;}, hop(){beep(520,0.05,"square",0.03);}, score(){beep(880,0.08,"triangle",0.04);}, hit(){beep(140,0.2,"sawtooth",0.05);} };
}

export function createGame(){
  const COLS=9; const ROWS=11; const CELL=1;
  const state={score:0,best:0,lives:3,level:1,paused:false,running:false,gameOver:false,player:{x:4,y:10},lanes:[],time:0,hopCooldown:0};
  let container=null,canvas=null,renderer=null,scene=null,camera=null,raf=0,lastTs=0,disposed=false;
  let playerMesh=null, laneGroup=null, laneMeshes=[], onState=null;
  const audio=makeAudio();
  const reduceMotion=()=>window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function emit(){ if(typeof onState==="function") onState(getState()); }
  function getState(){ return {score:state.score,best:state.best,lives:state.lives,level:state.level,paused:state.paused,running:state.running,gameOver:state.gameOver}; }
  function loadBest(){ try{ const n=Number(window.localStorage.getItem("mul-yon:classic-3d:sky-hopper-3d:best:v1")); if(Number.isFinite(n)&&n>=0) state.best=Math.floor(n);}catch{} }
  function saveBest(){ try{ window.localStorage.setItem("mul-yon:classic-3d:sky-hopper-3d:best:v1", String(state.best)); }catch{} }

  function laneTypeForRow(y){
    if(y===10||y===0) return "safe";
    if(y%4===2) return "river";
    if(y%2===1) return "road";
    return "safe";
  }
  function makeLanes(){
    state.lanes=[];
    for(let y=0;y<ROWS;y+=1){
      const type=laneTypeForRow(y);
      const dir = (y%2===0)?1:-1;
      const speed = (0.8 + (y%3)*0.25 + (state.level-1)*0.1) * dir;
      const items=[];
      if(type==="road"){
        const count=2+(y%2);
        for(let i=0;i<count;i+=1){ items.push({x:(i*3.2)%COLS - 1, w:1.2, d:0.7, h:0.45, kind:"car"}); }
      } else if(type==="river"){
        const count=2;
        for(let i=0;i<count;i+=1){ items.push({x:(i*4.2)%COLS - 1, w:1.8, d:0.8, h:0.22, kind:"log"}); }
      }
      state.lanes.push({y,type,speed,items});
    }
  }

  function clearGroup(group){ if(!group) return; for(let i=group.children.length-1;i>=0;i-=1){ const o=group.children[i]; group.remove(o); if(o.geometry) o.geometry.dispose(); if(o.material) o.material.dispose(); } }

  function makeScene(){
    scene=new THREE.Scene(); scene.background=new THREE.Color(0x14233a); scene.fog=new THREE.Fog(0x14233a,10,28);
    camera=new THREE.PerspectiveCamera(50,1,0.1,60); camera.position.set(0,9.5,10.5); camera.lookAt(0,0,0);
    scene.add(new THREE.AmbientLight(0xffffff,0.8));
    const d=new THREE.DirectionalLight(0xffffff,0.9); d.position.set(5,10,4); scene.add(d);
    laneGroup=new THREE.Group(); scene.add(laneGroup);
    playerMesh=new THREE.Mesh(new THREE.BoxGeometry(0.7,0.5,0.7), new THREE.MeshStandardMaterial({color:0x8dff7a, emissive:0x3abf4a, emissiveIntensity:0.35, roughness:0.35}));
    playerMesh.position.y=0.35; scene.add(playerMesh);
  }

  function worldPos(x,y){ return {x:(x-(COLS-1)/2)*CELL, z:(y-(ROWS-1)/2)*CELL}; }

  function rebuildLaneMeshes(){
    clearGroup(laneGroup); laneMeshes=[];
    for(const lane of state.lanes){
      const baseColor = lane.type==="road"?0x3a3f4a : lane.type==="river"?0x2e86c1 : 0x4f8a4f;
      const base = new THREE.Mesh(new THREE.BoxGeometry(COLS*CELL+0.4,0.2,CELL), new THREE.MeshStandardMaterial({color:baseColor, roughness:0.9, metalness:0.05}));
      const p=worldPos((COLS-1)/2, lane.y); base.position.set(0,-0.1,p.z); laneGroup.add(base);
      laneMeshes.push({base,items:[]});
      for(const item of lane.items){
        const color = item.kind==="car"? (lane.y%2?0xff8fab:0xffd166) : 0xc58a45;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(item.w,item.h,item.d), new THREE.MeshStandardMaterial({color, roughness:0.5, metalness:0.1, emissive: item.kind==="car"?0x331122:0x000000, emissiveIntensity:item.kind==="car"?0.25:0}));
        mesh.position.y=item.h/2; laneGroup.add(mesh); laneMeshes[laneMeshes.length-1].items.push(mesh);
      }
    }
  }

  function syncMeshes(){
    if(!playerMesh) return;
    const pp=worldPos(state.player.x,state.player.y); playerMesh.position.x=pp.x; playerMesh.position.z=pp.z;
    state.lanes.forEach((lane,li)=>{
      const lm=laneMeshes[li]; if(!lm) return;
      lane.items.forEach((item,ii)=>{
        const mesh=lm.items[ii]; if(!mesh) return;
        const x = ((item.x % COLS) + COLS) % COLS;
        const wp=worldPos(x,lane.y); mesh.position.x = wp.x - (COLS*CELL)/2 + 0.5 + ((item.x%COLS+COLS)%COLS); 
        // simpler: map to world directly
        const wx = ( (item.x) - (COLS-1)/2 ) * CELL;
        mesh.position.x = wx;
        mesh.position.z = wp.z;
      });
    });
  }

  function resetPlayer(){ state.player={x:4,y:10}; state.hopCooldown=0; }
  function reset(full=false){
    if(full){ state.score=0; state.lives=3; state.level=1; state.gameOver=false; }
    state.paused=false; state.gameOver=false; state.time=0; makeLanes(); rebuildLaneMeshes(); resetPlayer(); syncMeshes(); emit();
  }
  function loadBest(){ try{ const n=Number(window.localStorage.getItem("mul-yon:classic-3d:sky-hopper-3d:best:v1")); if(Number.isFinite(n)&&n>=0) state.best=Math.floor(n);}catch{} }
  function saveBest(){ try{ window.localStorage.setItem("mul-yon:classic-3d:sky-hopper-3d:best:v1", String(state.best)); }catch{} }

  function loseLife(){ state.lives-=1; audio.hit(); if(state.lives<=0){ state.gameOver=true; if(state.score>state.best){state.best=state.score; saveBest();} } else { resetPlayer(); } emit(); }

  function move(dx,dy){
    if(state.paused||state.gameOver||state.hopCooldown>0) return;
    const nx=clamp(state.player.x+dx,0,COLS-1); const ny=clamp(state.player.y+dy,0,ROWS-1);
    if(nx===state.player.x && ny===state.player.y) return;
    state.player.x=nx; state.player.y=ny; state.hopCooldown=0.08; audio.hop();
    if(dy<0){ state.score+=1; if(state.score>state.best){state.best=state.score; saveBest();} }
    if(state.player.y===0){ state.score+=10; if(state.score>state.best){state.best=state.score; saveBest();} state.level+=1; audio.score(); makeLanes(); rebuildLaneMeshes(); resetPlayer(); }
    emit();
  }

  function update(dt){
    if(!state.running||state.paused||state.gameOver) return;
    state.time += dt; if(state.hopCooldown>0) state.hopCooldown=Math.max(0,state.hopCooldown-dt);
    for(const lane of state.lanes){
      for(const item of lane.items){
        item.x += lane.speed * dt;
        const span = COLS + 3;
        if(item.x > COLS+1.5) item.x -= span;
        if(item.x < -2.5) item.x += span;
      }
    }
    // collision / river logic
    const lane = state.lanes[state.player.y];
    const playerWorldX = (state.player.x - (COLS-1)/2) * CELL;
    if(lane){
      if(lane.type==="road"){
        for(const item of lane.items){ const ix = (item.x - (COLS-1)/2)*CELL; if(Math.abs(ix-playerWorldX) < (item.w*0.5 + 0.28)) { loseLife(); syncMeshes(); return; } }
      } else if(lane.type==="river"){
        let onLog=false; let carry=0;
        for(const item of lane.items){ const ix=(item.x - (COLS-1)/2)*CELL; if(Math.abs(ix-playerWorldX) < (item.w*0.5 + 0.15)) { onLog=true; carry=lane.speed; break; } }
        if(!onLog){ loseLife(); syncMeshes(); return; }
        // drift with log
        const drift = carry * dt;
        const newWorldX = playerWorldX + drift;
        const newGridX = Math.round(newWorldX / CELL + (COLS-1)/2);
        state.player.x = clamp(newGridX,0,COLS-1);
        const px = (state.player.x - (COLS-1)/2)*CELL;
        if(px < -(COLS/2)*CELL - 0.5 || px > (COLS/2)*CELL + 0.5) { loseLife(); syncMeshes(); return; }
      }
    }
    syncMeshes();
  }

  function render(){ if(renderer&&scene&&camera) renderer.render(scene,camera); }
  function loop(ts){ if(disposed) return; const dt=Math.min(0.05,(ts-lastTs)/1000||0.016); lastTs=ts; update(dt); render(); raf=window.requestAnimationFrame(loop); }
  function resize(w,h){ if(!renderer||!camera) return; renderer.setSize(Math.max(1,Math.floor(w)),Math.max(1,Math.floor(h)),false); camera.aspect=Math.max(1,w)/Math.max(1,h); camera.updateProjectionMatrix(); }
  function mount(mountContainer, opts={}){
    container=mountContainer; canvas=opts.canvas||container.querySelector("canvas"); onState=typeof opts.onState==="function"?opts.onState:null; loadBest();
    try{ renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false}); } catch { return {ok:false,error:"WebGL unavailable"}; }
    if(!renderer||!renderer.getContext()){ renderer=null; return {ok:false,error:"WebGL unavailable"}; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
    makeScene(); reset(true); resize(container.clientWidth||800, container.clientHeight||450); render();
    state.running=true; lastTs=performance.now(); raf=window.requestAnimationFrame(loop); emit(); return {ok:true};
  }
  function dispose(){ disposed=true; state.running=false; if(raf) window.cancelAnimationFrame(raf); if(scene) scene.traverse((obj)=>{ if(obj.geometry) obj.geometry.dispose(); if(obj.material) obj.material.dispose(); }); if(renderer){ renderer.dispose(); renderer.forceContextLoss(); } renderer=null; scene=null; camera=null; }
  return { mount, update, resize, setPaused(v){state.paused=!!v; emit();}, reset:()=>reset(true), dispose, togglePause(){state.paused=!state.paused; emit();}, move, setMuted(v){audio.setMuted(v);}, isMuted(){return audio.isMuted();}, unlockAudio(){return audio.unlock();}, getState, getScore(){return state.score;}, getBest(){return state.best;} };
}

