import * as THREE from "../../vendor/three/build/three.module.js";
function clamp(v,min,max){return Math.max(min,Math.min(max,v));}
function makeAudio(){ let ctx=null, muted=false; function ensure(){ if(muted) return null; if(!ctx){ const C=window.AudioContext||window.webkitAudioContext; if(!C) return null; ctx=new C(); } if(ctx.state==="suspended") ctx.resume().catch(()=>{}); return ctx; } function beep(f=440,d=0.08,t="sine",g=0.04){ const c=ensure(); if(!c) return; const o=c.createOscillator(); const ga=c.createGain(); o.type=t; o.frequency.value=f; ga.gain.value=g; o.connect(ga); ga.connect(c.destination); o.start(); ga.gain.exponentialRampToValueAtTime(0.0001,c.currentTime+d); o.stop(c.currentTime+d);} return {setMuted(v){muted=!!v;},isMuted(){return muted;},dot(){beep(760,0.04,"triangle",0.03);},hit(){beep(140,0.2,"sawtooth",0.05);},win(){beep(880,0.12,"triangle",0.05);} }; }

const MAP=[
"###############",
"#.............#",
"#.###.###.###.#",
"#o#.#.....#.#o#",
"#.###.#.#.###.#",
"#.....#.#.....#",
"###.#.###.#.###",
"#...#.....#...#",
"#.###.###.###.#",
"#o....#.#....o#",
"#.###.#.#.###.#",
"#.....#.#.....#",
"#.###.###.###.#",
"#.............#",
"###############"
];

