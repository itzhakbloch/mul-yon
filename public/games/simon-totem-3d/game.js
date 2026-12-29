import * as THREE from "../../vendor/three/build/three.module.js";
function makeAudio(){ let ctx=null, muted=false; const freqs=[261.6,329.6,392.0,523.3]; function ensure(){ if(muted) return null; if(!ctx){ const C=window.AudioContext||window.webkitAudioContext; if(!C) return null; ctx=new C(); } if(ctx.state==="suspended") ctx.resume().catch(()=>{}); return ctx; } function beep(f=440,d=0.18,t="sine",g=0.05){ const c=ensure(); if(!c) return; const o=c.createOscillator(); const ga=c.createGain(); o.type=t; o.frequency.value=f; ga.gain.value=g; o.connect(ga); ga.connect(c.destination); o.start(); ga.gain.exponentialRampToValueAtTime(0.0001,c.currentTime+d); o.stop(c.currentTime+d);} return {unlock(){ const c=ensure(); if(!c) return false; if(c.state==="suspended") c.resume().catch(()=>{}); return c.state==="running"; },setMuted(v){muted=!!v;},isMuted(){return muted;},pad(i){ beep(freqs[i%freqs.length],0.22,"triangle",0.06); },bad(){ beep(120,0.25,"sawtooth",0.05); },win(){ beep(784,0.12,"triangle",0.05); } }; }

