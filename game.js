'use strict';
const $=s=>document.querySelector(s),app=$('#app'),sheet=$('#sheet');
const KEY='bizhan-sanguo-1';
let save={simp:false,sound:true,stars:0,miss:[]};
try{Object.assign(save,JSON.parse(localStorage.getItem(KEY)||'{}'))}catch(e){}
const store=()=>{try{localStorage.setItem(KEY,JSON.stringify(save))}catch(e){}};
// 所有畫面文字都經過 T()，切換簡體時逐字對照
const T=s=>save.simp?String(s).replace(/[\u3400-\u9fff]/g,c=>SIMP[c]||c):String(s);
const put=(el,html)=>{el.innerHTML=T(html)};
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
const img=n=>`img/${n}.webp`;
const gloss=t=>t.replace(/【(.+?)】/g,(m,w)=>`<button class="gl" data-a="gloss" data-v="${Object.keys(GLOSS).indexOf(w)}">${w}</button>`);
const plain=t=>t.replace(/[【】]/g,'');

/* 聲音 */
let ac;
function tone(f,d,type='triangle',v=.16,at=0){if(!save.sound)return;try{ac=ac||new(window.AudioContext||window.webkitAudioContext)();if(ac.state==='suspended')ac.resume();const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime+at;o.type=type;o.frequency.setValueAtTime(f,t);g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+d)}catch(e){}}
const sfx={tap:()=>tone(440,.09),ok:()=>[523,659,784].forEach((f,i)=>tone(f,.35,'triangle',.15,i*.08)),no:()=>{tone(165,.35);tone(131,.45,'triangle',.16,.12)},drum:()=>{tone(75,.35,'sine',.6)},win:()=>[523,587,659,784,880,1047].forEach((f,i)=>tone(f,.5,'triangle',.15,i*.13))};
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

/* 畫面 */
let view,page=0,G,Q,timers=[],spoken='';
const later=(f,ms)=>timers.push(setTimeout(f,ms));
function go(v){timers.forEach(clearTimeout);timers=[];if('speechSynthesis' in window)speechSynthesis.cancel();view=v;v()}
function toggles(){return `<div class="row"><button class="small" data-a="simp">${save.simp?'看繁體字':'看簡體字'}</button><button class="small" data-a="sound">聲音：${save.sound?'開':'關'}</button></div>`}

function cover(){
 put(app,`<section class="cover pad" style="background-image:url(${img('cover')})"><h1>筆戰三國</h1><p>第一回　桃園三結義</p>
 <div class="foot">${save.stars?`<p>最佳成績 ${'★'.repeat(save.stars)}${'☆'.repeat(3-save.stars)}</p>`:''}<button class="btn" data-a="start">開始闖關</button>${save.stars?'<button class="btn light" data-a="battle">跳過故事，直接對戰</button>':''}${toggles()}<p class="muted">改編自小說《三國演義》，部分例句為練習而寫。</p></div></section>`);
}
function story(){
 const s=STORY[page];spoken=s.t;
 put(app,`<div class="pic" style="background-image:url(${img(s.img)})"></div><div class="scroll pad"><p class="story">${gloss(s.t)}</p><p class="muted">紅線的詞可以點來看意思。${page+1}／${STORY.length}</p></div>
 <div class="bar pad"><button class="btn light" data-a="speak">朗讀</button><button class="btn" data-a="next">${page<STORY.length-1?'下一頁':'出戰'}</button></div>`);
}

function newGame(){
 G={foe:0,hp:ENEMIES[0].hp,ink:5,gauge:0,last:null,who:'liubei',right:0,total:0,rest:0,words:[],
  pool:{guanyu:shuffle(IDIOMS),zhangfei:shuffle(WORDS),liubei:shuffle(LINES),ult:shuffle(READS)}};
 go(battle);
}
function battle(){
 put(app,`<div class="stage" style="background-image:url(${img('field')})"><div class="hud"><div><b>三兄弟</b><div class="meter"><i id="ink"></i></div></div><div><b id="fn"></b><div class="meter foe"><i id="fh"></i></div></div></div>
 <img class="fig me" id="me" alt=""><img class="fig foe" id="foe" alt=""><div class="slash" id="fx"></div></div><div class="panel pad" id="panel"></div>`);
 enter();
}
function hud(){const f=ENEMIES[G.foe];$('#ink').style.width=G.ink*20+'%';$('#fh').style.width=100*Math.max(0,G.hp)/f.hp+'%';$('#fn').textContent=T(f.name);
 const m=$('#me');const s=img(G.who);if(m.getAttribute('src')!==s)m.src=s;m.alt=T(HEROES[G.who].name)}