export function createGame(){
  const state={score:0,best:0,lives:3,level:1,paused:false,running:false,gameOver:false,grid:[],player:{x:1,y:1,dirX:1,dirY:0,nextX:1,nextY:0},ghosts:[],time:0,stepAcc:0};
  let container=null,canvas=null,renderer=null,scene=null,camera=null,raf=0,lastTs=0,disposed=false,onState=null;
  let floor=null,wallGroup=null,dotGroup=null,playerMesh=null,ghostMeshes=[];
  const audio=makeAudio();
  const tile=0.7; const off=(MAP[0].length*tile)/2 - tile/2;
  function emit(){ if(typeof onState==="function") onState(getState()); }
  function getState(){ return {score:state.score,best:state.best,lives:state.lives,level:state.level,paused:state.paused,running:state.running,gameOver:state.gameOver}; }
  function loadBest(){ try{ const n=Number(window.localStorage.getItem("mul-yon:classic-3d:maze-runner-3d:best:v1")); if(Number.isFinite(n)&&n>=0) state.best=Math.floor(n);}catch{} }
  function saveBest(){ try{ window.localStorage.setItem("mul-yon:classic-3d:maze-runner-3d:best:v1", String(state.best)); }catch{} }
  function clearGroup(g){ if(!g) return; for(let i=g.children.length-1;i>=0;i-=1){ const o=g.children[i]; g.remove(o); if(o.geometry) o.geometry.dispose(); if(o.material) o.material.dispose(); } }
  function pos(x,y){ return {x:-off + x*tile, z:-off + y*tile}; }
  function isWall(x,y){ if(y<0||y>=state.grid.length||x<0||x>=state.grid[0].length) return true; return state.grid[y][x]==="#"; }

  function buildLevel(){
    state.grid = MAP.map((r)=>r.split(""));
    state.player={x:1,y:1,dirX:1,dirY:0,nextX:1,nextY:0};
    state.ghosts=[
      {x:13,y:1,dx:-1,dy:0,color:0xff7ab6,acc:0},
      {x:1,y:13,dx:1,dy:0,color:0x7df9ff,acc:0},
      {x:13,y:13,dx:0,dy:-1,color:0x8dff8a,acc:0}
    ];
    state.stepAcc=0;
  }

  function makeScene(){
    scene=new THREE.Scene(); scene.background=new THREE.Color(0x10142a); scene.fog=new THREE.Fog(0x10142a,12,28);
    camera=new THREE.PerspectiveCamera(50,1,0.1,60); camera.position.set(0,12,8); camera.lookAt(0,0,0);
    scene.add(new THREE.AmbientLight(0xffffff,0.75));
    const d=new THREE.DirectionalLight(0x9ad7ff,0.9); d.position.set(5,10,4); scene.add(d);
    floor=new THREE.Mesh(new THREE.PlaneGeometry(MAP[0].length*tile+0.6, MAP.length*tile+0.6), new THREE.MeshStandardMaterial({color:0x1a1f3a, roughness:0.9}));
    floor.rotation.x=-Math.PI/2; floor.position.y=0; scene.add(floor);
    wallGroup=new THREE.Group(); dotGroup=new THREE.Group(); scene.add(wallGroup); scene.add(dotGroup);
    playerMesh=new THREE.Mesh(new THREE.SphereGeometry(0.24,18,18), new THREE.MeshStandardMaterial({color:0xffd166, emissive:0xffb84a, emissiveIntensity:0.7, roughness:0.2}));
    playerMesh.position.y=0.28; scene.add(playerMesh);
  }

  function rebuildMeshes(){
    clearGroup(wallGroup); clearGroup(dotGroup); ghostMeshes=[];
    for(let y=0;y<state.grid.length;y+=1){
      for(let x=0;x<state.grid[0].length;x+=1){
        const c=state.grid[y][x]; const p=pos(x,y);
        if(c==="#"){ const m=new THREE.Mesh(new THREE.BoxGeometry(tile*0.95,0.6,tile*0.95), new THREE.MeshStandardMaterial({color:0x39457c, roughness:0.6, metalness:0.1})); m.position.set(p.x,0.3,p.z); wallGroup.add(m); }
        else if(c==="."||c==="o"){ const m=new THREE.Mesh(new THREE.SphereGeometry(c==="o"?0.12:0.07,12,12), new THREE.MeshStandardMaterial({color:c==="o"?0x7df9ff:0xfff0a8, emissive:c==="o"?0x44bbff:0xffd166, emissiveIntensity:0.8})); m.position.set(p.x,0.2,p.z); m.userData={x,y,kind:c}; dotGroup.add(m); }
      }
    }
    for(const g of state.ghosts){ const m=new THREE.Mesh(new THREE.SphereGeometry(0.26,18,18), new THREE.MeshStandardMaterial({color:g.color, emissive:g.color, emissiveIntensity:0.35, roughness:0.3})); m.position.y=0.3; scene.add(m); ghostMeshes.push(m); }
    syncMeshes();
  }

  function syncMeshes(){
    const p=pos(state.player.x,state.player.y); playerMesh.position.set(p.x,0.28,p.z);
    state.ghosts.forEach((g,i)=>{ const gp=pos(g.x,g.y); if(ghostMeshes[i]) ghostMeshes[i].position.set(gp.x,0.3,gp.z); });
  }

  function reset(full=false){
    if(full){ state.score=0; state.lives=3; state.level=1; state.gameOver=false; }
    state.paused=false; state.gameOver=false; state.time=0; buildLevel();
    // clear old ghost meshes from scene
    for(const m of ghostMeshes){ scene.remove(m); if(m.geometry) m.geometry.dispose(); if(m.material) m.material.dispose(); }
    ghostMeshes=[]; rebuildMeshes(); emit();
  }
  function loadBest(){ try{ const n=Number(window.localStorage.getItem("mul-yon:classic-3d:maze-runner-3d:best:v1")); if(Number.isFinite(n)&&n>=0) state.best=Math.floor(n);}catch{} }
  function saveBest(){ try{ window.localStorage.setItem("mul-yon:classic-3d:maze-runner-3d:best:v1", String(state.best)); }catch{} }

  function setDir(x,y){ state.player.nextX=x; state.player.nextY=y; }
  function tryMove(entity,dx,dy){ const nx=entity.x+dx, ny=entity.y+dy; if(!isWall(nx,ny)){ entity.x=nx; entity.y=ny; return true; } return false; }

  function step(){
    const p=state.player;
    if(!isWall(p.x+p.nextX,p.y+p.nextY)){ p.dirX=p.nextX; p.dirY=p.nextY; }
    tryMove(p,p.dirX,p.dirY);
    // eat dots
    for(let i=dotGroup.children.length-1;i>=0;i-=1){ const d=dotGroup.children[i]; if(d.userData.x===p.x && d.userData.y===p.y){ dotGroup.remove(d); if(d.geometry) d.geometry.dispose(); if(d.material) d.material.dispose(); state.score += d.userData.kind==="o"?10:2; if(state.score>state.best){state.best=state.score; saveBest();} audio.dot(); emit(); } }
    // ghosts
    state.ghosts.forEach((g)=>{
      const options=[{x:1,y:0},{x:-1,y:0},{x:0,y:1},{x:0,y:-1}].filter((o)=>!isWall(g.x+o.x,g.y+o.y));
      if(!options.length) return;
      // avoid reversing unless dead end
      let filtered = options.filter((o)=>!(o.x===-g.dx && o.y===-g.dy));
      if(!filtered.length) filtered=options;
      // simple chase: prefer direction reducing distance
      filtered.sort((a,b)=> (Math.abs((g.x+a.x)-p.x)+Math.abs((g.y+a.y)-p.y)) - (Math.abs((g.x+b.x)-p.x)+Math.abs((g.y+b.y)-p.y)) );
      const pick = Math.random() < 0.65 ? filtered[0] : filtered[Math.floor(Math.random()*filtered.length)];
      g.dx=pick.x; g.dy=pick.y; g.x+=g.dx; g.y+=g.dy;
      if(g.x===p.x && g.y===p.y){ state.lives-=1; audio.hit(); if(state.lives<=0){ state.gameOver=true; if(state.score>state.best){state.best=state.score; saveBest();} } else { p.x=1;p.y=1;p.dirX=1;p.dirY=0;p.nextX=1;p.nextY=0; g.x=13; g.y=13; } emit(); }
    });
    // check ghost collision after player move too
    for(const g of state.ghosts){ if(g.x===p.x && g.y===p.y && !state.gameOver){ state.lives-=1; audio.hit(); if(state.lives<=0){ state.gameOver=true; if(state.score>state.best){state.best=state.score; saveBest();} } else { p.x=1;p.y=1;p.dirX=1;p.dirY=0;p.nextX=1;p.nextY=0; } emit(); } }
    if(dotGroup.children.length===0){ state.level+=1; state.score+=50; if(state.score>state.best){state.best=state.score; saveBest();} audio.win(); buildLevel(); for(const m of ghostMeshes){ scene.remove(m); if(m.geometry) m.geometry.dispose(); if(m.material) m.material.dispose(); } ghostMeshes=[]; rebuildMeshes(); emit(); }
  }

  function update(dt){ if(!state.running||state.paused||state.gameOver) return; state.stepAcc += dt; const stepEvery=Math.max(0.11,0.18 - (state.level-1)*0.01); while(state.stepAcc>=stepEvery){ state.stepAcc-=stepEvery; step(); if(state.gameOver) break; } syncMeshes(); }
  function render(){ if(renderer&&scene&&camera) renderer.render(scene,camera); }
  function loop(ts){ if(disposed) return; const dt=Math.min(0.05,(ts-lastTs)/1000||0.016); lastTs=ts; update(dt); render(); raf=window.requestAnimationFrame(loop); }
  function resize(w,h){ if(!renderer||!camera) return; renderer.setSize(Math.max(1,Math.floor(w)),Math.max(1,Math.floor(h)),false); camera.aspect=Math.max(1,w)/Math.max(1,h); camera.updateProjectionMatrix(); }
  function mount(mountContainer, opts={}){ container=mountContainer; canvas=opts.canvas||container.querySelector("canvas"); onState=typeof opts.onState==="function"?opts.onState:null; loadBest(); try{ renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false}); } catch { return {ok:false,error:"WebGL unavailable"}; } if(!renderer||!renderer.getContext()){ renderer=null; return {ok:false,error:"WebGL unavailable"}; } renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2)); makeScene(); reset(true); resize(container.clientWidth||800, container.clientHeight||450); render(); state.running=true; lastTs=performance.now(); raf=window.requestAnimationFrame(loop); emit(); return {ok:true}; }
  function dispose(){ disposed=true; state.running=false; if(raf) window.cancelAnimationFrame(raf); if(scene) scene.traverse((obj)=>{ if(obj.geometry) obj.geometry.dispose(); if(obj.material) obj.material.dispose(); }); if(renderer){ renderer.dispose(); renderer.forceContextLoss(); } renderer=null; scene=null; camera=null; }
  return { mount, update, resize, setPaused(v){state.paused=!!v; emit();}, reset:()=>reset(true), dispose, togglePause(){state.paused=!state.paused; emit();}, setDir, setMuted(v){audio.setMuted(v);}, isMuted(){return audio.isMuted();}, getState, getScore(){return state.score;}, getBest(){return state.best;} };
}

