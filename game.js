(() => {
  'use strict';
  const canvas = document.getElementById('world');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);
  const game = { running:false, paused:false, ended:false, distance:0, speed:0, lateral:0, fuel:84, damage:0, steer:0, throttle:0, brake:0, handbrake:false, mudTimer:0, offroadTimer:0, toastTimer:0, time:0, last:0, width:0, height:0, dpr:1 };
  const routeLength = 8400;
  const lookAhead = 980;
  const keys = new Set();
  const mudPatches = [
    {d:1120,x:-1.9,r:25},{d:2240,x:2.1,r:32},{d:3620,x:-2.7,r:37},
    {d:4930,x:1.2,r:30},{d:6250,x:-1.8,r:44},{d:7390,x:2.3,r:31}
  ];
  let trees = [];
  let snow = [];

  function resize(){
    const r=canvas.getBoundingClientRect(); game.dpr=Math.min(window.devicePixelRatio||1,1.8);
    game.width=r.width; game.height=r.height;
    canvas.width=Math.round(r.width*game.dpr); canvas.height=Math.round(r.height*game.dpr);
    ctx.setTransform(game.dpr,0,0,game.dpr,0,0);
    makeScenery(); draw();
  }
  function seeded(n){let x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x)}
  function makeScenery(){
    trees=[]; snow=[];
    for(let i=0;i<320;i++){
      const d=seeded(i+1)*routeLength;
      trees.push({d,side:seeded(i+301)>.5?1:-1,offset:12+seeded(i+92)*34,size:.55+seeded(i+77)*1.0,variant:seeded(i+19)});
    }
    for(let i=0;i<100;i++) snow.push({x:seeded(i+818),y:seeded(i+1009),r:.4+seeded(i+112)*1.5,a:.12+seeded(i+12)*.36});
  }
  function curve(s){return Math.sin(s/480)*33+Math.sin(s/1370+1.4)*43+Math.sin(s/224+2)*7}
  function project(d){
    const h=game.height, horizon=h*.285, depth=Math.max(0,1-d/lookAhead), q=Math.pow(depth,1.55);
    return {y:horizon+q*(h-horizon), q, scale:8+q*Math.min(83,game.width*.073)};
  }
  function roadX(s,d){return game.width*.5+(curve(s)-curve(game.distance))*project(d).scale}
  function polygon(points,color){ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(points[0][0],points[0][1]);for(let i=1;i<points.length;i++)ctx.lineTo(points[i][0],points[i][1]);ctx.closePath();ctx.fill()}

  function drawSky(){
    const w=game.width,h=game.height, horizon=h*.285;
    const sky=ctx.createLinearGradient(0,0,0,horizon+30);sky.addColorStop(0,'#718b8e');sky.addColorStop(.58,'#b1c2bb');sky.addColorStop(1,'#e1e4d7');ctx.fillStyle=sky;ctx.fillRect(0,0,w,horizon+35);
    const sun=ctx.createRadialGradient(w*.69,horizon*.48,2,w*.69,horizon*.48,h*.24);sun.addColorStop(0,'rgba(239,231,193,.47)');sun.addColorStop(1,'rgba(239,231,193,0)');ctx.fillStyle=sun;ctx.fillRect(w*.4,0,w*.6,horizon*1.5);
    ctx.fillStyle='rgba(233,241,234,.62)';ctx.beginPath();ctx.ellipse(w*.35,horizon*.44,w*.22,14,0,0,Math.PI*2);ctx.ellipse(w*.45,horizon*.41,w*.16,12,0,0,Math.PI*2);ctx.fill();
    for(let layer=0;layer<3;layer++){
      const base=horizon*(.72+layer*.13), amp=horizon*(.16-layer*.025);ctx.beginPath();ctx.moveTo(0,horizon+40);
      for(let x=0;x<=w+10;x+=12){const yy=base+Math.sin((x+layer*90)/w*8+layer)*amp+Math.sin(x/w*17+layer*3)*amp*.26;ctx.lineTo(x,yy)}ctx.lineTo(w,horizon+40);ctx.closePath();
      ctx.fillStyle=['#718987','#536d69','#314c49'][layer];ctx.fill();
    }
    ctx.fillStyle='rgba(226,237,226,.23)';for(const p of snow){ctx.globalAlpha=p.a;ctx.beginPath();ctx.arc(p.x*w,p.y*h,p.r,0,Math.PI*2);ctx.fill()}ctx.globalAlpha=1;
  }
  function drawPine(x,y,size,color,variant){
    const s=size, height=s*(27+variant*17), width=height*.64;ctx.fillStyle='rgba(8,19,19,.25)';ctx.beginPath();ctx.ellipse(x,y+2,width*.56,3*s,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#594d3d';ctx.fillRect(x-1.6*s,y-height*.18,3.2*s,height*.22);
    for(let j=0;j<3;j++){const top=y-height*(.88-j*.23), half=width*(.32+j*.12);polygon([[x,top],[x-half,y-height*(.44-j*.2)],[x+half,y-height*(.44-j*.2)]],color)}
    ctx.strokeStyle='rgba(223,233,220,.62)';ctx.lineWidth=Math.max(.6,s*.7);ctx.beginPath();ctx.moveTo(x,y-height*.88);ctx.lineTo(x-width*.22,y-height*.51);ctx.moveTo(x,y-height*.68);ctx.lineTo(x+width*.28,y-height*.37);ctx.stroke();
  }
  function drawWorld(){
    const w=game.width,h=game.height,horizon=h*.285;drawSky();
    const ground=ctx.createLinearGradient(0,horizon,0,h);ground.addColorStop(0,'#64776b');ground.addColorStop(.25,'#4c6052');ground.addColorStop(1,'#263b34');ctx.fillStyle=ground;ctx.fillRect(0,horizon,w,h-horizon);
    const step=18, samples=[];for(let d=lookAhead;d>=-12;d-=step){const p=project(Math.max(0,d));samples.push({d,x:roadX(game.distance+d,d),y:p.y,s:p.scale,q:p.q})}
    for(let i=0;i<samples.length-1;i++){
      const a=samples[i],b=samples[i+1],halfA=a.s*4.65,halfB=b.s*4.65;
      polygon([[a.x-halfA*1.32,a.y],[a.x+halfA*1.32,a.y],[b.x+halfB*1.32,b.y],[b.x-halfB*1.32,b.y]],i%2?'#899389':'#7c897d');
      polygon([[a.x-halfA,a.y],[a.x+halfA,a.y],[b.x+halfB,b.y],[b.x-halfB,b.y]],i%2?'#525a52':'#575e56');
      const edgeA=a.s*.16+1,edgeB=b.s*.16+1;
      polygon([[a.x-halfA,a.y],[a.x-halfA+edgeA,a.y],[b.x-halfB+edgeB,b.y],[b.x-halfB,b.y]],'rgba(220,225,206,.65)');
      polygon([[a.x+halfA-edgeA,a.y],[a.x+halfA,a.y],[b.x+halfB,b.y],[b.x+halfB-edgeB,b.y]],'rgba(220,225,206,.65)');
      if(Math.floor((game.distance+a.d)/28)%2===0){const mw=a.s*.12,bw=b.s*.12;polygon([[a.x-mw,a.y],[a.x+mw,a.y],[b.x+bw,b.y],[b.x-bw,b.y]],'rgba(230,225,196,.53)')}
    }
    // Broad tire ruts and scattered snowbanks on the hard-packed road.
    ctx.lineCap='round';for(const side of [-1,1]){ctx.beginPath();let started=false;for(let d=0;d<lookAhead;d+=14){const p=project(d),x=roadX(game.distance+d,d)+side*p.scale*1.25;if(!started){ctx.moveTo(x,p.y);started=true}else ctx.lineTo(x,p.y)}ctx.strokeStyle='rgba(31,39,35,.29)';ctx.lineWidth=2;ctx.stroke()}
    for(const patch of mudPatches){const d=patch.d-game.distance;if(d<0||d>lookAhead)continue;const p=project(d),x=roadX(patch.d,d)+patch.x*p.scale,r=p.scale*patch.r/8.5;ctx.fillStyle='rgba(38,43,37,.58)';ctx.beginPath();ctx.ellipse(x,p.y,r*1.55,Math.max(2,r*.16),-.04,0,Math.PI*2);ctx.fill();ctx.fillStyle='rgba(104,102,79,.45)';ctx.beginPath();ctx.ellipse(x-r*.2,p.y-p.scale*.015,r*.75,Math.max(1,r*.07),.03,0,Math.PI*2);ctx.fill()}
    const visible=trees.filter(t=>{let d=t.d-game.distance;return d>=0&&d<lookAhead}).sort((a,b)=>b.d-a.d);
    for(const t of visible){const d=t.d-game.distance,p=project(d),x=roadX(t.d,d)+t.side*(p.scale*4.7+t.offset*p.scale*.34),y=p.y;const size=p.scale*t.size*.046;drawPine(x,y,size,t.variant>.56?'#294940':'#34534a',t.variant)}
    // subtle snow flecks drift across the windshield perspective
    for(const f of snow){const x=(f.x*w+game.time*(5+f.r*6))%(w+4),y=(f.y*h+Math.sin(game.time+f.x*9)*7);ctx.globalAlpha=f.a*.45;ctx.fillStyle='#f0f3e8';ctx.fillRect(x,y,f.r*.8,f.r*.8)}ctx.globalAlpha=1;
    drawTruck();
  }
  function drawTruck(){
    const w=game.width,h=game.height,scale=project(125).scale,x=w*.5+game.lateral*scale,y=h*.79;
    const width=Math.min(106,w*.27),height=width*.95, sway=Math.sin(game.time*11)*Math.min(2,game.speed/25)+(game.steer*.7);
    ctx.save();ctx.translate(x,y);ctx.rotate(sway*.012);
    // broad shadow and rear chassis
    ctx.fillStyle='rgba(10,17,17,.43)';ctx.beginPath();ctx.ellipse(0,height*.31,width*.78,height*.2,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#202a27';ctx.fillRect(-width*.43,-height*.18,width*.86,height*.55);
    // red cargo trailer
    ctx.fillStyle='#7d3029';ctx.beginPath();ctx.moveTo(-width*.48,-height*.62);ctx.lineTo(width*.48,-height*.62);ctx.lineTo(width*.44,-height*.1);ctx.lineTo(-width*.44,-height*.1);ctx.closePath();ctx.fill();
    ctx.fillStyle='#a94a39';ctx.fillRect(-width*.42,-height*.58,width*.84,height*.39);
    ctx.fillStyle='rgba(235,192,153,.48)';ctx.fillRect(-width*.38,-height*.55,width*.035,height*.33);ctx.fillRect(width*.34,-height*.55,width*.035,height*.33);
    ctx.strokeStyle='rgba(35,21,19,.38)';ctx.lineWidth=1;for(let i=1;i<5;i++){ctx.beginPath();ctx.moveTo(-width*.4+i*width*.16,-height*.56);ctx.lineTo(-width*.4+i*width*.16,-height*.18);ctx.stroke()}
    // cab / windshield, viewed from behind
    ctx.fillStyle='#b84835';ctx.beginPath();ctx.moveTo(-width*.4,-height*.12);ctx.lineTo(width*.4,-height*.12);ctx.lineTo(width*.34,height*.26);ctx.lineTo(-width*.34,height*.26);ctx.closePath();ctx.fill();
    ctx.fillStyle='#35464a';ctx.beginPath();ctx.moveTo(-width*.29,-height*.06);ctx.lineTo(width*.29,-height*.06);ctx.lineTo(width*.24,height*.12);ctx.lineTo(-width*.24,height*.12);ctx.closePath();ctx.fill();
    ctx.fillStyle='rgba(195,222,215,.48)';ctx.fillRect(-width*.24,-height*.045,width*.48,2);
    ctx.fillStyle='#e7d8aa';ctx.fillRect(-width*.33,height*.2,width*.13,height*.07);ctx.fillRect(width*.2,height*.2,width*.13,height*.07);
    ctx.fillStyle='#a74434';ctx.fillRect(-width*.45,height*.27,width*.9,height*.08);
    ctx.fillStyle='#161e1c';for(const wx of [-.36,.36]){ctx.beginPath();ctx.roundRect(wx*width-height*.07,height*.2,width*.13,height*.24,3);ctx.fill()}
    ctx.fillStyle='#d5ee83';ctx.fillRect(-2,height*.22,4,2);ctx.restore();
  }

  function setText(id,text){$(id).textContent=text}
  function showToast(text){const t=$('toast');t.textContent=text;t.classList.add('show');clearTimeout(game.toastTimer);game.toastTimer=setTimeout(()=>t.classList.remove('show'),2100)}
  function updateHud(){
    const remain=Math.max(0,routeLength-game.distance),km=(remain/1000).toFixed(1),progress=game.distance/routeLength;
    setText('distance',km);$('progressFill').style.width=`${Math.min(100,progress*100)}%`;
    setText('eta',game.speed>4?`~ ${Math.max(1,Math.ceil(remain/(game.speed/3.6)/60))} MIN`:'— MIN');
    const speed=Math.round(game.speed);setText('speed',speed);setText('gear',speed<2?'N':speed<15?'1':speed<28?'2':speed<43?'3':speed<59?'4':'5');
    $('rpmFill').style.width=`${Math.min(100,Math.max(4,game.speed/78*100))}%`;
    setText('fuelText',`${Math.max(0,Math.round(game.fuel))}%`);$('fuelFill').style.width=`${Math.max(0,game.fuel)}%`;
    setText('damageText',`${Math.round(game.damage)}%`);$('damageFill').style.width=`${Math.min(100,game.damage)}%`;
    const currentMud=mudPatches.some(p=>Math.abs(p.d-game.distance)<80&&Math.abs(game.lateral-p.x)<5.4);
    const offroad=Math.abs(game.lateral)>4.4;
    const terrain=currentMud?'BŁOTNISTA KOLEINA':offroad?'POBOCZE / ZASPA':'ZAŚNIEŻONY SZUTER';
    setText('terrain',terrain);setText('tractionText',currentMud?'PRZYCZEPNOŚĆ NISKA':offroad?'MIĘKKI ŚNIEG':'PRZYCZEPNOŚĆ DOBRA');
    $('tractionFill').style.width=currentMud?'28%':offroad?'38%':'79%';$('tractionFill').style.background=currentMud?'#d29868':offroad?'#d9b879':'#a6c58d';
    const state=game.damage>55?'POJAZD USZKODZONY':offroad?'POZA DROGĄ':currentMud?'UTKNĄŁ W BŁOCIE':game.speed>65?'JEDŹ OSTROŻNIE':'GOTOWY DO DROGI';setText('truckState',state);
    $('truckState').style.color=game.damage>55||offroad?'#f0a178':'var(--accent)';
    $('mapProgress').style.strokeDasharray=`${progress*100} 100`;
    const mx=14+(145-14)*progress+Math.sin(progress*8)*5,my=92+(13-92)*progress+Math.sin(progress*9)*5;
    $('mapTruck').setAttribute('cx',mx);$('mapTruck').setAttribute('cy',my);
    setText('bearing',progress<.22?'NE':progress<.55?'N':progress<.82?'NW':'W');
  }
  function crash(amount,message){game.damage=Math.min(100,game.damage+amount);game.speed*=.46;showToast(message);if(game.damage>=100)finish(false,'Pojazd nie dał rady.');}
  function finish(success,reason=''){
    game.ended=true;game.running=false;const screen=$('resultScreen');screen.classList.remove('hidden');
    if(success){setText('resultKicker','DOSTAWA ZREALIZOWANA');setText('resultTitle','Ładunek dowieziony.');setText('resultCopy','Most znów połączy oba brzegi. Dobra robota, kierowco.');const pay=Math.max(450,Math.round(2450-game.damage*14));setText('reward',`+${pay.toLocaleString('pl-PL')} ₽`)}
    else{setText('resultKicker','KONIEC TRASY');setText('resultTitle','Kurs przerwany.');setText('resultCopy',reason||'Zabrakło paliwa. Zatankuj i spróbuj ponownie.');setText('reward','0 ₽')}
  }
  function update(dt){
    if(!game.running||game.paused||game.ended)return;
    game.time+=dt;
    const mud=mudPatches.find(p=>Math.abs(p.d-game.distance)<Math.max(16,game.speed*.3)&&Math.abs(game.lateral-p.x)<5.1);
    const offroad=Math.abs(game.lateral)>4.5;
    const maxSpeed=mud?20:offroad?24:78;
    if(game.throttle>0)game.speed+=dt*(mud?11:offroad?13:19);
    else game.speed-=dt*(game.brake?47:6.5);
    if(game.brake>0)game.speed-=dt*game.brake*42;
    if(game.handbrake)game.speed-=dt*26;
    game.speed=Math.max(0,Math.min(maxSpeed,game.speed));
    const traction=mud?.42:offroad?.65:1;
    game.lateral+=game.steer*dt*(3+game.speed*.047)*traction;
    // The soft shoulder pulls the truck outward until the driver corrects.
    if(Math.abs(game.lateral)>4.8&&!game.steer)game.lateral+=Math.sign(game.lateral)*dt*.48;
    game.lateral=Math.max(-8,Math.min(8,game.lateral));
    game.distance+=game.speed/3.6*dt;
    game.fuel-=dt*(.0011+game.speed*.000025);
    if(game.fuel<=0){game.fuel=0;game.speed=Math.max(0,game.speed-dt*18);if(game.speed<1){finish(false,'Silnik zgasł — skończyło się paliwo.');return}}
    if(offroad){game.offroadTimer+=dt;if(game.offroadTimer>1.5){game.offroadTimer=0;crash(3,'Uderzenie o zaspę — pojazd uszkodzony')}}else game.offroadTimer=Math.max(0,game.offroadTimer-dt*2);
    if(mud){game.mudTimer+=dt;if(game.mudTimer>1.6){game.mudTimer=0;game.damage=Math.min(100,game.damage+1.5);if(game.damage>92)showToast('Silnik przeciąża się w błocie!')}}else game.mudTimer=Math.max(0,game.mudTimer-dt*2);
    if(game.speed>67&&Math.abs(game.lateral)>3.4&&Math.random()<dt*.24)crash(4,'Ładunek szarpnął na koleinie!');
    if(game.distance>=routeLength){game.distance=routeLength;finish(true);return}
    updateHud();
  }
  function frame(now){const dt=Math.min(.05,(now-game.last)/1000||0);game.last=now;update(dt);drawWorld();requestAnimationFrame(frame)}
  function draw(){drawWorld()}

  function syncControls(){
    const left=keys.has('a')||keys.has('arrowleft')||keys.has('left');
    const right=keys.has('d')||keys.has('arrowright')||keys.has('right');
    game.steer=(right?1:0)-(left?1:0);
    game.throttle=keys.has('w')||keys.has('arrowup')||keys.has('gas')?1:0;
    game.brake=keys.has('s')||keys.has('arrowdown')||keys.has('brake')?1:0;
    game.handbrake=keys.has(' ')||keys.has('handbrake');
  }
  function startGame(){
    $('startScreen').classList.add('hidden');$('pauseScreen').classList.add('hidden');$('resultScreen').classList.add('hidden');
    Object.assign(game,{running:true,paused:false,ended:false,distance:0,speed:0,lateral:0,fuel:84,damage:0,mudTimer:0,offroadTimer:0,time:0});
    keys.clear();syncControls();updateHud();showToast('Silnik uruchomiony. Bezpiecznej drogi.');
  }
  $('startBtn').addEventListener('click',startGame);
  $('restartBtn').addEventListener('click',startGame);
  $('resumeBtn').addEventListener('click',()=>{game.paused=false;$('pauseScreen').classList.add('hidden');game.last=performance.now()});
  $('pauseBtn').addEventListener('click',()=>{
    if(!game.running||game.ended)return;
    game.paused=!game.paused;$('pauseScreen').classList.toggle('hidden',!game.paused);keys.clear();syncControls();
  });
  window.addEventListener('keydown',e=>{
    const k=e.key.toLowerCase();if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k))e.preventDefault();
    if(k==='escape'&&game.running&&!game.ended){game.paused=!game.paused;$('pauseScreen').classList.toggle('hidden',!game.paused);keys.clear()}
    keys.add(k);syncControls();
  },{passive:false});
  window.addEventListener('keyup',e=>{keys.delete(e.key.toLowerCase());syncControls()});
  window.addEventListener('blur',()=>{keys.clear();syncControls()});
  document.querySelectorAll('.mobile-controls button').forEach(button=>{
    const down=e=>{e.preventDefault();button.setPointerCapture?.(e.pointerId);keys.add(button.dataset.control);syncControls()};
    const up=e=>{e.preventDefault();keys.delete(button.dataset.control);syncControls()};
    button.addEventListener('pointerdown',down);button.addEventListener('pointerup',up);button.addEventListener('pointercancel',up);button.addEventListener('lostpointercapture',up);
  });
  window.addEventListener('resize',resize);
  resize();updateHud();requestAnimationFrame(frame);
})();
