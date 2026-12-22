'use strict';
const $=s=>document.querySelector(s),app=$('#app'),sheet=$('#sheet');
const KEY='bizhan-sanguo-rpg';
let save={simp:false,sound:true,stars:0};
try{Object.assign(save,JSON.parse(localStorage.getItem(KEY)||'{}'))}catch(e){}
const store=()=>{try{localStorage.setItem(KEY,JSON.stringify(save))}catch(e){}};
const T=s=>save.simp&&typeof SIMP!=='undefined'?String(s).replace(/[\u3400-\u9fff]/g,c=>SIMP[c]||c):String(s);
const put=(el,h)=>{el.innerHTML=T(h)};
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const plain=t=>t.replace(/[【】]/g,'');
let SP=1; // 動畫速度，測試時調大
const wait=ms=>new Promise(r=>setTimeout(r,ms/SP));

/* 聲音 */
let ac;
function tone(f,d,type='triangle',v=.16,at=0,to){
 if(!save.sound)return;
 try{
  ac=ac||new(window.AudioContext||window.webkitAudioContext)();
  if(ac.state==='suspended')ac.resume();
  const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime+at;
  o.type=type;o.frequency.setValueAtTime(f,t);if(to)o.frequency.exponentialRampToValueAtTime(to,t+d);
  g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.001,t+d);
  o.connect(g).connect(ac.destination);o.start(t);o.stop(t+d);
 }catch(e){}
}
function noise(d,v){ // 命中的爆裂聲
 if(!save.sound||!ac)return;
 try{const n=Math.floor(ac.sampleRate*d),b=ac.createBuffer(1,n,ac.sampleRate),x=b.getChannelData(0);for(let i=0;i<n;i++)x[i]=(Math.random()*2-1)*(1-i/n)**2;
  const o=ac.createBufferSource(),g=ac.createGain();o.buffer=b;g.gain.value=v;o.connect(g).connect(ac.destination);o.start()}catch(e){}
}
const chord=(l,d,gap,type='triangle')=>l.forEach((f,i)=>tone(f,d,type,.15,i*gap));
const sfx={
 tap:()=>tone(440,.08),step:()=>tone(120,.07,'triangle',.12),
 ok:()=>chord([523,659,784],.35,.08),no:()=>{tone(165,.35);tone(131,.45,'triangle',.16,.12)},
 swing:()=>tone(900,.16,'sawtooth',.05,0,160),hit:(p=1)=>{noise(.16*p,.5*Math.min(1,p));tone(150,.32,'sine',.8*Math.min(1,p),0,38);tone(1900,.12,'square',.05*p,0,700);if(p>1)tone(60,.7,'sine',.7,.09,30)},
 heal:()=>chord([659,880,1175],.4,.1,'sine'),up:()=>chord([523,659,784,1047],.4,.1),
 turn:()=>{tone(75,.4,'sine',.6);tone(75,.4,'sine',.6,.22)},win:()=>chord([523,587,659,784,880,1047],.5,.13)
};
function speak(t){
 if(!('speechSynthesis' in window))return;
 speechSynthesis.cancel();
 const u=new SpeechSynthesisUtterance(plain(t).replace(/＿/g,'，什麼，'));
 const vs=speechSynthesis.getVoices(),n=v=>v.lang.replace('_','-').toLowerCase();
 const v=vs.find(v=>n(v)==='zh-tw')||vs.find(v=>n(v)==='zh-cn');
 if(v)u.voice=v;
 u.lang=v?v.lang:'zh-TW';u.rate=.85;speechSynthesis.speak(u);
}
if('speechSynthesis' in window)speechSynthesis.getVoices();

/* 圖。{id}-map 橫排 8 格：0站 1-4走 5蓄力 6揮擊 7受傷；{id}-fight 橫排 6 格：0蓄力 1衝刺 2劈下 3收招 4被打中 5擊飛 */
const DEMO=!new URLSearchParams(location.search).has('full'); // 其他人的動作圖到齊前，預設只開 樣品：關羽對黃巾兵
const pics={},CAST=DEMO?['guanyu','soldier']:['liubei','guanyu','zhangfei','soldier','dengmao','chengyuanzhi'];
for(const n of [...CAST.flatMap(c=>[c+'-map',c+'-fight']),'field','close',...(DEMO?[]:['terrain'])]){const i=new Image();i.src=`img/${n}.webp?v=5`;pics[n]=i}
const ready=i=>i&&i.complete&&i.naturalWidth;

/* 地圖：. 平地　t 樹林　p 桃樹　m 山　~ 河　= 橋　v 農舍　c 營帳 */
const MAP=DEMO?['.....','.....','.....','.....','.....','.....','.....']:['m.mcm.t','t.....m','...t...','.t...t.','~=~~~=~','...t...','t....v.','..p.p..','p.....p'];
const COLS=MAP[0].length,ROWS=MAP.length,DIRS=[[1,0],[-1,0],[0,1],[0,-1]];
const cell=(x,y)=>y<0||y>=ROWS||x<0||x>=COLS?null:MAP[y][x];
const cost=c=>c==null||'m~c'.includes(c)?99:'tp'.includes(c)?2:1;
const UNITS=DEMO?[
 {id:'guanyu',side:0,name:'關羽',x:2,y:6,hp:38,atk:12,mv:4,rng:1},
 {id:'soldier',side:1,name:'黃巾小兵',x:1,y:2,hp:12,atk:4,mv:3,rng:1,see:9},
 {id:'soldier',side:1,name:'黃巾小兵',x:3,y:2,hp:16,atk:4,mv:3,rng:1,see:9},
 {id:'soldier',side:1,name:'黃巾小兵',x:2,y:1,hp:22,atk:5,mv:3,rng:1,see:9}
]:[
 {id:'liubei',side:0,name:'劉備',x:3,y:8,hp:22,atk:8,mv:4,rng:1},
 {id:'guanyu',side:0,name:'關羽',x:2,y:8,hp:26,atk:12,mv:4,rng:1},
 {id:'zhangfei',side:0,name:'張飛',x:4,y:8,hp:28,atk:9,mv:4,rng:2},
 {id:'soldier',side:1,name:'黃巾小兵',x:2,y:5,hp:12,atk:4,mv:3,rng:1,see:9},
 {id:'soldier',side:1,name:'黃巾小兵',x:5,y:5,hp:12,atk:4,mv:3,rng:1,see:9},
 {id:'soldier',side:1,name:'黃巾小兵',x:1,y:3,hp:12,atk:4,mv:3,rng:1,see:6},
 {id:'soldier',side:1,name:'黃巾小兵',x:4,y:3,hp:12,atk:4,mv:3,rng:1,see:6},
 {id:'dengmao',side:1,name:'鄧茂',x:4,y:2,hp:22,atk:6,mv:3,rng:1,see:5},
 {id:'chengyuanzhi',side:1,name:'程遠志',x:3,y:1,hp:34,atk:8,mv:3,rng:1,see:4,boss:true}
];
const KIND={guanyu:'填成語出招，攻擊力最高',zhangfei:'選字詞出招，12 秒內答對、不用提示會更強',liubei:'排句子出招，還能治療'};
const SHOUT={guanyu:'斬',zhangfei:'吼',liubei:'仁',ult:'合'};

