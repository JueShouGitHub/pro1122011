export const StoneSkip = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<title>Stone Skip</title>
<style>
html,body{margin:0;padding:0;height:100%;overflow:hidden;background:#3a2c48;touch-action:none;
-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
canvas{display:block;touch-action:none}
#fsBtn{position:fixed;top:6px;right:6px;z-index:99;width:42px;height:30px;
background:rgba(255,255,255,0.07);color:rgba(255,255,255,0.65);border:1px solid rgba(255,255,255,0.22);
border-radius:8px;font-size:15px;line-height:1;padding:0;touch-action:none;-webkit-tap-highlight-color:transparent}
</style>
</head>
<body>
<canvas id="cv"></canvas>
<button id="fsBtn" aria-label="Fullscreen">&#9974;</button>
<script>
(function(){
  var b=document.getElementById('fsBtn'),last=0;
  function toggle(){
    var now=Date.now();
    if(now-last<500)return;
    last=now;
    try{
      if(!document.fullscreenElement&&!document.webkitFullscreenElement){
        var el=document.documentElement;
        var fn=el.requestFullscreen||el.webkitRequestFullscreen;
        if(fn){var p=fn.call(el);if(p&&p.catch)p.catch(function(){});}
      }else{
        var ex=document.exitFullscreen||document.webkitExitFullscreen;
        if(ex)ex.call(document);
      }
      setTimeout(function(){window.dispatchEvent(new Event('resize'));},120);
    }catch(e){}
  }
  b.addEventListener('pointerdown',function(e){e.stopPropagation();toggle();});
  b.addEventListener('touchstart',function(e){e.stopPropagation();},{passive:false});
  b.addEventListener('click',function(e){e.stopPropagation();});
  document.addEventListener('fullscreenchange',function(){setTimeout(function(){window.dispatchEvent(new Event('resize'));},150);});
  window.__lw=document.documentElement.clientWidth||window.innerWidth;
  window.__lh=document.documentElement.clientHeight||window.innerHeight;
  setInterval(function(){
    var cw=document.documentElement.clientWidth,ch=document.documentElement.clientHeight;
    var cv=document.querySelector('canvas');
    var stale=cv&&(cv.clientWidth!==cw||cv.clientHeight!==ch);
    if(stale||(cw&&cw!==window.__lw)||(ch&&ch!==window.__lh)){
      window.__lw=cw||window.innerWidth;window.__lh=ch||window.innerHeight;
      try{window.dispatchEvent(new Event('resize'));}catch(e){}
    }
  },250);
  if(window.visualViewport)window.visualViewport.addEventListener('resize',function(){window.dispatchEvent(new Event('resize'));});

  /* boot re-dispatch: first paint can read a 0 viewport in some WebViews */
  setTimeout(function(){try{window.dispatchEvent(new Event('resize'));}catch(e){}},300);
  setTimeout(function(){try{window.dispatchEvent(new Event('resize'));}catch(e){}},700);
})();
</script>

