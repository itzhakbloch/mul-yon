import * as THREE from "../../vendor/three/build/three.module.js";
function makeAudio(){ let ctx=null, muted=false; function ensure(){ if(muted) return null; if(!ctx){ const C=window.AudioContext||window.webkitAudioContext; if(!C) return null; ctx=new C(); } if(ctx.state==="suspended") ctx.resume().catch(()=>{}); return ctx; } function beep(f=440,d=0.08,t="sine",g=0.04){ const c=ensure(); if(!c) return; const o=c.createOscillator(); const ga=c.createGain(); o.type=t; o.frequency.value=f; ga.gain.value=g; o.connect(ga); ga.connect(c.destination); o.start(); ga.gain.exponentialRampToValueAtTime(0.0001,c.currentTime+d); o.stop(c.currentTime+d);} return {setMuted(v){muted=!!v;},isMuted(){return muted;},pick(){beep(520,0.05,"triangle",0.03);},match(){beep(880,0.09,"triangle",0.05);},bad(){beep(180,0.08,"sawtooth",0.03);},win(){beep(990,0.12,"triangle",0.05);} }; }

export function createGame(){
  const state={score:0,best:0,pairs:0,time:0,paused:false,running:false,won:false,tiles:[],selected:[],yaw:0};
  let container=null,canvas=null,renderer=null,scene=null,camera=null,raf=0,lastTs=0,disposed=false,onState=null;
  let boardGroup=null, raycaster=null, mouse=null;
  const audio=makeAudio();
  const COLORS=[0xffb86b,0x7de3ff,0xd58cff,0x95ff9f,0xff6f91,0xfff275,0x7aa2ff,0xff9ad5];
  function emit(){ if(typeof onState==="function") onState(getState()); }
  function getState(){ return {score:state.score,best:state.best,pairs:state.pairs,time:state.time,paused:state.paused,running:state.running,won:state.won}; }
  function loadBest(){ try{ const n=Number(window.localStorage.getItem("mul-yon:classic-3d:tile-match-cube-3d:best:v1")); if(Number.isFinite(n)&&n>=0) state.best=Math.floor(n);}catch{} }
  function saveBest(){ try{ window.localStorage.setItem("mul-yon:classic-3d:tile-match-cube-3d:best:v1", String(state.best)); }catch{} }
  function clearGroup(g){ if(!g) return; for(let i=g.children.length-1;i>=0;i-=1){ const o=g.children[i]; g.remove(o); if(o.geometry) o.geometry.dispose(); if(o.material){ if(Array.isArray(o.material)) o.material.forEach(m=>m.dispose()); else o.material.dispose(); } } }

  function makeScene(){
    scene=new THREE.Scene(); scene.background=new THREE.Color(0x171a2e);
    camera=new THREE.PerspectiveCamera(50,1,0.1,60); camera.position.set(0,8,9); camera.lookAt(0,0,0);
    scene.add(new THREE.AmbientLight(0xffffff,0.8));
    const d=new THREE.DirectionalLight(0xffffff,0.9); d.position.set(5,10,5); scene.add(d);
    boardGroup=new THREE.Group(); scene.add(boardGroup);
    raycaster=new THREE.Raycaster(); mouse=new THREE.Vector2();
  }

  function shuffle(arr){ for(let i=arr.length-1;i>0;i-=1){ const j=Math.floor(Math.random()*(i+1)); [arr[i],arr[j]]=[arr[j],arr[i]]; } return arr; }

  function buildTiles(){
    clearGroup(boardGroup); state.tiles=[]; state.selected=[]; state.pairs=0; state.won=false; state.time=0;
    const pairCount=8;
    const values=[]; for(let i=0;i<pairCount;i+=1){ values.push(i); values.push(i); }
    shuffle(values);
    // layout 4x4
    const cols=4, rows=4, spacing=1.35;
    for(let i=0;i<values.length;i+=1){
      const x=i%cols; const y=Math.floor(i/cols);
      const v=values[i];
      const geo=new THREE.BoxGeometry(1,0.35,1);
      const mat=new THREE.MeshStandardMaterial({color:COLORS[v%COLORS.length], roughness:0.35, metalness:0.15, emissive:new THREE.Color(COLORS[v%COLORS.length]), emissiveIntensity:0.18});
      const mesh=new THREE.Mesh(geo,mat);
      mesh.position.set((x-(cols-1)/2)*spacing, 0.2, (y-(rows-1)/2)*spacing);
      mesh.userData={index:i, value:v, removed:false};
      boardGroup.add(mesh);
      state.tiles.push({index:i,value:v,removed:false,mesh});
    }
  }

  function reset(full=false){ if(full){ state.score=0; } state.paused=false; state.won=false; buildTiles(); emit(); }

  function rotateView(dir){ state.yaw += dir * 0.25; boardGroup.rotation.y = state.yaw; }

  function handlePointer(clientX, clientY){
    if(!renderer||!camera||state.paused||state.won) return;
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);
    const hits = raycaster.intersectObjects(boardGroup.children.filter(o=>!o.userData.removed));
    if(!hits.length) return;
    const mesh = hits[0].object;
    const tile = state.tiles[mesh.userData.index];
    if(!tile || tile.removed) return;
    if(state.selected.length===1 && state.selected[0].index===tile.index) return;
    state.selected.push(tile);
    mesh.material.emissiveIntensity = 0.8;
    audio.pick();
    if(state.selected.length===2){
      const [a,b]=state.selected;
      if(a.value===b.value){
        a.removed=true; b.removed=true; a.mesh.visible=false; b.mesh.visible=false; a.mesh.userData.removed=true; b.mesh.userData.removed=true;
        state.pairs += 1; state.score += 100; if(state.score>state.best){state.best=state.score; saveBest();}
        audio.match();
        state.selected=[];
        if(state.tiles.every(t=>t.removed)){ state.won=true; state.score += Math.max(0, 500 - Math.floor(state.time)*2); if(state.score>state.best){state.best=state.score; saveBest();} audio.win(); }
        emit();
      } else {
        const aMesh=a.mesh, bMesh=b.mesh;
        setTimeout(()=>{ if(aMesh.material) aMesh.material.emissiveIntensity=0.18; if(bMesh.material) bMesh.material.emissiveIntensity=0.18; }, 220);
        state.score = Math.max(0, state.score-5);
        audio.bad();
        state.selected=[];
        emit();
      }
    }
  }

  function update(dt){ if(!state.running||state.paused||state.won) return; state.time += dt; if(Math.floor(state.time) !== Math.floor(state.time-dt)) emit(); }
  function render(){ if(renderer&&scene&&camera) renderer.render(scene,camera); }
  function loop(ts){ if(disposed) return; const dt=Math.min(0.05,(ts-lastTs)/1000||0.016); lastTs=ts; update(dt); render(); raf=window.requestAnimationFrame(loop); }
  function resize(w,h){ if(!renderer||!camera) return; renderer.setSize(Math.max(1,Math.floor(w)),Math.max(1,Math.floor(h)),false); camera.aspect=Math.max(1,w)/Math.max(1,h); camera.updateProjectionMatrix(); }
  function mount(mountContainer, opts={}){ container=mountContainer; canvas=opts.canvas||container.querySelector("canvas"); onState=typeof opts.onState==="function"?opts.onState:null; loadBest(); try{ renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false}); } catch { return {ok:false,error:"WebGL unavailable"}; } if(!renderer||!renderer.getContext()){ renderer=null; return {ok:false,error:"WebGL unavailable"}; } renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2)); makeScene(); reset(true); resize(container.clientWidth||800, container.clientHeight||450); render(); state.running=true; lastTs=performance.now(); raf=window.requestAnimationFrame(loop); emit(); return {ok:true}; }
  function dispose(){ disposed=true; state.running=false; if(raf) window.cancelAnimationFrame(raf); if(scene) scene.traverse((obj)=>{ if(obj.geometry) obj.geometry.dispose(); if(obj.material){ if(Array.isArray(obj.material)) obj.material.forEach(m=>m.dispose()); else obj.material.dispose(); } }); if(renderer){ renderer.dispose(); renderer.forceContextLoss(); } renderer=null; scene=null; camera=null; }
  return { mount, update, resize, setPaused(v){state.paused=!!v; emit();}, reset:()=>reset(true), dispose, togglePause(){state.paused=!state.paused; emit();}, rotateView, handlePointer, setMuted(v){audio.setMuted(v);}, isMuted(){return audio.isMuted();}, getState, getScore(){return state.score;}, getBest(){return state.best;} };
}