let G=null,Q=null,view,page=0,spoken='';
const dist=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
const at=(x,y)=>G.u.find(u=>u.hp>0&&u.x===x&&u.y===y);
const team=s=>G.u.filter(u=>u.side===s&&u.hp>0);
const K=(x,y)=>y*COLS+x;
const shade=u=>'tp'.includes(cell(u.x,u.y))?2:0;
const foeHit=(e,h)=>Math.max(1,e.atk-shade(h));
const nearest=(u,l)=>l.slice().sort((a,b)=>dist(a,u)-dist(b,u)||a.hp-b.hp)[0];
// 走得到的格子：可以穿過自己人，不能停在別人身上
function reach(u){
 const start={x:u.x,y:u.y,c:0,from:null},best=new Map([[K(u.x,u.y),start]]),q=[start];
 while(q.length){
  q.sort((a,b)=>a.c-b.c);const n=q.shift();
  for(const[dx,dy]of DIRS){
   const x=n.x+dx,y=n.y+dy,c=n.c+cost(cell(x,y));if(c>u.mv)continue;
   const o=at(x,y);if(o&&o.side!==u.side)continue;
   const old=best.get(K(x,y));if(old&&old.c<=c)continue;
   const m={x,y,c,from:n};best.set(K(x,y),m);q.push(m);
  }
 }
 for(const n of best.values()){const o=at(n.x,n.y);n.stop=!o||o===u}
 return best;
}
// 每一格走到任一目標格的路程，敵人用來找路
function roads(...ts){
 const d=new Map(ts.map(t=>[K(t.x,t.y),0])),q=ts.map(t=>({x:t.x,y:t.y}));
 while(q.length){
  q.sort((a,b)=>d.get(K(a.x,a.y))-d.get(K(b.x,b.y)));const n=q.shift();
  for(const[dx,dy]of DIRS){
   const x=n.x+dx,y=n.y+dy,c=cost(cell(n.x,n.y));if(cost(cell(x,y))>9)continue;
   const v=d.get(K(n.x,n.y))+c;if(v<(d.get(K(x,y))??1e9)){d.set(K(x,y),v);q.push({x,y})}
  }
 }
 return d;
}
const canUlt=u=>G.ult<=0&&!DEMO&&team(0).length===3&&team(0).every(a=>dist(a,u)<=2);

