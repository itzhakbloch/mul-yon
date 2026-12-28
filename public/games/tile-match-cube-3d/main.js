import { createGame } from "./game.js";
const canvas=document.getElementById("game-canvas"); const wrap=document.getElementById("game-wrap");
const scoreEl=document.getElementById("score"); const bestEl=document.getElementById("best"); const pairsEl=document.getElementById("pairs"); const timeEl=document.getElementById("time");
const statusEl=document.getElementById("status-line"); const overlay=document.getElementById("overlay"); const overlayTitle=document.getElementById("overlay-title"); const overlayText=document.getElementById("overlay-text");
const pauseBtn=document.getElementById("pause-btn"); const resetBtn=document.getElementById("reset-btn"); const muteBtn=document.getElementById("mute-btn");
const game=createGame();
function setStatus(t){statusEl.textContent=t;} function showOverlay(t,x){overlayTitle.textContent=t;overlayText.textContent=x;overlay.classList.remove("hidden");} function hideOverlay(){overlay.classList.add("hidden");}
function syncHud(s){ scoreEl.textContent=String(s.score); bestEl.textContent=String(s.best); pairsEl.textContent=String(s.pairs); timeEl.textContent=String(Math.floor(s.time)); pauseBtn.textContent=s.paused?"Resume":"Pause"; muteBtn.textContent=game.isMuted()?"Sound: Off":"Sound: On"; muteBtn.setAttribute("aria-pressed",game.isMuted()?"true":"false"); if(s.won){showOverlay("PUZZLE CLEAR","All pairs matched. Press R or Reset to shuffle a new board."); setStatus("You cleared the board!");} else if(s.paused){showOverlay("PAUSED","Press P or Pause to resume."); setStatus("Paused.");} else {hideOverlay(); setStatus("Match free pairs with the same color and symbol.");}}
const mountResult=game.mount(wrap,{canvas,onState:syncHud});
if(!mountResult.ok){showOverlay("WEBGL UNAVAILABLE","This 3D game needs WebGL. Try a modern browser with hardware acceleration enabled."); setStatus("WebGL unavailable.");} else {syncHud(game.getState());}
function resize(){const r=wrap.getBoundingClientRect(); game.resize(r.width,r.height);} window.addEventListener("resize",resize); resize();
function toggleMute(){game.setMuted(!game.isMuted()); syncHud(game.getState()); setStatus(game.isMuted()?"Sound muted.":"Sound on.");}
pauseBtn.addEventListener("click",()=>{game.togglePause(); syncHud(game.getState());}); resetBtn.addEventListener("click",()=>{game.reset(); syncHud(game.getState()); setStatus("Game reset.");}); muteBtn.addEventListener("click",toggleMute);
window.addEventListener("keydown",(e)=>{const k=e.key.toLowerCase(); if(k==="arrowleft") {game.rotateView(-1); e.preventDefault();} else if(k==="arrowright"){game.rotateView(1); e.preventDefault();} else if(k==="p"){game.togglePause(); syncHud(game.getState()); e.preventDefault();} else if(k==="r"){game.reset(); syncHud(game.getState()); setStatus("Game reset."); e.preventDefault();} else if(k==="m"){toggleMute(); e.preventDefault();}});
canvas.addEventListener("pointerdown",(e)=>{ game.handlePointer(e.clientX,e.clientY); });
window.addEventListener("beforeunload",()=>{game.dispose();});
