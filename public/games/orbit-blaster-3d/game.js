import * as THREE from "../../vendor/three/build/three.module.js";
function clamp(v,min,max){return Math.max(min,Math.min(max,v));}
function wrap(v,limit){ if(v>limit) return -limit; if(v<-limit) return limit; return v; }
function makeAudio(){ let ctx=null, muted=false; function ensure(){ if(muted) return null; if(!ctx){ const C=window.AudioContext||window.webkitAudioContext; if(!C) return null; ctx=new C(); } if(ctx.state==="suspended") ctx.resume().catch(()=>{}); return ctx; } function beep(f=440,d=0.08,t="sine",g=0.04){ const c=ensure(); if(!c) return; const o=c.createOscillator(); const ga=c.createGain(); o.type=t; o.frequency.value=f; ga.gain.value=g; o.connect(ga); ga.connect(c.destination); o.start(); ga.gain.exponentialRampToValueAtTime(0.0001,c.currentTime+d); o.stop(c.currentTime+d);} return {unlock(){ const c=ensure(); if(!c) return false; if(c.state==="suspended") c.resume().catch(()=>{}); return c.state==="running"; },setMuted(v){muted=!!v;},isMuted(){return muted;},shoot(){beep(760,0.05,"square",0.03);},hit(){beep(220,0.08,"triangle",0.04);},boom(){beep(120,0.2,"sawtooth",0.05);} }; }