/* ---------- 地圖畫面 ---------- */
let cv,cx,CW=50,CH=44,TOP=0,DPR=1,raf=0,cut=null,pops=[];
function layout(){
 if(!cv)return;
 const w=app.clientWidth,h=app.clientHeight;
 CW=w/COLS;CH=Math.max(26,Math.min(CW*1.12,(h-225)/(ROWS+.75)));TOP=CH*.55;
 const H=TOP+CH*(ROWS+.2);$('.map').style.height=Math.min(H,h-150)+'px';cv.style.height=H+'px';
 DPR=Math.min(2,devicePixelRatio||1);cv.width=w*DPR;cv.height=H*DPR;
}
addEventListener('resize',layout);
const cxOf=x=>(x+.5)*CW,cyOf=y=>TOP+(y+1)*CH;
function frameOf(img,i,x,y,h,flip,rot=0,sq=1){
 if(!ready(img))return false;
 const s=img.naturalHeight;cx.save();cx.translate(x,y);if(flip)cx.scale(-1,1);if(rot)cx.rotate(rot);
 cx.drawImage(img,i*s,0,s,s,-h/2,-h*sq,h,h*sq);cx.restore();return true;
}
function tint(x,y,fill,line){
 cx.fillStyle=fill;cx.fillRect(x*CW+1.5,TOP+y*CH+1.5,CW-3,CH-3);
 if(line){cx.strokeStyle=line;cx.lineWidth=2;cx.strokeRect(x*CW+2.5,TOP+y*CH+2.5,CW-5,CH-5)}
}
function label(s,x,y,c,size){
 cx.font=`700 ${size}px "LXGW WenKai TC","Kaiti TC","DFKai-SB",serif`;cx.textAlign='center';cx.lineWidth=5;cx.lineJoin='round';
 cx.strokeStyle='#f8f3e7';cx.strokeText(T(s),x,y);cx.fillStyle=c;cx.fillText(T(s),x,y);return true;
}
function pos(u,now){
 if(!u.tw)return{x:u.x,y:u.y};
 const k=Math.min(1,Math.max(0,(now-u.tw.t)/u.tw.ms));return{x:u.tw.x0+(u.x-u.tw.x0)*k,y:u.tw.y0+(u.y-u.tw.y0)*k};
}
function river(now,W){
 const y=MAP.findIndex(r=>r.includes('~')),t=TOP+y*CH;
 cx.fillStyle='#8fa9a6';cx.beginPath();cx.moveTo(0,t+3);
 for(let x=0;x<=W;x+=12)cx.lineTo(x,t+3+3*Math.sin(x/23));
 for(let x=W;x>=0;x-=12)cx.lineTo(x,t+CH-3+3*Math.sin(x/19+2));
 cx.fill();cx.strokeStyle='#38504f77';cx.lineWidth=1.6;cx.lineCap='round';
 for(let i=0;i<14;i++){const x=((i*61+now/38)%(W+50))-25,yy=t+CH*(.22+.56*((i*37)%100)/100);cx.beginPath();cx.moveTo(x,yy);cx.quadraticCurveTo(x+11,yy-4,x+22,yy);cx.stroke()}
}
function blob(x,y,c){cx.fillStyle={t:'#5b7a5f',p:'#d9a3a5',m:'#77736a',v:'#b09468',c:'#c39a3c'}[c];cx.beginPath();cx.ellipse(cxOf(x),cyOf(y)-CH*.5,CW*.36,CH*.42,0,0,7);cx.fill()}
function thing(x,y){
 const c=MAP[y][x],i={t:0,m:1,v:2,c:3,p:5}[c],size=c==='c'?1.75:c==='m'?1.4:1.22;
 cx.globalAlpha=at(x,y)?.55:1;if(!frameOf(pics.terrain,i,cxOf(x),cyOf(y)-1,CW*size))blob(x,y,c);cx.globalAlpha=1;
}
function unit(u,now){
 const p=pos(u,now),x=cxOf(p.x),y=cyOf(p.y)-CH*.1,st=130/SP;let pose=0,sq=1+.018*Math.sin(now/330+u.i),rot=0,dy=0;
 if(u.tw){pose=1+Math.floor(now/st)%4;dy=-Math.abs(Math.sin(now/st*Math.PI/2))*4;sq=1}
 cx.globalAlpha=1;const flip=u.dir!==(u.side?-1:1);
 if(u.fade){cx.globalAlpha=Math.max(0,1-(now-u.fade)/(600/SP));pose=7;rot=u.side?.4:-.4}
 cx.fillStyle=u.side?'#a5342a55':'#3d665066';cx.beginPath();cx.ellipse(x,y,CW*.36,CH*.17,0,0,7);cx.fill();
 if(u.done)cx.globalAlpha*=.5;
 if(!frameOf(pics[u.id+'-map'],pose,x,y+dy+3,CW*(u.boss?1.8:1.65),flip,rot,sq)){cx.fillStyle=u.side?'#c39a3c':'#3d6650';cx.beginPath();cx.arc(x,y-CH*.5,CW*.3,0,7);cx.fill();label(u.name[0],x,y-CH*.38,'#211d1a',18)}
 cx.globalAlpha=1;
 if(!u.fade){const w=CW*.7;cx.fillStyle='#211d1a';cx.fillRect(x-w/2-1,y+2,w+2,6);cx.fillStyle='#e6dfca';cx.fillRect(x-w/2,y+3,w,4);cx.fillStyle=u.side?'#a5342a':'#3d6650';cx.fillRect(x-w/2,y+3,w*u.hp/u.max,4)}
}
function render(now){
 raf=requestAnimationFrame(render);if(!cv||!G)return;
 cx.setTransform(DPR,0,0,DPR,0,0);const W=COLS*CW,H=TOP+CH*(ROWS+.2),g=pics.field;
 cx.fillStyle='#e6dfca';cx.fillRect(0,0,W,H);
 if(ready(g)){const s=Math.max(W/g.naturalWidth,H/g.naturalHeight);cx.drawImage(g,(W-g.naturalWidth*s)/2,(H-g.naturalHeight*s)/2,g.naturalWidth*s,g.naturalHeight*s)}
 if(!DEMO)river(now,W);
 cx.strokeStyle='#211d1a1c';cx.lineWidth=1;cx.beginPath();
 for(let x=1;x<COLS;x++){cx.moveTo(x*CW,TOP);cx.lineTo(x*CW,H)}
 for(let y=0;y<ROWS;y++){cx.moveTo(0,TOP+y*CH);cx.lineTo(W,TOP+y*CH)}
 cx.stroke();
 for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++)if(MAP[y][x]==='='){
  if(ready(pics.terrain)){const s=pics.terrain.naturalHeight;cx.drawImage(pics.terrain,4*s,0,s,s,x*CW-1,TOP+y*CH-CH*.12,CW+2,CH*1.24)}
  else{cx.fillStyle='#a58a62';cx.fillRect(x*CW+3,TOP+y*CH-3,CW-6,CH+6)}
 }
 const pulse=.5+.5*Math.sin(now/260);
 if(G.mode==='move')for(const n of G.reach.values())if(n.stop)tint(n.x,n.y,`rgba(61,102,80,${.26+.1*pulse})`,'#3d6650aa');
 for(const f of G.marks)tint(f.x,f.y,`rgba(165,52,42,${.28+.2*pulse})`,'#a5342a');
 if(G.sel)tint(G.sel.x,G.sel.y,'#0000','#211d1a');
 const list=[];
 for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++)if('tmvcp'.includes(MAP[y][x]))list.push({y:y-.02,f:()=>thing(x,y)});
 for(const u of G.u)if(u.hp>0||u.fade)list.push({y:pos(u,now).y,f:()=>unit(u,now)});
 list.sort((a,b)=>a.y-b.y).forEach(o=>o.f());
 pops=pops.filter(p=>now-p.t<1100/SP);
 for(const p of pops){const k=Math.max(0,(now-p.t)/(1100/SP));cx.globalAlpha=1-k*k;label(p.s,cxOf(p.x),cyOf(p.y)-CH*(1.1+k*.7),p.c,24);cx.globalAlpha=1}
 if(cut)cutin(now,W,H);
}
/* 出招特寫：蓄力 → 殘影衝刺 → 命中定格、閃白、震動 → 擊飛。時間軸 ms：蓄力 0–520，衝刺 –640，命中 640 */
const HIT=640,CALM=matchMedia('(prefers-reduced-motion:reduce)').matches;
const go0=t=>Math.min(1,Math.max(0,(t-520)/120));
function hitTime(c,t){ // 命中瞬間畫面停住（頓格），威力越大停越久
 const stop=c.miss?30:c.big||c.kill?210:130;return t<HIT?t:t<HIT+stop?HIT:t-stop;
}
function cutin(now,W,H){
 const c=cut,raw=Math.max(0,(now-c.t)*SP),t=hitTime(c,raw),out=Math.min(1,Math.max(0,(raw-c.len+160)/160)),show=Math.min(1,raw/140)*(1-out);
 const s=c.a.side?-1:1,power=c.miss?.25:c.light?.5:c.big||c.kill?1.5:1,after=t-HIT,hit=raw>=HIT,h=Math.min(H*.7,W*.95),y0=(H-h)/2,base=y0+h*.95,size=h*.86;
 cx.save();cx.globalAlpha=show*.55;cx.fillStyle='#14110f';cx.fillRect(0,0,W,H);cx.globalAlpha=show;
 const quake=hit&&!CALM?Math.max(0,1-(raw-HIT)/420)*15*power:0;
 cx.translate(Math.sin(raw*.09)*quake,Math.cos(raw*.117)*quake*.7);
 const zoom=1+(t<520?.07*t/520:hit?.16*power*Math.max(0,1-after/380):.1);
 cx.translate(W/2,H/2);cx.scale(zoom,zoom);cx.rotate(hit?s*.02*power*Math.max(0,1-after/380):0);cx.translate(-W/2,-H/2);
 cx.beginPath();cx.moveTo(-40,y0+16);cx.lineTo(W+40,y0-14);cx.lineTo(W+40,y0+h-16);cx.lineTo(-40,y0+h+14);cx.closePath();
 cx.fillStyle='#f4eedf';cx.fill();cx.strokeStyle='#211d1a';cx.lineWidth=6;cx.stroke();cx.clip();
 if(ready(pics.close)){const g=pics.close,k=Math.max((W+110)/g.naturalWidth,(h+40)/g.naturalHeight);cx.drawImage(g,(W-g.naturalWidth*k)/2-s*18*go0(t),y0+h+22-g.naturalHeight*k,g.naturalWidth*k,g.naturalHeight*k)}
 const L=W+240,speed=t<520?.5:2.6;cx.strokeStyle='#211d1a2b';
 for(let i=0;i<22;i++){const x=(((i*97-s*t*speed)%L)+L)%L,yy=y0+h*((i*41)%100)/100,l=t<520?50:170;cx.lineWidth=1+(i%4);cx.beginPath();cx.moveTo(x,yy);cx.lineTo(x-l,yy);cx.stroke()}
 const wind=Math.min(1,t/520),go=Math.min(1,Math.max(0,(t-520)/120))**2,pose=t<520?0:t<HIT-15?1:t<HIT+190?2:3;
 const fly=hit?1-(1-Math.min(1,after/420))**3:0,ax=W/2-s*W*(.25+.07*wind*(1-go))+s*W*.27*go+(hit&&!c.miss&&!c.light?-s*W*.23*fly:0);
 const air=Math.min(1,Math.max(0,after/560)),cam=hit&&!c.miss&&!c.light?-s*W*.23*fly:0; // 鏡頭跟著被打飛的人
 const dx=W/2+s*W*.25+s*W*(c.miss?.04:.13*power)*fly+cam,dy=c.miss||c.light?0:-Math.sin(air*Math.PI)*h*.24*power,rot=c.miss||c.light||!hit?0:s*.34*Math.sin(air*Math.PI);
 const foe=()=>frameOf(pics[c.b.id+'-fight'],!hit?0:c.miss||c.light||after<70?4:5,dx,base+(hit?dy:0),size,false,rot)||label(c.b.name,dx,base-h/2,'#211d1a',30);
 foe();
 (c.with||[]).forEach((o,i)=>frameOf(pics[o.id+'-fight'],pose,ax-s*W*(.12+.12*i),base-h*.1,size*.88,false));
 if(t>520&&t<HIT+90)for(let i=3;i;i--){cx.globalAlpha=show*.13*(4-i);frameOf(pics[c.a.id+'-fight'],1,ax-s*i*W*.075,base,size,false)}
 cx.globalAlpha=show;frameOf(pics[c.a.id+'-fight'],pose,ax,base+(t<520?Math.sin(t/28)*1.6*wind:0),size,false)||label(c.a.name,ax,base-h/2,'#211d1a',30);
 if(hit){
  const ix=W/2+s*W*.2+cam,iy=base-h*.42,k=Math.min(1,.45+after/140),fade=Math.max(0,1-after/620);
  cx.globalAlpha=show*fade;cx.strokeStyle=cx.fillStyle='#211d1a';cx.lineCap='round';
  if(!c.miss)for(const[w,o]of[[c.big?34:22,0],[7,30],[4,-24]]){cx.lineWidth=w*fade;cx.beginPath();cx.moveTo(ix-s*h*.42,iy-h*.36+o);cx.quadraticCurveTo(ix+s*h*.3,iy-h*.24+o,ix-s*h*.42+s*h*.8*k,iy-h*.36+o+h*.74*k);cx.stroke()}
  cx.strokeStyle='#a5342a';cx.lineWidth=5*fade;cx.beginPath();cx.ellipse(ix,iy,h*.55*k*power,h*.4*k*power,0,0,7);cx.stroke();
  const n=c.miss?8:c.big?46:30;
  for(let i=0;i<n;i++){const a=i*2.399,v=(60+(i*53)%150)*power,q=after/330,x=ix+Math.cos(a)*v*(.25+q),y=iy+Math.sin(a)*v*(.25+q)+90*q*q;
   if(i%3){cx.fillStyle='#211d1a';cx.beginPath();cx.arc(x,y,(2+(i*7)%7)*fade,0,7);cx.fill()}
   else{cx.strokeStyle='#d98a2b';cx.lineWidth=3*fade;cx.beginPath();cx.moveTo(x,y);cx.lineTo(x-Math.cos(a)*22,y-Math.sin(a)*22);cx.stroke()}}
  if(raw<HIT+70&&!CALM){cx.globalAlpha=show*.7*Math.min(1,power);cx.fillStyle='#fff';cx.fillRect(-40,0,W+80,H)}
  cx.globalAlpha=show;const big=c.miss?28:46+34*Math.max(0,1-(raw-HIT)/150)+(c.big||c.kill?16:0);
  label(c.miss?'只擦到一點！':'-'+c.dmg,c.miss?W/2:ix,y0+h*.22-Math.min(18,after*.06),'#a5342a',big);
  if(c.kill&&raw>HIT+330)label('擊破！',W/2,y0+h*.9,'#a5342a',44);
 }
 if(c.word&&raw>150&&raw<HIT)label(c.word,W/2,y0+h*.4,'#a5342a',(c.word.length>1?54:92)+Math.max(0,90-(raw-150)*.6));
 cx.restore();
}
async function playCut(o){
 const c=cut={...o,kill:!o.miss&&o.dmg>=o.b.hp,light:!o.miss&&!o.big&&o.dmg<8&&o.dmg<o.b.hp,t:performance.now()};c.len=c.big||c.kill?2000:1650;
 wait(500).then(sfx.swing);
 wait(HIT).then(()=>{sfx.hit(c.miss?.35:c.light?.6:c.big||c.kill?1.4:1);if(save.sound&&!c.miss&&navigator.vibrate)navigator.vibrate(c.big||c.kill?[60,40,110]:55)});
 await wait(c.len);cut=null;
}
const pop=(u,s,c)=>pops.push({x:u.x,y:u.y,s,c,t:performance.now()});
function banner(s,foe){
 const b=document.createElement('div');b.className='banner'+(foe?' foe':'');put(b,`<b>${s}</b>`);$('.map').append(b);sfx.turn();
 return wait(1000).then(()=>b.remove());
}