export function createGame(){
  const state={score:0,best:0,round:1,streak:0,paused:false,running:false,gameOver:false,sequence:[],inputIndex:0,inputEnabled:false,flash:null,flashTimer:0,showIndex:0,showTimer:0,showGap:0};
  let container=null,canvas=null,renderer=null,scene=null,camera=null,raf=0,lastTs=0,disposed=false,onState=null;
  let pads=[], padMeshes=[], raycaster=null, mouse=null;
  const audio=makeAudio();
  const colors=[0xff5d8a,0x4de1ff,0xffe66d,0x7dff8a];
  function emit(){ if(typeof onState==="function") onState(getState()); }
  function getState(){ return {score:state.score,best:state.best,round:state.round,streak:state.streak,paused:state.paused,running:state.running,gameOver:state.gameOver,inputEnabled:state.inputEnabled}; }
  function loadBest(){ try{ const n=Number(window.localStorage.getItem("mul-yon:classic-3d:simon-totem-3d:best:v1")); if(Number.isFinite(n)&&n>=0) state.best=Math.floor(n);}catch{} }
  function saveBest(){ try{ window.localStorage.setItem("mul-yon:classic-3d:simon-totem-3d:best:v1", String(state.best)); }catch{} }

  function makeScene(){
    scene=new THREE.Scene(); scene.background=new THREE.Color(0x120f22);
    camera=new THREE.PerspectiveCamera(50,1,0.1,60); camera.position.set(0,6.5,8); camera.lookAt(0,1.2,0);
    scene.add(new THREE.AmbientLight(0xffffff,0.7));
    const d=new THREE.DirectionalLight(0xffffff,0.8); d.position.set(4,10,5); scene.add(d);
    const floor=new THREE.Mesh(new THREE.CylinderGeometry(4.2,4.5,0.4,32), new THREE.MeshStandardMaterial({color:0x2a2448, roughness:0.8}));
    floor.position.y=-0.2; scene.add(floor);
    pads=[]; padMeshes=[];
    const positions=[{x:-1.8,z:-1.2},{x:1.8,z:-1.2},{x:-1.8,z:1.2},{x:1.8,z:1.2}];
    for(let i=0;i<4;i+=1){
      const geo=new THREE.CylinderGeometry(0.75,0.9,2.2,20);
      const mat=new THREE.MeshStandardMaterial({color:colors[i], emissive:new THREE.Color(colors[i]), emissiveIntensity:0.2, roughness:0.35, metalness:0.15});
      const mesh=new THREE.Mesh(geo,mat);
      mesh.position.set(positions[i].x,1.1,positions[i].z);
      mesh.userData.padIndex=i;
      scene.add(mesh);
      pads.push({index:i,color:colors[i]});
      padMeshes.push(mesh);
    }
    raycaster=new THREE.Raycaster(); mouse=new THREE.Vector2();
  }

  function resetVisuals(){ padMeshes.forEach((m,i)=>{ m.material.emissiveIntensity=0.2; m.scale.set(1,1,1); }); }
  function flashPad(i, duration=0.35){ state.flash=i; state.flashTimer=duration; const m=padMeshes[i]; if(m){ m.material.emissiveIntensity=1.1; m.scale.set(1.04,1.08,1.04); } audio.pad(i); }
  function clearFlash(){ if(state.flash===null) return; const m=padMeshes[state.flash]; if(m){ m.material.emissiveIntensity=0.2; m.scale.set(1,1,1);} state.flash=null; }

  function startRound(){
    state.inputEnabled=false; state.inputIndex=0; state.showIndex=0; state.showTimer=0.6; state.showGap=0; state.sequence.push(Math.floor(Math.random()*4)); emit();
  }

  function reset(full=false){
    if(full){ state.score=0; state.round=1; state.streak=0; state.sequence=[]; state.gameOver=false; }
    state.paused=false; state.gameOver=false; state.inputEnabled=false; state.inputIndex=0; state.showIndex=0; state.showTimer=0.7; state.showGap=0; state.flash=null; resetVisuals();
    if(full || state.sequence.length===0){ state.sequence=[]; startRound(); } else { emit(); }
  }

  function pressPad(i){
    if(!state.running || state.paused || state.gameOver || !state.inputEnabled) return;
    flashPad(i,0.2);
    const expected = state.sequence[state.inputIndex];
    if(i === expected){
      state.inputIndex += 1;
      state.score += 5; if(state.score>state.best){state.best=state.score; saveBest();}
      if(state.inputIndex >= state.sequence.length){
        state.streak += 1; state.round += 1; state.score += 10; if(state.score>state.best){state.best=state.score; saveBest();}
        state.inputEnabled=false; state.showIndex=0; state.showTimer=0.8; state.showGap=0; state.sequence.push(Math.floor(Math.random()*4)); audio.win();
      }
      emit();
    } else {
      state.gameOver=true; state.inputEnabled=false; audio.bad(); if(state.score>state.best){state.best=state.score; saveBest();} emit();
    }
  }

  function handlePointer(clientX, clientY){
    if(!renderer||!camera) return;
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouse,camera);
    const hits = raycaster.intersectObjects(padMeshes);
    if(hits.length) pressPad(hits[0].object.userData.padIndex);
  }

  function update(dt){
    if(!state.running||state.paused||state.gameOver) return;
    if(state.flashTimer>0){ state.flashTimer -= dt; if(state.flashTimer<=0) clearFlash(); }
    if(!state.inputEnabled){
      if(state.showGap>0){ state.showGap -= dt; return; }
      if(state.showTimer>0){ state.showTimer -= dt; if(state.showTimer<=0){ if(state.showIndex < state.sequence.length){ flashPad(state.sequence[state.showIndex],0.35); state.showIndex += 1; state.showGap=0.18; state.showTimer=0.42; } else { state.inputEnabled=true; emit(); } } }
    }
  }
  function render(){ if(renderer&&scene&&camera) renderer.render(scene,camera); }
  function loop(ts){ if(disposed) return; const dt=Math.min(0.05,(ts-lastTs)/1000||0.016); lastTs=ts; update(dt); render(); raf=window.requestAnimationFrame(loop); }
  function resize(w,h){ if(!renderer||!camera) return; renderer.setSize(Math.max(1,Math.floor(w)),Math.max(1,Math.floor(h)),false); camera.aspect=Math.max(1,w)/Math.max(1,h); camera.updateProjectionMatrix(); }
  function mount(mountContainer, opts={}){ container=mountContainer; canvas=opts.canvas||container.querySelector("canvas"); onState=typeof opts.onState==="function"?opts.onState:null; loadBest(); try{ renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false}); } catch { return {ok:false,error:"WebGL unavailable"}; } if(!renderer||!renderer.getContext()){ renderer=null; return {ok:false,error:"WebGL unavailable"}; } renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2)); makeScene(); reset(true); resize(container.clientWidth||800, container.clientHeight||450); render(); state.running=true; lastTs=performance.now(); raf=window.requestAnimationFrame(loop); emit(); return {ok:true}; }
  function dispose(){ disposed=true; state.running=false; if(raf) window.cancelAnimationFrame(raf); if(scene) scene.traverse((obj)=>{ if(obj.geometry) obj.geometry.dispose(); if(obj.material) obj.material.dispose(); }); if(renderer){ renderer.dispose(); renderer.forceContextLoss(); } renderer=null; scene=null; camera=null; }
  return { mount, update, resize, setPaused(v){state.paused=!!v; emit();}, reset:()=>reset(true), dispose, togglePause(){state.paused=!state.paused; emit();}, pressPad, handlePointer, setMuted(v){audio.setMuted(v);}, isMuted(){return audio.isMuted();}, unlockAudio(){return audio.unlock();}, getState, getScore(){return state.score;}, getBest(){return state.best;} };
}