<script>
(function(){
'use strict';
/* ===================== Stone Skip =====================
   Skip stones across the dusk lake. Hold to charge the throw and
   release to launch - a well-charged stone skips again and again
   across the water, each hop scored. A dud throw just sinks and
   you pick up another stone; the lake hands out pebbles forever. */

var cv=document.getElementById('cv'),ctx=cv.getContext('2d');
var W=390,H=844,DPR=1;
var PHASE_START='start',PHASE_PLAY='play';
var phase=PHASE_START,winT=0,clock=0;
var level=1,score=0,best=0;
var charging=false;
var charge=0;
var stone=null; /* {x,y,vx,vy,bounces} */
var ripples=[];
var msg='',msgT=0;
var lastInput=0;
var waterY=0;
var totalBounces=0,quota=14;
var bestCombo=0;
var launch={x:0,y:0};
var G=1250;
var stars=[];

/* ---- sound / haptics ---- */
var AC=null;
function playSound(type){
  try{
    if(!AC)AC=new (window.AudioContext||window.webkitAudioContext)();
    if(AC.state==='suspended')AC.resume();
    var o=AC.createOscillator(),g=AC.createGain();
    o.connect(g);g.connect(AC.destination);
    var t=AC.currentTime;
    if(type==='skip'){o.frequency.setValueAtTime(300+Math.random()*120,t);o.frequency.exponentialRampToValueAtTime(140,t+0.1);g.gain.setValueAtTime(0.05,t);g.gain.exponentialRampToValueAtTime(0.001,t+0.12);o.start(t);o.stop(t+0.13);}
    else if(type==='sink'){o.frequency.setValueAtTime(200,t);o.frequency.exponentialRampToValueAtTime(70,t+0.25);g.gain.setValueAtTime(0.05,t);g.gain.exponentialRampToValueAtTime(0.001,t+0.27);o.start(t);o.stop(t+0.28);}
    else if(type==='charge'){o.frequency.setValueAtTime(160+charge*240,t);g.gain.setValueAtTime(0.02,t);g.gain.exponentialRampToValueAtTime(0.001,t+0.06);o.start(t);o.stop(t+0.07);}
    else if(type==='fan'){o.frequency.setValueAtTime(523,t);o.frequency.setValueAtTime(659,t+0.09);o.frequency.setValueAtTime(784,t+0.18);o.frequency.setValueAtTime(1047,t+0.27);g.gain.setValueAtTime(0.09,t);g.gain.exponentialRampToValueAtTime(0.001,t+0.5);o.start(t);o.stop(t+0.5);}
  }catch(e){}
}
function vibrate(ms){try{if(navigator.vibrate)navigator.vibrate(ms);}catch(e){}}

/* ---- level ---- */
function genLevel(){
  stone=null;
  charging=false;charge=0;
  ripples=[];
  totalBounces=0;
  quota=12+level*4;
  bestCombo=0;
  msg='LEVEL '+level;msgT=1.1;
}
function newGame(){level=1;score=0;genLevel();}

/* ---- throwing ---- */
function press(){
  if(phase!==PHASE_PLAY||winT>0||stone)return null;
  charging=true;
  charge=0;
  return 'charging';
}
function releaseThrow(){
  charging=false;
  if(phase!==PHASE_PLAY||winT>0||stone)return null;
  var pw=Math.max(0.25,charge);
  /* launch: quick and flat, tuned so skips stay on screen */
  stone={x:launch.x,y:launch.y,vx:150+pw*180,vy:-90-pw*90,bounces:0};
  return {power:Math.round(pw*100)};
}

/* ---- update ---- */
function update(dt){
  if(msgT>0)msgT-=dt;
  if(phase!==PHASE_PLAY)return;
  if(winT>0){
    winT-=dt;
    if(winT<=0){winT=0;level++;genLevel();}
    return;
  }
  if(charging){
    charge=Math.min(1,charge+dt*0.85);
    if(Math.random()<0.2)playSound('charge');
  }
  if(stone){
    stone.vy+=G*dt;
    stone.x+=stone.vx*dt;
    stone.y+=stone.vy*dt;
    /* skip! */
    if(stone.y>=waterY&&stone.vy>0){
      if(stone.vx>120){
        stone.y=waterY;
        stone.vy=-stone.vy*0.5;
        stone.vx*=0.94;
        stone.bounces++;
        totalBounces++;
        if(stone.bounces>bestCombo)bestCombo=stone.bounces;
        var pts=20*stone.bounces;
        score+=pts;
        if(score>best){best=score;try{localStorage.setItem('stoneskip_best',String(best));}catch(e){}}
        ripples.push({x:stone.x,y:waterY,t:0});
        playSound('skip');vibrate(10);
        if(totalBounces>=quota){
          var bonus=level*30;
          score+=bonus;
          if(score>best){best=score;try{localStorage.setItem('stoneskip_best',String(best));}catch(e){}}
          msg='LAKE LEGEND  +'+bonus;msgT=1.6;
          winT=1.5;
          stone=null;
          playSound('fan');vibrate(40);
        }
      }else{
        /* sink: free retry */
        ripples.push({x:stone.x,y:waterY,t:0});
        playSound('sink');vibrate(15);
        stone=null;
      }
    }
    if(stone&&stone.x>W+40){
      /* flew off the far edge: still counts the bounces */
      var bonus=level*15+stone.bounces*10;
      score+=bonus;
      msg='across the lake! +'+bonus;msgT=1.2;
      stone=null;
    }
  }
  for(var r=ripples.length-1;r>=0;r--){
    ripples[r].t+=dt;
    if(ripples[r].t>0.8)ripples.splice(r,1);
  }
}

/* ---- input ---- */
function inputDown(x,y){
  if(phase===PHASE_START){phase=PHASE_PLAY;newGame();press();return;}
  if(winT>0){winT=Math.min(winT,0.06);return;}
  press();
}
function inputUp(){
  if(charging)releaseThrow();
}
function handleDown(x,y){
  var now=Date.now();
  if(now-lastInput<40)return;
  lastInput=now;
  inputDown(x,y);
}

/* ---- drawing ---- */
function drawStone(){
  if(!stone)return;
  ctx.fillStyle='#8b8fa0';
  ctx.beginPath();
  ctx.ellipse(stone.x,stone.y,9,6,0,0,6.2832);
  ctx.fill();
  ctx.fillStyle='rgba(255,255,255,0.3)';
  ctx.beginPath();
  ctx.ellipse(stone.x-2,stone.y-2,4,2,0,0,6.2832);
  ctx.fill();
}
function draw(){
  ctx.clearRect(0,0,W,H);
  /* dusk sky */
  var g=ctx.createLinearGradient(0,0,0,waterY);
  g.addColorStop(0,'#2b1e46');
  g.addColorStop(0.6,'#5a3a6b');
  g.addColorStop(1,'#c96f5a');
  ctx.fillStyle=g;ctx.fillRect(0,0,W,waterY);
  if(phase===PHASE_START){drawStart();return;}
  /* stars */
  for(var s=0;s<26;s++){
    var sx=(s*83.3)%W;
    var sy=(s*37.7)%(waterY*0.5);
    ctx.globalAlpha=0.2+0.3*Math.abs(Math.sin(clock*1.3+s*1.9));
    ctx.fillStyle='#ffe9c9';
    ctx.fillRect(sx,sy,1.7,1.7);
  }
  ctx.globalAlpha=1;
  /* sun glow near horizon */
  var sg=ctx.createRadialGradient(W*0.72,waterY-20,10,W*0.72,waterY-20,120);
  sg.addColorStop(0,'rgba(255,190,110,0.55)');
  sg.addColorStop(1,'rgba(255,190,110,0)');
  ctx.fillStyle=sg;
  ctx.beginPath();ctx.arc(W*0.72,waterY-20,120,0,6.2832);ctx.fill();
  /* mountains */
  ctx.fillStyle='#2c2140';
  ctx.beginPath();
  ctx.moveTo(0,waterY);
  ctx.lineTo(0,waterY-90);
  ctx.lineTo(W*0.22,waterY-140);
  ctx.lineTo(W*0.42,waterY-80);
  ctx.lineTo(W*0.6,waterY-150);
  ctx.lineTo(W*0.8,waterY-90);
  ctx.lineTo(W,waterY-120);
  ctx.lineTo(W,waterY);
  ctx.closePath();ctx.fill();
  ctx.fillStyle='rgba(120,80,140,0.5)';
  ctx.beginPath();
  ctx.moveTo(0,waterY);
  ctx.lineTo(W*0.3,waterY-60);
  ctx.lineTo(W*0.55,waterY-95);
  ctx.lineTo(W*0.8,waterY-50);
  ctx.lineTo(W,waterY-70);
  ctx.lineTo(W,waterY);
  ctx.closePath();ctx.fill();
  /* water */
  var wg=ctx.createLinearGradient(0,waterY,0,H);
  wg.addColorStop(0,'#4a3a6b');
  wg.addColorStop(1,'#241d3d');
  ctx.fillStyle=wg;
  ctx.fillRect(0,waterY,W,H-waterY);
  /* horizon shimmer */
  ctx.fillStyle='rgba(255,190,110,0.35)';
  for(var r2=0;r2<4;r2++){
    var rw=40+Math.sin(clock*1.8+r2)*14;
    ctx.fillRect(W*0.72-rw/2,waterY+6+r2*16,rw,3);
  }
  drawHUD();
  /* thrower silhouette */
  ctx.fillStyle='#1a1228';
  ctx.beginPath();ctx.arc(launch.x,launch.y-34,8,0,6.2832);ctx.fill();
  ctx.fillRect(launch.x-6,launch.y-28,12,26);
  ctx.strokeStyle='#1a1228';ctx.lineWidth=4;ctx.lineCap='round';
  var arm=charging?-charge*40:0;
  ctx.beginPath();ctx.moveTo(launch.x,launch.y-20);
  ctx.lineTo(launch.x+14,launch.y-24+arm*0.4);
  ctx.stroke();
  /* charge meter */
  if(charging){
    ctx.fillStyle='rgba(0,0,0,0.4)';
    ctx.fillRect(20,H-70,W-40,14);
    ctx.fillStyle=charge>0.7?'#69db7c':(charge<0.3?'#ff8787':'#ffd43b');
    ctx.fillRect(22,H-68,(W-44)*charge,10);
    ctx.fillStyle='rgba(232,237,243,0.7)';ctx.font='12px system-ui,sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText('power',W/2,H-52);
  }
  drawStone();
  /* ripples */
  for(var r=0;r<ripples.length;r++){
    var rp=ripples[r];
    ctx.globalAlpha=1-rp.t/0.8;
    ctx.strokeStyle='rgba(230,220,255,0.8)';ctx.lineWidth=1.8;
    ctx.beginPath();
    ctx.ellipse(rp.x,rp.y,rp.t*90,7+rp.t*8,0,0,6.2832);
    ctx.stroke();
    ctx.globalAlpha=1;
  }
  if(msgT>0&&msg){
    ctx.globalAlpha=Math.min(1,msgT*2);
    ctx.fillStyle='#ffe066';ctx.font='bold 17px system-ui,sans-serif';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(msg,W/2,86);
    ctx.globalAlpha=1;
  }
  if(winT>0)drawBanner();
}
function drawHUD(){
  ctx.textAlign='left';ctx.textBaseline='middle';
  ctx.fillStyle='#e6edf3';ctx.font='bold 19px system-ui,sans-serif';
  ctx.fillText('LEVEL '+level,16,32);
  ctx.font='12px system-ui,sans-serif';ctx.fillStyle='#a898c0';
  ctx.fillText('SCORE '+score,16,54);
  ctx.textAlign='right';
  ctx.fillText('BEST '+best,W-16,54);
  ctx.textAlign='center';ctx.fillStyle='#ffe066';ctx.font='bold 15px system-ui,sans-serif';
  ctx.fillText('SKIPS '+totalBounces+'/'+quota,W/2,32);
  ctx.font='12px system-ui,sans-serif';ctx.fillStyle='rgba(232,237,243,0.5)';
  ctx.fillText('hold to charge, release to skip',W/2,54);
}
function drawBanner(){
  ctx.fillStyle='rgba(16,8,32,0.55)';ctx.fillRect(0,0,W,H);
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillStyle='#ffe066';ctx.font='bold 34px system-ui,sans-serif';
  ctx.fillText('LAKE LEGEND!',W/2,H*0.4);
  ctx.fillStyle='#e6edf3';ctx.font='bold 20px system-ui,sans-serif';
  ctx.fillText('+'+(level*30),W/2,H*0.4+46);
}
function drawStart(){
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillStyle='#ffd43b';ctx.font='bold 42px system-ui,sans-serif';
  ctx.fillText('STONE SKIP',W/2,H*0.24);
  ctx.fillStyle='#a898c0';ctx.font='16px system-ui,sans-serif';
  ctx.fillText('Hold to charge the throw, release',W/2,H*0.24+56);
  ctx.fillText('to skip the stone across the lake',W/2,H*0.24+84);
  ctx.fillText('Dud throws just sink - stones are free',W/2,H*0.24+112);
  ctx.globalAlpha=0.5+0.5*Math.sin(clock*3);
  ctx.fillStyle='#e6edf3';ctx.font='bold 22px system-ui,sans-serif';
  ctx.fillText('HOLD TO START',W/2,H*0.6);
  ctx.globalAlpha=1;
}

/* ---- main loop ---- */
var last=0;
function frame(ts){
  var dt=(ts-last)/1000;
  if(!(dt>0)||dt>0.05)dt=0.016;
  last=ts;
  clock+=dt;
  try{
    update(dt);
    draw();
  }catch(e){}
  requestAnimationFrame(frame);
}

/* ---- boot ---- */
function resize(){
  W=window.innerWidth||W;H=window.innerHeight||H; /* 0-viewport boot: keep sane geometry */
  DPR=Math.min(2,window.devicePixelRatio||1);
  cv.width=Math.round(W*DPR);cv.height=Math.round(H*DPR);
  cv.style.width=W+'px';cv.style.height=H+'px';
  ctx.setTransform(DPR,0,0,DPR,0,0);
  waterY=Math.round(H*0.56);
  launch.x=Math.round(W*0.14);
  launch.y=waterY-24;
}
window.addEventListener('resize',resize);
window.addEventListener('orientationchange',function(){setTimeout(resize,120);});
window.addEventListener('touchstart',function(e){
  if(e.cancelable)e.preventDefault();
  var t=e.changedTouches[0];
  handleDown(t.clientX,t.clientY);
},{passive:false});
window.addEventListener('touchend',function(e){
  if(e.cancelable)e.preventDefault();
  inputUp();
},{passive:false});
window.addEventListener('mousedown',function(e){handleDown(e.clientX,e.clientY);});
window.addEventListener('mouseup',function(){inputUp();});

try{best=parseInt(localStorage.getItem('stoneskip_best')||'0',10)||0;}catch(e){best=0;}
resize();
genLevel();
phase=PHASE_START;
requestAnimationFrame(frame);

/* ================= test api ================= */
var api={
  state:function(){return {phase:phase,level:level,score:score,best:best,
    winT:winT,msg:msg,charging:charging,charge:Math.round(charge*100)/100,
    totalBounces:totalBounces,quota:quota,
    stone:stone?{x:Math.round(stone.x),y:Math.round(stone.y),bounces:stone.bounces}:null,
    waterY:waterY};},
  press:function(){return press();},
  release:function(){return releaseThrow();},
  newGame:function(){newGame();},
  tick:function(dt){var s;while(dt>0){s=Math.min(1/120,dt);update(s);dt-=s;}}
};
if(typeof window!=='undefined')window.__skip=api;
})();
</script>
</body>
</html>
`;