/* ---------- 指令 ---------- */
function cmd(html){const c=$('#cmd');if(c){put(c,html);c.scrollTop=0}}
const info=u=>`<p class="who"><b>${u.name}</b>${u.side?'':`<span>等級 ${u.lv}</span>`}<span>體力 ${u.hp}／${u.max}</span></p>`;
function idle(msg){
 if(!G||G.over)return;
 G.mode='idle';G.sel=null;G.marks=[];G.reach=null;
 const left=team(0).filter(u=>!u.done);if(!left.length)return enemyTurn();
 cmd(`<p class="msg">${msg||(G.turn===1?'點一位武將，再點綠色格子走過去。':`第 ${G.turn} 回合，還可以行動：${left.map(u=>u.name).join('、')}`)}</p><div class="acts"><button class="btn light" data-a="end">結束回合</button><button class="btn light" data-a="help">玩法</button></div><p class="muted">${DEMO?'樣品：打敗三個黃巾兵':'勝利：打敗程遠志　失敗：劉備倒下'}</p>`);
}
function select(u){
 G.sel=u;G.mode='move';G.reach=reach(u);G.back={x:u.x,y:u.y,dir:u.dir};
 G.marks=team(1).filter(f=>[...G.reach.values()].some(n=>n.stop&&dist(n,f)<=u.rng));
 cmd(`${info(u)}<p class="msg">${KIND[u.id]}。點綠格移動${G.marks.length?'，或點紅色敵人直接攻擊':''}。</p><div class="acts"><button class="btn" data-a="stay">留在原地</button><button class="btn light" data-a="cancel">換人</button></div>`);
}
async function walk(u,n){
 const path=[];for(let p=n;p;p=p.from)path.unshift(p);
 for(const p of path.slice(1)){
  if(p.x!==u.x)u.dir=p.x>u.x?1:-1;
  u.tw={x0:u.x,y0:u.y,t:performance.now(),ms:190/SP};u.x=p.x;u.y=p.y;sfx.step();await wait(190);
 }
 u.tw=null;
}
async function moveTo(n){const u=G.sel;G.mode='busy';G.marks=[];cmd(info(u));await walk(u,n);menu()}
function menu(){
 const u=G.sel;G.mode='act';G.reach=null;
 G.aim=false;const f=G.marks=team(1).filter(e=>dist(e,u)<=u.rng),hurt=team(0).some(a=>dist(a,u)<=1&&a.hp<a.max);
 cmd(`${info(u)}<p class="msg">${f.length?'點紅色敵人出手。':'附近沒有敵人。'}${shade(u)?'躲在樹林裡，受傷減 2。':''}${f.length&&G.ult>0?`桃園合擊還要等 ${G.ult} 回合。`:''}</p><div class="acts">
 ${f.length&&canUlt(u)?'<button class="btn red" data-a="ult">桃園合擊（讀短文，威力 24）</button>':''}
 ${f.length?`<button class="btn" data-a="hit">攻擊${nearest(u,f).name}</button>`:''}${u.id==='liubei'&&hurt?'<button class="btn" data-a="heal">仁德：治療</button>':''}
 <button class="btn ${f.length?'light':''}" data-a="stand">待命</button><button class="btn light" data-a="undo">退回</button></div>`);
}
const face=(a,b)=>{if(a.x!==b.x)a.dir=b.x>a.x?1:-1};
async function strike(f,ult){
 const u=G.sel;G.mode='busy';G.marks=[f];face(u,f);cmd(info(u));
 const r=await question(ult?'ult':u.id);G.marks=[];
 let dmg=ult?24:u.atk+(u.id==='zhangfei'&&r.quick&&!r.hint?4:0)-(r.hint?2:0);
 if(!r.ok)dmg=Math.floor(u.atk/3);
 dmg=Math.max(1,dmg-shade(f));if(ult)G.ult=3;
 await playCut({a:u,b:f,dmg,miss:!r.ok,word:r.ok?SHOUT[ult?'ult':u.id]:'',big:ult,with:ult?team(0).filter(a=>a!==u):[]});
 await damage(f,dmg);
 if(r.ok)await exp(u,f.hp>0?35:60);
 else if(f.hp>0&&dist(f,u)<=f.rng){const d=foeHit(f,u);face(f,u);await playCut({a:f,b:u,dmg:d,word:'反擊'});await damage(u,d)}
 finish(u);
}
async function damage(u,d){
 u.hp=Math.max(0,u.hp-d);pop(u,'-'+d,'#a5342a');
 if(u.hp>0)return wait(250);
 u.fade=performance.now();await wait(620);u.fade=0;
}
async function exp(u,n){
 u.exp+=n;if(u.exp<100)return;
 u.exp-=100;u.lv++;u.atk+=2;u.max+=4;u.hp=Math.min(u.max,u.hp+8);pop(u,'升級！','#3d6650');sfx.up();await wait(900);
}
async function healing(){
 const u=G.sel;G.mode='busy';G.marks=[];cmd(info(u));const r=await question('liubei');
 if(r.ok){
  sfx.heal();
  for(const a of team(0).filter(a=>dist(a,u)<=1)){const n=Math.min(a.max-a.hp,r.hint?6:9);a.hp+=n;if(n)pop(a,'+'+n,'#3d6650')}
  await wait(800);if(G.heals++<4)await exp(u,35);
 }
 finish(u);
}
function finish(u){u.done=true;if(!check())idle()}
function check(){
 const won=DEMO?!team(1).length:!G.u.some(u=>u.boss&&u.hp>0),lost=DEMO?!team(0).length:!G.u.some(u=>u.id==='liubei'&&u.hp>0);
 if(!won&&!lost)return false;
 const g=G;G.over=true;G.mode='busy';G.sel=null;cmd('');wait(700).then(()=>{if(G===g)go(won?win:lose)});return true;
}
async function enemyTurn(){
 const g=G;G.mode='busy';G.sel=null;G.marks=[];G.reach=null;cmd('<p class="msg">敵人行動中……</p>');
 for(const u of team(0))if(cell(u.x,u.y)==='v'&&u.hp<u.max){const n=Math.min(6,u.max-u.hp);u.hp+=n;pop(u,'+'+n,'#3d6650');sfx.heal();await wait(600)}
 await banner('敵方回合',true);
 for(const e of team(1)){
  const hs=team(0),near=nearest(e,hs);
  if(!e.awake&&dist(e,near)>e.see&&e.hp===e.max)continue;
  e.awake=true;
  const stops=[...reach(e).values()].filter(n=>n.stop);let best=null;
  for(const n of stops)for(const h of hs)if(dist(n,h)<=e.rng){const s=(h.hp<=foeHit(e,h)?50:0)-h.hp-n.c*.1+('tp'.includes(cell(n.x,n.y))?1:0);if(!best||s>best.s)best={s,n,h}}
  if(best){
   await walk(e,best.n);const d=foeHit(e,best.h);face(e,best.h);
   await playCut({a:e,b:best.h,dmg:d,word:e.boss?'劈':''});await damage(best.h,d);if(check())return;
  }else{
   const spots=hs.flatMap(h=>DIRS.map(([a,b])=>({x:h.x+a,y:h.y+b}))).filter(q=>cost(cell(q.x,q.y))<9&&!at(q.x,q.y)),d=spots.length?roads(...spots):roads(near),n=stops.sort((a,b)=>(d.get(K(a.x,a.y))??99)-(d.get(K(b.x,b.y))??99))[0];if(n)await walk(e,n);
  }
 }
 for(const u of G.u)u.done=false;
 G.turn++;G.ult--;await banner(`第 ${G.turn} 回合`);if(G===g)idle();
}
function tap(x,y){
 if(!G||G.over||G.mode==='busy'||Q)return;
 const u=at(x,y);
 if(G.mode==='act'){if(u&&G.marks.includes(u)){sfx.tap();strike(u,G.aim)}return}
 if(G.mode==='move'){
  const s=G.sel;
  if(u===s){sfx.tap();return menu()}
  if(u&&G.marks.includes(u)){
   const n=[...G.reach.values()].filter(n=>n.stop&&dist(n,u)<=s.rng).sort((a,b)=>dist(b,u)-dist(a,u)||a.c-b.c)[0];
   sfx.tap();G.mode='busy';G.marks=[u];cmd(info(s));return walk(s,n).then(()=>strike(u));
  }
  const n=G.reach.get(K(x,y));if(n&&n.stop){sfx.tap();return moveTo(n)}
 }
 if(u&&u.side===0&&!u.done){sfx.tap();return select(u)}
 if(G.mode==='move')return idle();
 if(u)cmd(`${info(u)}<p class="msg">${u.side?(u.boss?'黃巾大將，打敗他就贏了！':'點你的武將來對付他。'):'這位武將已經行動過了。'}</p><div class="acts"><button class="btn light" data-a="cancel">知道了</button></div>`);
}

