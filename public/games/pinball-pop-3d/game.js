import * as THREE from "../../vendor/three/build/three.module.js";
function clamp(v,min,max){return Math.max(min,Math.min(max,v));}
function makeAudio(){ let ctx=null, muted=false; function ensure(){ if(muted) return null; if(!ctx){ const C=window.AudioContext||window.webkitAudioContext; if(!C) return null; ctx=new C(); } if(ctx.state==="suspended") ctx.resume().catch(()=>{}); return ctx; } function beep(f=440,d=0.08,t="sine",g=0.04){ const c=ensure(); if(!c) return; const o=c.createOscillator(); const ga=c.createGain(); o.type=t; o.frequency.value=f; ga.gain.value=g; o.connect(ga); ga.connect(c.destination); o.start(); ga.gain.exponentialRampToValueAtTime(0.0001,c.currentTime+d); o.stop(c.currentTime+d);} return {unlock(){ const c=ensure(); if(!c) return false; if(c.state==="suspended") c.resume().catch(()=>{}); return c.state==="running"; },setMuted(v){muted=!!v;},isMuted(){return muted;},flip(){beep(320,0.05,"square",0.03);},bumper(){beep(880,0.06,"triangle",0.05);},wall(){beep(420,0.03,"sine",0.02);},lose(){beep(120,0.2,"sawtooth",0.05);} }; }