function enter(){const f=ENEMIES[G.foe],e=$('#foe');e.className='fig foe';e.src=img(f.id);e.alt=T(f.name);hud();sfx.drum();choose(f.intro)}
function panel(h){app.classList.toggle('reading',!!Q&&Q.k==='ult'&&!Q.done);const p=$('#panel');put(p,h);p.scrollTop=0}
function choose(msg){
 Q=null;$('#fx').innerHTML='';const need=4-G.gauge;
 panel(`<h2>${msg||'換誰出招？'}</h2><div class="heroes">${need<=0?'<button class="hero ult" data-a="hero" data-v="ult"><b>桃園合擊</b><span>讀短文，威力最大！</span></button>':''}
 ${Object.entries(HEROES).map(([k,h])=>`<button class="hero" data-a="hero" data-v="${k}" ${G.last===k?'disabled':''}><b>${h.name}</b><span>${h.skill}：${G.last===k?'剛出過招，休息一下':h.kind}</span></button>`).join('')}</div>
 ${need>0?`<p class="muted">再答對 ${need} 題，就能使出桃園合擊。</p>`:''}`);
}
function ask(k){
 const d=G.pool[k].shift();
 Q={k,d,t:Date.now(),hint:false,pick:[],done:false};
 if(k!=='ult'){G.who=k;G.last=k}
 if(k==='guanyu'){const right=d.b.map(i=>d.w[i]);Q.tiles=shuffle([...right,...d.x]);spoken=d.m}
 if(k==='zhangfei'){Q.opts=shuffle(d.a.map((x,i)=>({x,i})));spoken=d.q.replace(/……/g,'')}
 if(k==='liubei'){Q.tiles=shuffle(d.c.map((x,i)=>i));if(Q.tiles.every((x,i)=>x===i))Q.tiles.reverse()}
 if(k==='ult'){Q.opts=shuffle(d.a.map((x,i)=>({x,i})));spoken=d.t+d.q}
 hud();draw();
}
function draw(){
 const {k,d}=Q;let body='',title='';
 const tools=`<div class="tools">${k==='liubei'?'':'<button class="small" data-a="speak">朗讀</button>'}${k==='ult'?'':`<button class="small ${Q.hint?'on':''}" data-a="hint">提示</button>`}${k==='guanyu'?`<em>${Q.hint?'用了提示，威力 1':'威力 2'}</em>`:k==='zhangfei'?`<em>${Q.hint?'用了提示，沒有快答加成':'12 秒內答對，威力 2'}</em>`:k==='liubei'?'<em>威力 1，恢復體力</em>':''}</div>`;
 const hint=!Q.hint?'':`<p class="hint">${k==='zhangfei'?d.h:k==='guanyu'?`${d.p}<br>${d.e}`:d.p}</p>`;
 const options=()=>`<div class="opts ${d.a.every(x=>x.length<3)?'short':''}">${Q.opts.map(o=>`<button class="opt" data-a="opt" data-v="${o.i}">${o.x}</button>`).join('')}</div>`;
 if(k==='guanyu'){title='把成語填完整';let n=0;
  body=`<p class="q">${d.m}</p>${hint}<div class="slots">${[...d.w].map((c,i)=>{if(!d.b.includes(i))return`<span class="slot">${c}</span>`;const p=Q.pick[n++];return`<button class="slot hole" data-a="undo" aria-label="空格">${p==null?'':Q.tiles[p]}</button>`}).join('')}</div>
  <div class="tiles">${Q.tiles.map((c,i)=>`<button class="tile" data-a="tile" data-v="${i}" ${Q.pick.includes(i)?'disabled':''}>${c}</button>`).join('')}</div>`}
 if(k==='zhangfei'){title='選出正確的答案';body=`<p class="q">${d.q}</p>${hint}${options()}`}
 if(k==='liubei'){title='按順序點，排成通順的句子';
  body=`${hint}<div class="line">${Q.pick.map((c,i)=>`<button class="tile" data-a="undo" data-v="${i}">${d.c[c]}</button>`).join('')}</div>
  <div class="chunks">${Q.tiles.filter(i=>!Q.pick.includes(i)).map(i=>`<button class="tile" data-a="tile" data-v="${i}">${d.c[i]}</button>`).join('')}</div>${Q.pick.length===d.c.length?'<button class="btn" data-a="check">排好了</button>':''}`}
 if(k==='ult'){title='桃園合擊：讀短文，回答問題';body=`<p class="q">${d.t}</p><p class="q"><b>${d.q}</b></p>${options()}`}
 panel(`<h2>${title}</h2>${tools}${body}`);
}
const lineOk=(d,p)=>[d.c.map((_,i)=>i),...(d.alt||[])].some(o=>o.every((x,i)=>x===p[i]));
function answer(ok){
 if(Q.done)return;Q.done=true;
 const {k,d}=Q,quick=Date.now()-Q.t<12000,item=entry(k,d);
 G.total++;const old=G.words.find(w=>w.w===item.w);
 if(old){if(!ok)old.miss=true}else G.words.push({...item,miss:!ok});
 let dmg=0,extra='';
 if(ok){
  G.right++;
  dmg=k==='ult'?4:k==='guanyu'?2:1;
  if(k==='zhangfei'&&quick&&!Q.hint){dmg=2;extra='反應真快！'}
  if(Q.hint)dmg=Math.max(1,dmg-1);
  if(k==='liubei'&&G.ink<5){G.ink++;extra='大家恢復了一點體力。'}
  G.gauge=k==='ult'?0:Math.min(4,G.gauge+1);
  G.hp-=dmg;sfx.ok();attack(k==='ult'?'合':HEROES[k].hit);
 }else{
  G.ink--;sfx.no();
  if(k==='ult')G.gauge=2;
  counter();
 }
 G.pool[k].splice(ok?G.pool[k].length:Math.min(2,G.pool[k].length),0,d);
 hud();
 const say=k==='ult'?'三兄弟，一起上！':HEROES[k].say;
 panel(`<div class="res"><h2 class="${ok?'ok':'no'}">${ok?`${say}　威力 ${dmg}`:'被擋下來了！'}</h2>${extra?`<p>${extra}</p>`:''}
 <p><b>${item.w}</b>${item.p?`<br>${item.p}`:''}</p><p>${item.n}</p>${ok?'':'<p class="muted">這一題等一下會再出現，記住它！</p>'}
 <div class="bar"><button class="btn light" data-a="speak">朗讀</button><button class="btn" data-a="cont">繼續</button></div></div>`);
 spoken=item.w;
}
function entry(k,d){
 if(k==='guanyu')return{w:d.w,p:`${d.p} · ${d.e}`,n:d.m};
 if(k==='zhangfei')return{w:d.w,p:d.h.split('。')[0],n:d.n};
 if(k==='liubei')return{w:d.c.join(''),p:'',n:d.p};
 return{w:d.a[0],p:'',n:d.n};
}
function fx(word,bad){
 const dots=Array.from({length:14},()=>`<circle cx="${120+Math.random()*260}" cy="${40+Math.random()*180}" r="${2+Math.random()*9}"/>`).join('');
 put($('#fx'),bad?`<strong>${word}</strong>`:`<svg viewBox="0 0 400 260" preserveAspectRatio="none"><path d="M90 210Q210 150 370 40" stroke-width="26" opacity=".85"/><path d="M130 226Q250 170 384 80" stroke-width="7" opacity=".6"/>${dots}</svg><strong>${word}</strong>`);
 $('#fx').classList.toggle('bad',!!bad);later(()=>{$('#fx').innerHTML=''},1100);
}
function bump(el,c,ms){el.classList.add(c);later(()=>el.classList.remove(c),ms)}
function attack(w){bump($('#me'),'lunge',420);later(()=>{sfx.drum();bump($('#foe'),'hurt',460);fx(w);if(G.hp<=0)$('#foe').classList.add('down')},200)}
function counter(){bump($('#foe'),'lunge',420);later(()=>{sfx.drum();bump($('#me'),'hurt',460);fx('擋',true)},200)}
function cont(){
 if(G.hp<=0){if(G.foe===ENEMIES.length-1)return go(win);G.foe++;G.hp=ENEMIES[G.foe].hp;G.last=null;return enter()}
 if(G.ink<=0){G.ink=4;G.rest++;hud();return choose('三兄弟喝口水，重新站了起來！換誰出招？')}
 choose();
}
function win(){
 sfx.win();const rate=G.right/G.total,stars=rate>=.9&&!G.rest?3:rate>=.7?2:1;
 save.stars=Math.max(save.stars,stars);save.miss=G.words.filter(w=>w.miss).map(w=>w.w);store();
 const list=G.words.slice().sort((a,b)=>b.miss-a.miss);
 put(app,`<div class="scroll pad"><p class="big">第一回　大勝！</p><p class="big" aria-label="${stars} 顆星">${'★'.repeat(stars)}${'☆'.repeat(3-stars)}</p>
 <p>程遠志一倒下，黃巾軍四散奔逃。三兄弟打贏了第一仗！答對 ${G.right} 題，共 ${G.total} 題。</p>
 <h2>收服三張武將卡</h2><div class="cards">${Object.entries(HEROES).map(([k,h])=>`<button class="card" data-a="card" data-v="${k}"><img src="${img(k)}" alt="">${h.name}</button>`).join('')}</div>
 <p class="muted">點卡片認識他。桃園結義是小說《三國演義》的故事；史書《三國志》只說三人的感情像兄弟一樣。</p>
 <h2>這一仗用到的中文</h2><ul class="wordlist">${list.map(w=>`<li class="${w.miss?'miss':''}"><b>${w.w}</b><small>${w.miss?'答錯過，再看一次。':''}${w.p?w.p+'　':''}${w.n}</small></li>`).join('')}</ul></div>
 <div class="bar pad"><button class="btn light" data-a="home">封面</button><button class="btn" data-a="battle">再戰一次</button></div>`);
}
function open(h){put(sheet,`<div class="sheet pad" role="dialog" aria-modal="true">${h}<div class="bar"><button class="btn light" data-a="speakw">朗讀</button><button class="btn" data-a="close">知道了</button></div></div>`);sheet.hidden=false;sheet.querySelector('[data-a=close]').focus()}
let word='';
const act={
 start(){page=0;go(story)},battle:newGame,home(){go(cover)},
 next(){page++;page<STORY.length?go(story):newGame()},
 simp(){save.simp=!save.simp;document.documentElement.lang=save.simp?'zh-Hans':'zh-Hant';store();view()},
 sound(){save.sound=!save.sound;store();view()},
 speak(){speak(spoken)},speakw(){speak(word)},
 gloss(i){const v=Object.keys(GLOSS)[i],g=GLOSS[v];word=v;open(`<h2>${v}</h2><p>${g[0]}</p><p>${g[1]}</p><p class="muted">${g[2]}</p>`)},
 card(v){const h=HEROES[v];word=h.name+'，'+h.card;open(`<img src="${img(v)}" alt=""><h2>${h.name}</h2><p>${h.card}</p>`)},
 close(){sheet.hidden=true},
 hero(v){ask(v)},hint(){Q.hint=true;draw()},
 opt(v){answer(+v===0)},
 tile(v){const d=Q.d;if(Q.done||Q.pick.includes(+v))return;if(Q.k==='guanyu'){if(Q.pick.length>=d.b.length)return;Q.pick.push(+v);draw();if(Q.pick.length===d.b.length){const q=Q;clearTimeout(q.timer);q.timer=setTimeout(()=>{if(Q===q&&view===battle&&q.pick.length===d.b.length)answer(q.pick.every((p,i)=>q.tiles[p]===d.w[d.b[i]]))},450)}}else{Q.pick.push(+v);draw()}},
 undo(v){clearTimeout(Q.timer);if(Q.done)return;if(Q.k==='guanyu')Q.pick.pop();else Q.pick.splice(+v,1);draw()},
 check(){answer(lineOk(Q.d,Q.pick))},cont
};
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b){if(e.target===sheet)act.close();return}if(b.disabled)return;sfx.tap();act[b.dataset.a](b.dataset.v)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')act.close()});
document.documentElement.lang=save.simp?'zh-Hans':'zh-Hant';
go(cover);