/* ---------- 中文題 ---------- */
function question(k){return new Promise(res=>{
 const d=G.pool[k].shift();
 Q={k,d,res,done:false,t:Date.now(),hint:false,pick:k==='guanyu'?d.b.map(()=>null):[]};
 if(k==='guanyu'){Q.tiles=shuffle([...d.b.map(i=>d.w[i]),...d.x]);spoken=d.m}
 if(k==='zhangfei'||k==='ult'){Q.opts=shuffle(d.a.map((x,i)=>({x,i})));spoken=k==='ult'?d.t+d.q:d.q.replace(/……/g,'')}
 if(k==='liubei'){Q.tiles=shuffle(d.c.map((x,i)=>i));if(Q.tiles.every((x,i)=>x===i))Q.tiles.reverse()}
 const a=document.createElement('section');a.className='ask pad';a.id='ask';app.append(a);draw();
})}
function draw(){
 const {k,d}=Q;let body='',title='';
 const tools=`<div class="tools">${k==='liubei'?'':'<button class="small" data-a="speak">朗讀</button>'}${k==='ult'?'':`<button class="small ${Q.hint?'on':''}" data-a="hint">提示</button>`}<em>${Q.hint?'用了提示，效果少一點':k==='zhangfei'?'12 秒內答對，威力加 4':''}</em></div>`;
 const hint=!Q.hint?'':`<p class="hint">${k==='zhangfei'?d.h:k==='guanyu'?`${d.p}<br>${d.e}`:d.p}</p>`;
 const options=()=>`<div class="opts ${d.a.every(x=>x.length<3)?'short':''}">${Q.opts.map(o=>`<button class="opt" data-a="opt" data-v="${o.i}">${o.x}</button>`).join('')}</div>`;
 if(k==='guanyu'){
  title='成語斬：把成語填完整';let n=0;
  body=`<p class="q">${d.m}</p>${hint}<div class="slots">${[...d.w].map((c,i)=>{if(!d.b.includes(i))return`<span class="slot">${c}</span>`;const p=Q.pick[n];return`<button class="slot hole" data-a="unpick" data-v="${n++}" aria-label="空格">${p==null?'':Q.tiles[p]}</button>`}).join('')}</div>
  <div class="tiles">${Q.tiles.map((c,i)=>`<button class="tile" data-a="tile" data-v="${i}" ${Q.pick.includes(i)?'disabled':''}>${c}</button>`).join('')}</div>`;
 }
 if(k==='zhangfei'){title='快嘴吼：選出正確的答案';body=`<p class="q">${d.q}</p>${hint}${options()}`}
 if(k==='liubei'){
  title='仁德陣：排成通順的句子';
  body=`${hint}<div class="line">${Q.pick.map((c,i)=>`<button class="tile" data-a="unpick" data-v="${i}">${d.c[c]}</button>`).join('')}</div>
  <div class="chunks">${Q.tiles.filter(i=>!Q.pick.includes(i)).map(i=>`<button class="tile" data-a="tile" data-v="${i}">${d.c[i]}</button>`).join('')}</div>${Q.pick.length===d.c.length?'<button class="btn" data-a="done">排好了</button>':''}`;
 }
 if(k==='ult'){title='桃園合擊：讀短文，回答問題';body=`<p class="q">${d.t}</p><p class="q"><b>${d.q}</b></p>${options()}`}
 put($('#ask'),`<h2>${title}</h2>${tools}${body}`);
}
const lineOk=(d,p)=>[d.c.map((_,i)=>i),...(d.alt||[])].some(o=>o.every((x,i)=>x===p[i]));
function entry(k,d){
 if(k==='guanyu')return{w:d.w,p:`${d.p} · ${d.e}`,n:d.m};
 if(k==='zhangfei')return{w:d.w,p:d.h.split('。')[0],n:d.n};
 if(k==='liubei')return{w:d.c.join(''),p:'',n:d.p};
 return{w:d.a[0],p:'',n:d.n};
}
function answer(ok){
 if(!Q||Q.done)return;
 Q.done=true;clearTimeout(Q.timer);const {k,d}=Q,it=entry(k,d),pool=G.pool[k];
 Q.out={ok,hint:Q.hint,quick:Date.now()-Q.t<12000};G.total++;if(ok)G.right++;
 const old=G.words.find(w=>w.w===it.w);if(old){if(!ok)old.miss=true}else G.words.push({...it,miss:!ok});
 pool.splice(ok?pool.length:Math.min(2,pool.length),0,d);ok?sfx.ok():sfx.no();spoken=it.w;
 put($('#ask'),`<div class="res"><h2 class="${ok?'ok':'no'}">${ok?(k==='ult'?'三兄弟，一起上！':HEROES[k].say):'差一點！'}</h2><p><b>${it.w}</b>${it.p?`<br>${it.p}`:''}</p><p>${it.n}</p>${ok?'':'<p class="muted">這一題等一下會再出現，記住它！</p>'}<div class="bar"><button class="btn light" data-a="speak">朗讀</button><button class="btn" data-a="fire">${ok?'出招！':'繼續'}</button></div></div>`);
}