export function createGame(){
  const state={score:0,best:0,balls:3,combo:0,paused:false,running:false,gameOver:false,ball:{x:2.6,z:3.8,vx:0,vz:0,r:0.22,launched:false},left:false,right:false};
  let container=null,canvas=null,renderer=null,scene=null,camera=null,raf=0,lastTs=0,disposed=false,onState=null;
  let ballMesh=null,leftFlipper=null,rightFlipper=null,bumpers=[],bumperMeshes=[];
  const audio=makeAudio();
  function emit(){ if(typeof onState==="function") onState(getState()); }
  function getState(){ return {score:state.score,best:state.best,balls:state.balls,combo:state.combo,paused:state.paused,running:state.running,gameOver:state.gameOver}; }
  function loadBest(){ try{ const n=Number(window.localStorage.getItem("mul-yon:classic-3d:pinball-pop-3d:best:v1")); if(Number.isFinite(n)&&n>=0) state.best=Math.floor(n);}catch{} }
  function saveBest(){ try{ window.localStorage.setItem("mul-yon:classic-3d:pinball-pop-3d:best:v1", String(state.best)); }catch{} }

  function makeScene(){
    scene=new THREE.Scene(); scene.background=new THREE.Color(0x1b1030);
    camera=new THREE.PerspectiveCamera(50,1,0.1,60); camera.position.set(0,10,7); camera.lookAt(0,0,0.5);
    scene.add(new THREE.AmbientLight(0xffffff,0.75));
    const d=new THREE.DirectionalLight(0xffd6ff,0.9); d.position.set(4,10,4); scene.add(d);
    const table=new THREE.Mesh(new THREE.BoxGeometry(6.4,0.3,10.5), new THREE.MeshStandardMaterial({color:0x2a1a45, roughness:0.7, metalness:0.1}));
    table.position.y=-0.15; scene.add(table);
    const wallMat=new THREE.MeshStandardMaterial({color:0x6a4aa0, emissive:0x3a2160, emissiveIntensity:0.4});
    const walls=[{x:-3.2,y:0.25,z:0,w:0.2,h:0.5,d:10.5},{x:3.2,y:0.25,z:0,w:0.2,h:0.5,d:10.5},{x:0,y:0.25,z:-5.1,w:6.4,h:0.5,d:0.2}];
    for(const w of walls){ const m=new THREE.Mesh(new THREE.BoxGeometry(w.w,w.h,w.d), wallMat); m.position.set(w.x,w.y,w.z); scene.add(m); }
    // lane guide
    const guide=new THREE.Mesh(new THREE.BoxGeometry(0.15,0.4,6.5), wallMat); guide.position.set(2.1,0.2,-0.5); scene.add(guide);
    ballMesh=new THREE.Mesh(new THREE.SphereGeometry(state.ball.r,18,18), new THREE.MeshStandardMaterial({color:0xfff0a8, emissive:0xffd166, emissiveIntensity:0.8, metalness:0.2, roughness:0.2}));
    ballMesh.position.y=0.25; scene.add(ballMesh);
    leftFlipper=new THREE.Mesh(new THREE.BoxGeometry(1.3,0.25,0.35), new THREE.MeshStandardMaterial({color:0x7cf4ff, emissive:0x3bc0dd, emissiveIntensity:0.5}));
    leftFlipper.position.set(-0.9,0.2,4.2); scene.add(leftFlipper);
    rightFlipper=new THREE.Mesh(new THREE.BoxGeometry(1.3,0.25,0.35), new THREE.MeshStandardMaterial({color:0x7cf4ff, emissive:0x3bc0dd, emissiveIntensity:0.5}));
    rightFlipper.position.set(0.9,0.2,4.2); scene.add(rightFlipper);
    bumperMeshes=[]; bumpers=[{x:-1.2,z:-2.2,r:0.45,color:0xff7bd5},{x:1.2,z:-2.0,r:0.45,color:0xffe36e},{x:0,z:-3.2,r:0.45,color:0x8cff9a}];
    for(const b of bumpers){ const m=new THREE.Mesh(new THREE.CylinderGeometry(b.r,b.r,0.5,20), new THREE.MeshStandardMaterial({color:b.color, emissive:b.color, emissiveIntensity:0.35, roughness:0.3})); m.position.set(b.x,0.25,b.z); scene.add(m); bumperMeshes.push(m); }
  }

  function resetBall(){ state.ball.x=2.6; state.ball.z=3.8; state.ball.vx=0; state.ball.vz=0; state.ball.launched=false; state.combo=0; }
  function reset(full=false){ if(full){ state.score=0; state.balls=3; state.gameOver=false; } state.paused=false; state.gameOver=false; resetBall(); emit(); }
  function syncMeshes(){ if(!ballMesh) return; ballMesh.position.x=state.ball.x; ballMesh.position.z=state.ball.z; leftFlipper.rotation.y = state.left ? -0.5 : 0.25; rightFlipper.rotation.y = state.right ? 0.5 : -0.25; }
  function launch(){ if(state.paused||state.gameOver) return; if(!state.ball.launched){ state.ball.launched=true; state.ball.vz=-7.5; state.ball.vx=-1.2; emit(); } }
  function setFlipper(side,on){ if(side==="left") state.left=!!on; if(side==="right") state.right=!!on; if(on) audio.flip(); }

  function update(dt){
    if(!state.running||state.paused||state.gameOver) return;
    const b=state.ball;
    if(!b.launched){ syncMeshes(); return; }
    // gravity pulls toward player (positive z)
    b.vz += 4.2 * dt;
    b.x += b.vx * dt; b.z += b.vz * dt;
    b.vx *= 0.995; b.vz *= 0.995;
    // walls
    if(b.x < -2.9 + b.r){ b.x=-2.9+b.r; b.vx=Math.abs(b.vx)*0.9; audio.wall(); }
    if(b.x > 2.9 - b.r){ b.x=2.9-b.r; b.vx=-Math.abs(b.vx)*0.9; audio.wall(); }
    if(b.z < -4.8 + b.r){ b.z=-4.8+b.r; b.vz=Math.abs(b.vz)*0.9; audio.wall(); }
    // lane guide collision
    if(b.x > 1.9 && b.x < 2.25 && b.z < 2.8 && b.z > -3.8){ b.x = (b.vx>0?1.85:2.3); b.vx *= -0.8; }
    // bumpers
    for(const bm of bumpers){ const dx=b.x-bm.x, dz=b.z-bm.z; const dist=Math.hypot(dx,dz); const min=bm.r+b.r; if(dist<min && dist>0.001){ const nx=dx/dist, nz=dz/dist; b.x=bm.x+nx*min; b.z=bm.z+nz*min; const dot=b.vx*nx+b.vz*nz; b.vx=(b.vx-2*dot*nx)*1.05; b.vz=(b.vz-2*dot*nz)*1.05; state.score += 25 + state.combo*5; state.combo += 1; if(state.score>state.best){state.best=state.score; saveBest();} audio.bumper(); emit(); } }
    // flippers
    function hitFlipper(fx,fz,dir){ const dx=b.x-fx, dz=b.z-fz; if(Math.abs(dx)<0.75 && Math.abs(dz)<0.45 && b.z>fz-0.3){ b.vz = -Math.abs(b.vz) - 3.5; b.vx += dx*2.2 + dir*1.5; b.z = fz-0.35; audio.flip(); } }
    if(state.left) hitFlipper(-0.9,4.2,-1);
    if(state.right) hitFlipper(0.9,4.2,1);
    // drain
    if(b.z > 5.4){ state.balls -= 1; audio.lose(); if(state.balls<=0){ state.gameOver=true; if(state.score>state.best){state.best=state.score; saveBest();} } else { resetBall(); } emit(); }
    syncMeshes();
  }

  function render(){ if(renderer&&scene&&camera) renderer.render(scene,camera); }
  function loop(ts){ if(disposed) return; const dt=Math.min(0.033,(ts-lastTs)/1000||0.016); lastTs=ts; update(dt); render(); raf=window.requestAnimationFrame(loop); }
  function resize(w,h){ if(!renderer||!camera) return; renderer.setSize(Math.max(1,Math.floor(w)),Math.max(1,Math.floor(h)),false); camera.aspect=Math.max(1,w)/Math.max(1,h); camera.updateProjectionMatrix(); }
  function mount(mountContainer, opts={}){ container=mountContainer; canvas=opts.canvas||container.querySelector("canvas"); onState=typeof opts.onState==="function"?opts.onState:null; loadBest(); try{ renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false}); } catch { return {ok:false,error:"WebGL unavailable"}; } if(!renderer||!renderer.getContext()){ renderer=null; return {ok:false,error:"WebGL unavailable"}; } renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2)); makeScene(); reset(true); resize(container.clientWidth||800, container.clientHeight||450); render(); state.running=true; lastTs=performance.now(); raf=window.requestAnimationFrame(loop); emit(); return {ok:true}; }
  function dispose(){ disposed=true; state.running=false; if(raf) window.cancelAnimationFrame(raf); if(scene) scene.traverse((obj)=>{ if(obj.geometry) obj.geometry.dispose(); if(obj.material) obj.material.dispose(); }); if(renderer){ renderer.dispose(); renderer.forceContextLoss(); } renderer=null; scene=null; camera=null; }
  return { mount, update, resize, setPaused(v){state.paused=!!v; emit();}, reset:()=>reset(true), dispose, togglePause(){state.paused=!state.paused; emit();}, launch, setFlipper, setMuted(v){audio.setMuted(v);}, isMuted(){return audio.isMuted();}, unlockAudio(){return audio.unlock();}, getState, getScore(){return state.score;}, getBest(){return state.best;} };
}