export function createGame(){
  const state={score:0,best:0,lives:3,wave:1,paused:false,running:false,gameOver:false,ship:{x:0,z:0,vx:0,vz:0,a:0,rot:0,thrust:false,cool:0,inv:0},bullets:[],rocks:[]};
  let container=null,canvas=null,renderer=null,scene=null,camera=null,raf=0,lastTs=0,disposed=false,shipMesh=null,bulletGroup=null,rockGroup=null,onState=null;
  const audio=makeAudio();
  const world={w:9,h:6};
  function emit(){ if(typeof onState==="function") onState(getState()); }
  function getState(){ return {score:state.score,best:state.best,lives:state.lives,wave:state.wave,paused:state.paused,running:state.running,gameOver:state.gameOver}; }
  function loadBest(){ try{ const n=Number(window.localStorage.getItem("mul-yon:classic-3d:orbit-blaster-3d:best:v1")); if(Number.isFinite(n)&&n>=0) state.best=Math.floor(n);}catch{} }
  function saveBest(){ try{ window.localStorage.setItem("mul-yon:classic-3d:orbit-blaster-3d:best:v1", String(state.best)); }catch{} }
  function clearGroup(g){ if(!g) return; for(let i=g.children.length-1;i>=0;i-=1){ const o=g.children[i]; g.remove(o); if(o.geometry) o.geometry.dispose(); if(o.material) o.material.dispose(); } }

  function makeScene(){
    scene=new THREE.Scene(); scene.background=new THREE.Color(0x050816); scene.fog=new THREE.Fog(0x050816,12,28);
    camera=new THREE.PerspectiveCamera(55,1,0.1,60); camera.position.set(0,13,0.01); camera.lookAt(0,0,0);
    scene.add(new THREE.AmbientLight(0xffffff,0.7));
    const d=new THREE.DirectionalLight(0x9ad7ff,0.9); d.position.set(4,10,2); scene.add(d);
    const ring=new THREE.Mesh(new THREE.RingGeometry(7.8,8.1,64), new THREE.MeshBasicMaterial({color:0x28407a, side:THREE.DoubleSide}));
    ring.rotation.x=-Math.PI/2; ring.position.y=0.01; scene.add(ring);
    const floor=new THREE.Mesh(new THREE.CircleGeometry(8.2,64), new THREE.MeshStandardMaterial({color:0x0b1024, roughness:0.9, metalness:0.05}));
    floor.rotation.x=-Math.PI/2; floor.position.y=0; scene.add(floor);
    shipMesh=new THREE.Mesh(new THREE.ConeGeometry(0.35,0.9,4), new THREE.MeshStandardMaterial({color:0x7df9ff, emissive:0x2fb7ff, emissiveIntensity:0.5, roughness:0.3, metalness:0.2}));
    shipMesh.rotation.x=Math.PI/2; shipMesh.position.y=0.35; scene.add(shipMesh);
    bulletGroup=new THREE.Group(); scene.add(bulletGroup);
    rockGroup=new THREE.Group(); scene.add(rockGroup);
  }

  function spawnSpaceRocks(){
    state.rocks=[]; clearGroup(rockGroup);
    const count=3+state.wave;
    for(let i=0;i<count;i+=1){
      const a={x:(Math.random()*2-1)*7, z:(Math.random()*2-1)*5, vx:(Math.random()*2-1)*1.2, vz:(Math.random()*2-1)*1.2, r:0.9, hp:2};
      if(Math.abs(a.x)<2 && Math.abs(a.z)<2) a.x += 3;
      addRockMesh(a); state.rocks.push(a);
    }
  }
  function addRockMesh(a){
    const m=new THREE.Mesh(new THREE.DodecahedronGeometry(a.r,0), new THREE.MeshStandardMaterial({color:0xff9d66, emissive:0x7a2d18, emissiveIntensity:0.25, roughness:0.8, flatShading:true}));
    m.position.set(a.x,0.45,a.z); rockGroup.add(m); a.mesh=m;
  }
  function resetShip(){ state.ship.x=0; state.ship.z=0; state.ship.vx=0; state.ship.vz=0; state.ship.a=-Math.PI/2; state.ship.rot=0; state.ship.thrust=false; state.ship.cool=0; state.ship.inv=1.5; }
  function reset(full=false){
    if(full){ state.score=0; state.lives=3; state.wave=1; state.gameOver=false; }
    state.paused=false; state.gameOver=false; state.bullets=[]; clearGroup(bulletGroup); resetShip(); spawnSpaceRocks(); syncMeshes(); emit();
  }

  function syncMeshes(){
    if(!shipMesh) return;
    shipMesh.position.x=state.ship.x; shipMesh.position.z=state.ship.z; shipMesh.rotation.y=-state.ship.a - Math.PI/2;
    shipMesh.visible = !(state.ship.inv>0 && Math.floor(state.ship.inv*20)%2===0);
  }

  function fire(){
    if(state.paused||state.gameOver||state.ship.cool>0) return;
    const b={x:state.ship.x + Math.cos(state.ship.a)*0.6, z:state.ship.z + Math.sin(state.ship.a)*0.6, vx:Math.cos(state.ship.a)*8 + state.ship.vx*0.2, vz:Math.sin(state.ship.a)*8 + state.ship.vz*0.2, life:1.2, mesh:null};
    const m=new THREE.Mesh(new THREE.SphereGeometry(0.12,10,10), new THREE.MeshStandardMaterial({color:0xffe066, emissive:0xffcc33, emissiveIntensity:0.9}));
    m.position.set(b.x,0.35,b.z); bulletGroup.add(m); b.mesh=m; state.bullets.push(b); state.ship.cool=0.16; audio.shoot();
  }

  function breakRock(index){
    const a=state.rocks[index];
    if(a.mesh){ rockGroup.remove(a.mesh); a.mesh.geometry.dispose(); a.mesh.material.dispose(); }
    state.rocks.splice(index,1);
    state.score += 20; if(state.score>state.best){state.best=state.score; saveBest();}
    audio.hit();
    if(a.r>0.55){
      for(let i=0;i<2;i+=1){ const n={x:a.x+(i?0.2:-0.2), z:a.z+(i?-0.2:0.2), vx:(Math.random()*2-1)*1.8, vz:(Math.random()*2-1)*1.8, r:a.r*0.55, hp:1, mesh:null}; addRockMesh(n); state.rocks.push(n); }
    }
    if(state.rocks.length===0){ state.wave+=1; spawnSpaceRocks(); }
    emit();
  }

  function update(dt){
    if(!state.running||state.paused||state.gameOver) return;
    const s=state.ship;
    if(s.rot!==0) s.a += s.rot*dt*3.2;
    if(s.thrust){ s.vx += Math.cos(s.a)*dt*4.2; s.vz += Math.sin(s.a)*dt*4.2; }
    s.vx *= 0.995; s.vz *= 0.995;
    s.x = wrap(s.x + s.vx*dt, world.w); s.z = wrap(s.z + s.vz*dt, world.h);
    if(s.cool>0) s.cool=Math.max(0,s.cool-dt);
    if(s.inv>0) s.inv=Math.max(0,s.inv-dt);

    for(let i=state.bullets.length-1;i>=0;i-=1){ const b=state.bullets[i]; b.life-=dt; b.x=wrap(b.x+b.vx*dt,world.w); b.z=wrap(b.z+b.vz*dt,world.h); if(b.mesh) b.mesh.position.set(b.x,0.35,b.z); if(b.life<=0){ if(b.mesh){ bulletGroup.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh.material.dispose(); } state.bullets.splice(i,1);} }
    for(const a of state.rocks){ a.x=wrap(a.x+a.vx*dt,world.w); a.z=wrap(a.z+a.vz*dt,world.h); if(a.mesh){ a.mesh.position.set(a.x,0.45,a.z); a.mesh.rotation.x += dt*0.4; a.mesh.rotation.y += dt*0.6; } }

    // bullet-rock
    for(let i=state.rocks.length-1;i>=0;i-=1){ const a=state.rocks[i]; let hit=false; for(let j=state.bullets.length-1;j>=0;j-=1){ const b=state.bullets[j]; const dx=a.x-b.x, dz=a.z-b.z; if(dx*dx+dz*dz < (a.r+0.12)*(a.r+0.12)){ if(b.mesh){ bulletGroup.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh.material.dispose(); } state.bullets.splice(j,1); hit=true; break; } } if(hit) { breakRock(i); } }

    // ship-rock
    if(state.ship.inv<=0){
      for(const a of state.rocks){ const dx=a.x-state.ship.x, dz=a.z-state.ship.z; if(dx*dx+dz*dz < (a.r+0.28)*(a.r+0.28)){ state.lives-=1; audio.boom(); if(state.lives<=0){ state.gameOver=true; if(state.score>state.best){state.best=state.score; saveBest();} emit(); return; } resetShip(); emit(); break; } }
    }
    syncMeshes();
  }

  function render(){ if(renderer&&scene&&camera) renderer.render(scene,camera); }
  function loop(ts){ if(disposed) return; const dt=Math.min(0.05,(ts-lastTs)/1000||0.016); lastTs=ts; update(dt); render(); raf=window.requestAnimationFrame(loop); }
  function resize(w,h){ if(!renderer||!camera) return; renderer.setSize(Math.max(1,Math.floor(w)),Math.max(1,Math.floor(h)),false); camera.aspect=Math.max(1,w)/Math.max(1,h); camera.updateProjectionMatrix(); }
  function mount(mountContainer, opts={}){ container=mountContainer; canvas=opts.canvas||container.querySelector("canvas"); onState=typeof opts.onState==="function"?opts.onState:null; loadBest(); try{ renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false}); } catch { return {ok:false,error:"WebGL unavailable"}; } if(!renderer||!renderer.getContext()){ renderer=null; return {ok:false,error:"WebGL unavailable"}; } renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2)); makeScene(); reset(true); resize(container.clientWidth||800, container.clientHeight||450); render(); state.running=true; lastTs=performance.now(); raf=window.requestAnimationFrame(loop); emit(); return {ok:true}; }
  function dispose(){ disposed=true; state.running=false; if(raf) window.cancelAnimationFrame(raf); if(scene) scene.traverse((obj)=>{ if(obj.geometry) obj.geometry.dispose(); if(obj.material) obj.material.dispose(); }); if(renderer){ renderer.dispose(); renderer.forceContextLoss(); } renderer=null; scene=null; camera=null; }
  function setRot(v){ state.ship.rot=v; } function setThrust(v){ state.ship.thrust=!!v; }
  return { mount, update, resize, setPaused(v){state.paused=!!v; emit();}, reset:()=>reset(true), dispose, togglePause(){state.paused=!state.paused; emit();}, fire, setRot, setThrust, setMuted(v){audio.setMuted(v);}, isMuted(){return audio.isMuted();}, unlockAudio(){return audio.unlock();}, getState, getScore(){return state.score;}, getBest(){return state.best;} };
}