/* ---------- 封面、故事、結算 ---------- */
function go(v){if('speechSynthesis' in window)speechSynthesis.cancel();cancelAnimationFrame(raf);cv=null;cut=null;view=v;v()}
const big=n=>`../img/${n}.webp`;
function cover(){
 G=null;Q=null;
 put(app,`<section class="cover pad" style="background-image:url(${big('cover')})"><h1>筆戰三國</h1><p>${DEMO?'戰棋樣品：關羽出陣':'戰棋版　第一回　桃園三結義'}</p><div class="foot">${save.stars?`<p>最佳成績 ${'★'.repeat(save.stars)}${'☆'.repeat(3-save.stars)}</p>`:''}<button class="btn" data-a="start">開始</button><button class="btn light" data-a="battle">跳過故事，直接出戰</button><div class="row"><button class="small" data-a="simp">${save.simp?'看繁體字':'看簡體字'}</button><button class="small" data-a="sound">聲音：${save.sound?'開':'關'}</button></div></div></section>`);
}
function story(){
 const s=STORY[page];spoken=s.t;
 put(app,`<div class="pic" style="background-image:url(${big(s.img)})"></div><div class="scroll pad"><p class="story">${s.t.replace(/【(.+?)】/g,(m,w)=>`<button class="gl" data-a="gloss" data-v="${Object.keys(GLOSS).indexOf(w)}">${w}</button>`)}</p><p class="muted">紅線的詞可以點來看意思。${page+1}／${STORY.length}</p></div><div class="bar pad"><button class="btn light" data-a="speak">朗讀</button><button class="btn" data-a="next">${page<STORY.length-1?'下一頁':'出戰'}</button></div>`);
}
function battle(){
 Q=null;pops=[];
 G={turn:1,ult:0,heals:0,aim:false,mode:'busy',right:0,total:0,words:[],marks:[],sel:null,u:UNITS.map((u,i)=>({...u,i,max:u.hp,lv:1,exp:0,dir:u.side?-1:1})),
  pool:{guanyu:shuffle(IDIOMS),zhangfei:shuffle(WORDS),liubei:shuffle(LINES),ult:shuffle(READS)}};
 put(app,'<div class="map"><canvas id="cv" role="img" aria-label="戰場地圖"></canvas></div><div class="cmd pad" id="cmd"></div>');
 cv=$('#cv');cx=cv.getContext('2d');layout();raf=requestAnimationFrame(render);
 cv.addEventListener('click',e=>{const r=cv.getBoundingClientRect();tap(Math.floor((e.clientX-r.left)/CW),Math.floor(Math.max(0,(e.clientY-r.top-TOP)/CH)))});
 const g=G;banner('第 1 回合').then(()=>{if(G===g)idle()});
}
function win(){
 sfx.win();const rate=G.total?G.right/G.total:1,stars=rate>=.9&&team(0).length===(DEMO?1:3)?3:rate>=.7?2:1;
 save.stars=Math.max(save.stars,stars);store();
 put(app,`<div class="scroll pad"><p class="big">第一回　大勝！</p><p class="big" aria-label="${stars} 顆星">${'★'.repeat(stars)}${'☆'.repeat(3-stars)}</p><p>${DEMO?'黃巾兵全被打退了！':'程遠志一倒下，黃巾軍四散奔逃。'}用了 ${G.turn} 回合，答對 ${G.right} 題，共 ${G.total} 題。</p>
 <h2>武將成長</h2><div class="cards">${G.u.filter(u=>!u.side).map(u=>`<button class="card" data-a="card" data-v="${u.id}"><img src="${big(u.id)}" alt="">${u.name}<br><small>等級 ${u.lv}</small></button>`).join('')}</div>
 <p class="muted">桃園結義是小說《三國演義》的故事；史書《三國志》只說三人的感情像兄弟一樣。</p>
 <h2>這一仗用到的中文</h2><ul class="wordlist">${G.words.slice().sort((a,b)=>b.miss-a.miss).map(w=>`<li class="${w.miss?'miss':''}"><b>${w.w}</b><small>${w.miss?'答錯過，再看一次。':''}${w.p?w.p+'　':''}${w.n}</small></li>`).join('')}</ul></div>
 <div class="bar pad"><button class="btn light" data-a="home">封面</button><button class="btn" data-a="battle">再戰一次</button></div>`);
}
function lose(){
 put(app,`<section class="cover pad" style="background-image:url(${big('field')})"><h1>再來！</h1><p>${DEMO?'關羽':'劉備'}倒下了。勝敗是兵家常事，重新整隊吧。</p>${DEMO?'':'<p class="muted">小訣竅：讓關羽、張飛擋在前面；站在樹林裡受傷比較少；農舍可以恢復體力。</p>'}<div class="foot"><button class="btn" data-a="battle">再戰一次</button><button class="btn light" data-a="home">回封面</button></div></section>`);
}
function popup(h){put(sheet,`<div class="sheet pad" role="dialog" aria-modal="true">${h}<div class="bar"><button class="btn" data-a="close">知道了</button></div></div>`);sheet.hidden=false;sheet.querySelector('[data-a=close]').focus()}
const act={
 start(){page=0;go(story)},battle(){go(battle)},home(){go(cover)},next(){page++;page<STORY.length?go(story):go(battle)},
 simp(){save.simp=!save.simp;document.documentElement.lang=save.simp?'zh-Hans':'zh-Hant';store();view()},
 sound(){save.sound=!save.sound;store();view()},speak(){speak(spoken)},close(){sheet.hidden=true},
 gloss(i){const v=Object.keys(GLOSS)[i],g=GLOSS[v];popup(`<h2>${v}</h2><p>${g[0]}</p><p>${g[1]}</p><p class="muted">${g[2]}</p>`)},
 card(v){popup(`<img src="${big(v)}" alt=""><h2>${HEROES[v].name}</h2><p>${HEROES[v].card}</p>`)},
 help(){popup(DEMO?'<h2>怎麼打</h2><p>點關羽 → 點綠格移動 → 點紅色敵人出手。把成語填完整，大刀就會砍中；答錯只會擦到，敵人打得到你就會反擊。</p>':'<h2>怎麼打</h2><p>點武將 → 點綠格移動 → 點紅色敵人出手。答對中文題，招式才會打中要害；答錯只會擦到，敵人打得到你就會反擊。</p><p><b>關羽</b>　填成語，攻擊力最高。<br><b>張飛</b>　選字詞，長矛能打兩格遠。<br><b>劉備</b>　排句子，還能治療身邊的人。</p><p><b>桃園合擊</b>　另外兩人都在出招者兩格內，而且打得到敵人，就能使用。用過要等兩個回合。</p><p>樹林走得慢，但受傷減 2。站在農舍，回合結束會恢復體力。</p>')},
 end(){if(G.mode==='idle')enemyTurn()},stay(){if(G.mode==='move')menu()},cancel(){idle()},
 undo(){const u=G.sel,b=G.back;u.x=b.x;u.y=b.y;u.dir=b.dir;select(u)},stand(){finish(G.sel)},
 hit(){strike(nearest(G.sel,G.marks))},ult(){if(G.marks.length===1)return strike(G.marks[0],true);G.aim=true;cmd(`${info(G.sel)}<p class="msg">桃園合擊要打誰？點一個紅色敵人。</p><div class="acts"><button class="btn light" data-a="unaim">先不要</button></div>`)},unaim(){menu()},heal(){healing()},
 hint(){Q.hint=true;draw()},opt(v){answer(+v===0)},
 tile(v){
  const d=Q.d;if(Q.done||Q.pick.includes(+v))return;
  if(Q.k!=='guanyu'){Q.pick.push(+v);return draw()}
  const e=Q.pick.indexOf(null);if(e<0)return;
  Q.pick[e]=+v;draw();
  if(!Q.pick.includes(null)){const q=Q;clearTimeout(q.timer);q.timer=setTimeout(()=>{if(Q===q&&!q.pick.includes(null))answer(q.pick.every((p,i)=>q.tiles[p]===d.w[d.b[i]]))},450)}
 },
 unpick(v){if(Q.done)return;if(Q.k==='guanyu'){if(Q.pick[v]==null)return;clearTimeout(Q.timer);Q.pick[v]=null}else Q.pick.splice(+v,1);draw()},
 done(){answer(lineOk(Q.d,Q.pick))},
 fire(){const q=Q;if(!q||!q.done)return;Q=null;$('#ask').remove();q.res(q.out)}
};
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b){if(e.target===sheet)act.close();return}if(b.disabled)return;sfx.tap();act[b.dataset.a](b.dataset.v)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')act.close()});
document.documentElement.lang=save.simp?'zh-Hans':'zh-Hant';
go(cover);
