// 筆戰三國 v3 共用特效。three.js 0.180.0，ES module。單位公尺、秒；Y 向上。
//
//   import art from './art/real.js';  import {create, feel} from './fx.js';
//   const fx = create(scene, camera, art);              // 直接給美術模組（自動讀 art.name、art.palette、art.unlit）；也可給 'real'|'cel'|'paint' 或 {style, 顏色…}
//   fx.onPunch = (x, y, s) => pp.punch(x, y, s);        // 有後製就接上：命中處畫面被擠一下
//   fx.prewarm(renderer);  await fx.preload('勢如破竹'); // 載入時先編譯 shader、先畫好字，第一次命中才不會卡
//   每格：角色骨架更新完 → fx.update(世界時間 dt, 真實時間 rd) → render。停格時 dt 給 0 就好
//
// 全部粒子的軌跡在 GPU 用公式算，CPU 只在產生那一刻寫一次；沒東西時 0 個 draw call，三十個命中同時 4 個，字、刀光、箭、殘影、爆炸全開實測最多 13 個。沒有血，只有墨。
import * as THREE from 'three';
import {TAU, cl, sm, mx, rng, NS, F, S, T, TS, noiseTables, tap, atlasData, noiseData, crackData, glyphData} from './fx-bake.js';

export const STYLES = ['real', 'cel', 'paint'];
export const MATERIALS = ['flesh', 'armor', 'wood', 'stone', 'shield', 'blunt'];   // blunt：踢擊、人撞人，沒有刀痕和火花

// ───────────────────────── 打擊時間建議表 ─────────────────────────
// stop 停格毫秒；slow 慢動作倍率、slowMs 長度；push 鏡頭往目標推幾公尺；fov 視角猛推幾度；shake 震幅公尺、hz 頻率、shakeMs 長度；kick 鏡頭沿受力方向頂一下（公尺）；
// vib 手機震動（iPhone 網頁不支援，自動略過）；flash 受擊者閃白毫秒；jitter 受擊者往受力方向抖幾公尺再彈回；knock 擊退公尺／秒；lift 擊飛公尺／秒；cancel 停格後幾毫秒可接下一招
const FEEL = [null,
  {name: '輕擊', stop: 45, slow: 1, slowMs: 0, push: .05, fov: .5, shake: .012, hz: 34, shakeMs: 90, kick: .03, vib: [12], flash: 60, jitter: .08, knock: 1.4, lift: 0, cancel: 70},
  {name: '中擊', stop: 65, slow: 1, slowMs: 0, push: .1, fov: 1, shake: .05, hz: 32, shakeMs: 120, kick: .06, vib: [18], flash: 60, jitter: .08, knock: 2.6, lift: 0, cancel: 90},
  {name: '重擊', stop: 100, slow: .45, slowMs: 130, push: .2, fov: 2, shake: .12, hz: 28, shakeMs: 180, kick: .12, vib: [25], flash: 80, jitter: .1, knock: 5, lift: 2.2, cancel: 130},
  {name: '必殺', stop: 135, slow: .28, slowMs: 330, push: .42, fov: 3, shake: .25, hz: 24, shakeMs: 300, kick: .2, vib: [50], flash: 100, jitter: .12, knock: 8.5, lift: 4.5, cancel: 200},
  {name: '成語爆發', stop: 160, slow: .2, slowMs: 560, push: .75, fov: 6, shake: .28, hz: 21, shakeMs: 420, kick: .3, vib: [55, 40, 55, 40, 120], flash: 130, jitter: .14, knock: 12, lift: 6.5, cancel: 320}];
const FEEL_X = {
  parry: {name: '完美格擋', stop: 140, slow: .3, slowMs: 350, push: .34, fov: 3, shake: .07, hz: 38, shakeMs: 190, kick: .1, vib: [18, 24, 45], flash: 90, jitter: .06, knock: 3.5, lift: 0, cancel: 0},
  dodge: {name: '完美閃避', stop: 0, slow: .25, slowMs: 500, push: .15, fov: -3, shake: 0, hz: 30, shakeMs: 1, kick: 0, vib: [10], flash: 0, jitter: 0, knock: 0, lift: 0, cancel: 0},
  arrow: {name: '箭命中', stop: 0, slow: 1, slowMs: 0, push: 0, fov: 0, shake: 0, hz: 34, shakeMs: 1, kick: .012, vib: [6], flash: 60, jitter: .05, knock: .9, lift: 0, cancel: 0}};
/** feel(1~5 | 'parry' | 'dodge' | 'arrow', {stop 招式表自己的停格毫秒, material, style, count 同時打到幾人, kill, boss 打在敵將霸體上}) → 一份新的數值。
 *  停格每多一人 +10、擊殺 +30；一般上限 120，必殺、成語、完美格擋 160；霸體固定 30（照 a-slash.md 3.1） */
export function feel(level = 1, o = {}) {
  const f = {...(FEEL_X[level] || FEEL[Math.max(1, Math.min(5, Math.round(level) || 1))])}; f.vib = [...f.vib]; let k = 1;
  if (/armor|shield|stone/.test(o.material || '')) { k *= 1.1; f.hz *= 1.25; f.knock *= .8; }   // 硬的：卡久一點、震密一點、退少一點
  if (o.material === 'wood') { k *= 1.05; f.hz *= .85; }
  if (o.style === 'cel') { k *= 1.1; f.shakeMs *= .75; f.fov *= 1.2; }                              // 動漫：定格長、收得快
  if (o.style === 'real') { f.shakeMs *= 1.2; }                                            // 寫實：停得短、餘震長
  if (o.stop != null) f.stop = o.stop; else f.stop *= k; const top = level >= 4 || level === 'parry' ? 160 : 120; if (o.boss && f.stop && level !== 'parry') f.stop = 30; else if (f.stop) f.stop = Math.min(top, f.stop + Math.max(0, (o.count || 1) - 1) * 10 + (o.kill ? 30 : 0));
  f.stop = Math.round(f.stop); f.shakeMs = Math.round(f.shakeMs); return f;
}

// ───────────────────────── 三種美術的預設顏色（照 v3/art 概念圖） ─────────────────────────
// [顏色, 亮度倍率]。寫實亮部大於 1，後製的 bloom 會讓它發光。
const DEF = {
  real: {spark: ['#ffc070', 2.3], sparkLow: ['#ff5a10', 1.3], cut: ['#ffe9c8', 2.2], cutLow: ['#ff9440', .9], slash: [['#fff0d6', 2.4], ['#ffb066', .8], ['#0d0a0a', 1]], slashHeavy: [['#ffeac8', 3], ['#ff8a30', 1.2], ['#0d0808', 1]],
    ink: ['#0c0909', '#2a1f1c'], dust: ['#c09a72', '#4f3c2e'], smoke: ['#5f554c', '#100d0b'], fire: [['#ff7f2c', 1.45], ['#c22606', .75]], line: '#140e0a',
    heal: [['#d8ffc8', 1.8], ['#4fbf5a', 1]], gold: [['#ffe6a0', 2.8], ['#e8ac38', 1.3]], wind: ['#e9dfd0', '#a08d78'], crack: '#0b0706', crackGlow: ['#ff7a24', 1.6],
    metal: '#7d818c', wood: '#7a5436', stone: '#6d6156', cloth: '#8f302b', ghost: ['#0e0b0c', '#6b4a3a'], text: ['#f8ecd2', '#0c0807'], danger: ['#ff2a14', 1.5], sun: [-.5, .35, -.6], sunCol: ['#ffbd78', 2], amb: ['#6b6f86', .8], fps: 0},
  cel: {spark: '#ffffff', sparkLow: '#62e4ff', cut: '#ffffff', cutLow: '#62e4ff', slash: ['#ffffff', '#97e9ff', '#2f7de0'], slashHeavy: ['#ffffff', '#ffd23a', '#ff6a1f'],
    ink: ['#241c44', '#4a3f7c'], dust: ['#d9c8ae', '#a8958f'], smoke: ['#5b4672', '#2b2140'], fire: ['#ffb321', '#f04a16'], line: '#1c1234',
    heal: ['#efffc8', '#3fdc82'], gold: ['#fff6b0', '#ffbf32'], wind: ['#ffffff', '#a9d8f5'], crack: '#171130', crackGlow: '#ffbf32',
    metal: '#aeb8d0', wood: '#7a4636', stone: '#7b7396', cloth: '#c63339', ghost: ['#62e4ff', '#2b3fa8'], text: ['#ffffff', '#1c1234'], danger: '#ff3040', sun: [-.5, .75, .4], sunCol: '#ffffff', amb: '#6a63a0', fps: 15},
  paint: {spark: '#fff2bd', sparkLow: '#f0a23c', cut: '#fff6dc', cutLow: '#f3bd62', slash: ['#fffbea', '#90c4d2', '#3b7f96'], slashHeavy: ['#fff4cf', '#ffaa48', '#aa392b'],
    ink: ['#2a2338', '#594460'], dust: ['#ead6ac', '#c4a474'], smoke: ['#a89a94', '#4d485c'], fire: ['#ffd860', '#e9601f'], line: '#251d30',
    heal: ['#f4f5a8', '#5aa65c'], gold: ['#fff0a4', '#e39a30'], wind: ['#f6efda', '#90c4d2'], crack: '#2a2028', crackGlow: '#ffaa48',
    metal: '#8f98a8', wood: '#e2ad62', stone: '#8b8a94', cloth: '#aa392b', ghost: ['#90c4d2', '#2f4f74'], text: ['#fff4d6', '#2a2030'], danger: '#e8402c', sun: [.5, .75, -.4], sunCol: '#fff2d2', amb: '#7d86a6', fps: 0}
};
// 只用系統字型：蘋果／Windows 的楷體，沒有就用明體。整包字型檔若之後放進專案，把名字從 create 的 {font} 傳進來即可
const FONT = '"BiauKaiTC","BiauKai","DFKai-SB","Kaiti TC","STKaiti","KaiTi","TW-Kai","Songti TC","Noto Serif CJK TC",serif';

// ───────────────────────── 小工具 ─────────────────────────
const R = Math.random, rr = (a, b) => a + (b - a) * Math.random();
const tc = new THREE.Color(), rgb = c => { let m = 1; if (Array.isArray(c)) { if (typeof c[0] === 'number') return c; [c, m] = c; } tc.set(c); return [tc.r * m, tc.g * m, tc.b * m]; };
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = v3(0, 1, 0), A = v3(), B = v3(), C = v3(), D = v3(), M4 = new THREE.Matrix4();
const at = (s, o) => typeof s === 'function' ? ((s = s(o)) && s !== o ? o.copy(s) : o) : s.isObject3D ? s.getWorldPosition(o) : o.copy(s);

// ───────────────────────── 用算的圖（算式在 fx-bake.js） ─────────────────────────
const dataTex = (d, w, h, rep) => { const t = new THREE.DataTexture(d, w, h); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; };
// 開機檔 boot.js 有在背景先算就等它的結果（先放空白圖，算好再補上；engine.go 會等到齊才開始），沒有就當場算
const bake = (t, fn, ...a) => { const B = globalThis.__bzBoot, put = d => { t.image.data = d; t.needsUpdate = true; t.pending = false; }, now = () => put(({atlas: atlasData, noise: noiseData, crack: crackData})[fn](...a)); if (B?.bake) { t.pending = true; B.bake(fn, a, put, now); } else now(); return t; };
const makeAtlas = style => { const W = TS * 4, t = dataTex(new Uint8Array(W * W * 4), W, W); t.anisotropy = 4; return bake(t, 'atlas', style); }, makeNoise = () => bake(dataTex(new Uint8Array(NS * NS * 4), NS, NS, true), 'noise'), makeCrack = style => { const t = dataTex(new Uint8Array(1024 * 512 * 4), 1024, 512); t.anisotropy = 4; return bake(t, 'crack', style); };

// ───────────────────────── shader ─────────────────────────
// 軌跡：拋物線＋空氣阻力＋落地彈兩次後停住
const SIM = `
void sim(float t,vec4 a0,vec4 a1,vec4 a2,float rad,out vec3 P,out vec3 W,out float tr){
  float g=a2.x,kd=a2.y,gy=a2.z+rad,bo=a2.w; tr=t; vec3 v=a1.xyz; float ex=kd>.01?exp(-kd*t):1., ix=kd>.01?(1.-ex)/kd:t; P=a0.xyz; W=vec3(v.x*ex,v.y,v.z*ex);
  if(bo>0.){ float G=max(-g,.01),y0=max(a0.y-gy,0.),t1=(v.y+sqrt(max(v.y*v.y+2.*G*y0,0.)))/G;
    if(t<t1){P.y=a0.y+v.y*t-.5*G*t*t;W.y=v.y-G*t;P.xz+=v.xz*ix;}
    else{ float i1=kd>.01?(1.-exp(-kd*t1))/kd:t1,vb=sqrt(v.y*v.y+2.*G*y0)*bo,q=t-t1,T=2.*vb/G; W.xz*=.5;
      if(q<T){P.y=gy+vb*q-.5*G*q*q;W.y=vb-G*q;}
      else{ q-=T; vb*=bo; float T2=2.*vb/G; if(q<T2){P.y=gy+vb*q-.5*G*q*q;W.y=vb-G*q;} else{P.y=gy;W=vec3(0.);tr=t1+T+T2;} }
      float ie=kd>.01?(1.-exp(-kd*tr))/kd:tr; P.xz+=v.xz*(i1+(ie-i1)*.5); } }
  else{ P.xz+=v.xz*ix; if(kd>.01){float vt=g/kd;P.y+=vt*t+(v.y-vt)*ix;W.y=vt+(v.y-vt)*ex;}else{P.y+=v.y*t+.5*g*t*t;W.y=v.y+g*t;} }
}`;
const FOG_V = 'varying float vF; uniform vec3 uFogP; float fogA(float z){return uFogP.z>0.?1.-exp(-uFogP.z*uFogP.z*z*z):(uFogP.y>0.?smoothstep(uFogP.x,uFogP.y,z):0.);}';
// 同一種混合同時做「發光」(add=1) 和「遮蓋」(add=0)：煙、墨、火花可以在同一個 draw call。畫布的 alpha 平常不動（美術後製要用），例外見建構子的 wipe
const OUT = `uniform float uGain;
vec3 disp(vec3 c){gl_FragColor=vec4(c*uGain,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
return gl_FragColor.rgb;}
void outp(vec3 c,float a,float add){ if(a<.004)discard; a=min(a,1.); c=mix(c,uFog,vF*(1.-add)); a*=1.-vF*add*.8; gl_FragColor=vec4(disp(c)*a,a*(1.-add)); }
void outp2(vec3 glow,vec3 body,float a){ if(a<.004&&max(glow.r,max(glow.g,glow.b))<.004)discard; body=mix(body,uFog,vF); gl_FragColor=vec4(disp(body)*a+disp(glow)*(1.-vF*.8),a); }`;
const HEAD_F = 'uniform vec3 uFog; varying float vF;' + OUT;

const SPR_V = SIM + FOG_V + `
attribute vec4 a0,a1,a2,a3,a4,a5,a6,a7; uniform float uT,uFps; varying vec2 vUv; varying vec4 vP; varying vec3 vC0,vC1,vX;
void main(){ float t=uT-a0.w,k=t/a1.w; if(t<0.||k>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
  if(uFps>0.){t=max(floor(t*uFps+a4.w)/uFps,0.);k=min(t/a1.w,.98);}
  vec3 P,W;float tr;sim(t,a0,a1,a2,0.,P,W,tr); float e=1.-pow(1.-k,max(a3.w,.2)),sz=mix(a3.x,a3.y,e),soft=a7.w,ty=a4.z;
  if(soft>0.)P+=vec3(sin(a4.w*40.+t*2.1),.5*sin(a4.w*71.+t*1.7),cos(a4.w*23.+t*1.9))*soft*.25*t;
  
#ifndef REAL
  if(soft>.4&&soft<1.)P.y=max(P.y,a2.z+sz*.42);
#endif
  vec4 mv=viewMatrix*vec4(P,1.); vec2 q=position.xy,o;
  if(a3.z!=0.){ vec3 d=(viewMatrix*vec4(a3.z<0.?a1.xyz:W,0.)).xyz; float l=length(d.xy); vec2 x=l>1e-4?d.xy/l:vec2(1.,0.),y=vec2(-x.y,x.x);
    if(a3.z<0.){float L=mix(a3.x,max(a3.x,a3.y),e)*-a3.z*max(l/max(length(d),1e-4),.3);o=x*q.x*L+y*q.y*sz;} else o=x*(q.x*(sz+a3.z*l)-a3.z*l)+y*q.y*sz; }
  else{ float r=a4.x+a4.y*(1.-exp(-t*3.))*.34,c=cos(r),s=sin(r); o=mat2(c,s,-s,c)*q*sz; }
  mv.xy+=o; if(soft<0.)mv.xyz*=1.+soft/max(length(mv.xyz),1.); gl_Position=projectionMatrix*mv; vF=fogA(-mv.z);
#ifndef REAL
  if(soft>.4&&soft<1.){vec4 n=projectionMatrix*vec4(mv.xy,min(mv.z+sz*.9,-.2),1.);gl_Position.z=n.z/n.w*gl_Position.w;}
#endif
  vUv=(vec2(mod(ty,4.),floor(ty/4.))+.5+q*.485)*.25; float hot=a7.z>1.5?1.-smoothstep(.1,.5,k):a7.z;
  vP=vec4(mix(a7.x,a7.y,k*k*.6+k*.4),a6.w,a7.z>1.5?a5.w*hot:a5.w,hot); vC0=a5.rgb; vC1=a6.rgb;
#ifdef PAINT
  float j=fract(a4.w*13.7)-.5; vC0*=1.+vec3(j*.24,j*.08,-j*.2); vC1*=1.+vec3(-j*.2,j*.12,j*.25);
#endif
  vX=vec3(k,soft>0.?clamp((P.y+viewMatrix[1][0]*o.x+viewMatrix[1][1]*o.y-a2.z)/.35,0.,1.):1.,a7.z); }`;
const SPR_F = `uniform sampler2D uMap; uniform vec3 uS0,uS1; varying vec2 vUv; varying vec4 vP; varying vec3 vC0,vC1,vX;` + HEAD_F + `
void main(){ vec3 x=texture2D(uMap,vUv).rgb; float e=vP.x,d=x.r,a,h; vec3 c,hc,cc=mix(vC1,vC0,x.g);
#ifdef REAL
  if(d<.012)discard; a=smoothstep(e,e+mix(.55,.3,vP.w),d*(.6+.8*x.b)); h=clamp((d-e*.7)*1.35,0.,1.); if(vX.z>1.5)cc=mix(uS1,uS0,x.g);
  hc=mix(vC1,vC0,smoothstep(0.,.55,h)); hc=mix(hc,vX.z>1.5?vC0*1.15:mix(vC0*1.25,vec3(dot(vC0,vec3(.34))),.34),smoothstep(.6,1.,h));
  c=mix(cc,hc,vP.w); a*=vP.y*(1.-smoothstep(.55,1.,vX.x))*mix(1.,vX.y,step(vP.w,.5));
#endif
#ifdef CEL
  float w=clamp(fwidth(d),.004,.2),b=e*.6; if(d<.004)discard; a=smoothstep(e,e+w,d);
  hc=mix(vC1,vC0,smoothstep(b+.2,b+.2+w,d)); float wt=b+(vX.z>1.5?.78:.46); hc=mix(hc,vec3(1.),smoothstep(wt,wt+w,d));
  vec3 s0=vC0,s1=vC1; if(vX.z>1.5){s0=uS0;s1=uS1;} float lit=step(.44,x.g); d-=(x.b-.5)*.22*e; a=smoothstep(e,e+w,d); cc=mix(s1,s0,lit); 
  if(vX.z>1.5){float rm=e+.2*(1.1-vX.x)*smoothstep(.75,.15,x.g);cc=mix(vC1,cc,smoothstep(rm,rm+w,d));} // 塊煙朝火的那一圈橘邊
  c=vP.w>.45?hc:cc; a*=vP.y;
#endif
#ifdef PAINT
  if(d<.02)discard; a=smoothstep(e,e+.05,d); vec3 s0=vC0,s1=vC1; if(vX.z>1.5){s0=uS0;s1=uS1;} float g=floor(x.g*5.+.5)/5.; h=clamp((d-e)*.75+(x.g-.5)*.55+.12,0.,1.);
  hc=mix(vC1,vC0,smoothstep(.12,.5,h)); hc=mix(hc,vec3(1.,.97,.86)*max(vC0.r,1.),smoothstep(.62,.8,h)); cc=mix(s1,s0,g); c=mix(cc,hc,vP.w); c*=1.+clamp((dFdy(x.g)-dFdx(x.g))*1.2,-.16,.2); a*=vP.y;
#endif
  outp(c,a,vP.z); }`;

// 平面：貼地的裂縫、焦痕、墨痕、紅色預兆，和立在空中的衝擊環
const PLN = {RING: 0, CRACK: 1, SCORCH: 2, GLOW: 3, SEAL: 4, WAVE: 5, INK: 6, LINE: 7, CIRCLE: 8, FAN: 9};
const BUDGET = {0: 10, 1: 6, 3: 3, 5: 5, 6: 4};   // RING、CRACK、GLOW、WAVE、INK
const BOOM = {鏘: 'parry', 轟: 'finish', 斬: 'finish', 破: 'finish'};
const BIG = .42;   // 煙長到最大時半徑幾公尺以上算「大團」
// 美漫：大團的煙也放在這一池（a7.w 大於 0 的就是煙，欄位和粒子一樣）。這一池會把畫布上小兵的編號整塊蓋掉，後製就不會隔著煙畫出後面小兵的外框
const PLN_V = FOG_V + `
attribute vec4 a0,a1,a2,a3,a4,a5; uniform float uT,uFps; varying vec2 vU,vS; varying vec4 vK,vM; varying vec3 vC0,vC1;
#ifdef COMIC
attribute vec4 a6,a7;` + SIM + `
void smoke(){ float t=uT-a0.w,k=t/a1.w; if(t<0.||k>=1.){gl_Position=vec4(2.,2.,2.,1.);return;} if(uFps>0.){t=max(floor(t*uFps+a4.w)/uFps,0.);k=min(t/a1.w,.98);}
  vec3 P,W;float tr;sim(t,a0,a1,a2,0.,P,W,tr); float soft=a7.w,sz=mix(a3.x,a3.y,1.-pow(1.-k,max(a3.w,.2)))*(1.-.9*smoothstep(.5,1.,k)),ty=a4.z,r=a4.x+a4.y*(1.-exp(-t*3.))*.34,c=cos(r),s=sin(r);   // 收尾是整團縮小，不是碎成一片一片：碎片壓在小兵身上會被墨線圈成黑格子
  P+=vec3(sin(a4.w*40.+t*2.1),.5*sin(a4.w*71.+t*1.7),cos(a4.w*23.+t*1.9))*soft*.25*t; P.y=max(P.y,a2.z+sz*.42); vec2 q=position.xy; vec4 mv=viewMatrix*vec4(P,1.); mv.xy+=mat2(c,s,-s,c)*q*sz; gl_Position=projectionMatrix*mv; vF=fogA(-mv.z);
  vec4 n=projectionMatrix*vec4(mv.xy,min(mv.z+sz*.9,-.2),1.); gl_Position.z=n.z/n.w*gl_Position.w; float hot=a7.z>1.5?1.-smoothstep(.1,.5,k):a7.z;
  vU=(vec2(mod(ty,4.),floor(ty/4.))+.5+q*.485)*.25; vS=vec2(-1.); vK=vec4(mix(a7.x,.34,k),1.,0.,hot); vM=vec4(k,1.,a7.z,0.); vC0=a5.rgb; vC1=a6.rgb; }
#endif
void main(){
#ifdef COMIC
  if(a7.w>0.){smoke();return;}
#endif
  float t=uT-a0.w,k=t/a2.w; if(t<0.||k>=1.){gl_Position=vec4(2.,2.,2.,1.);return;} if(uFps>0.&&a3.w<5.5&&a3.w>-.5){t=floor(t*uFps)/uFps;k=t/a2.w;}
  vec3 n=normalize(a1.xyz),x=normalize(cross(abs(n.y)>.95?vec3(0.,0.,1.):vec3(0.,1.,0.),n)),y=cross(n,x); float c=cos(a1.w),s=sin(a1.w);
  vS=a5.x>.5?a2.xy:vec2(mix(a2.x,a2.y,1.-pow(1.-k,a2.z))); vec2 q=position.xy*vS; vec3 P=a0.xyz+(x*c+y*s)*q.x+(y*c-x*s)*q.y; vec4 mv=viewMatrix*vec4(P,1.);
  gl_Position=projectionMatrix*mv; vF=fogA(-mv.z); vU=position.xy; vK=vec4(a3.w,k,a4.w,t); vC0=a3.rgb; vC1=a4.rgb; vM=a5; }`;
const PLN_F = `uniform sampler2D uCrack,uNoise,uMap; uniform vec3 uCr,uGl,uLine,uS0,uS1; uniform float uT; varying vec2 vU,vS; varying vec4 vK,vM; varying vec3 vC0,vC1;` + HEAD_F + `
void main(){
#ifdef COMIC
  if(vS.x<0.){ vec3 x=texture2D(uMap,vU).rgb; vec2 l=fract(vU*4.)*2.-1.; float e=vK.x,w=clamp(fwidth(x.r),.004,.2),d=max(x.r-(x.b-.5)*.22*e,.95*smoothstep(.62,.28,length(l))),a=smoothstep(e,e+w,d); if(x.r<.004&&d<.1||a<.004)discard;   // 中間補實：不留破洞，洞的邊會被墨線圈成黑點
    vec3 s0=vC0,s1=vC1,c;   // 和粒子那邊的賽璐璐煙同一套算法，只差完全不透明
    if(vM.z>1.5){s0=uS0;s1=uS1;} c=mix(s1,s0,step(.44,x.g)); if(vM.z>1.5){float q=.22*(1.-smoothstep(.12,.42,vM.x))*smoothstep(.75,.15,x.g),rm=e+q;if(q>.004)c=mix(vC1,c,smoothstep(rm-w,rm+.001,d));}
    if(vK.w>.45){float b=e*.6,wt=b+(vM.z>1.5?.78:.46);c=mix(vC1,vC0,smoothstep(b+.2,b+.2+w,x.r));c=mix(c,vec3(1.),smoothstep(wt,wt+w,x.r));}
    outp(c,a,0.); return; }
#endif
  float r=length(vU),k=vK.y,sd=vK.z,a=0.,add=0.,ang=atan(vU.y,vU.x)/6.28318+.5,kd=vK.x+.1; vec3 c=vC0;
  if(kd>7.){ // 紅色預兆：外框＋由外往內填滿，快到時閃
    if(kd>8.&&r>1.)discard; float kk=vM.y>=0.?vM.y:k,ed,dn; vec2 m=(1.-abs(vU))*vS;
    if(kd<8.){ed=min(m.x,m.y);dn=vM.w>.5?vU.y*.5+.5:1.-abs(vU.x);} else {ed=(1.-r)*vS.x;dn=vM.w>.5?r:1.-r;
      if(kd>9.){float an=abs(atan(vU.x,vU.y));if(an>vM.z)discard;ed=min(ed,(vM.z-an)*r*vS.x);} }
    float lit=1.-smoothstep(kk,kk+.03,dn),blink=step(.82,kk)*step(.5,fract(uT*9.)),w=.055; float n=texture2D(uNoise,vU*.8+sd).r,str=step(.5,fract((vU.x*vS.x+vU.y*vS.y)*1.6-uT*.8));
  #ifdef REAL
    float line=smoothstep(w*1.6,0.,ed); a=max(line,.1+lit*(.26+.2*n)+blink*.2); c=mix(vC0,vC1,line*.6+blink*.4); a=max(a,(1.-smoothstep(0.,.035,abs(dn-kk)))*.7);
  #endif
  #ifdef CEL
    float line=1.-step(w,ed); a=max(line,.22+lit*(.3+str*.16)+blink*.15); c=mix(vC0,vC1,max(step(ed,w*2.)*step(w*1.3,ed),blink*.6));
  #endif
  #ifdef PAINT
    float line=smoothstep(w*2.4,w*1.2,ed+(n-.5)*.1); a=max(line,(.16+lit*.42*(.5+n))+blink*.15); c=mix(vC0*(.8+n*.4),vC1,line*.35+blink*.4);
  #endif
    outp(c,a*smoothstep(0.,.05,k)*.92,0.); return; }
  if(kd>6.){ // 地面墨痕：潑出去的形狀，三秒後乾掉
    vec3 x=texture2D(uMap,(vec2(0.,3.)+.5+vU*.485)*.25).rgb; float e=.05+smoothstep(.55,1.,k)*.9,n=texture2D(uNoise,vec2(vU.x*.3+sd,vU.y*.9)).r; a=smoothstep(e,e+.12,x.r-(n-.6)*.35*smoothstep(.1,.9,r))*step(r,smoothstep(0.,.12,vK.w)*1.3+.1)*.88; c=mix(vC0,vC1,x.g*.5); outp(c,a,0.); return; }
  if(r>1.)discard;
  if(kd<1.||kd>5.){ float th=kd>5.?mix(.5,.2,k):mix(.34,.03,sqrt(k)); if(r<.84-th*(kd>5.?1.:1.6))discard;   // 圈裡面是空的，早點丟掉省顯示卡
  #ifdef REAL
    float n=texture2D(uNoise,vec2(ang*2.+sd,r*.4-k*.3)).g; a=smoothstep(.93-th,.93,r)*smoothstep(1.,.94,r); a*=a*(1.-k)*(1.-k*.5)*(kd>5.?.35+n:smoothstep(.42,.8,n)*1.6); c=mix(vC1,vC0,smoothstep(.8,.95,r)); add=kd>5.?0.:.9; a*=kd>5.?.45:.4;
  #endif
  #ifdef CEL
    float sw=.5+.5*cos((ang+sd)*6.28318*(kd>5.?3.:1.)+1.2*sin(ang*12.6)); float w=fwidth(r)+.002; th*=.12+sw*.75*(1.-k*.5); a=smoothstep(.95-th,.95-th+w,r)*smoothstep(.96,.96-w,r)*step(k*k*.9,sw+.08); c=mix(vC1,vC0,smoothstep(.95-th*.6,.95-th*.6+w,r));
    #ifdef COMIC
    if(kd<1.)add=1.;   // 立在空中的圈只加亮，不蓋掉小兵的編號（蓋了圈的兩邊會多兩條墨線）
    #endif
  #endif
  #ifdef PAINT
    if(kd>5.)th*=.45; float n=texture2D(uNoise,vec2(ang*2.+sd,r*(kd>5.?2.6:1.3))).r,gap=smoothstep(0.,.1,abs(fract(ang+sd)-.5)-k*.35); a=smoothstep(.95-th*1.6,.95-th,r+(n-.5)*.16)*smoothstep(1.,.95,r+(n-.5)*.05); a=smoothstep(k*.8,k*.8+.16,a*n*1.6)*gap; c=mix(vC1,vC0,floor(n*4.)/3.);
  #endif
  } else if(kd<2.){ vec3 x=texture2D(uCrack,vec2((step(.5,sd)+vU.x*.5+.5)*.5,vU.y*.5+.5)).rgb; if(x.g+(x.b-.5)*.2>smoothstep(0.,.16,vK.w)*1.15)discard; float f=1.-smoothstep(.75,1.,k),heat=exp(-vK.w*2.2)*(1.-x.g*.75);
  #ifdef REAL
    a=smoothstep(.2,.62,x.r); float rim=smoothstep(.1,.3,x.r)*(1.-smoothstep(.3,.55,x.r)); heat*=(1.-smoothstep(.0,.42,x.g))*.9; c=mix(uCr,uGl,smoothstep(.7,1.,x.r)*heat); a=max(a,rim*.45)*f; add=smoothstep(.7,1.,x.r)*heat*.6;
  #else
    float w=fwidth(x.r)+.01,th=mix(.45,1.02,smoothstep(.75,1.,k)); a=smoothstep(th,th+w,x.r); c=mix(uCr,uGl,smoothstep(.93,.96,x.r)*step(.25,heat));
    #ifdef PAINT
    a=smoothstep(th-.1,th+.1,x.r+(x.b-.5)*.3); c=mix(uCr,vC0*.75,step(x.r,.6)*.6); c=mix(c,uGl,smoothstep(.9,1.,x.r)*heat);
    #endif
  #endif
  } else if(kd<3.){ float d=(1.-r)*1.5+(texture2D(uNoise,vU*.4+sd).g-.5)*1.1,f=smoothstep(.75,1.,k); float em=(1.-smoothstep(0.,1.4,vK.w))*smoothstep(.62,.8,texture2D(uNoise,vU*1.3+sd).g);
  #ifdef CEL
    a=step(.4+f,d)*.62; c=mix(uCr,vC1,em*step(.5,em));
  #else
    a=smoothstep(.1,.75,d)*.8*(1.-f); c=mix(uCr,vC1,em);
  #endif
  } else if(kd<4.){ a=pow(1.-r,2.)*(1.-k)*(1.-k); add=1.;
  #ifdef CEL
    float q=1.-r+(texture2D(uNoise,vec2(ang*3.+sd,.3+sd)).r-.5)*.5; a=(step(.3+k*.5,q)*.08+step(.6+k*.35,q)*.1)*(1.-k); add=0.; c=vC1;
  #endif
  #ifdef PAINT
    a=smoothstep(.1+k*.6,.7+k*.5,(1.-r)+(texture2D(uNoise,vU*.5+sd).r-.5)*.4)*.4; add=.2; c=vC1;
  #endif
  } else { // 八卦光陣
    float sp=ang*8.+vK.w*.12,s8=floor(sp),f8=fract(sp)-.5,w=.012+fwidth(r); a=smoothstep(w,0.,abs(r-.93)-.012)+smoothstep(w,0.,abs(r-.5)-.008)*.8;
    for(int i=0;i<3;i++){float q=.6+float(i)*.1,on=step(abs(r-q),.028)*step(abs(f8),.27),br=mod(floor(s8/pow(2.,float(i))),2.); a+=on*(1.-br*step(abs(f8),.05));}
    a=min(a,1.)*step(abs(r-.5)*1.2,smoothstep(0.,.25,k))*(1.-smoothstep(.7,1.,k)); c=mix(vC1,vC0,.6);
  #ifdef REAL
    add=.9; a+=pow(1.-r,1.5)*.25*(1.-k);
  #endif
  #ifdef PAINT
    a*=smoothstep(.15,.45,texture2D(uNoise,vec2(ang*2.,r*2.)).r+.12);
  #endif
  }
  outp(c,a,add); }`;

// 碎塊：三種形狀（碎石、木條、半面盾）共用同一組 20 個三角形，每顆挑一種形狀的頂點位置來用
const DEB_V = SIM + FOG_V + `
attribute vec4 a0,a1,a2,a3,a4,a5,p1,p2; attribute vec3 n1,n2; uniform float uT,uFps; varying vec3 vC,vN; varying float vH;
void main(){ float t=uT-a0.w,k=t/a1.w,slab=step(9.5,a3.w),id=a3.w-slab*10.; if(t<0.||k>=1.){gl_Position=vec4(2.,2.,2.,1.);return;} if(uFps>0.)t=floor(t*uFps*1.6)/(uFps*1.6);
  vec4 sp=id>1.5?p2:id>.5?p1:vec4(position,1.); vec3 P,W,ax=normalize(a4.xyz),q=sp.xyz*a3.xyz,nm=id>1.5?n2:id>.5?n1:normal; float tr,an;
  if(slab>.5){ float u=smoothstep(0.,.09,t)*(1.+.25*exp(-t*9.)*sin(t*38.)); P=a0.xyz+vec3(0.,(u-1.)*a3.y*1.4-smoothstep(.72,1.,k)*a3.y*2.4,0.); an=a4.w*u; }   // 翹起的石板：衝上來、停住、沉回去
  else{ sim(t,a0,a1,a2,min(a3.x,min(a3.y,a3.z))*.6,P,W,tr); an=a4.w*tr; q*=1.-smoothstep(.85,1.,k); }
  float c=cos(an),s=sin(an); q=q*c+cross(ax,q)*s+ax*dot(ax,q)*(1.-c); vec3 n=normalize(nm/a3.xyz); vN=n*c+cross(ax,n)*s+ax*dot(ax,n)*(1.-c); if(id>1.5&&dot(vN,cameraPosition-P-q)<0.)vN=-vN;   // 半面盾是單片的，兩面都看得到
  vec4 mv=viewMatrix*vec4(P+q,1.); gl_Position=projectionMatrix*mv; vF=fogA(-mv.z); vC=a5.rgb*sp.w; vH=a5.w*exp(-t*3.5); }`;
const DEB_F = `uniform vec3 uSun,uSunC,uAmb,uFire,uFog; uniform float uLit; varying vec3 vC,vN; varying float vF,vH;
void main(){ vec3 n=normalize(vN); float l=dot(n,uSun);
#ifdef REAL
  vec3 c=vC*(uAmb*(.65+.35*n.y)+uSunC*max(l,0.));
#endif
#ifdef CEL
  vec3 c=vC*mix(uAmb,uSunC,step(.1,l));
#endif
#ifdef PAINT
  vec3 c=vC*mix(uAmb*.85,uSunC,floor(clamp(l*.5+.5,0.,1.)*3.99)/3.);
#endif
  gl_FragColor=vec4(mix(c*uLit+uFire*vH,uFog,vF),1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

const TRL_V = FOG_V + `attribute vec4 d,e; varying vec4 vD,vE; void main(){ vec4 mv=viewMatrix*vec4(position,1.); vD=d; vE=e; vF=fogA(-mv.z); gl_Position=projectionMatrix*mv; }`;
// d：x 沿刀路 0頭~1尾、y 刀根0~刀尖1（刀尖線在 .92，外面留給光暈）、z 種子、w 力道；e：rgb 染色、w 濃度（負的＝重擊外層）。w 大於 10：風、閃電那種單純的帶子
const TRL_F = `uniform sampler2D uNoise; uniform vec3 uA0,uA1,uA2,uB0,uB1,uB2,uLine; varying vec4 vD,vE;` + HEAD_F + `
void main(){ float u=clamp(vD.x,0.,1.),v=clamp(vD.y,0.,1.),al=abs(vE.w),pw=vD.w;
  float s=texture2D(uNoise,vec2(u*.55+vD.z,v*.62+vD.z)).r,s2=texture2D(uNoise,vec2(u*.3+vD.z*1.7,v*2.1)).r;
  if(pw>10.){ float q=1.-abs(v*2.-1.),fade=(1.-u); // 風帶、閃電
  #ifdef REAL
    outp(vE.rgb,q*q*fade*(.35+s*.9)*al,pw>20.?1.:.4);
  #endif
  #ifdef CEL
    outp(mix(vE.rgb,vec3(1.),step(.55,q)*step(20.,pw)),step(.25+u*.7,q*(.55+s*.6))*al,0.);
  #endif
  #ifdef PAINT
    outp(vE.rgb*(.8+s*.4),smoothstep(u*.9,u*.9+.12,q*.8+s*.35-.1)*al,0.);
  #endif
    return; }
  float hv=smoothstep(2.2,3.2,pw),ec=step(vE.w,0.); vec3 c0=mix(uA0,uB0,hv)*vE.rgb,c1=mix(uA1,uB1,hv)*vE.rgb,c2=mix(uA2,uB2,hv),c; float a,add;
#ifdef REAL
  // 刀尖一條細而亮的弧，刀身一側是半透明的墨痕帶飛白
  float dl=(v-.92),wd=mix(.012,.004,u)*(1.+hv*.9),core=exp(-dl*dl/(wd*wd)),halo=exp(-dl*dl/(.0028*(1.+hv)))*.34; float hd=pow(1.-u,1.8);
  vec3 glow=(c0*core*(.35+.65*hd)+c1*halo*(.4+s*.8))*hd*al; glow+=c1*smoothstep(.62,.9,s2)*smoothstep(.45,.92,v)*step(v,.92)*hd*.35;
  float ink=smoothstep(.12+u*.62,.32+u*.62,s*.75+v*.45-.12)*smoothstep(.0,.35,v)*smoothstep(.94,.86,v)*(1.-u)*mix(.42,.72,hv);
  if(ec>.5){glow=c1*smoothstep(.55,.95,s)*smoothstep(.2,.9,v)*hd*.25;ink=smoothstep(.45,.8,s)*smoothstep(0.,.5,v)*smoothstep(1.,.7,v)*(1.-u)*.4;}
  outp2(glow,c2,ink*al); return;
#endif
#ifdef COMIC
  { // 美漫：u 是整條刀光從頭到尾的位置（不是年紀），al 是還剩多寬。頭尾都收成尖的；墨線肚子粗、兩頭細，靠刀身那一側比刀尖那一側粗；尾巴有幾道乾筆線。不挖洞：洞會把後面小兵的編號露出來、圈成黑格子
    float w=fwidth(v)*1.2+.003,sh=sin(3.1416*pow(u,.6)),top=.93,W=(.46+.14*hv)*sh*min(al,1.),inn=top-W,li=max(.012+.045*sh,w*(.5+1.1*sh))*(1.+.3*hv),lo=max(.006+.016*sh,w*(.35+.55*sh)); vec3 mc=min(vE.r,min(vE.g,vE.b))>.97?mix(uA1,uB1,hv):vE.rgb;
    a=smoothstep(0.,w,min(top-v,v-inn)); float body=smoothstep(li,li+w,v-inn)*smoothstep(lo,lo+w,top-v),q=(v-inn)/max(W,.01),far=smoothstep(.12,.22,w);
    c=mix(uLine,mc,max(body,far*step(.06,W))); c=mix(c,uA0,body*smoothstep(.60,.60+w*3.,q+(s2-.5)*.14));
    c=mix(c,uLine,body*(1.-far)*smoothstep(.45,.75,u)*step(.70-.12*u,texture2D(uNoise,vec2(u*.10+vD.z,q*1.7+vD.z*3.)).r)*step(q,.62)); add=0.; al=1.; }
#elif defined(CEL)
  float w=fwidth(v)+.004,inn=mix(.46-.12*hv,.93,pow(u,.7)),top=.93; s=texture2D(uNoise,vec2(u*.22+vD.z,v*.3+vD.z)).r; float cut=step(.66-u*.35,s)*step(.1,u); a=smoothstep(inn,inn+w,v)*smoothstep(top+w,top,v)*(1.-cut)*step(u,.97); a=max(a,step(.7+u*.25,s)*step(.12+u*.6,v)*step(v,inn)*step(u,.8)); if(al<.25)a=0.;
  float q=(v-inn)/max(top-inn,.01); c=mix(c2,c1,smoothstep(.28,.28+w*2.,q)); c=mix(c,c0,smoothstep(.66-.14*hv,.66-.14*hv+w*2.,q)); add=0.; if(ec>.5){a=step(.94,v)*step(.62+u*.3,s)*step(u,.85);c=c1;} al=1.;
#endif
#ifdef PAINT
  float b=texture2D(uNoise,vec2(u*.2+vD.z,v*.3+vD.z*3.)).r*.7+texture2D(uNoise,vec2(u*.35+vD.z*2.,v*.9)).r*.3; s=b; al=smoothstep(.05,.35,al); float th=.98-v*(1.02+.12*hv)+u*u*.75+u*.12; a=smoothstep(th,th+.05,b)*smoothstep(.96,.94,v-(b-.5)*.06)*step(u,.97);
  float g=smoothstep(.1,.2,b-th+(v-.6)*.4); c=mix(c2,c1,g); c=mix(c,c0,smoothstep(.72,.78,v+(b-.5)*.5-u*.12)); c*=.9+s*.24; add=0.; if(ec>.5){a=smoothstep(u*.6+.5,u*.6+.56,b)*smoothstep(.55,.75,v)*smoothstep(1.,.95,v)*.9;c=c1;}
#endif
  outp(c,a*al,add); }`;

// 箭：本體和尾光共用同一份資料
// 箭走世界時間 uW（跟判定同一個鐘；停格、慢動作時不會飛得比判定快），其他特效走 uT
const ARW_SIM = `attribute vec4 a0,a1,a2,a3; uniform float uW; vec3 at(float t){return a0.xyz+a1.xyz*t+vec3(0.,.5*a2.x*t*t,0.);}`;
const ARW_V = ARW_SIM + FOG_V + `attribute vec3 color; varying vec3 vC,vN; varying float vH; void main(){ float t=uW-a0.w; if(t<0.||t>=a1.w){gl_Position=vec4(2.,2.,2.,1.);return;} float s=min(t,a2.y),dt=t-a2.y; vec3 P=at(s),z=normalize(a1.xyz+vec3(0.,a2.x*s,0.)),x=normalize(cross(vec3(0.,1.,0.)+z.yzx*.01,z)),y=cross(z,x),q=position*a2.z;
  if(dt>0.)q.y-=.16*exp(-dt*7.)*sin(dt*75.)*q.z; else {float r=t*14.,c=cos(r),sn=sin(r);q.xy=mat2(c,sn,-sn,c)*q.xy;}
  q*=mix(.2,1.,1.-smoothstep(a1.w-.3,a1.w,t)); vec4 mv=viewMatrix*vec4(P+x*q.x+y*q.y+z*q.z,1.); gl_Position=projectionMatrix*mv; vF=fogA(-mv.z); vC=color; vN=x*normal.x+y*normal.y+z*normal.z; vH=0.; }`;
const STK_V = ARW_SIM + FOG_V + `varying vec4 vD; varying vec3 vC; void main(){ float t=uW-a0.w,L=a2.w; if(t<0.||t>=a1.w||t>a2.y+L){gl_Position=vec4(2.,2.,2.,1.);return;} float s=clamp(t-position.x*L,0.,min(t,a2.y)); vec3 V=normalize(a1.xyz+vec3(0.,a2.x*s,0.)); vec4 mv=viewMatrix*vec4(at(s),1.); vec3 vv=(viewMatrix*vec4(V,0.)).xyz,sd=normalize(cross(vv,mv.xyz)); float w=.035*a2.z*(1.+step(1.4,a2.z)*.6); mv.xyz+=sd*position.y*w*(1.-position.x*.8); gl_Position=projectionMatrix*mv; vF=fogA(-mv.z); vD=vec4(position.x,position.y,fract(a0.w*7.3),a2.z); vC=a3.rgb; }`;
const STK_F = `uniform sampler2D uNoise; varying vec4 vD; varying vec3 vC;` + HEAD_F + `
void main(){ float u=vD.x,v=abs(vD.y),n=texture2D(uNoise,vec2(u*.4+vD.z,vD.y*.3+vD.z)).r,a,add=0.; vec3 c=vC;
#ifdef REAL
  a=(1.-u)*(1.-u)*exp(-v*v*7.); c=mix(vC,vec3(dot(vC,vec3(.5))),exp(-v*v*30.)*(1.-u)); add=.9;
#endif
#ifdef CEL
  a=step(v,(1.-u)*.8); c=mix(c,vec3(1.),step(v,(1.-u)*.36));
#endif
#ifdef PAINT
  a=smoothstep(u,u+.15,n+.15)*step(v,1.-u*.5)*.9; c*=.85+n*.3;
#endif
  outp(c,a,add); }`;

// 毛筆字：貼圖一字一層。所有的字（成語、頭上弱點字、傷害數字、合字）同一個 draw call
const TXT_V = `attribute vec4 a0,a1,a2,a3,a4; varying vec2 vU; varying vec4 vA,vC; varying vec4 vL; void main(){ vU=position.xy; gl_Position=projectionMatrix*vec4(a0.xyz+a1.xyz*position.x+a2.xyz*position.y,1.); vA=vec4(a0.w,a1.w,a2.w,a4.w); vC=a3; vL=vec4(a4.rgb,0.); }`;
// vA：層(-1＝大刷痕)、溶解、熱度、種子；vC：填色＋濃度；vL：外框色
const TXT_F = `uniform highp sampler2DArray uGly; uniform sampler2D uNoise; varying vec2 vU; varying vec4 vA,vC,vL; const float vF=0.; uniform vec3 uFog;` + OUT + `
void main(){ vec2 uv=vU*.5+.5; float ds=vA.y,hot=vA.z,sd=vA.w,a; vec3 c,f=vC.rgb,l=vL.rgb;
  if(vA.x<-1.5&&hot>1.5){ vec2 q=abs(vU); float r=length(vU),d=min((pow(q.x,.6)+pow(q.y,.6)-1.)*.6,r-.60),w=fwidth(r)+.004; a=1.-smoothstep(-w,0.,d); c=mix(l,f,1.-smoothstep(-.05-w,-.05,d)); c=mix(c,l,1.-smoothstep(.50,.50+w,r)); c=mix(c,vec3(.03,.20,.62),1.-smoothstep(.455,.455+w,r)); outp(c,a*vC.w,0.); return; }   // 完美格擋：冷色四角星光＋圓
  if(vA.x<-1.5&&hot>.5){ float n=(atan(vU.y,vU.x)/6.28318+.5)*21.,i=mod(floor(n)+floor(sd*21.),21.),k=pow(1.-abs(fract(n)-.5)*2.,1.5),R=mix(.50,.74+.26*fract(sin(i*91.7)*437.5),k),r=length(vU),w=fwidth(r)+.004,R2=mix(.40,R*.74,k); a=1.-smoothstep(R-w,R,r); c=mix(l,f,1.-smoothstep(R-.05-w,R-.05,r)); c=mix(c,l,1.-smoothstep(R2+.03,R2+.03+w,r)); c=mix(c,vec3(1.,.66,.07),1.-smoothstep(R2,R2+w,r)); outp(c,a*vC.w,0.); return; }   // 終結技：紅外圈＋黃內圈兩層尖角，刺更多更長
  if(vA.x<-1.5){ float n=(atan(vU.y,vU.x)/6.28318+.5)*15.,i=mod(floor(n)+floor(sd*15.),15.),k=1.-abs(fract(n)-.5)*2.,R=mix(.50+.07*sin(i*4.1),.80+.19*fract(sin(i*91.7)*437.5),k),r=length(vU),w=fwidth(r)+.004; a=1.-smoothstep(R-w,R,r); c=mix(l,f,1.-smoothstep(R-.055-w,R-.055,r)); outp(c,a*vC.w,0.); return; }   // 漫畫爆炸框：15 個尖角，黑邊
  if(vA.x<-.5){ float b=texture2D(uNoise,vec2(uv.x*.5+sd,uv.y*.34+sd)).r,b2=texture2D(uNoise,vec2(uv.x*1.3,uv.y*2.+sd)).g,e=abs(vU.y)+(b2-.5)*.22,dry=smoothstep(.15,1.,uv.x)*.55+ds*.9;
    a=smoothstep(.96,.84,e)*smoothstep(dry-.1,dry+.08,b+.12)*step(uv.x,hot*1.05)*smoothstep(0.,.03,uv.x+(b-.5)*.05); c=mix(l,f,.06+b*.08);
  #ifdef CEL
    a=step(abs(vU.y),.72+.2*sign(vU.x)*vU.y)*step(uv.x,hot*1.05)*step(ds,b*.98+.01); c=mix(f,l,step(.55,abs(vU.y)));
  #endif
    outp(c,a*vC.w,0.); return; }
  vec2 g=texture(uGly,vec3(uv.x,1.-uv.y,vA.x)).rg; float n=texture2D(uNoise,vU*.33+sd).g,br=texture2D(uNoise,vec2(vU.x*.5+vU.y*.25,vU.y*1.1-vU.x*.4)+sd).r,er=ds<=0.?1.:smoothstep(ds-.12,ds,n*.88+.06);
#ifdef REAL
  float in0=smoothstep(.35,.6,g.r),ed=ds>0.?smoothstep(ds+.1,ds,n*.88+.06):0.,sh=smoothstep(.02,.42,g.g)*(1.-in0); c=f*(.72+.36*br)*(1.+hot*.55); c=mix(c,l,ed); a=max(in0*er,sh*.85*er); c=mix(l,c,in0);
#endif
#ifdef CEL
  float w=fwidth(g.r)+.02,w2=fwidth(g.g)+.01,in0=smoothstep(.5-w,.5+w,g.r),o1=smoothstep(.13,.13+w2,g.g),o2=smoothstep(.3-w2,.3,g.g),s2=smoothstep(.13,.13+w2,texture(uGly,vec3(uv.x-.03,1.-uv.y-.035,vA.x)).g);
  c=mix(l,vec3(1.),o1*(1.-o2)*.0); c=mix(l,f,in0); c=mix(c,vec3(1.),hot*in0); a=max(o1,s2)*step(ds,n*.95+.03);
#endif
#ifdef PAINT
  float in0=smoothstep(.42,.55,g.r+(br-.5)*.25),o2=smoothstep(.1,.22,g.g+(br-.5)*.12); c=f*mix(.74,1.06,smoothstep(.15,.85,uv.y+(br-.5)*.8)); c=mix(c,vec3(1.,.96,.82),hot*.7); c*=1.+clamp((dFdy(br)+dFdy(g.g)-dFdx(br))*2.,-.2,.3); c=mix(l*(.8+br*.5),c,in0); a=max(o2,in0)*er;
#endif
  outp(c,a*vC.w,0.); }`;

// 全螢幕：閃光、集中線、畫面邊緣（墨暈、火光、金光）、賽璐璐黑白衝擊格
const SCR_F = `uniform sampler2D uNoise; uniform vec4 uP,uQ,uE; uniform vec3 uC; varying vec2 vU; const float vF=0.; uniform vec3 uFog;` + OUT + `
void main(){ vec2 d=(vU-uP.xy)*vec2(uQ.w,1.),dc=(vU-.5)*2.; float r=length(d),an=atan(d.y,d.x)/6.28318,a=0.,add=0.; vec3 c=uC;
  if(uE.w>0.){ float n=texture2D(uNoise,vU*vec2(uQ.w,1.)*.55+uP.z*.05).g,n2=texture2D(uNoise,vU*vec2(uQ.w,1.)*1.7).g,m=pow(max(abs(dc.x),abs(dc.y)),2.)*.75+dot(dc,dc)*.2; float e=1.12-uE.w*.62;
  #ifdef CEL
    a=step(e,m+(n-.5)*.5)*.9;
  #else
    a=smoothstep(e,e+.3,m+(n-.5)*.6+(n2-.5)*.2)*.9;
  #endif
    outp(uE.rgb,a,0.); return; }
#ifdef REAL
  a=uQ.x*(.2+.8*exp(-r*2.2)); add=1.; float n=texture2D(uNoise,vec2(r*.12-uP.z*.8,an*2.)).r; a+=uQ.y*smoothstep(.62,.95,n)*smoothstep(.4,1.2,r)*.35;
#endif
#ifdef CEL
  float s=floor(uP.z*18.),n=texture2D(uNoise,vec2(.13+s*.37,an*2.+s*.21)).r,n2=texture2D(uNoise,vec2(.6+s*.11,an*5.+s*.4)).r; float ln=step(1.13-uQ.y*.3,n*.45+n2*.55+smoothstep(.25,1.1,r)*.34)*step(.3,r); c=mix(uC,vec3(1.),ln); a=max(uQ.x*.6,ln*.9);
  #ifdef COMIC
  if(uQ.z>.1&&uQ.z<.5){ float q=uP.z*4.5,th=.015*max(0.,1.-uP.z*4.5),ax=min(abs(d.x),abs(d.y)),l=max(max(step(abs(r-.14-q),th),step(abs(r-.05-q*.62),th*.6)),step(ax,.007*uQ.y/(.25+r))); c=mix(uC,vec3(1.),l); a=max(uQ.x*.45,l*.92); }   // 完美格擋：同心圓往外推＋十字光，不用集中線
  #endif
  if(uQ.z>.5){ c=mix(vec3(.06,.03,.14),vec3(1.),step(.55,n*.6+n2*.4+(.5-r)*.9)); a=1.;
  #ifdef COMIC
    a=step(.24+(n2-.5)*.16,r);   // 中間留一塊看得到誰打中誰
  #endif
  }
#endif
#ifdef PAINT
  float n=texture2D(uNoise,vec2(r*.25-uP.z*.3,an*3.)).r,e=smoothstep(1.1-uQ.y*.42,1.18-uQ.y*.42,r*.75+n*.45); c=mix(uC,uC*(.5+n*.5),e); a=max(uQ.x*.45,e*uQ.y*.85);
#endif
  outp(c,a,add); }`;

// 殘影和閃白共用：吃得到骨架動作
const BODY_V = `#include <common>
#include <skinning_pars_vertex>
varying vec3 vN,vV,vQ; void main(){
#include <beginnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <defaultnormal_vertex>
#include <begin_vertex>
#include <skinning_vertex>
#include <project_vertex>
vN=normalize(transformedNormal); vV=-mvPosition.xyz; vQ=(modelMatrix*vec4(transformed,1.)).xyz; }`;
const BODY_F = `uniform sampler2D uNoise; uniform vec3 uC0,uC1; uniform float uK,uFl; varying vec3 vN,vV,vQ; const float vF=0.; uniform vec3 uFog;` + OUT + `
void main(){ float fr=1.-abs(dot(normalize(vN),normalize(vV))),n=texture2D(uNoise,vec2(vQ.x*.35+vQ.z*.35,vQ.y*.9)).r,m=texture2D(uNoise,vQ.xy*.7+vQ.z*.3).g; vec3 c; float a;
  if(uFl>.5){ c=mix(uC1,uC0,.35+fr*.65);
  #ifdef CEL
    c=uC0;
  #endif
  #ifdef PAINT
    c=mix(uC1,uC0,step(.3,n+fr*.3));
  #endif
    outp(c,1.,0.); return; }
#ifdef REAL
  c=mix(uC0,uC1,fr*fr*.7); a=smoothstep(uK*.95,uK*.95+.3,m*.7+n*.4)*mix(.72,.3,uK);
#endif
#ifdef CEL
  c=mix(uC1,uC0,step(.55,fr)); a=step(uK*1.05,m*.7+n*.35)*.85;
#endif
#ifdef PAINT
  c=mix(uC1,uC0,floor((n*.7+fr*.5)*4.)/3.); a=smoothstep(uK*1.05,uK*1.05+.12,n*.7+m*.35)*.9;
#endif
  outp(c,a,0.); }`;

// ───────────────────────── 環狀緩衝：一種東西一個 draw call ─────────────────────────
const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
class Pool {
  constructor(scene, geo, mat, cap, vecs, order, more = 0) {   // more：後面多留幾格，另外排隊（slotB），不會蓋到前面的
    this.cap = cap; this.more = more; this.bh = this.bhi = this.bc = 0; this.bl = -1; this.n = vecs * 4; this.a = new Float32Array((cap + more) * this.n); this.ib = new THREE.InstancedInterleavedBuffer(this.a, this.n, 1); this.ib.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < vecs; i++) geo.setAttribute('a' + i, new THREE.InterleavedBufferAttribute(this.ib, 4, i * 4)); geo.instanceCount = 0;
    this.geo = geo; const m = this.mesh = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; m.visible = false; m.matrixAutoUpdate = false; m.name = 'fx'; m.userData.artSkip = true; scene.add(m); this.head = this.hi = this.cnt = 0; this.dead = this.lo = -1;
  }
  slot(until) { const i = this.head; this.head = (i + 1) % this.cap; if (i >= this.hi) this.hi = i + 1; if (until > this.dead) this.dead = until; if (this.lo < 0) { this.lo = i; this.cnt = 0; } this.cnt = Math.min(this.cnt + 1, this.cap); return i * this.n; }
  slotB() { const i = this.bh; this.bh = (i + 1) % this.more; if (i >= this.bhi) this.bhi = i + 1; if (this.bl < 0) { this.bl = i; this.bc = 0; } this.bc = Math.min(this.bc + 1, this.more); return (this.cap + i) * this.n; }
  touch(i) { this.ib.addUpdateRange(i * this.n, this.n); this.ib.needsUpdate = true; }
  flush(t) {
    if (this.lo >= 0) { const n = this.n, e = this.lo + this.cnt; if (e <= this.cap) this.ib.addUpdateRange(this.lo * n, this.cnt * n); else { this.ib.addUpdateRange(this.lo * n, (this.cap - this.lo) * n); this.ib.addUpdateRange(0, (e - this.cap) * n); } this.ib.needsUpdate = true; this.lo = -1; }
    if (this.bl >= 0) { const n = this.n, e = this.bl + this.bc, c = this.cap; if (e <= this.more) this.ib.addUpdateRange((c + this.bl) * n, this.bc * n); else this.ib.addUpdateRange(c * n, this.more * n); this.ib.needsUpdate = true; this.bl = -1; }
    const on = t < this.dead; if (!on && this.mesh.visible) this.head = this.hi = this.bh = this.bhi = 0; this.mesh.visible = on; this.geo.instanceCount = this.bhi ? this.cap + this.bhi : this.hi;
  }
  clear() { this.a.fill(0); this.head = this.hi = this.bh = this.bhi = this.bc = 0; this.bl = -1; this.dead = this.lo = -1; this.mesh.visible = false; this.ib.clearUpdateRanges(); this.ib.needsUpdate = true; }
}
// 美術模組的 palette 欄位 → 這裡的欄位
function fromArt(p, st) { const o = {}, k = st === 'real', g = m => c => k ? [c, m] : c; if (!p) return o; if (p.danger) o.danger = g(1.5)(p.danger); if (p.weak) o.weak = p.weak; if (p.fx) Object.assign(o, p.fx); return o; }

/** create(scene, camera, 美術模組或 'real'|'cel'|'paint', {sprites, lights, font, ground:(x,z)=>高度}) */
export function create(scene, camera, palette = 'real', opt = {}) { return new FX(scene, camera, palette, opt); }

class FX {
  constructor(scene, camera, palette, opt) {
    const art = palette && palette.palette && palette.name ? palette : null, p = typeof palette === 'string' ? {style: palette} : art ? fromArt(art.palette, art.name) : palette || {}, st = [art?.name, p.style, opt.style].find(s => STYLES.includes(s)) || 'real';
    this.scene = scene; this.camera = camera; this.style = st; this.art = art; this.opt = opt; this.font = opt.font || p.font || FONT; this.t = 1; this.rt = 0; this.wt = 0; const L = this.pal = {...DEF[st], ...p}; this.gy = 0; this.onPunch = null; this.own = [];
    const U = this.U = {uT: {value: 1}, uW: {value: 0}, uFps: {value: L.fps}, uGain: {value: 1}, uLit: {value: 1}, uMap: {value: makeAtlas(st)}, uNoise: {value: makeNoise()}, uCrack: {value: makeCrack(st)}, uFog: {value: new THREE.Color()}, uFogP: {value: v3()}, uSun: {value: v3(...L.sun).normalize()}}, cu = (k, c) => { U[k] = {value: v3(...rgb(c))}; };
    cu('uS0', L.smoke[0]); cu('uS1', L.smoke[1]); cu('uLine', L.line); cu('uCr', L.crack); cu('uGl', L.crackGlow); cu('uSunC', L.sunCol); cu('uAmb', L.amb); cu('uFire', L.fire[1]); for (let i = 0; i < 3; i++) { cu('uA' + i, L.slash[i]); cu('uB' + i, L.slashHeavy[i]); }
    const def = {[st.toUpperCase()]: '', ...(art?.look === 'comic' ? {COMIC: ''} : {})}, mat = (v, f, {u, ...o} = {}) => { const m = new THREE.ShaderMaterial({vertexShader: v, fragmentShader: f, defines: {...def}, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: st === 'real', ...o}); m.uniforms = {...U, ...(u || {})}; this.own.push(m); return m; };
    const solid = {transparent: false, depthWrite: true, blending: THREE.NormalBlending};
    // 美漫的後製看畫布的 alpha 認人（小兵 1.2 以上、地面 0），差很多的地方就畫墨線。煙、火花、墨點只要把小兵的編號擦掉一小塊，那一塊就會被墨線圈成黑格子，所以一律不碰編號；
    // 只有大字、刀光、畫面邊框、黑白格這種整塊蓋住的才擦掉（字和刀面上不要透出後面的外框）。碎塊是實心的：最後畫，編號只加不減，在地上照樣有自己的墨線、在人身上不會圈黑
    const comic = this.comic = art?.look === 'comic', wipe = (v, f, o) => mat(v, f, {...(comic ? {blendDstAlpha: THREE.OneMinusSrcAlphaFactor} : {}), ...o}), chip = comic ? {...solid, blending: THREE.CustomBlending, blendDst: THREE.ZeroFactor, blendEquationAlpha: THREE.MaxEquation} : solid;
    this.spr = new Pool(scene, quad(), mat(SPR_V, SPR_F), opt.sprites || 1536, 8, 32);
    this.pln = new Pool(scene, quad(), wipe(PLN_V, PLN_F, {polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2}), 128, comic ? 8 : 6, 20, comic ? 224 : 0);
    this.deb = new Pool(scene, chunkGeo(), mat(DEB_V, DEB_F, chip), 256, 6, comic ? 2 : 0);
    this.arw = new Pool(scene, arrowGeo(L), mat(ARW_V, DEB_F, solid), 128, 4, 0);
    const sg = new THREE.InstancedBufferGeometry(), sp = [], si = []; for (let i = 0; i <= 6; i++) sp.push(i / 6, -1, 0, i / 6, 1, 0); for (let i = 0; i < 6; i++) si.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setIndex(si); for (let i = 0; i < 4; i++) sg.setAttribute('a' + i, this.arw.geo.getAttribute('a' + i));
    this.stk = this._mesh(sg, mat(STK_V, STK_F), 31);
    this._initTrails(wipe); this._initText(wipe); this._initScreen(wipe);
    // 短暫光源：一開始就放好、亮度 0。中途增減燈會讓所有材質重新編譯而卡住，所以數量固定；想省就 lights:0（還有貼地光斑撐場）
    this.lights = Array.from({length: opt.lights ?? 1}, () => { const l = new THREE.PointLight(0xffffff, 0, 9, 1.8); l.userData = {t: 1, d: 1, p: 0}; l.name = 'fx'; scene.add(l); return l; });
    this.bodyMat = (fl, c0, c1) => mat(BODY_V, BODY_F, {u: {uC0: {value: v3(...rgb(c0))}, uC1: {value: v3(...rgb(c1))}, uK: {value: 0}, uFl: {value: fl}}, side: THREE.FrontSide, ...(fl ? solid : {})});
    this.mFlash = st === 'real' ? this.bodyMat(1, ['#ffe6c4', 1.1], ['#c98a5c', .45]) : st === 'cel' ? this.bodyMat(1, '#ffffff', '#ffffff') : this.bodyMat(1, '#fff6da', '#f6c06a'); this.mFlash2 = st === 'cel' ? this.bodyMat(1, L.line, L.line) : this.mFlash;
    this.flashed = []; this.ghosts = []; this.gsrc = new WeakMap(); this.em = []; this.q = []; this.warns = []; this.pools = []; this.recent = 0; this.pw = {}; this.cw = {t: -9, brk: -9, n: 0, it: null}; this.ht = {x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, t: -9, kt: -9, k: ''}; this.kk = ''; this.kt = -9; this._presets();
    this.cam = {x: 0, y: 0, z: 0, roll: 0, fov: 0, push: 0}; this.pn = {stop: 0, slow: 0, slowK: 1, sh: 0, shT: 0, shD: 1, hz: 30, ps: 0, pT: 0, pD: 1, fov: 0, kick: v3(), kT: 0, spent: []}; this.stats = {sprites: 0, debris: 0, draws: 0};
  }
  _mesh(g, m, o) { const k = new THREE.Mesh(g, m); k.frustumCulled = false; k.renderOrder = o; k.visible = false; k.name = 'fx'; k.userData.artSkip = true; this.scene.add(k); return k; }

  // ── 粒子種類。life/size 是範圍，s1 結尾倍率，er 侵蝕起訖，hot：0 一般、1 發光、2 先火後煙；soft>0 會飄且貼地柔化，<0 往鏡頭靠
  _presets() {
    const L = this.pal, st = this.style, G = -15, k = (o, real = {}, cel = {}, paint = {}) => { const q = {tile: [0], life: [.3, .3], size: [.3, .3], s1: 1, g: 0, drag: 0, bounce: 0, stretch: 0, ease: 1, spin: 0, add: 0, alpha: 1, er: [0, 1], hot: 0, soft: 0, ...o, ...{real, cel, paint}[st]}; q.c0 = rgb(q.c0); q.c1 = rgb(q.c1); return q; };
    const SP = {c0: L.spark, c1: L.sparkLow, hot: 1}, DU = {c0: L.dust[0], c1: L.dust[1]}, SM = [T.SMOKE, T.SMOKE2];
    this.K = {
      flash: k({...SP, tile: [T.STAR], life: [.1, .12], size: [1, 1], s1: 1.45, ease: 3, soft: -.45, er: [0, .7]}, {add: 1, alpha: .62, size: [.9, .9], er: [0, .35], life: [.085, .11]}, {life: [.17, .2], s1: 1.25, er: [0, .92]}, {life: [.17, .2], s1: 1.3, er: [0, .95]}),
      core: k({...SP, tile: [T.GLOW], life: [.1, .12], size: [.45, .45], s1: 1.7, ease: 2, soft: -.4, er: [0, .8]}, {add: 1, alpha: .19, size: [.36, .36], life: [.12, .15], er: [0, .2]}, {life: [.1, .1], size: [.22, .22], er: [.1, .95]}, {life: [.12, .14], size: [.17, .17]}),
      cut: k({tile: [T.CUT], life: [.13, .15], size: [.05, .05], s1: .15, stretch: -20, ease: 1.6, c0: L.cut, c1: L.cutLow, hot: 1, soft: -.5, er: [0, .2]}, {add: 1}, {life: [.2, .2], size: [.1, .1], s1: .15, stretch: -11, er: [0, .1]}, {life: [.2, .22], size: [.11, .11], s1: .4, stretch: -8.5, er: [0, .75]}),
      spark: k({...SP, tile: [T.SPARK], life: [.22, .62], size: [.01, .019], s1: .35, g: G, drag: 1.6, bounce: .38, stretch: .024, er: [0, .3]}, {add: 1}, {size: [.03, .05], stretch: .026, s1: .1, life: [.2, .42], drag: 2.4, er: [0, .1]}, {size: [.035, .06], stretch: .016, s1: .5, life: [.25, .5], drag: 2, er: [0, .6]}),
      line: k({...SP, tile: [T.SPARK], life: [.1, .18], size: [.014, .024], s1: .2, drag: 5, stretch: .05, er: [0, .4]}, {add: .9, alpha: .8}, {size: [.035, .06], stretch: .055, s1: .05}, {size: [.045, .075], stretch: .035, s1: .4, er: [0, .8]}),
      ember: k({...SP, tile: [T.GLOW], life: [.6, 1.4], size: [.018, .034], s1: .2, g: 1.2, drag: 1.8, soft: 1.6, er: [0, .2], c0: L.fire[0], c1: L.fire[1]}, {add: 1}, {tile: [T.SHARD], size: [.025, .045], life: [.5, .9]}, {tile: [T.SHARD], size: [.03, .05], life: [.5, 1], spin: 3}),
      puff: k({...DU, tile: SM, life: [.4, .75], size: [.16, .26], s1: 2.7, ease: 2.6, drag: 5, spin: 1, soft: .5, er: [.05, .55]}, {alpha: .34}, {life: [.3, .48], s1: 1.9, size: [.12, .2], er: [0, .97], spin: 2, alpha: .92}, {tile: [T.WISP, T.SMOKE], life: [.4, .65], s1: 2, size: [.12, .2], er: [.02, .95], spin: .6, alpha: .62}),
      dust: k({...DU, tile: SM, life: [.8, 1.5], size: [.3, .5], s1: 2.7, ease: 2.4, g: .25, drag: 2.6, spin: .8, soft: .8, er: [.05, .6]}, {alpha: .3}, {life: [.45, .8], s1: 1.8, size: [.2, .34], er: [0, .97], spin: 1.6, alpha: .92}, {tile: [T.WISP, T.SMOKE], life: [.7, 1.15], s1: 1.9, size: [.24, .4], er: [.02, .97], alpha: .58, spin: .6}),
      wisp: k({...DU, tile: [T.WISP], life: [.5, .9], size: [.16, .28], s1: 2.4, ease: 2, drag: 3, stretch: -1.8, soft: .3, er: [0, .6]}, {alpha: .36}, {life: [.35, .5], er: [0, .95], s1: 1.8}, {er: [0, .95], s1: 1.9}),
      smoke: k({tile: SM, life: [1.4, 2.6], size: [.5, .8], s1: 2.6, ease: 2, g: 1.1, drag: 1.1, spin: 1, soft: .9, c0: L.smoke[0], c1: L.smoke[1], er: [.02, .75]}, {alpha: .5}, {life: [.7, 1.2], s1: 1.6, size: [.36, .6], er: [0, .97]}, {life: [.9, 1.5], s1: 1.7, size: [.36, .6], er: [.02, .97], alpha: .8}),
      fball: k({tile: SM, life: [.6, 1.1], size: [.42, .7], s1: 2.5, ease: 4, g: 1.6, drag: 3.4, spin: 1.4, soft: .6, c0: L.fire[0], c1: L.fire[1], hot: 2, er: [0, .72]}, {add: .12, alpha: .95, size: [.36, .6]}, {life: [.5, .95], s1: 1.8, size: [.36, .6], er: [0, .95]}, {life: [.5, .95], s1: 1.8, size: [.36, .6], er: [0, .95]}),
      flame: k({tile: [T.FLAME, T.FLAME2], life: [.35, .65], size: [.2, .3], s1: .75, g: 1.5, drag: .6, stretch: -1.7, c0: L.fire[0], c1: L.fire[1], hot: 1, soft: .15, er: [0, .75]}, {add: .35, alpha: .8, c0: ['#ffa03c', 1.15], c1: ['#d93a06', .75]}, {life: [.32, .5], er: [0, .97], size: [.22, .34]}, {life: [.36, .58], er: [0, .95], size: [.24, .36]}),
      splat: k({tile: [T.SPLAT], life: [.22, .32], size: [.2, .28], s1: 1.8, ease: 3.5, soft: -.35, c0: L.ink[1], c1: L.ink[0], er: [.02, .85]}, {alpha: .9}),
      drop: k({tile: [T.DROP], life: [.35, .7], size: [.016, .034], s1: .5, g: G, drag: .8, bounce: .12, stretch: .02, c0: L.ink[1], c1: L.ink[0], er: [0, .3]}, {}, {size: [.03, .055]}, {size: [.03, .055]}),
      inkUp: k({tile: [T.DROP, T.GLOW], life: [.5, 1.1], size: [.03, .07], s1: .2, g: 1.6, drag: 1.6, stretch: .02, soft: 1.8, c0: L.ink[1], c1: L.ink[0], er: [0, .4]}),
      cloth: k({tile: [T.SHARD], life: [.5, 1.1], size: [.025, .05], s1: .6, g: -6, drag: 3.5, spin: 14, c0: L.cloth, c1: L.ink[1], er: [0, .4]}),
      leaf: k({tile: [T.LEAF], life: [.9, 1.7], size: [.05, .09], s1: .5, g: .8, drag: 1.4, spin: 7, soft: 1.6, c0: L.heal[0], c1: L.heal[1], er: [0, .7]}, {add: .45}),
      mote: k({tile: [T.MOTE], life: [.45, 1], size: [.07, .15], s1: .2, g: 1, drag: 1.6, soft: .8, c0: L.gold[0], c1: L.gold[1], hot: 1, er: [0, .3]}, {add: 1}, {size: [.1, .2]}, {size: [.08, .15], er: [0, .7]}),
      cross: k({...SP, tile: [T.MOTE], life: [.24, .26], size: [.55, .55], s1: .35, ease: .6, soft: -.6, er: [0, .2]}, {add: 1}, {}, {er: [0, .5]}),
      beam: k({tile: [T.BEAM], life: [.6, .9], size: [.2, .32], s1: .25, stretch: -6, ease: 1.2, c0: L.gold[0], c1: L.gold[1], hot: 1, er: [0, .25]}, {add: 1, alpha: .5}, {size: [.14, .24], er: [0, .4]}, {er: [0, .85], size: [.18, .28]}),
      ring: k({...SP, tile: [T.RING], life: [.18, .22], size: [.28, .28], s1: 3.2, ease: 2.6, soft: -.4, er: [0, .55]}, {add: .9, alpha: .12}, {er: [0, .95]}, {er: [0, .95]}),
      gust: k({tile: [T.SPARK], life: [.3, .5], size: [.014, .028], s1: .4, drag: 1.4, stretch: .06, c0: L.wind[0], c1: L.wind[1], er: [0, .5]}, {add: .5, alpha: .45}, {size: [.022, .04], er: [0, .2]}, {size: [.028, .05], er: [0, .8]})
    };
    if (this.comic) for (const k of ['puff', 'dust', 'smoke', 'fball']) this.K[k].big = true;
    const c = this.col = {}; for (const k of ['dust', 'gold', 'heal', 'fire', 'wind', 'slash', 'ink', 'text', 'smoke']) c[k] = L[k].map(rgb); for (const [k, v] of [['spark', 'spark'], ['low', 'sparkLow'], ['danger', 'danger'], ['line', 'line']]) c[k] = rgb(L[v]); this.cnt = {real: 1, cel: .55, paint: .55}[st]; this.dCol = {metal: rgb(L.metal), wood: rgb(L.wood), stone: rgb(L.stone), cloth: rgb(L.cloth)};
    // 五種提示色：青橙金白紅，三種美術都分得開
    this.tint = {gold: rgb(L.weak || '#ffc83a'), red: rgb('#ff3a24'), cyan: rgb('#5fe0f0'), orange: rgb('#ff8c2a'), white: rgb('#ffffff'), green: rgb('#7be07a')};
  }

  // ── 底層：一顆粒子／一片平面／一塊碎屑。不產生垃圾物件，遊戲也可以直接叫 ──
  p(k, x, y, z, vx = 0, vy = 0, vz = 0, sz = 1, lf = 1, dl = 0, c0 = k.c0, c1 = k.c1, rot = R() * TAU) {
    let life = rr(k.life[0], k.life[1]) * lf, a = this.spr.a, i; const s = rr(k.size[0], k.size[1]) * sz, b = this.t + dl;
    // 美漫的大團煙：平面那一池本來就在畫（而且會畫到煙散掉）才搬過去，所以不會多一次繪製；差一點點就讓煙早點散。小煙粒不搬
    if (k.big && s * k.s1 > BIG && this.pln.dead - b > life * .6) { life = Math.min(life, this.pln.dead - b); a = this.pln.a; i = this.pln.slotB(); } else i = this.spr.slot(b + life);
    a[i++] = x; a[i++] = y; a[i++] = z; a[i++] = b; a[i++] = vx; a[i++] = vy; a[i++] = vz; a[i++] = life; a[i++] = k.g; a[i++] = k.drag; a[i++] = this.gy; a[i++] = k.bounce;
    a[i++] = s; a[i++] = s * k.s1; a[i++] = k.stretch; a[i++] = k.ease; a[i++] = k.soft > .2 && this.style !== 'paint' ? (rot - Math.PI) * .2 : rot; a[i++] = k.spin * (R() - .5) * 2; a[i++] = k.tile[R() * k.tile.length | 0]; a[i++] = R();
    a[i++] = c0[0]; a[i++] = c0[1]; a[i++] = c0[2]; a[i++] = k.add; a[i++] = c1[0]; a[i++] = c1[1]; a[i++] = c1[2]; a[i++] = k.alpha; a[i++] = k.er[0]; a[i++] = k.er[1]; a[i++] = k.hot; a[i++] = k.soft;
  }
  plane(kind, x, y, z, nx, ny, nz, s0, s1, life, c0, c1, dl = 0, ease = 3, roll = R() * TAU, box = 0, mk = -1, ang = 0, fm = 0) {
    // 大片貼地的東西最吃顯示卡：同一瞬間（0.22 秒內）每種只放前幾片，三十下一起打時後面的看不出差別
    const top = BUDGET[kind]; if (top) { const l = this.pw[kind] ||= []; while (l.length && this.t - l[0] > .22) l.shift(); if (l.length >= top) return -1; l.push(this.t); }
    const a = this.pln.a, b = this.t + dl; let i = this.pln.slot(b + life); const at0 = i; a[i++] = x; a[i++] = y; a[i++] = z; a[i++] = b; a[i++] = nx; a[i++] = ny; a[i++] = nz; a[i++] = roll; a[i++] = s0; a[i++] = s1; a[i++] = ease; a[i++] = life;
    a[i++] = c0[0]; a[i++] = c0[1]; a[i++] = c0[2]; a[i++] = kind; a[i++] = c1[0]; a[i++] = c1[1]; a[i++] = c1[2]; a[i++] = R(); a[i++] = box; a[i++] = mk; a[i++] = ang; a[i++] = fm; if (this.comic) a.fill(0, i, i + 8); return at0;
  }
  // shape：0 碎石 1 木條 2 半面盾；加 10 是翹起的石板
  chunk(col, x, y, z, vx, vy, vz, sx, sy, sz, life, dl = 0, heat = 0, shape = 0, ax = R() - .5, ay = R() - .5, az = R() - .5, spin = rr(8, 26)) {
    const a = this.deb.a, b = this.t + dl, j = .82 + R() * .36; let i = this.deb.slot(b + life); a[i++] = x; a[i++] = y; a[i++] = z; a[i++] = b; a[i++] = vx; a[i++] = vy; a[i++] = vz; a[i++] = life; a[i++] = -17; a[i++] = .5; a[i++] = this.gy; a[i++] = .36;
    a[i++] = sx; a[i++] = sy; a[i++] = sz; a[i++] = shape; a[i++] = ax || .01; a[i++] = ay; a[i++] = az; a[i++] = spin; a[i++] = col[0] * j; a[i++] = col[1] * j; a[i++] = col[2] * j; a[i++] = this.style === 'real' ? heat : heat * .18;
  }
  cone(x, y, z, sp) { const l = Math.hypot(x, y, z) || 1; let a = x / l + (R() + R() - 1) * sp, b = y / l + (R() + R() - 1) * sp, c = z / l + (R() + R() - 1) * sp; const m = 1 / (Math.hypot(a, b, c) || 1); this.dx = a * m; this.dy = b * m; this.dz = c * m; }
  ground(x, z) { return this.gy = this.opt.ground ? this.opt.ground(x, z) : 0; }
  // 同一瞬間越多命中、離鏡頭越遠，每個命中的粒子就越少：畫面一樣滿，手機不會爆
  load(p) { this.recent++; this.ground(p.x, p.z); return cl(1.12 - this.recent * .075, .3, 1) * (this.camera.position.distanceTo(p) > 22 ? .5 : 1); }
  after(s, fn) { this.q.push({t: this.t + s, fn}); }

  // ───────────── 命中 ─────────────
  /** hit(點, 法線方向, 等級1~5, 材質, {dir 武器行進方向, target 受擊者模型(閃白), crit 弱點(金色), color:[亮,暗], ink:true 地面墨痕, ch 跳出的字}) */
  hit(p, n, level = 1, mat = 'flesh', o = {}) {
    const L = cl(Math.round(level), 1, 5), q = this.load(p), K = this.K, S0 = [0, .5, .72, 1, 1.4, 1.8][L], cn = this.cnt * q, {x, y, z} = p; A.copy(n).normalize(); const nx = A.x, ny = A.y, nz = A.z;
    if (o.dir) B.copy(o.dir).normalize(); else B.set(-nx, -ny, -nz); const fx = B.x, fy = B.y, fz = B.z, hard = mat === 'armor' || mat === 'stone' || mat === 'shield', blunt = mat === 'blunt', wood = mat === 'wood';
    const warm = o.crit ? this.col.gold : o.color ? o.color.map(rgb) : null, c0 = warm?.[0] || this.col.spark, c1 = warm?.[1] || this.col.low, sx = fx * .85 + nx * .5, sy = fy * .85 + ny * .5 + .28, sz = fz * .85 + nz * .5;   // 火花順著刀勢、從表面彈開
    // 第一拍（當格）：星芒閃光＋刀痕
    const fk = (q < .5 ? .72 : 1) * (L < 4 ? 1 : this.style === 'cel' ? .9 : .66); this.p(K.flash, x, y, z, 0, 0, 0, S0 * (hard ? 1.05 : wood ? .55 : .85) * fk, 1, 0, c0, c1); this.p(K.core, x, y, z, 0, 0, 0, S0 * fk * (wood ? .5 : 1), 1, 0, c0, c1);
    if (o.dir && !blunt && mat !== 'stone') { this.p(K.cut, x, y, z, fx, fy, fz, S0 * 1.1, 1, 0, c0, c1); if (L >= 4) this.p(K.cut, x, y, z, fy, -fx, fz, S0 * .85, 1, .05, c0, c1); }
    if (L >= 2 && q > .4) { this.plane(PLN.RING, x + nx * .06, y + ny * .06, z + nz * .06, nx, ny, nz, .08, S0 * 1.1, .16 + L * .03, c0, c1, .015); if (L >= 4) this.plane(PLN.RING, x, y, z, fx, fy, fz, .2, S0 * 1.9, .34, c0, c1, .07); }
    // 第二拍：沿受力方向噴火花、直線、碎屑
    let m = blunt ? 0 : [0, 17, 20, 26, 38, 50][L] * (hard ? 1.15 : wood ? .25 : .7) * cn, sp = 4.2 + L * 1.6;
    for (let i = 0; i < m; i++) { this.cone(sx, sy, sz, .58); const v = sp * (.3 + R() * R() * 1.2); this.p(K.spark, x, y, z, this.dx * v, this.dy * v, this.dz * v, .8 + L * .1, 1, R() * .02, c0, c1); }
    m = [0, 2, 4, 7, 10, 14][L] * cn; for (let i = 0; i < m; i++) { this.cone(fx, fy, fz, .32); const v = (9 + L * 3.5) * (.5 + R() * .6); this.p(K.line, x, y, z, this.dx * v, this.dy * v, this.dz * v, .7 + L * .14, 1, .01 + R() * .03, c0, c1); }
    if (mat === 'flesh') { this.p(K.splat, x + fx * .1, y + fy * .1, z + fz * .1, fx, fy, fz, S0 * .95, 1, .02); this.ink(p, B, 3 + L * 4 * cn, 3 + L * 1.1, .8 + L * .1); }   // 沒有血：打出墨
    if (mat === 'flesh' || blunt) for (let i = 0; i < (blunt ? 3 : 1) + L * .6; i++) { this.cone(fx, .4, fz, .8); this.p(K.cloth, x, y, z, this.dx * 4, this.dy * 4, this.dz * 4, 1, 1, .02); }
    if (hard || wood) this.debris(p, B.set(fx * .6 + nx * .5, fy * .5 + ny * .4 + .5, fz * .6 + nz * .5), Math.max(2, [0, 4, 6, 9, 13, 18][L] * (wood ? 1.5 : mat === 'stone' ? 1.3 : .7) * q), 2.4 + L * .9, mat, 1 + L * .16);
    // 第三拍：灰塵往後推；重擊帶起地面
    m = Math.max(q < .5 ? 0 : 1, [0, 1, 2, 3, 5, 7][L] * q * (mat === 'stone' || wood || blunt ? 1.5 : 1)); for (let i = 0; i < m; i++) { this.cone(fx, fy + .2, fz, .55); const v = (1.5 + L) * (.4 + R() * .9); this.p(K.puff, x, y, z, this.dx * v, this.dy * v, this.dz * v, .5 + L * .18, .8 + L * .1, .03 + R() * .03); }
    if (L >= 3 && y - this.gy < 2.4 && o.floor !== false) { this.dustRing(p, S0 * 1.3, .05, q); if (o.ink !== false && L >= 3) this.inkMark(p, {dir: v3(fx, fy, fz), r: S0 * 1.15}); if (L >= 4) this.crack(p, {r: S0 * .95, level: L - 2, dl: .04}); }
    this.light(p, L, .5, c0); if (L >= 2) this.punchAt(p, .1 + L * .12);
    if (o.target) this.flash(o.target, feel(L).flash); if (o.crit) this._crit(p, o.crit === 'break'); if (o.ch) this.char(o.ch, p, {level: L, i: o.i, n: o.n}); this._at(p, fx, fy, fz); if (L >= 3 && q > .4) this._accent(L > 3 ? 'finish' : 'heavy'); if (L >= 4) this.screen({flash: L === 5 ? .4 : .22, lines: L === 5 ? 1 : .6, dur: .18 + L * .03, impact: L === 5, at: p, color: c0});
  }
  // 打中弱點的字：0.6 秒內只跳一次「破！」，後面連著打中的併成一個小字「3連」（原地換數字，不會疊一堆）；停手 0.6 秒後再打中才又跳「破！」。
  // 真正的破防（crit: 'break'，或 boom('破')）不受這個限制：字比較大、停比較久，小字讓開；連數從破防後重新數，大字還在的時候打中的也算
  _crit(p, brk) {
    const w = this.cw, on = this.rt - w.t < .6; w.t = this.rt; if (brk) { this._broke(); this.word('破！', v3(p.x, p.y + .62, p.z), {color: 'gold', size: .95, hold: .6, minPx: 52}); return; } if (this.rt < w.brk) { w.n = on ? w.n + 1 : 1; return; } if (!on) { w.n = 1; w.it = null; this.word('破！', v3(p.x, p.y + .62, p.z), {color: 'gold', size: .5}); return; }
    w.n = Math.min(99, w.n + 1); C.setFromMatrixColumn(this.camera.matrixWorld, 0).multiplyScalar(.5); const q = v3(p.x + C.x, p.y + .2, p.z + C.z), s = w.n + '連'; if (w.it && this.items.includes(w.it)) { for (const c of s) this._glyph(c); w.it.w = [...s]; w.it.p.copy(q); w.it.t = Math.min(w.it.t, .05); } else w.it = this.word(s, q, {color: 'gold', size: .26, hold: .35, minPx: 20});
  }
  _broke() { const w = this.cw; if (w.it) this.items = this.items.filter(i => i !== w.it); w.it = null; w.n = 0; w.brk = this.rt + .7; w.t = this.rt; }
  // ── 三種大場面一眼分得出來（只有美漫）：重擊＝暖橘、一大顆星芒和粗短線往外炸；終結技＝黑墨潑開、黑邊白刀痕交叉、金點、黑白一格；完美格擋＝冷青色十字光和同心圓，沒有灰塵也沒有墨 ──
  // 全部放在火花那一池（剛打中，那一池一定正在畫），不會多一次繪製。kind：'heavy'｜'finish'｜'parry'
  _accent(kind, h = this.ht) {
    this.kk = kind; this.kt = this.rt; if (!this.comic || this.rt - h.t > .25 || h.k === kind && h.kt === this.rt) return; h.k = kind; h.kt = this.rt; const K = this.K, {x, y, z, dx, dy, dz} = h, T = this.tint, dl = .02;
    if (kind === 'parry') { const c = T.cyan, w = T.white; this.p(K.cross, x, y, z, 0, 0, 0, 2.3, .8, 0, w, c, 0); this.p(K.cross, x, y, z, 0, 0, 0, 1.1, .9, dl, w, c, .785); this.p(K.ring, x, y, z, 0, 0, 0, 1.7, 1.2, 0, w, c); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; C.setFromMatrixColumn(this.camera.matrixWorld, 0).multiplyScalar(Math.cos(a)); D.setFromMatrixColumn(this.camera.matrixWorld, 1).multiplyScalar(Math.sin(a)); C.add(D).multiplyScalar(i % 3 ? 6 : 10); this.p(K.line, x, y, z, C.x, C.y, C.z, i % 3 ? 1 : 1.5, 1.3, dl, w, c); } return; }
    if (kind === 'heavy') { const w = this.col.gold[0], c = T.orange; this.p(K.flash, x, y, z, 0, 0, 0, 1.5, 1.1, dl, w, c); for (let i = 0; i < 9; i++) { this.cone(dx, dy + .15, dz, .75); const v = 9 + R() * 7; this.p(K.line, x, y, z, this.dx * v, this.dy * v, this.dz * v, 2.1, 1.3, dl, w, c); } return; }
    const w = T.white, b = this.col.line, l = this.col.gold; this.p(K.splat, x, y, z, dx, dy, dz, 2, 1.5, 0); this.p(K.cut, x, y, z, dx, dy, dz, 2.7, 1.5, dl, w, b); this.p(K.cut, x, y, z, -dz, .9 - dy, dx, 1.9, 1.4, dl * 2, w, b); this.p(K.flash, x, y, z, 0, 0, 0, 1.25, 1.2, dl, l[0], T.red); this.ink(h, D.set(dx, dy, dz), 7, 7, 1.5); for (let i = 0; i < 9; i++) { this.cone(dx, .5, dz, 1); const v = 4 + R() * 5; this.p(K.mote, x, y, z, this.dx * v, this.dy * v, this.dz * v, 1.3, 1, dl, l[0], l[1]); }
  }
  _at(p, dx, dy, dz) { const h = this.ht; if (h.t === this.rt) return h; h.x = p.x; h.y = p.y; h.z = p.z; h.dx = dx; h.dy = dy; h.dz = dz; h.t = this.rt; h.k = ''; return h; }   // 記住這一格第一個打中的地方，大字晚一點叫也知道要炸在哪
  /** 碎屑：mat wood|stone|armor|shield */
  debris(p, dir, n, v0, mat, k = 1, sp = .6) { const {x, y, z} = dir, b = this.style === 'real' ? 1 : 1.3; for (let i = 0; i < n; i++) { this.cone(x, y, z, sp); const v = v0 * (.4 + R()), s = (.014 + R() * .026) * k * b, w = mat === 'shield' ? (R() < .6 ? 'wood' : 'armor') : mat, d = [p.x, p.y, p.z, this.dx * v, this.dy * v, this.dz * v];
    if (w === 'wood') this.chunk(this.dCol.wood, ...d, s * 1.1, s * .32, s * (1.8 + R() * 2.2), 1.2 + R() * .8); else if (w === 'stone') this.chunk(this.dCol.stone, ...d, s * 1.4, s * 1.05, s * 1.2, 1.2 + R() * .8); else this.chunk(this.dCol.metal, ...d, s * 1.2, s * .22, s * 1.5, 1 + R() * .6, 0, .8); } }
  ink(p, dir, n, v0 = 4, sz = 1) { for (let i = 0; i < n; i++) { this.cone(dir.x, dir.y + .35, dir.z, .5); const v = v0 * (.4 + R()); this.p(this.K.drop, p.x, p.y, p.z, this.dx * v, this.dy * v, this.dz * v, sz * (.6 + R() * .8), 1, .02); } }
  dustRing(p, r, dl = 0, q = 1) { const g = this.gy + .03, c = this.col.dust; this.plane(PLN.WAVE, p.x, g, p.z, 0, 1, 0, r * .3, r * 1.7, .42, c[0], c[1], dl); const n = Math.max(q < .5 ? 2 : 4, 8 * r * q); for (let i = 0; i < n; i++) { const a = i / n * TAU + R() * .4, v = 2.6 + r * 1.7 * R(); this.p(this.K.puff, p.x + Math.cos(a) * r * .3, g + .08, p.z + Math.sin(a) * r * .3, Math.cos(a) * v, .5 + R() * .5, Math.sin(a) * v, .6 + r * .2, 1.1, dl); } }
  /** 地面墨痕（重擊和成語收招），留 3 秒 */
  inkMark(p, {dir = null, r = 1, life = 3} = {}) { const g = this.ground(p.x, p.z) + .012, c = this.style === 'cel' && this.art?.U?.uSil?.value > .5 ? (this._inkN ||= [rgb('#8f83d6'), rgb('#4c4196')]) : this.col.ink, a = dir ? Math.atan2(dir.x, dir.z) : R() * TAU; this.plane(PLN.INK, p.x + (dir ? dir.x * r * .5 : 0), g + R() * .006, p.z + (dir ? dir.z * r * .5 : 0), 0, 1, 0, r * .85, r * 1.35, life, c[0], c[1], .02, 1, this._roll(a), 1); }
  // 平面的 roll：讓它的 +y 對準地面角度 a（a＝atan2(x,z)）
  _roll(a) { return a; }
  /** 擊殺：墨點爆開＋塵土一圈，cloth 給顏色就飛出頭巾 */
  kill(p, dir = UP, {level = 2, cloth = '#ffbf32'} = {}) { const q = this.load(p); this.p(this.K.splat, p.x, p.y, p.z, 0, 0, 0, 1.1 + level * .25, 1.3); this.ink(p, dir, (10 + level * 5) * q, 4.5, 1.3); const g = v3(p.x, this.gy, p.z); this.dustRing(g, .9 + level * .15, .08, q); if (cloth) { const c = rgb(cloth); for (let i = 0; i < 2; i++) this.p(this.K.cloth, p.x, p.y + .5, p.z, dir.x * 3 + rr(-1, 1), rr(3, 5), dir.z * 3 + rr(-1, 1), i ? 1.6 : 2.6, 1.3, 0, c, c); } }
  /** 敵人倒下後散成墨點：從模型表面真的位置冒出來。叫完就可以把模型淡出或移除 */
  inkOut(obj, {n = 42, dur = .5} = {}) { const ms = []; obj.updateWorldMatrix(true, true); obj.traverse(m => { if (m.isMesh && m.visible && m.name !== 'fx' && !m.userData.artOutline) ms.push(m); }); if (!ms.length) return; this.load(at(obj, D)); const soft = this.style === 'cel' ? ['#8f83d8', '#4a3f7c'] : this.style === 'real' ? ['#3a2c26', '#0c0909'] : ['#6d5678', '#2a2338'], i0 = rgb(soft[0]), i1 = rgb(soft[1]); this.ghost(obj, {life: dur + .15, colors: soft}); const tot = ms.reduce((s, m) => s + m.geometry.attributes.position.count, 0);
    for (let i = 0; i < n; i++) { let k = R() * tot | 0, m = ms[0]; for (m of ms) { const c = m.geometry.attributes.position.count; if (k < c) break; k -= c; } m.getVertexPosition(k, A).applyMatrix4(m.matrixWorld); this.p(this.K.inkUp, A.x, A.y, A.z, rr(-.5, .5), rr(.2, 1.2), rr(-.5, .5), 1.35, 1, R() * dur, i0, i1); if (i % 6 === 0) this.p(this.K.splat, A.x, A.y, A.z, 0, 0, 0, .8, 2, R() * dur * .6, i0, i1); } }
  /** 盾被劈成兩半飛開 */
  shieldBreak(p, dir, {r = .42, color = null} = {}) { const q = this.load(p), c = color ? rgb(color) : this.dCol.wood, L = Math.hypot(dir.x, dir.z) || 1, dx = dir.x / L, dz = dir.z / L; for (const s of [1, -1]) this.chunk(c, p.x + dz * .1 * s, p.y, p.z - dx * .1 * s, dx * 2.6 + dz * 3.2 * s, 3.6 + R(), dz * 2.6 - dx * 3.2 * s, r * s, r, r, 2.2, 0, 0, 2, .3 * s, .8 * s, .5, 6 + R() * 3); this.hit(p, v3(-dx, .1, -dz), 3, 'shield', {dir: v3(dx, -.3, dz), ink: false}); this.debris(p, v3(dx * .6, .7, dz * .6), 14 * q, 5, 'shield', 1.7, .9); }
  /** 骨牌：被打飛的人撞到另一個人，或踢擊命中 */
  bump(p, dir, level = 2) { this.hit(p, v3(-dir.x, -dir.y, -dir.z), level, 'blunt', {dir}); }

  /** 地裂：{r 半徑, level 1~3, dir 往前一路裂開, life} */
  crack(p, {r = 1.6, level = 2, dir = null, dl = 0, life = 3.6} = {}) {
    const g = this.ground(p.x, p.z), c = this.dCol.stone, K = this.K, one = (x, z, r, dl) => { this.plane(PLN.CRACK, x, g + .015 + R() * .008, z, 0, 1, 0, r * 1.15, r * 1.15, life, this.col.dust[1], c, dl); const n = Math.round((3 + level * 2.5) * Math.min(1.3, r));
      for (let i = 0; i < n; i++) { const a = i / n * TAU + R() * .7, q = r * (.3 + R() * .42), s = (.07 + R() * .1) * (.6 + r * .35); this.chunk(c, x + Math.cos(a) * q, g + s * .12, z + Math.sin(a) * q, 0, 0, 0, s * 1.6, s * .45, s * 1.1, life * (.75 + R() * .2), dl + q * .05, 0, 10, -Math.sin(a), 0, Math.cos(a), -rr(.35, .9)); }
      for (let i = 0; i < n * 1.6; i++) { const a = R() * TAU, q = r * R() * .6, s = .012 + R() * .034; this.chunk(c, x + Math.cos(a) * q, g + .05, z + Math.sin(a) * q, Math.cos(a) * rr(.4, 1.8), rr(2.2, 3.4 + level), Math.sin(a) * rr(.4, 1.8), s * 1.3, s, s * 1.1, 1.3 + R() * .8, dl + q * .04); }
      for (let i = 0; i < 3 + level; i++) { const a = R() * TAU, q = r * R() * .5; this.p(K.dust, x + Math.cos(a) * q, g + .1, z + Math.sin(a) * q, Math.cos(a) * 1.4, .8 + R() * 1.2, Math.sin(a) * 1.4, .45 + r * .2, .9, dl + q * .05); } };
    if (dir) { const l = Math.hypot(dir.x, dir.z) || 1, ax = dir.x / l, az = dir.z / l; for (let i = 0; i < 4; i++) one(p.x + ax * r * i * 1.05 + rr(-.1, .1), p.z + az * r * i * 1.05 + rr(-.1, .1), r * (.75 + i * .12), dl + i * .075); } else { one(p.x, p.z, r, dl); this.plane(PLN.WAVE, p.x, g + .03, p.z, 0, 1, 0, r * .3, r * 2.1, .5, this.col.dust[0], this.col.dust[1], dl); }
  }

  // ───────────── 格擋、預兆 ─────────────
  /** block(武器相碰點, 朝敵人的方向, 等級1~4, {dir 刀身方向, target}) */
  block(p, n, level = 2, o = {}) {
    const q = this.load(p), K = this.K, L = cl(level, 1, 4); A.copy(n).normalize(); const nx = A.x, ny = A.y, nz = A.z; const re = this.style === 'real' ? .6 : 1; this.p(K.flash, p.x, p.y, p.z, 0, 0, 0, (.4 + L * .12) * re); this.p(K.core, p.x, p.y, p.z, 0, 0, 0, (.7 + L * .12) * re); this.plane(PLN.RING, p.x, p.y, p.z, nx, ny, nz, .08, .5 + L * .2, .2, this.col.spark, this.col.low);
    B.crossVectors(A, UP).normalize(); if (o.dir) B.copy(o.dir).normalize(); const bx = B.x, by = B.y, bz = B.z, m = (26 + L * 14) * this.cnt * q; this.p(K.cut, p.x, p.y, p.z, bx, by, bz, .55 + L * .1, 1.2);   // 刀刃貼著盾面刮出一條亮線
    for (let i = 0; i < m; i++) { const s = i % 2 ? 1 : -1; this.cone(bx * s * .9 + nx * .55, by * s * .9 + ny * .5 + .55, bz * s * .9 + nz * .55, .55); const v = (3.5 + L * 1.5) * (.25 + R() * R() * 1.3), o2 = rr(-.12, .12); this.p(K.spark, p.x + bx * o2, p.y + by * o2, p.z + bz * o2, this.dx * v, this.dy * v, this.dz * v, 1.05, 1.1, R() * .04); }
    for (let i = 0; i < 3; i++) this.p(K.puff, p.x - nx * .3, this.gy + .1, p.z - nz * .3, -nx * 2 + rr(-1, 1), .4, -nz * 2 + rr(-1, 1), .8); this.light(p, L, .4); this.punchAt(p, .2); if (o.target) this.flash(o.target, 45); this._at(p, -nx, -ny, -nz);
  }
  /** parry(點, 朝敵人的方向, {target})：完美格擋，一眼就和普通格擋不同 */
  parry(p, n, o = {}) {
    const q = this.load(p), K = this.K, {x, y, z} = p, c = this.col.slash, w = this.comic ? this.tint.white : this.col.spark, l = this.comic ? [this.tint.cyan, this.tint.cyan] : this.col.gold; A.copy(n).normalize(); const nx = A.x, ny = A.y, nz = A.z; const re = this.style === 'real' ? .42 : 1; this._at(p, -nx, -ny, -nz); this._accent('parry'); this.p(K.flash, x, y, z, 0, 0, 0, 1.4 * re, 1.3 * re); this.p(K.core, x, y, z, 0, 0, 0, 1.6 * re, 1.2 * re); this.p(K.cut, x, y, z, 1, .15, 0, 1.9, 1.8); this.p(K.cut, x, y, z, -.12, 1, 0, 1.15, 1.6, .02);   // 十字光
    this.plane(PLN.RING, x, y, z, nx, ny, nz, .1, 1.4, .3, w, l[1]); this.plane(PLN.RING, x, y, z, nx, ny, nz, .1, 2.5, .5, l[0], l[1], .07); this.plane(PLN.RING, x, y, z, nx, ny, nz, .1, 3.4, .6, w, l[1], .15); B.crossVectors(A, UP).normalize(); C.crossVectors(B, A);
    for (let i = 0; i < 52 * this.cnt * q; i++) { const a = R() * TAU, s = Math.cos(a), t = Math.sin(a), v = 5 + R() * 9; this.p(K.spark, x, y, z, (B.x * s + C.x * t) * v + nx * 2, (B.y * s + C.y * t) * v + 1.5, (B.z * s + C.z * t) * v + nz * 2, 1.25, 1.2, 0, w, l[1]); } for (let i = 0; i < 12 * this.cnt; i++) { this.cone(nx, ny, nz, 1.1); this.p(K.mote, x, y, z, this.dx * 4, this.dy * 4, this.dz * 4, 1.1, 1, R() * .12); }
    if (!this.comic) this.dustRing(p, 1.2, .04, .7); this.light(p, 5 * re, .5, l[1]); this.punchAt(p, .8); this.screen({flash: .22, lines: .45, dur: .24, at: p, color: l[0]}); if (o.target) this.flash(o.target, 90); if (o.ch) this.char(o.ch, p, {level: 4});
  }
  /** 預兆閃光：'block' 白色十字（可以擋，配 sfx 'ding'）；'danger' 紅色三角爆刺＋紅環（擋不住，配 sfx 'hum'）。形狀不同，色弱也分得出來 */
  tell(src, kind = 'block') { const p = at(src, v3()), K = this.K; this.ground(p.x, p.z); if (kind === 'block') { this.p(K.cross, p.x, p.y, p.z, 0, 0, 0, 1, 1, 0, this.tint.white, this.tint.white, 0); this.p(K.cross, p.x, p.y, p.z, 0, 0, 0, .55, 1.3, .06, this.tint.white, this.tint.white, .785); this.p(K.core, p.x, p.y, p.z, 0, 0, 0, .5, 1, 0, this.tint.white, this.tint.white); } else { const c = this.col.danger, d = [c[0] * .8, c[1] * .3, c[2] * .3]; for (let i = 0; i < 3; i++) this.p(K.cut, p.x, p.y, p.z, Math.cos(i * 2.094 + 1.57), Math.sin(i * 2.094 + 1.57), 0, 1, 2, 0, c, d); this.p(K.flash, p.x, p.y, p.z, 0, 0, 0, .8, 2.4, 0, c, d); this.p(K.ring, p.x, p.y, p.z, 0, 0, 0, 1.1, 2.2, 0, c, d); this.p(K.ring, p.x, p.y, p.z, 0, 0, 0, .8, 2.2, .12, c, d); } }
  /** 紅色預兆範圍。shape:'line'{len,w}｜'circle'{r}｜'fan'{r,ang 全角弧度}；time 幾秒後打下來（算世界時間：暫停會停、慢動作會慢，和出招判定同步；clock 給出招的人就跟那個人的時鐘走，他退場時圈圈自己收掉）；fill:'in' 由外往內填滿、'out' 由起點往外。
   *  回傳 {set(k 0~1) 改成自己控制進度, move(pos,dir), end()} */
  warn({shape = 'circle', pos, dir = null, r = 2, len = 6, w = 1.2, ang = Math.PI / 2, time = 1, fill = 'in', color = null, clock = null}) {
    const c = color ? rgb(color) : this.col.danger, hot = this.style === 'real' ? [2.6, 1.6, .9] : [1, .93, .75], me = this, P = this.pln, kind = {line: PLN.LINE, circle: PLN.CIRCLE, fan: PLN.FAN}[shape], d = v3(0, 0, 1); if (dir) d.set(dir.x, 0, dir.z).normalize(); const pose = (q, e) => { const m = shape === 'line' ? len / 2 : 0; return [q.x + e.x * m, me.ground(q.x, q.z) + .022, q.z + e.z * m]; }, [x, y, z] = pose(pos, d);
    const i = this.plane(kind, x, y, z, 0, 1, 0, shape === 'line' ? w / 2 : r, shape === 'line' ? len / 2 : r, time + .06, c, hot, 0, 1, this._roll(Math.atan2(d.x, d.z)), 1, -1, ang / 2, fill === 'in' ? 0 : 1), sig = P.a[i + 3], ck = clock?.clock || clock || this.scene.userData.worldClock, now = () => ck ? ck.t : me.wt, W = {i, sig, now, t0: now(), end: now() + time + .06, born: this.t}; if (clock?.clock && clock.on) W.un = clock.on('remove', () => { W.end = -1e9; me._warn(W); }); this.warns.push(W);
    const ok = () => P.a[i + 3] === sig && !W.off, h = {set(k) { if (ok()) { P.a[i + 21] = cl(k); W.end = now() + .5; me._warn(W); } }, move(q, e = d) { if (!ok()) return; d.set(e.x, 0, e.z).normalize(); const [x, y, z] = pose(q, d); P.a[i] = x; P.a[i + 1] = y; P.a[i + 2] = z; P.a[i + 7] = me._roll(Math.atan2(d.x, d.z)); P.touch(i / P.n); }, end() { if (ok()) { W.end = -1e9; me._warn(W); } }}; return h;
  }
  // 預警的進度照世界時間走：每張畫面把「活多久」改成現在的比例該有的值。回傳 false＝結束了
  _warn(W) { const P = this.pln, i = W.i; if (W.off || P.a[i + 3] !== W.sig) { W.un?.(); W.un = null; return false; } const k = (W.now() - W.t0) / Math.max(1e-6, W.end - W.t0); if (k >= 1 || W.end < W.t0) { W.off = true; W.un?.(); W.un = null; P.a[i + 11] = .001; P.touch(i / P.n); return false; } P.a[i + 11] = Math.max(1e-4, this.t - W.born) / Math.max(1e-5, k); P.dead = Math.max(P.dead, this.t + .3); P.touch(i / P.n); return true; }

  // ───────────── 塵土、腳步、衝刺、挑空、蓄力 ─────────────
  dust(p, {r = 1, dir = null, n = 6} = {}) { this.load(p); for (let i = 0; i < n; i++) { const a = R() * TAU; this.p(this.K.dust, p.x + Math.cos(a) * r * .3 * R(), this.gy + .1, p.z + Math.sin(a) * r * .3 * R(), Math.cos(a) * r * 1.2 + (dir ? dir.x * 3 : 0), .4 + R() * .7, Math.sin(a) * r * 1.2 + (dir ? dir.z * 3 : 0), .7 + r * .25); } for (let i = 0; i < n * .8; i++) { const a = R() * TAU; this.chunk(this.dCol.stone, p.x, this.gy + .05, p.z, Math.cos(a) * rr(.5, 2) * r, rr(1.2, 3), Math.sin(a) * rr(.5, 2) * r, .016, .012, .014, 1); } }
  /** 腳步：ground 'dirt'|'wood'|'stone'；power 走 .5、跑 1、落地 2；dir 前進方向 */
  step(p, {ground = 'dirt', power = 1, dir = null} = {}) { this.ground(p.x, p.z); const n = ground === 'dirt' ? 1 + power * 1.6 | 0 : power > 1.5 ? 2 : R() < .5 ? 1 : 0, x = dir ? -dir.x : 0, z = dir ? -dir.z : 0; for (let i = 0; i < n; i++) this.p(this.K.puff, p.x + rr(-.06, .06), this.gy + .05, p.z + rr(-.06, .06), x * power * 1.1 + rr(-.6, .6) * power, .25 + R() * .4 * power, z * power * 1.1 + rr(-.6, .6) * power, .42 + power * .2, .75); if (ground === 'dirt' && power >= 1) for (let i = 0; i < 3 * power; i++) this.chunk(this.dCol.stone, p.x, this.gy + .03, p.z, x * 1.6 + rr(-.6, .6), rr(.9, 2), z * 1.6 + rr(-.6, .6), rr(.008, .016), .009, .012, .7); }
  /** 衝刺：起步揚塵＋風線。殘影另外用 ghost */
  dash(p, dir) { this.load(p); const l = Math.hypot(dir.x, dir.z) || 1, ax = dir.x / l, az = dir.z / l, g = this.gy; for (let i = 0; i < 6; i++) this.p(this.style === 'cel' ? this.K.puff : this.K.wisp, p.x + rr(-.15, .15), g + .12, p.z + rr(-.15, .15), -ax * rr(2, 5) + rr(-1, 1), rr(.2, .8), -az * rr(2, 5) + rr(-1, 1)); this.plane(PLN.WAVE, p.x, g + .03, p.z, 0, 1, 0, .2, 1.3, .32, this.col.dust[0], this.col.dust[1]); for (let i = 0; i < 9 * this.cnt + 4; i++) this.p(this.K.gust, p.x + rr(-.5, .5), g + rr(.3, 1.8), p.z + rr(-.5, .5), ax * rr(8, 15), 0, az * rr(8, 15), 1, 1, R() * .1); }
  /** 殘影：把模型現在的姿勢定住一份，墨色散掉。衝刺時每 40～60 毫秒叫一次；同時最多 max 份，每份最多 meshes 個網格（＝draw call） */
  ghost(obj, {life = .34, max = 3, meshes = 2, colors = null} = {}) {
    let src = this.gsrc.get(obj); if (!src) this.gsrc.set(obj, src = ghostParts(obj)); obj.updateWorldMatrix(true, true); src = src.filter(s => s.m.visible).slice(0, meshes); if (!src.length) return;
    let g = this.ghosts.find(g => g.k >= 1); if (!g && this.ghosts.length >= max) g = this.ghosts.reduce((a, b) => a.k > b.k ? a : b); if (!g) { g = {k: 1, parts: [], mat: this.bodyMat(0, ...this.pal.ghost)}; this.ghosts.push(g); } const [c0, c1] = (colors || this.pal.ghost).map(rgb); g.mat.uniforms.uC0.value.set(...c0); g.mat.uniforms.uC1.value.set(...c1); g.parts.forEach(m => m.visible = false);
    src.forEach(({m: s, g: geo}, i) => { const sk = !!s.isSkinnedMesh; let m = g.parts[i]; if (!m || !!m.isSkinnedMesh !== sk) { if (m) this.scene.remove(m); m = sk ? new THREE.SkinnedMesh(geo, g.mat) : new THREE.Mesh(geo, g.mat); m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; m.frustumCulled = false; m.renderOrder = 28; m.name = 'fx'; m.userData.artSkip = true; this.scene.add(m); g.parts[i] = m; }
      m.geometry = geo; m.visible = true; m.matrixWorld.copy(sk ? s.bindMatrix : s.matrixWorld); if (sk) { const n = s.skeleton.bones.length; s.skeleton.update(); if (!m.skeleton || m.skeleton.bones.length !== n) { m.skeleton?.dispose(); m.skeleton = new THREE.Skeleton(s.skeleton.bones, s.skeleton.boneInverses); m.skeleton.computeBoneTexture(); m.skeleton.update = () => {}; } m.skeleton.boneMatrices.set(s.skeleton.boneMatrices.subarray(0, n * 16)); m.skeleton.boneTexture.needsUpdate = true; m.bindMode = 'detached'; m.bindMatrix.copy(s.bindMatrix); m.bindMatrixInverse.copy(s.bindMatrixInverse); } }); g.k = 0; g.life = life;
  }
  _band(fn, power, life, dur, color, al = .8) { return this.trail(fn, {power, life, dur, color, al}); }
  /** 挑空：腳下炸開一圈氣，三道螺旋風往上捲 */
  launch(p, {h = 2.6} = {}) {
    this.load(p); const g = this.gy, W = this.col.wind, {x, z} = p; this.dustRing(p, .9); for (let i = 0; i < 3; i++) this.plane(PLN.RING, x, g + .1 + i * .8, z, 0, 1, 0, .2, 1.6 - i * .4, .4, W[0], W[1], i * .08); for (let i = 0; i < 22 * this.cnt; i++) { const a = R() * TAU, q = rr(.25, .75); this.p(this.K.gust, x + Math.cos(a) * q, g + R() * .5, z + Math.sin(a) * q, -Math.sin(a) * 1.5, rr(6, 12), Math.cos(a) * 1.5, 1, 1.2, R() * .15); }
    for (let i = 0; i < 7; i++) this.chunk(this.dCol.stone, x + rr(-.4, .4), g + .05, z + rr(-.4, .4), rr(-1, 1), rr(4, 7), rr(-1, 1), .03, .024, .028, 1.4); for (let j = 0; j < 3; j++) { const t0 = this.t, a0 = j / 3 * TAU + R(); this._band((a, b) => { const k = cl((this.t - t0) / .3), an = a0 + k * 6.5, q = .75 - k * .3; a.set(x + Math.cos(an) * q, g + k * h, z + Math.sin(an) * q); b.set(x + Math.cos(an) * (q + .06), g + .3 + k * h, z + Math.sin(an) * (q + .06)); }, 11, .26, .3, W[0]); } }
  /** 蓄力：墨點往刀身聚。fn(root,tip) 和 trail 同一種取點函式。回傳 {k 0~1 蓄到多少, full() 蓄滿閃一下, stop()} */
  charge(fn) { const h = {k: 0, end: Infinity, stop() { h.end = 0; }, full: () => { fn(A, B); this.ground(B.x, B.z); const c = this.col, d = B.clone().sub(A); for (let i = 0; i < 5; i++) { const q = i / 4; this.p(this.K.mote, A.x + d.x * q, A.y + d.y * q, A.z + d.z * q, 0, 0, 0, 1.6, .5, q * .05, this.tint.white, c.gold[1]); } this.p(this.K.cut, A.x + d.x * .5, A.y + d.y * .5, A.z + d.z * .5, d.x, d.y, d.z, .9, 1.3, 0, c.gold[0], c.gold[1]); this.p(this.K.ring, B.x, B.y, B.z, 0, 0, 0, .8, 1, 0, c.gold[0], c.gold[1]); this.light(B, 2, .3, c.gold[0]); }};
    this.em.push({h, next: this.t, every: .03, fn: () => { fn(A, B); this.gy = -1e3; const n = 1 + h.k * 2; for (let i = 0; i < n; i++) { const q = R(), px = mx(A.x, B.x, q), py = mx(A.y, B.y, q), pz = mx(A.z, B.z, q), a = R() * TAU, b = rr(-1, 1), r = rr(.35, .7), s = Math.sqrt(1 - b * b), life = rr(.2, .3); this.p(this.K.drop, px + Math.cos(a) * s * r, py + b * r, pz + Math.sin(a) * s * r, -Math.cos(a) * s * r / life, -b * r / life + 7.5 * life, -Math.sin(a) * s * r / life, .9 + h.k * .6, life / .5); } }}); return h; }

  // ───────────── 蓋東西：墨水噴起成形、完工波紋、下雨 ─────────────
  /** 墨水從地上噴起、0.3 秒後「轟」地成形（配 sfx 'inkRise'）。w、d、h 是東西的寬、深、高；在 dur 那一刻把模型顯示出來 */
  inkRise(p, {w = 2, d = .6, h = 1.6, dur = .3, ry = 0} = {}) { const q = this.load(p), K = this.K, g = this.gy, c = Math.cos(ry), s = Math.sin(ry), I = this.style === 'cel' ? ['#6a5fb8', '#241c44'].map(rgb) : this.col.ink; this.plane(PLN.INK, p.x, g + .013, p.z, 0, 1, 0, Math.max(w, d) * .75, Math.max(w, d) * .75, 1.1, this.col.ink[0], this.col.ink[1], 0, 1, R() * 6, 1);
    for (let i = 0; i < 46 * q * Math.min(1.6, .5 + w * .3); i++) { const u = (R() - .5) * w, v = (R() - .5) * d, t = R() * dur * .55, up = h / dur * rr(.75, 1.5); this.p(i % 3 ? K.drop : K.splat, p.x + u * c + v * s, g + .05, p.z - u * s + v * c, rr(-.4, .4), up, rr(-.4, .4), i % 3 ? 2.6 : 1.1, .8, t, I[0], I[1]); }
    for (let i = 0; i < 10; i++) { const u = (i / 9 - .5) * w; this.p(K.wisp, p.x + u * c, g + .1, p.z - u * s, 0, h / dur * rr(.6, 1), 0, 1.3, .6, i % 3 * .03, I[0], I[1]); }
    this.after(dur, () => { this.ground(p.x, p.z); this.dustRing(p, Math.max(w, d) * .5, 0, q); this.ink(v3(p.x, g + h * .7, p.z), UP, 14 * q, 3.4, 1.4); this.light(p, 1, .25, this.tint.white); }); }
  /** 完工最後一下：地上一圈圈墨水波紋＋金點（配 sfx 'done'） */
  inkRipple(p, {r = 2} = {}) { const g = this.ground(p.x, p.z) + .03, c = this.col.ink, l = this.col.gold; for (let i = 0; i < 3; i++) this.plane(PLN.RING, p.x, g + i * .004, p.z, 0, 1, 0, r * .15, r * (1.3 - i * .22), .75, i === 1 ? l[0] : c[1], i === 1 ? l[1] : c[0], i * .12, 1.8); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; this.p(this.K.mote, p.x + Math.cos(a) * r * .4, g + .1, p.z + Math.sin(a) * r * .4, Math.cos(a) * 1.2, rr(1, 2.2), Math.sin(a) * 1.2, .9, .9, R() * .1); } }
  /** 一陣小雨：半徑 r 下 dur 秒。回傳 {pos, stop()}；滅火由遊戲判定 */
  rain(p, {r = 6, dur = 5, h = 7} = {}) { const H = {pos: v3().copy(p), end: this.t + dur, stop() { H.end = 0; }}, w = this.style === 'real' ? [[2.6, 3, 3.6], [1.2, 1.5, 1.9]] : this.style === 'cel' ? ['#d8f2ff', '#7fbce8'].map(rgb) : ['#ffffff', '#cfe6ee'].map(rgb), sz = this.style === 'cel' ? .8 : 1.5; this.em.push({h: H, next: this.t, every: .025, fn: () => { this.ground(H.pos.x, H.pos.z); const g = this.gy; for (let i = 0; i < 6; i++) { const a = R() * TAU, q = Math.sqrt(R()) * r, x = H.pos.x + Math.cos(a) * q, z = H.pos.z + Math.sin(a) * q; this.p(this.K.gust, x, g + h * rr(.6, 1), z, .8, -17, .3, sz, h / 17 / .32, 0, w[0], w[1]); if (i < 2) this.p(this.K.drop, x, g + .04, z, rr(-.7, .7), rr(1.1, 2), rr(-.7, .7), .55, .5, 0, w[0], w[1]); } }}); return H; }

  // ───────────── 火、爆炸 ─────────────
  /** 火焰：回傳 {pos, size, stop()}，pos 每格都可以改。life 照世界時間算（選卡、暫停時不會先燒完，跟傷害同步） */
  fire(p, {size = 1, life = Infinity, smoke = true, rate = 1, spread = .18} = {}) {
    const h = {pos: v3().copy(p), size, w: true, end: this.wt + life, stop() { h.end = -1; }}; let n = 0; const K = this.K, f = this.col.fire;
    this.em.push({h, next: this.t, every: .05 / rate, fn: () => { const s = h.size, q = h.pos, g = this.ground(q.x, q.z); for (let i = 0; i < 2; i++) this.p(K.flame, q.x + rr(-spread, spread) * s, q.y + rr(-.02, .08) * s, q.z + rr(-spread, spread) * s, rr(-.25, .25) * s, rr(1, 1.9) * s, rr(-.25, .25) * s, s * rr(.75, 1.25), .8 + s * .2); if (n % 3 === 0) this.p(K.ember, q.x + rr(-.2, .2) * s, q.y + .3 * s, q.z + rr(-.2, .2) * s, rr(-.5, .5), rr(1, 2.6), rr(-.5, .5)); if (smoke && n % 6 === 0) this.p(K.smoke, q.x, q.y + .8 * s, q.z, rr(-.2, .2), 1.1, rr(-.2, .2), s * .4, .7); if (n % 7 === 0 && q.y - g < 2) this.plane(PLN.GLOW, q.x, g + .02, q.z, 0, 1, 0, s * 1.5, s * 1.6, .6, f[1], f[1]); n++; }}); return h;
  }
  /** 火池：半徑 r、燒 life 秒。同時最多 6 個，第 7 個會讓最舊的熄掉。回傳 {pos, r, stop()} */
  firePool(p, {r = 2.6, life = 4} = {}) {
    const q = v3().copy(p), h = {pos: q, r, w: true, end: this.wt + life, stop() { h.end = -1; }}, K = this.K, f = this.col.fire; this.pools = this.pools.filter(o => o.end > this.wt); if (this.pools.length >= 6) this.pools.shift().stop(); this.pools.push(h); const g = this.ground(q.x, q.z); this.plane(PLN.SCORCH, q.x, g + .012, q.z, 0, 1, 0, r, r, life + 4, f[1], f[1]); let n = 0;
    this.em.push({h, next: this.t, every: .055, fn: () => { this.gy = g; const m = this.pools.length > 3 ? 1 : 2; for (let i = 0; i < m; i++) { const a = R() * TAU, d = Math.sqrt(R()) * r * .9; this.p(K.flame, q.x + Math.cos(a) * d, g + .22, q.z + Math.sin(a) * d, rr(-.2, .2), rr(.8, 1.6), rr(-.2, .2), rr(1, 1.7), 1.1); } if (n % 4 === 0) { const a = R() * TAU; this.p(K.ember, q.x + Math.cos(a) * r * R(), g + .3, q.z + Math.sin(a) * r * R(), rr(-.5, .5), rr(1, 2.6), rr(-.5, .5)); } if (n % 9 === 0) this.p(K.smoke, q.x + rr(-r, r) * .4, g + 1, q.z + rr(-r, r) * .4, rr(-.2, .2), 1.1, rr(-.2, .2), .45, .7); if (n % 9 === 0) this.plane(PLN.GLOW, q.x, g + .02, q.z, 0, 1, 0, r * 1.25, r * 1.3, .8, f[1], f[1]); n++; }}); return h;
  }
  /** 焦痕 */
  scorch(p, {r = 1.5, life = 8} = {}) { const g = this.ground(p.x, p.z), f = this.col.fire; this.plane(PLN.SCORCH, p.x, g + .012, p.z, 0, 1, 0, r, r, life, f[1], f[1]); }
  /** 爆炸：白心星芒 → 火球 → 衝擊環 → 木條碎石 → 濃煙。wood 0~1 是木頭比例，edge 畫面邊緣橘光 */
  explode(p, {r = 2, wood = .6, edge = true, life = 8} = {}) {
    const q = this.load(p), K = this.K, g = this.gy, {x, y, z} = p, f = this.col.fire, k = r / 2, n = this.style === 'real' ? 1 : .8; this.p(K.flash, x, y, z, 0, 0, 0, (this.style === 'paint' ? 1.15 : 2) * k, 1.4, 0, this.style === 'cel' ? this.tint.white : f[0], this.style === 'cel' ? f[0] : f[1]); this.p(K.core, x, y, z, 0, 0, 0, (this.style === 'real' ? 1.2 : 3) * k, 1.4, 0, f[0], f[1]);
    for (let i = 0; i < 16 * n; i++) { this.cone(0, .55, 0, 1.5); const v = rr(2, 7.5) * k; this.p(K.fball, x, y, z, this.dx * v, Math.abs(this.dy) * v * .9, this.dz * v, 1.2 * k, 1, R() * .05); } if (y - g < r * .55) for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + R(), v = rr(5, 8) * k; this.p(K.fball, x, g + .2, z, Math.cos(a) * v, .5, Math.sin(a) * v, .75 * k, .8, .02); }
    for (let i = 0; i < 10 * n; i++) { this.cone(0, 1, 0, 1); const v = rr(6, 11) * k; this.p(K.flame, x, y, z, this.dx * v, Math.abs(this.dy) * v, this.dz * v, 1.8 * k, .8, R() * .04, this.style === 'real' ? f[1] : f[0], f[1]); }   // 往外竄的火舌
    this.plane(PLN.RING, x, g + .5, z, 0, 1, 0, .3, r * 1.9, .45, this.col.spark, f[1], .02); if (this.style === 'cel') this.p(K.ring, x, y, z, 0, 0, 0, 2.6 * k, 1.5, .02, f[0], f[1]); this.plane(PLN.WAVE, x, g + .04, z, 0, 1, 0, .4, r * 2.3, .65, this.col.dust[0], this.col.dust[1], .04); this.plane(PLN.SCORCH, x, g + .012, z, 0, 1, 0, r * .9, r * .9, life, f[1], f[1]); this.plane(PLN.GLOW, x, g + .03, z, 0, 1, 0, r * 1.6, r * 1.9, .7, f[0], f[1]);
    for (let i = 0; i < 46 * this.cnt * q; i++) { this.cone(0, .8, 0, 1.2); const v = rr(6, 17) * Math.sqrt(k); this.p(K.spark, x, y, z, this.dx * v, Math.abs(this.dy) * v, this.dz * v, 1.9, 1.8, 0, f[0], f[1]); }
    for (let i = 0; i < 26 * q; i++) { this.cone(0, 1, 0, 1.1); const v = rr(4, 10) * Math.sqrt(k), s = rr(.03, .075) * k, w = R() < wood, d = [x, y, z, this.dx * v, Math.abs(this.dy) * v, this.dz * v]; if (w) this.chunk(this.dCol.wood, ...d, s * .7, s * .6, s * rr(3, 6), 1.6 + R(), R() * .04, 1, 1); else this.chunk(this.dCol.stone, ...d, s, s * .8, s, 1.6 + R(), R() * .04, .4); }
    for (let i = 0; i < 13; i++) { const a = i / 13 * TAU + R() * .4; this.p(K.dust, x + Math.cos(a) * r * .5, g + .2, z + Math.sin(a) * r * .5, Math.cos(a) * rr(3, 6) * k, rr(.3, 1.2), Math.sin(a) * rr(3, 6) * k, k * 1.1, 1.1, .07); } for (let i = 0; i < 8; i++) this.p(K.smoke, x + rr(-.5, .5) * k, y + rr(.2, .9) * k, z + rr(-.5, .5) * k, rr(-.6, .6), rr(1.2, 2.6) * k, rr(-.6, .6), 1.3 * k, 1, .16 + R() * .3); for (let i = 0; i < 12; i++) this.p(K.ember, x + rr(-1, 1) * k, y + R(), z + rr(-1, 1) * k, rr(-1.5, 1.5), rr(1, 4), rr(-1.5, 1.5), 1.2, 1.3, .1);
    this.light(p, this.style === 'real' ? 2 : 5, .9, f[1], r * 5); this.punchAt(p, 1); this.screen({flash: this.style === 'real' ? .1 : .2, lines: .25, dur: .2, at: p, color: f[0]}); if (edge) this.edge(f[1], .45, .3);
  }
  /** 閃電鏈：pts 是一串世界座標（雷字效果） */
  lightning(pts, color = null) { const c = color ? rgb(color) : this.style === 'real' ? [1.3, 2, 3.4] : rgb('#7fd8ff'), W = this.style === 'real' ? .03 : .045;
    const bolt = (a, b, amp, n, w, dl, life) => { const D0 = v3().subVectors(b, a), l = D0.length() || 1, U = v3().crossVectors(D0, this.camera.position.clone().sub(a)).normalize(), P = []; let s = R() < .5 ? 1 : -1; for (let j = 0; j <= n; j++) { const q = j / n, e = Math.min(1, Math.sin(q * 3.1416) * 1.6), k = (s = -s) * rr(.35, 1) * amp * l * e; P.push(v3().lerpVectors(a, b, cl(q + (j && j < n ? rr(-.3, .3) / n : 0))).addScaledVector(U, k)); } this.trails.push({h: {power: 21, on: false}, st: P, w, life, end: 0, s: [], seed: R(), col: c, al: 1, last: this.t + dl}); return P; };
    for (let i = 0; i < pts.length - 1; i++) { const a = at(pts[i], v3()), b = at(pts[i + 1], v3()), dl = i * .035, P = bolt(a, b, .085, 9, W, dl, .11); bolt(a, b, .1, 11, W * .8, dl + .1, .16); for (const j of [3, 6]) bolt(P[j], P[j].clone().addScaledVector(v3().subVectors(b, a), .28).add(v3(rr(-.2, .2), j === 3 ? .32 : -.38, rr(-.2, .2))), .14, 5, W * .5, dl + .015, .1); this.hit(b, v3().subVectors(a, b), 1, 'blunt', {color: ['#e8fbff', '#6fc8ff'], floor: false}); for (let k = 0; k < 8 * this.cnt + 3; k++) { const v = 3 + R() * 5; this.p(this.K.spark, b.x, b.y, b.z, rr(-1, 1) * v, rr(-.2, 1) * v, rr(-1, 1) * v, .9, .8, dl, c, c); } } }

  // ───────────── 箭 ─────────────
  /** 箭：kind 'arrow'|'bolt'(連弩短箭)|'fire'(火箭)|'rocket'(大火箭)|'thunder'。同時 120 支一個 draw call。
   *  回傳 {p 現在位置, hit(點,法線,材質,等級) 射中並插住, stick(點) 只插住, end() 收掉} */
  arrow({pos, vel, g = -3.5, life = 3, kind = 'arrow', stick = 1.5, color = null, gust = true}) {
    const P = this.arw, i = P.slot(this.wt + life + stick), a = P.a, me = this, born = this.wt, sc = {arrow: 1, bolt: .72, fire: 1.4, rocket: 2.1, thunder: 1.1}[kind] || 1, tail = {arrow: .08, bolt: .07, fire: .13, rocket: .16}[kind] || .09, K = this.K, fiery = kind === 'fire' || kind === 'rocket', c = color ? rgb(color) : fiery ? this.col.fire[0] : kind === 'thunder' ? rgb(['#9fd8ff', this.style === 'real' ? 3 : 1]) : this.style === 'cel' ? this.col.low : this.style === 'real' ? rgb(['#ffe9c8', 1.5]) : this.col.wind[0];
    a.set([pos.x, pos.y, pos.z, born, vel.x, vel.y, vel.z, life, g, 1e9, sc, tail, ...c, 0], i); const gen = P.gen ||= [], sig = gen[i] = (gen[i] || 0) + 1, x0 = pos.x, y0 = pos.y, z0 = pos.z, vx = vel.x, vy = vel.y, vz = vel.z, L = Math.hypot(vx, vy, vz) || 1, ok = () => gen[i] === sig;
    const h = {p: v3().copy(pos), kind, dead: false, pos(t, o) { return o.set(x0 + vx * t, y0 + vy * t + .5 * g * t * t, z0 + vz * t); }, stick(p) { if (h.dead) return; h.dead = true; h.f?.stop(); if (!ok()) return; const t = me.wt - born; h.pos(t, C); a[i + 7] = t + stick; a[i + 9] = t; a[i] += p.x - C.x; a[i + 1] += p.y - C.y; a[i + 2] += p.z - C.z; P.touch(i / P.n); },
      hit(p, n, mat = 'wood', lv = 1, o = {}) { if (h.dead) return; const t = me.wt - born, d = v3(vx, vy + g * t, vz).normalize(); if (kind === 'rocket') { p = v3().copy(p); h.end(); me.explode(p, {r: 1.8}); return; } h.stick(p); me.hit(p, n || d.clone().negate(), lv, mat, {dir: d, ...(kind === 'fire' ? {color: me.pal.fire} : {}), ...o}); }, end() { if (h.dead) return; h.dead = true; h.f?.stop(); if (ok()) { a[i + 7] = .001; P.touch(i / P.n); } }};
    this.ground(x0, z0); if (gust) { for (let j = 0; j < 2; j++) this.p(K.gust, x0, y0, z0, vx / L * 7, vy / L * 7, vz / L * 7, .7, .6); this.p(K.flash, x0 + vx / L * .15, y0 + vy / L * .15, z0 + vz / L * .15, 0, 0, 0, .26 * sc, .7, 0, c, this.col.low); }   // 弩口閃光和弦風
    if (fiery) { if (kind === 'fire') h.f = this.fire(pos, {size: .28, life, smoke: false, rate: 1.6}); let n = 0; this.em.push({h: {get end() { return h.dead ? 0 : 1e9; }}, next: this.t, every: .028, fn: () => { const q = h.p, vy1 = vy + g * (me.wt - born); if (kind === 'rocket') for (let i = 0; i < 2; i++) this.p(K.flame, q.x - vx / L * .75, q.y - vy1 / L * .75, q.z - vz / L * .75, -vx * .3 + rr(-.4, .4), -vy1 * .3 + rr(-.4, .4), -vz * .3 + rr(-.4, .4), .75, .4); this.p(K.smoke, q.x, q.y, q.z, rr(-.2, .2), .2, rr(-.2, .2), kind === 'rocket' ? .34 : .15, .4); if (n++ % 2 === 0) this.p(K.spark, q.x, q.y, q.z, -vx * .1 + rr(-1, 1), rr(-.5, 1), -vz * .1 + rr(-1, 1), .9, .7, 0, this.col.fire[0], this.col.fire[1]); }}); } this.arrows.push({h, born, life}); return h;
  }

  // ───────────── 治療、升級 ─────────────
  heal(p, {ch = '癒'} = {}) { this.load(p); const c = this.col.heal, g = this.gy, K = this.K, {x, z} = p; this.plane(PLN.SEAL, x, g + .03, z, 0, 1, 0, .5, 1.05, 1.3, c[0], c[1], 0, 4, 0); this.plane(PLN.GLOW, x, g + .02, z, 0, 1, 0, 1.2, 1.7, 1, c[1], c[1]); for (let i = 0; i < 20; i++) { const a = R() * TAU, q = rr(.3, .85); this.p(K.leaf, x + Math.cos(a) * q, g + R() * .5, z + Math.sin(a) * q, -Math.sin(a) * 1.3, rr(1.2, 2.8), Math.cos(a) * 1.3, 1, 1, R() * .4); if (i % 2) this.p(K.mote, x + Math.cos(a) * q, g + R() * 1.4, z + Math.sin(a) * q, 0, rr(.6, 1.8), 0, 1, 1, R() * .5, c[0], c[1]); }
    for (let j = 0; j < 2; j++) { const t0 = this.t; this._band((a, b) => { const k = cl((this.t - t0) / .6), an = j * Math.PI + k * 8, q = .62 - k * .12; a.set(x + Math.cos(an) * q, g + k * 1.9, z + Math.sin(an) * q); b.set(a.x, a.y + .13, a.z); }, 12, .32, .6, c[1], 1); } this.light(p, 2, .8, c[1]); if (ch) this.char(ch, v3(x, g + 1.9, z), {level: 1, color: 'green'}); }
  levelUp(p, {ch = '升'} = {}) { this.load(p); const c = this.col.gold, g = this.gy, K = this.K, {x, z} = p; this.plane(PLN.SEAL, x, g + .03, z, 0, 1, 0, .4, 1.8, 1.8, c[0], c[1], 0, 5, 0); this.plane(PLN.RING, x, g + .06, z, 0, 1, 0, .2, 3, .5, c[0], c[1], .05); this.plane(PLN.GLOW, x, g + .02, z, 0, 1, 0, 1.8, 2.4, 1.3, c[0], c[1]); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, q = rr(.4, .95), h = rr(.7, 1.3); this.p(K.beam, x + Math.cos(a) * q, g + 1.3 * h, z + Math.sin(a) * q, 0, 1, 0, h * .85, 1.1, i * .035); } this.p(K.beam, x, g + 2, z, 0, 1, 0, 1.6, 1.2);
    for (let i = 0; i < 30; i++) { const a = R() * TAU, q = rr(.2, 1.2); this.p(K.mote, x + Math.cos(a) * q, g + R() * .8, z + Math.sin(a) * q, -Math.sin(a) * 1.4, rr(1.5, 4.5), Math.cos(a) * 1.4, 1, 1.2, R() * .6); } this.dustRing(p, 1); this.light(p, 4, 1.2, c[0]); if (ch) this.char(ch, v3(x, g + 2.2, z), {level: 4, color: 'gold'}); }
  /** 蓋好東西、機關落下：一圈灰＋木屑 */
  poof(p, {r = 1.2} = {}) { const q = this.load(p); this.dustRing(p, r, 0, q); this.debris(p, UP, 8 * q, 3.4, 'wood', 1.2, .9); this.dust(p, {r, n: 4}); }

  // ───────────── 光、閃白、螢幕 ─────────────
  light(p, lv, dur = .35, c = this.col.spark, dist = 5 + lv * 1.2) { const l = this.lights.length ? this.lights.reduce((a, b) => a.userData.d - a.userData.t > b.userData.d - b.userData.t ? b : a) : null, m = Math.max(...c, .01); if (l) { l.position.copy(p); l.position.y += .25; l.color.setRGB(c[0] / m, c[1] / m, c[2] / m); l.distance = dist; const u = l.userData; u.t = 0; u.d = dur * .45; u.p = (lv * lv * 1.1 + 4) * (this.opt.lightGain ?? 1); } if (lv >= 2) { const k = this.style === 'real' ? .06 : 1; this.plane(PLN.GLOW, p.x, this.gy + .025, p.z, 0, 1, 0, .5 + lv * .4, .7 + lv * .45, .16 + lv * .03, [c[0] * k, c[1] * k, c[2] * k], this.col.low); } }
  /** 閃白：整個模型換成亮色幾十毫秒再換回來，不動原本材質 */
  flash(obj, ms = 60) { obj.traverse(m => { if (!m.isMesh || m.name === 'fx' || m.userData.artOutline || Array.isArray(m.material)) return; const e = this.flashed.find(f => f.m === m); if (e) { e.t = Math.max(e.t, ms / 1000); return; } this.flashed.push({m, mat: m.material, t: ms / 1000, d: ms / 1000}); m.material = this.mFlash; }); }
  punchAt(p, s) { if (!this.onPunch) return; D.copy(p).project(this.camera); if (this.style === 'cel') s *= s < .55 ? .35 : .5; if (D.z < 1) this.onPunch(D.x * .5 + .5, D.y * .5 + .5, s); }
  /** 大面積亮光、紅邊、黑白格共用一個額度：0.35 秒最多一次（一秒最多三次）；同一格的算同一次 */
  _flashOk() { const s = this.scr, d = this.rt - s.last; if (d > 1e-4 && d < .35) return false; if (d >= .35) s.last = this.rt; return true; }
  /** 全螢幕：flash 亮度、lines 集中線、impact 黑白衝擊格（只有賽璐璐）。閃色和黑白共用一個上限：0.35 秒最多一次＝一秒最多三次，閃色 80 毫秒內退完，保護眼睛 */
  screen({flash = 0, lines = 0, dur = .2, color = this.col.spark, impact = false, at: q = null} = {}) { const s = this.scr, kd = this.comic && this.rt - this.kt < .3 ? this.kk : ''; if (this.style === 'real') flash *= .5; if (kd === 'finish' && lines) { lines = Math.max(lines, .8); impact ||= flash > .04; } s.pr = kd === 'parry' && !impact; if (s.pr) color = this.tint.cyan; if ((flash > .1 || impact) && !this._flashOk()) { flash = 0; impact = false; } let x = .5, y = .5; if (q) { D.copy(q).project(this.camera); if (D.z < 1) { x = D.x * .5 + .5; y = D.y * .5 + .5; } } s.t = 0; s.d = dur; s.f = flash; s.l = lines; s.im = impact; s.u.uP.value.set(x, y, 0, 0); s.u.uC.value.set(...rgb(color)); }
  /** 畫面邊緣暈開一圈色。完美閃避＝墨色：fx.edge()；油罐爆炸＝橘；新招＝金 */
  edge(color = this.pal.ink[0], dur = .55, k = 1) { const s = this.scr, c = rgb(color), m = Math.max(1, ...c); if (c[0] * .21 + c[1] * .72 + c[2] * .07 > .05 && !this._flashOk()) return; s.et = 0; s.ed = dur; s.ek = k; s.eu.uE.value.set(c[0] / m, c[1] / m, c[2] / m, 0); }
  _initScreen(mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); const V = 'varying vec2 vU; void main(){vU=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}', mk = () => ({uP: {value: new THREE.Vector4(.5, .5, 0, 0)}, uC: {value: v3(1, 1, 1)}, uQ: {value: new THREE.Vector4(0, 0, 0, 1)}, uE: {value: new THREE.Vector4(0, 0, 0, 0)}}), u = mk(), eu = mk(); this.scr = {m: this._mesh(g, mat(V, SCR_F, {u, depthTest: false}), 900), e: this._mesh(g, mat(V, SCR_F, {u: eu, depthTest: false}), 899), u, eu, t: 1, d: 0, last: -9, f: 0, l: 0, et: 1, ed: 0, ek: 1}; }

  // ───────────── 刀光 ─────────────
  _initTrails(mat) { this.trails = []; this.arrows = []; const Q = this.TR = 30, N = this.TN = 16, v = Q * 4 * N, g = new THREE.BufferGeometry(); this.tp = new Float32Array(v * 3); this.td = new Float32Array(v * 4); this.te = new Float32Array(v * 4); for (const [k, a, n] of [['position', this.tp, 3], ['d', this.td, 4], ['e', this.te, 4]]) { const b = new THREE.BufferAttribute(a, n); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); }
    const ix = []; for (let t = 0; t < N; t++) for (let i = 0; i < Q - 1; i++) for (let j = 0; j < 3; j++) { const a = (t * Q + i) * 4 + j; ix.push(a, a + 1, a + 4, a + 1, a + 5, a + 4); } g.setIndex(ix); this.tm = this._mesh(g, mat(TRL_V, TRL_F), 33); }
  /** 刀光：fn(root, tip) 把刀根、刀尖的世界座標寫進兩個 Vector3，每格被叫一次，曲面就是武器真的走過的地方。
   *  {power 1~5（3 以上更厚、更久、換重擊色、刀尖甩火星）, life 殘留秒數, dur 幾秒後自動收, color 染色}；回傳 {power 可隨時改, stop()} */
  trail(fn, {power = 1, life = 0, dur = 0, color = null, al = 1, sparks = true} = {}) { const h = {power, on: true, stop() { h.on = false; }}; this.trails.push({h, fn, life: life || .15 + power * .03, end: dur ? this.t + dur : 1e9, s: [], seed: R(), col: color ? rgb(color) : [1, 1, 1], al, last: -1, sp: sparks, acc: 0}); if (this.trails.length > this.TN) this.trails.shift(); return h; }
  _trails(dt) {
    const Q = this.TR, tp = this.tp, td = this.td, te = this.te, now = this.t; let slot = 0;
    for (let ti = this.trails.length - 1; ti >= 0; ti--) { const T0 = this.trails[ti], s = T0.s; if (T0.st) { if (now - T0.last > T0.life) this.trails.splice(ti, 1); continue; } if (now > T0.end) T0.h.on = false;
      if (T0.h.on && dt > 0 && now > T0.last) { T0.fn(A, B); const o = s[0], w = T0.h.power, cm = this.comic && w < 10; if (cm && o && (B.x - o.x) ** 2 + (B.y - o.y) ** 2 + (B.z - o.z) ** 2 < 1e-4) T0.last = now; else { if (o && T0.sp && w >= 1.5 && w < 10) { const vx = (B.x - o.x) / dt, vy = (B.y - o.y) / dt, vz = (B.z - o.z) / dt, v = Math.hypot(vx, vy, vz); if (v > 9) { T0.acc += v * dt * w * 1.3 * this.cnt; this.ground(B.x, B.z); while (T0.acc > 1) { T0.acc--; const q = R(), k = .28; this.p(this.K.spark, mx(o.x, B.x, q), mx(o.y, B.y, q), mx(o.z, B.z, q), vx * k * R() + rr(-1, 1), vy * k * R() + rr(-.4, 1.4), vz * k * R() + rr(-1, 1), .75, .8); } } } s.unshift({a: A.x, b: A.y, c: A.z, x: B.x, y: B.y, z: B.z, t: now, w, v: o && w < 10 ? Math.max(cm ? o.v * .75 : 0, cl((Math.hypot(B.x - o.x, B.y - o.y, B.z - o.z) / dt - 2.5) / 7)) : w < 10 ? 0 : 1}); T0.last = now; } }
      while (s.length > 2 && now - s[s.length - 2].t > T0.life) s.pop(); if (s.length > 40) s.pop(); if (!T0.h.on && (!s.length || now - s[0].t > T0.life)) this.trails.splice(ti, 1); }
    const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t), put = (o, x, y, z, u, v, sd, w, c, al) => { tp[o * 3] = x; tp[o * 3 + 1] = y; tp[o * 3 + 2] = z; td[o * 4] = u; td[o * 4 + 1] = v; td[o * 4 + 2] = sd; td[o * 4 + 3] = w; te[o * 4] = c[0]; te[o * 4 + 1] = c[1]; te[o * 4 + 2] = c[2]; te[o * 4 + 3] = al; };
    for (const T0 of this.trails) { const s = T0.s, n = s.length;
      if (T0.st) { const k = now - T0.last; if (k < 0 || slot >= this.TN) continue; const P = T0.st, base = slot++ * Q * 4, u = k / T0.life, cp = this.camera.position; for (let i = 0; i < Q; i++) { const f = i / (Q - 1) * (P.length - 1), a = Math.min(P.length - 2, f | 0), t = f - a; A.lerpVectors(P[a], P[a + 1], t); B.subVectors(P[P.length - 1], P[0]); C.subVectors(cp, A).cross(B).setLength(T0.w * (1 - u * .5) * (1.15 - f / (P.length - 1) * .6)); for (let j = 0; j < 4; j++) { const v = j / 3, q = v * 2 - 1; put(base + i * 4 + j, A.x + C.x * q, A.y + C.y * q, A.z + C.z * q, u, v, T0.seed, 21, T0.col, 1); } } continue; }
      if (n < 2) continue; const off = T0.h.on ? 1 : cl(1 - (now - s[0].t) / T0.life * 1.2), band = s[0].w > 10, cm = this.comic && !band, heavy = !cm && s[0].w < 10 && (s[0].w >= 3 || s[n - 1].w >= 3);
      for (let pass = heavy ? 0 : 1; pass < 2; pass++) { if (slot >= this.TN) break; const base = slot++ * Q * 4; let px = 0, py = 0, pz = 0;
        for (let i = 0; i < Q; i++) { const qi = i / (Q - 1), f = qi * (n - 1), k = Math.min(n - 2, f | 0), t = f - k, p1 = s[k], p2 = s[k + 1], p0 = s[k - 1] || p1, p3 = s[k + 2] || p2; let ax = cr(p0.a, p1.a, p2.a, p3.a, t), ay = cr(p0.b, p1.b, p2.b, p3.b, t), az = cr(p0.c, p1.c, p2.c, p3.c, t), bx = cr(p0.x, p1.x, p2.x, p3.x, t), by = cr(p0.y, p1.y, p2.y, p3.y, t), bz = cr(p0.z, p1.z, p2.z, p3.z, t);
          const u = cl((now - mx(p1.t, p2.t, t)) / T0.life), w = mx(p1.w, p2.w, t); let sv = Math.max(.002, mx(p1.v, p2.v, t) * off), v0 = 0; const gx = bx - ax, gy = by - ay, gz = bz - az, gl = Math.hypot(gx, gy, gz) || 1;
          if (cm) { sv = T0.al * sm(.1, .6, sv) * (1 - sm(.55, 1, u)); v0 = Math.max(0, .93 - .62 * Math.sin(Math.PI * Math.pow(qi, .6)) * Math.min(1, sv) - .05); bx += gx * .087; by += gy * .087; bz += gz * .087; }   // 寬度＝位置的形狀 × 揮得多快 × 還剩多久；網格只留有畫的那一段
          else if (!band) { const ex = pass ? .087 : .17, nr = Math.pow(u, 1.4) * .5 + (pass ? 0 : .1); bx += gx * ex; by += gy * ex; bz += gz * ex; ax += gx * nr; ay += gy * nr; az += gz * nr; }   // 尾巴往刀尖收窄；刀尖外留一點給光暈
          const tx = i ? bx - px : 0, ty = i ? by - py : 0, tz = i ? bz - pz : 0; px = bx; py = by; pz = bz; let nx = ty * gz - tz * gy, ny = tz * gx - tx * gz, nz = tx * gy - ty * gx; const nl = Math.hypot(nx, ny, nz); if (nl > 1e-6) { nx /= nl; ny /= nl; nz /= nl; } else nx = ny = nz = 0; const ww = band ? 0 : w;
          for (let j = 0; j < 4; j++) { const v = cm ? v0 + (1 - v0) * j / 3 : j / 3, wob = Math.sin(u * 9 + v * 4 + T0.seed * 20) * .03 * ww * u * gl + (pass === 0 ? -.03 * ww * (.3 + u) : 0) + Math.sin(v * Math.PI) * .015 * ww * gl; put(base + i * 4 + j, mx(ax, bx, v) + nx * wob, mx(ay, by, v) + ny * wob, mx(az, bz, v) + nz * wob, cm ? qi : u, v, T0.seed, w, T0.col, cm ? sv : (pass === 0 ? -1 : 1) * T0.al * sv); } } } }
    this.tm.visible = slot > 0; if (slot) { const g = this.tm.geometry, v = slot * Q * 4; g.setDrawRange(0, slot * (Q - 1) * 18); for (const [k, n] of [['position', 3], ['d', 4], ['e', 4]]) { const b = g.attributes[k]; b.clearUpdateRanges(); b.addUpdateRange(0, v * n); b.needsUpdate = true; } }
  }

  // ───────────── 毛筆字 ─────────────
  _initText(mat) { const Z = this.GZ = 256, N = this.GL = 56, t = this.gt = new THREE.DataArrayTexture(this.gd = new Uint8Array(Z * Z * 2 * N), Z, Z, N); t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; this.gm = new Map(); this.txt = new Pool(this.scene, quad(), mat(TXT_V, TXT_F, {u: {uGly: {value: t}}, depthTest: false}), 160, 5, 60); this.items = []; this.tags = []; this.nums = []; }
  /** 先把會用到的字畫好（換關時叫一次；圖集最多同時 56 個不同的字，太久沒用的會被換掉）。會等字型載入 */
  async preload(text) { const s = [...new Set([...text, ...(this.comic ? '破!連' : '')])].slice(0, this.GL); try { await document.fonts.load(`700 200px ${this.font}`, s.join('')); } catch {} const B = globalThis.__bzBoot; for (const c of s) this._glyph(c, true, B?.bake ? B : null); }
  _glyph(ch, redraw, bg = null) { let g = this.gm.get(ch); if (g) { g.u = this.rt; if (!redraw) return g.l; } else { let l = this.gm.size; if (l >= this.GL) { const busy = new Set([...this.items.flatMap(i => i.w || [i.ch]), ...this.tags.flatMap(t => [...t.text])]); let o = null; for (const [k, v] of this.gm) if (!busy.has(k) && (!o || v.u < this.gm.get(o).u)) o = k; o ??= this.gm.keys().next().value; l = this.gm.get(o).l; this.gm.delete(o); } this.gm.set(ch, g = {l, u: this.rt}); }
    const Z = this.GZ, o = g.l * Z * Z * 2, a = glyphSrc(ch, Z, this.font), put = m => { if (this.gm.get(ch) !== g) return; this.gd.set(m, o); this.gt.addLayerUpdate(g.l); this.gt.needsUpdate = true; }, now = () => put(glyphData(...a)); if (bg?.bake) { this.gd.fill(0, o, o + Z * Z * 2); bg.bake('glyph', a, put, now); } else now(); return g.l; }   // bg：載入時交給背景算
  _tint(c, d) { return c ? this.tint[c] || rgb(c) : d; }
  /** 一個字從命中點跳出來。{level, i 第幾個字(0起), n 成語共幾字, color}；給了 n 會飛到畫面上方排隊（不想要就不給，用 inkTrack 做介面版） */
  char(ch, p, {level = 2, i = null, n = 0, color = null} = {}) { this._glyph(ch); const it = {ch, p: v3().copy(p), t: 0, st: 'pop', lv: level, i: i ?? 0, n, hold: n ? .34 : .42 + level * .06, r: rr(-.16, .16), sd: R(), sx: rr(-.5, .5), c: this._tint(color, this.col.text[0])}; this.items.push(it); return it; }
  /** 短句跳字：「破！」「妙！」「卡！」「新招！」。size 公尺，color 'gold'|'red'|'cyan'|'orange'|'white'|'green' 或色碼。
   *  minPx：字在螢幕上最矮幾像素（網頁像素，不是實體像素）。遠處的字會放大到這麼高；整句比畫面寬時會縮到剛好放得下。不給＝至少畫面高的 10%（直式會很大） */
  // 漫畫命中字：畫面左上空處一個大字加爆炸框，停 .14 秒、.06 秒淡出；p 在左上就換右上；同一刀只出一次
  // 框有三種：重擊橘色一層、終結技紅黃兩層、完美格擋青色四角星。{kind: 'heavy'|'finish'|'parry'} 可以指定，不給就照字：鏘＝格擋；轟斬破＝終結；其他＝重擊。回傳 true＝字真的出來了；0.4 秒內剛出過一個就回傳 false（破防的連數照樣歸零）
  boom(ch, p = null, {kind = BOOM[ch] || 'heavy'} = {}) { const cool = this.t - (this._bm ?? -9) < .4, w = this.cw; if (ch === '破') { this._broke(); if (cool) w.brk = w.t = -9; } if (cool) return false; this._bm = this.t; this._accent(kind); this._glyph(ch); let sd = -1; if (p) { D.copy(at(p, D)).project(this.camera); if (D.x < -.1 && D.y > -.1) sd = 1; } this.items.push({ch, st: 'boom', kind, t: 0, sd: R(), x: sd, r: rr(-.1, .02), c: this._tint('#fff8e6')}); return true; }
  word(text, p, {size = .5, color = 'white', hold = .4, minPx = 0} = {}) { text = text.replace(/！/g, '!'); for (const c of text) this._glyph(c); const it = {w: [...text], st: 'word', p: at(p, v3()), t: 0, size, hold, minPx, sd: R(), r: rr(-.06, .06), c: this._tint(color)}; this.items.push(it); return it; }
  /** 傷害數字：同時最多 24 個；給 key（敵人編號）時同一個敵人 0.25 秒內的會加總 */
  number(v, p, {crit = false, key = null, color = null} = {}) { v = Math.round(v); const o = key != null && this.nums.find(n => n.key === key && n.t < .25); if (o) { o.v += v; o.t = Math.min(o.t, .06); o.crit ||= crit; return; } if (this.nums.length >= 24) this.nums.shift(); for (const c of String(v)) this._glyph(c); this.nums.push({v, p: at(p, v3()), t: 0, crit, key, x: rr(-.18, .18), c: this._tint(color)}); }
  /** 頭上的字（弱點字、部件木牌、喊話）：follow 是 Vector3、Object3D 或取點函式，h 字高公尺。回傳 {text, visible, color, remove()} */
  tag(text, follow, {h = .5, color = 'gold', bob = true} = {}) { text = text.replace(/！/g, '!'); for (const c of text) this._glyph(c); const t = {text, follow, h, color, bob, visible: true, t: 0, sd: R(), remove: () => { this.tags = this.tags.filter(x => x !== t); }}; this.tags.push(t); return t; }
  dropCombo() { for (const i of this.items) if (i.n && i.st !== 'die' && i.st !== 'pop') { i.st = 'die'; i.t = 0; } }
  /** 成詞：命中點的 3D 空間炸出毛筆大字（每字 size 公尺、面向鏡頭，80 毫秒從 1.4 倍縮到 1 倍，停 450，250 毫秒散成墨點）。會自動擠進畫面裡 */
  idiom(text, p, {size = 1.2, color = null, hold = .45, stagger = .028, burst = true} = {}) { const s = [...text], q = at(p, v3()); for (const c of s) this._glyph(c); this.items = this.items.filter(i => !i.n); this.items.push({w: s, st: 'idiom', p: q, t: 0, size, hold, stagger, sd: R(), c: this._tint(color, this.col.text[0]), rs: s.map(() => rr(-.09, .09)), done: 0}); if (burst) { const K = this.K; this.load(q); for (let i = 0; i < 26 * this.cnt + 8; i++) { this.cone(0, .3, 0, 2); const v = rr(3, 9); this.p(K.drop, q.x, q.y, q.z, this.dx * v, this.dy * v + 1, this.dz * v, 1.7, 1.2); } this.p(K.splat, q.x, q.y, q.z, 0, 0, 0, 3.6, 1.6); this.p(K.ring, q.x, q.y, q.z, 0, 0, 0, 2, 1.4); this.light(q, 4, .5); } return .08 + s.length * stagger; }
  /** 全螢幕成語（無雙終結、打贏敵將）：字一個一個砸到畫面中央，刷上一筆，再炸開。onSlam(第幾字)、onBurst()。回傳爆開的秒數 */
  finale(text, {p = null, onSlam = null, onBurst = null, color = null} = {}) { const s = [...text], c = this._tint(color, this.col.text[0]); for (const x of s) this._glyph(x); this.items = this.items.filter(i => !i.n && i.st !== 'idiom'); const f = {n: s.length, t: 0, slam: (s.length - 1) * .085 + .1, done: false, p, cb: onBurst}; this.items.push({st: 'brush', t: -(s.length - 1) * .085 - .02, m: s.length, sd: R(), f}); s.forEach((ch, i) => this.items.push({ch, t: -i * .085, st: 'big', i, m: s.length, sd: R(), r: rr(-.09, .09), cb: onSlam, c, f})); this.fin = f; return f.slam + .42; }
  /** 合字：部件飛到頭上相撞 → 大字（預設 2 公尺）貼在地上炸開一圈。共 0.35 秒。follow 可以是主角。
   *  fuse(['石','石','石'], '磊', 主角, {lay: 'pin'})：部件 2～3 件，lay 照 zh-data：'lr' 左右、'tb' 上下、'in' 外包內、'pin' 品字形（不給：三件用品字形、兩件用左右）
   *  舊的 fuse('木', '冊', '柵', 主角) 照樣能用 */
  fuse(a, b, out, follow, o = {}) {
    let w; if (Array.isArray(a)) { w = a.slice(0, 3); o = follow || {}; follow = out; out = b; } else w = [a, b]; const {h = 2.4, size = 2, color = 'gold', onDone = null, lay = w.length > 2 ? 'pin' : 'lr'} = o;
    for (const c of [...w, out]) this._glyph(c); this.items.push({st: 'fuse', w: [...w, out], lay, p: follow, h, size, t: 0, sd: R(), c: this._tint(color), done: 0, cb: onDone}); }
  _put(cx, cy, cz, X, Y, l, ds, hot, c, al, ln, sd) { if (this.tn >= 160) return; const a = this.txt.a; let i = this.tn++ * 20; a[i++] = cx; a[i++] = cy; a[i++] = cz; a[i++] = l; a[i++] = X.x; a[i++] = X.y; a[i++] = X.z; a[i++] = ds; a[i++] = Y.x; a[i++] = Y.y; a[i++] = Y.z; a[i++] = hot; a[i++] = c[0]; a[i++] = c[1]; a[i++] = c[2]; a[i++] = al; a[i++] = ln[0]; a[i++] = ln[1]; a[i++] = ln[2]; a[i++] = sd; }
  // 面向鏡頭的一塊：x,y,z 是鏡頭座標，w,h 半寬半高
  _bill(x, y, z, w, h, rot, l, ds, hot, al, sd, c, ln = this.col.text[1], sk = this.style === 'cel' ? .15 : 0) { const s = Math.sin(rot), k = Math.cos(rot); X1.set(k * w, s * w, 0); Y1.set(-s * h + k * h * sk, k * h + s * h * sk, 0); this._put(x, y, z, X1, Y1, l, ds, hot, c, al, ln, sd); }
  _text(rd) {
    const c = this.camera, fv = Math.tan((c.fov || 50) * Math.PI / 360), Dp = 3, H = 2 * Dp * fv, W = H * (c.aspect || 1), I = this.items; this.tn = 0; c.updateMatrixWorld(); M4.copy(c.matrixWorld).invert(); const tall = W < H * .85, G = ch => this._glyph(ch);
    const adv = ch => /[0-9!]/.test(ch) ? .55 : ch <= '~' ? latW(ch, this.font) : 1, row = (w, x, y, z, s, rot, ds, hot, al, sd, col, rs, gap = .92) => { const tot = w.reduce((a, c) => a + adv(c), 0) * s * gap; let u = -tot / 2; w.forEach((ch, i) => { const q = adv(ch) * s * gap, m = u + q / 2; u += q; this._bill(x + m * Math.cos(rot), y + m * Math.sin(rot), z, s / 2, s / 2, rot + (rs ? rs[i] : 0), G(ch), ds, hot, al, sd + i * .13, col); }); };
    for (const t of this.tags) { t.t += rd; if (!t.visible) continue; at(t.follow, A).applyMatrix4(M4); if (A.z > -.5) continue; const pop = t.t < .2 ? eb(t.t / .2) : 1; row([...t.text], A.x, A.y + (t.bob ? Math.sin(t.t * 3 + t.sd * 9) * .03 : 0), A.z, t.h * 1.35 * pop, 0, 0, .15 + .15 * Math.sin(t.t * 5), 1, t.sd, this._tint(t.color), null, .8); }
    for (let i = this.nums.length - 1; i >= 0; i--) { const n = this.nums[i]; n.t += rd; if (n.t > .62) { this.nums.splice(i, 1); continue; } A.copy(n.p).applyMatrix4(M4); if (A.z > -.5) continue; const s = -A.z * fv * 2 * (n.crit ? .085 : .056) * (n.t < .07 ? 1.7 - n.t * 10 : 1), k = -A.z * fv * 2; row([...String(n.v)], A.x + n.x, A.y + k * (.05 + .13 * (1 - (1 - Math.min(1, n.t / .4)) ** 2)), A.z, s, 0, 0, cl(1 - n.t * 9), cl((.62 - n.t) / .16), .2, n.c || (n.crit ? this.tint.gold : this.tint.white), null, .82); }
    for (let j = I.length - 1; j >= 0; j--) { const it = I[j]; it.t += rd; const t = it.t; if ((it.st === 'pop' && !it.n && t > it.hold + .28) || (it.st === 'boom' && t > .26) || (it.st === 'die' && t > .5) || (it.st === 'word' && t > it.hold + .3) || (it.st === 'idiom' && t > .08 + it.hold + .25 + it.w.length * it.stagger) || (it.st === 'fuse' && t > 1.1) || ((it.st === 'big' || it.st === 'brush') && it.f.t > it.f.slam + 1.05)) I.splice(j, 1); }
    for (const it of I) { const t = it.t; if (t < 0) continue;
      if (it.st === 'word') { A.copy(it.p).applyMatrix4(M4); if (A.z > -.5) continue; const n = it.w.reduce((a, c) => a + adv(c), 0), k = t < .08 ? 1.9 - 11 * t : 1, hh = -A.z * fv * .93, ww = hh * (c.aspect || 1); let m = Math.max(it.size, -A.z * fv * 2 * (it.minPx > 0 ? it.minPx * 1.28 / (globalThis.innerHeight || 390) : .1)); if (it.minPx > 0) m = Math.min(m, ww / (.55 * n)); const hw = m * .55 * n; A.x = hw < ww ? cl(A.x, hw - ww, ww - hw) : 0; row(it.w, A.x, Math.min(A.y + m * .9, hh - m * .75) + t * .4, A.z, m * 1.2 * k, it.r, cl((t - it.hold) / .3), cl(1 - t / .14), 1, it.sd, it.c); }
      else if (it.st === 'idiom') { // 3D 空間大字：擠進畫面
        A.copy(it.p).applyMatrix4(M4); if (A.z > -2) A.z = -2; const n = it.w.length, two = tall && n === 4, col = two ? 2 : n, hh = -A.z * fv, ww = hh * (c.aspect || 1), s = Math.min(it.size, ww * 1.84 / col / .95, hh * (two ? .5 : .8)), rows = two ? 2 : 1, bw = s * col * .475; const X = cl(A.x, -Math.max(0, ww * .96 - bw), Math.max(0, ww * .96 - bw)), Y = cl(A.y + s * .35, -hh * .35, hh * .92 - s * rows * .5);
        for (let i = 0; i < n; i++) { const q = t - i * it.stagger; if (q < 0) continue; const k = q < .08 ? 1.4 - 5 * q : 1, end = cl((t - .08 - it.hold - i * it.stagger) / .25), x = X + ((two ? i % 2 : i) - (col - 1) / 2) * s * .95, y = Y - (two ? (i >> 1) - .5 : 0) * s * .98; this._bill(x, y, A.z, s * .62 * k, s * .62 * k, it.rs[i], G(it.w[i]), end, cl(1 - q / .16), 1, it.sd + i * .13, it.c);
          if (end > 0 && it.done <= i) { it.done = i + 1; this.gy = -1e3; B.set(x, y, A.z).applyMatrix4(c.matrixWorld); for (let m = 0; m < 9; m++) { C.set(rr(-.42, .42) * s, rr(-.42, .42) * s, 0).transformDirection(c.matrixWorld).multiplyScalar(R() * s * .45); this.p(this.K.inkUp, B.x + C.x, B.y + C.y, B.z + C.z, C.x * 3, C.y * 3 + .3, C.z * 3, 1.3, .9, m * .02); } } } }
      else if (it.st === 'fuse') { at(it.p, A); const gx = A.x, gz = A.z, gy = this.ground(gx, gz), k = cl(t / .2), e = k * k; if (t < .22) { A.set(gx, gy + it.h, gz).applyMatrix4(M4); const n = it.w.length - 1, pin = n > 2, lift = Math.sin(k * 3.14) * .35 - (1 - k) * .3; for (let i = 0; i < n; i++) { const [dx, dy, z = 1] = (FUSE[it.lay]?.length === n ? FUSE[it.lay] : FUSE[n > 2 ? 'pin' : 'lr'])[i], r = mx(1.5, pin ? .3 : .12, pin ? cl(k * 1.35) ** 2 : e), q = (pin ? mx(.42, .3, k) : .42) * z; this._bill(A.x + dx * r, A.y + dy * r + lift, A.z, q, q, (Math.sign(dx) || 0) * (1 - k) * .5, G(it.w[i]), 0, k > .8 ? 1 : 0, 1, it.sd + i * .2, it.c); } }
        else { if (!it.done) { it.done = 1; const p = v3(gx, gy + it.h, gz), K = this.K, c = this.col.gold; this.p(K.flash, p.x, p.y, p.z, 0, 0, 0, 1.1, 1.2, 0, c[0], c[1]); this.p(K.ring, p.x, p.y, p.z, 0, 0, 0, 1.4, 1, 0, c[0], c[1]); p.y = gy; this.dustRing(p, 1.8, .04); this.plane(PLN.RING, gx, gy + .05, gz, 0, 1, 0, .3, it.size * 2, .4, c[0], c[1], .04); this.plane(PLN.INK, gx, gy + .012, gz, 0, 1, 0, it.size * .85, it.size * .85, 1.2, this.col.ink[0], this.col.ink[1], .02, 1, R() * 6, 1); for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; this.p(K.mote, gx, gy + .1, gz, Math.cos(a) * 6, rr(.5, 2), Math.sin(a) * 6, 1, 1, .04); } it.cb?.(); this.light(p, 3, .4, c[0]); }
          const q = t - .22, f = q < .13 ? eb(q / .13) : 1, s = it.size * .62 * Math.max(.05, f), end = cl((t - .75) / .35); A.set(gx, gy + .05, gz).applyMatrix4(M4); D.setFromMatrixColumn(c.matrixWorld, 0).setY(0).normalize(); C.set(D.z, 0, -D.x); X1.copy(D).multiplyScalar(s).transformDirection(M4).multiplyScalar(s); Y1.copy(C).multiplyScalar(1).transformDirection(M4).multiplyScalar(s); this._put(A.x, A.y, A.z, X1, Y1, G(it.w.at(-1)), end, cl(1 - q / .2), it.c, 1, this.col.text[1], it.sd); } }
      else if (it.st === 'boom') { const kd = it.kind, fin = kd === 'finish', par = kd === 'parry', s = Math.min(H * .135, W * .15) * (fin ? (t < .07 ? 2 - 13.4 * t : 1.06) : par ? (t < .03 ? .7 + 16 * t : t < .07 ? 1.18 - 4.5 * (t - .03) : 1) : t < .05 ? 1.35 - 7 * t : 1), end = cl((t - .19) / .06), x = it.x * Math.min(W * .27, H * .62), y = H * .17; this._bill(x, y, -Dp - .01, s * (fin ? 2.3 : par ? 2.35 : 2.1), s * (fin ? 1.95 : par ? 2.1 : 1.75), par ? 0 : it.r, -2, 0, fin ? 1 : par ? 2 : 0, 1 - end, it.sd, this._tint(fin ? '#ea2f1c' : par ? '#a8f0ff' : '#f08a1e'), this.col.text[1], par ? 0 : .15); this._bill(x, y, -Dp, s, s, it.r, G(it.ch), 0, cl(1 - t / .06), 1 - end, it.sd, it.c); }
      else if (it.st === 'pop') { A.copy(it.p).applyMatrix4(M4); if (A.z > -.3) A.z = -.3; A.multiplyScalar(Dp / -A.z); const s = H * (.105 + it.lv * .022), k = t < .09 ? 2.5 - 1.6 * (t / .09) : t < .16 ? .9 + .1 * (t - .09) / .07 : 1, out = it.n ? 0 : cl((t - it.hold) / .28); let x = A.x + it.sx * s * .5, y = A.y + s * .75 + t * H * .035, z = s; if (it.n && t > it.hold) { const f = sm(0, 1, (t - it.hold) / .22), [tx, ty] = this._slot(it.i, it.n, H, W); x = mx(x, tx, f); y = mx(y, ty, f) + Math.sin(f * 3.14) * H * .05; z = mx(s, H * .085, f); if (f >= 1) { it.st = 'slot'; it.t = 0; } } this._bill(x, y, -Dp, z * k * .55, z * k * .55, it.r, G(it.ch), out, cl(1 - t / .16), 1, it.sd, it.c); }
      else if (it.st === 'slot' || it.st === 'die') { const [x, y] = this._slot(it.i, it.n, H, W), d = it.st === 'die', s = H * .047 * (1 + (d ? 0 : .25 * Math.exp(-t * 12))); this._bill(x, d ? y - t * t * H * .9 : y, -Dp, s, s, d ? it.r + t * 2 * (it.sd - .5) : it.r * .4, G(it.ch), d ? cl(t / .45) : 0, d ? 0 : .6 * Math.exp(-t * 6), 1, it.sd, it.c); }
      else if (it.st === 'big') { const n = it.m, two = tall && n === 4, s = two ? Math.min(W * .42, H * .26) : Math.min(H * .32, W * .9 / n), x = (two ? it.i % 2 - .5 : it.i - (n - 1) / 2) * s * .97, y0 = H * .08, y = y0 + (two ? (it.i < 2 ? .5 : -.5) * s * 1.02 : 0), k = t < .1 ? 3.6 - 27.2 * t : t < .18 ? .88 + 1.5 * (t - .1) : 1 + (t - .18) * .05, end = cl((it.f.t - it.f.slam - .62) / .34);
        if (t >= .1 && !it.hit) { it.hit = true; it.cb?.(it.i); A.set(x, y, -Dp).applyMatrix4(c.matrixWorld); this.gy = -1e3; for (let q = 0; q < 8; q++) { const an = R() * TAU; B.set(Math.cos(an), Math.sin(an), 0).transformDirection(c.matrixWorld); this.p(this.K.drop, A.x, A.y, A.z, B.x * 3, B.y * 3 + 1, B.z * 3, .7, .8); } } const j = t < .22 ? rr(-.5, .5) * H * .02 * (1 - t / .22) : 0, z = s * .58 * k * (1 + end * .45); this._bill(x * (1 + end * .5) + j, y + (y - y0) * end * .5 + j, -Dp, z, z, it.r, G(it.ch), end, Math.max(cl(1 - (t - .08) / .22), end > 0 ? .8 * (1 - end) : 0), 1, it.sd, it.c); }
      else if (it.st === 'brush') { const two = tall && it.m === 4, end = cl((it.f.t - it.f.slam - .55) / .3); this._bill(0, H * .08, -Dp - .02, two ? W * .5 : Math.min(W * .54, H * .17 * it.m + H * .14), two ? H * .3 : H * .18, .03, -1, end, cl(t / .2), .94, it.sd, this.style === 'cel' ? this.tint.red : this.col.text[0], this.col.text[1]); } }
    if (this.fin) { const f = this.fin; f.t += rd; if (!f.done && f.t > f.slam + .42) { f.done = true; f.cb?.(); this.screen({flash: .45, lines: 1, dur: .38, impact: true, at: f.p, color: this.col.gold[0]}); if (f.p) this.hit(f.p, v3(0, .2, 1), 5, 'armor', {dir: v3(1, .2, 0)}); } if (f.t > 3) this.fin = null; }
    this.txt.geo.instanceCount = this.tn; this.txt.mesh.visible = this.tn > 0; if (this.tn) { this.txt.ib.clearUpdateRanges(); this.txt.ib.addUpdateRange(0, this.tn * 20); this.txt.ib.needsUpdate = true; }
  }
  _slot(i, n, H, W) { return [(i - (n - 1) / 2) * Math.min(H * .1, W * .8 / n), H * .34]; }

  // ───────────── 打擊感執行（引擎沒有自己的停格、鏡頭震動時才用） ─────────────
  feel(level, o) { return feel(level, {style: this.style, ...o}); }
  /** punch(等級|'parry'|'dodge', 受力方向, {material,count,kill,vibrate})：排進停格、慢動作、鏡頭、手機震動。同時打中很多人取最大值；停格每秒累計最多 cap 毫秒（射擊模式給 120） */
  punch(level = 1, dir = null, o = {}) { const f = this.feel(level, o), n = this.pn, cap = (o.cap ?? 700) / 1000; n.spent = n.spent.filter(s => this.rt - s[0] < 1); const used = n.spent.reduce((a, s) => a + s[1], 0), st = Math.min(f.stop / 1000, Math.max(0, cap - used)); if (st > n.stop) { n.spent.push([this.rt, st - Math.max(0, n.stop)]); n.stop = st; } if (f.slowMs && (n.slow <= 0 || f.slow <= n.slowK)) { n.slow = Math.max(n.slow, f.slowMs / 1000); n.slowK = f.slow; } if (f.shake >= n.sh * Math.max(0, 1 - n.shT / n.shD) ** 2) { n.sh = f.shake; n.shT = 0; n.shD = f.shakeMs / 1000; n.hz = f.hz; } if (f.push >= n.ps * (1 - n.pT / n.pD)) { n.ps = f.push; n.fov = f.fov; n.pT = 0; n.pD = (f.stop + f.slowMs) / 1000 + .2; } if (dir) { n.kick.copy(dir).setLength(f.kick || 1e-4); n.kT = 0; } if (o.vibrate !== false) try { navigator.vibrate?.(f.vib); } catch {} return f; }
  /** 真實時間 → 遊戲時間，並更新 fx.cam {x,y,z,roll,fov,push}（鏡頭每格加上去） */
  time(rd) { const n = this.pn, c = this.cam; let k = 1; if (n.stop > 0) { n.stop -= rd; k = 0; } else if (n.slow > 0) { n.slow -= rd; k = n.slow < .08 ? mx(1, n.slowK, Math.max(0, n.slow) / .08) : n.slowK; } n.shT += rd; const e = Math.max(0, 1 - n.shT / n.shD) ** 2, w = n.shT * n.hz * 2.86, s = n.sh * e; n.kT += rd; const q = Math.exp(-n.kT * 13); c.x = s * Math.sin(w) + n.kick.x * q; c.y = s * Math.sin(w * 1.31 + 1.7) * .8 + n.kick.y * q; c.z = s * Math.sin(w * .83 + .6) * .5 + n.kick.z * q; c.roll = s * Math.sin(w * .9 + 2) * .18; n.pT += rd; const v = cl(n.pT / n.pD), z = v < .12 ? v / .12 : 1 - sm(.12, 1, v); c.push = n.ps * z; c.fov = -n.fov * z; return rd * k; }

  // ───────────── 每格 ─────────────
  /** dt 世界時間（停格時是 0）、rd 真實時間。停格時粒子仍以三成速度走，才有「凍住但活著」的感覺 */
  update(dt, rd = dt) {
    const U = this.U; this.rt += rd; const adv = dt + Math.max(0, rd - dt) * .32; this.t += adv; this.wt += dt; this.recent = Math.max(0, this.recent - rd * 60); U.uT.value = this.t; U.uW.value = this.wt; if (this.warns.length) this.warns = this.warns.filter(w => this._warn(w)); const f = this.scene.fog; if (f) { U.uFog.value.copy(f.color); U.uFogP.value.set(f.near || 0, f.far || 0, f.density || 0); }
    if (this.art?.unlit && (this.gT = (this.gT || 0) - 1) < 0) { this.gT = 20; U.uGain.value = this.art.unlit('#ffffff').r; const A0 = this.art.U; if (A0?.uSun) U.uSun.value.copy(A0.uSun.value); }
    for (let i = this.q.length - 1; i >= 0; i--) if (this.t >= this.q[i].t) { const e = this.q[i]; this.q.splice(i, 1); e.fn(); }
    for (let i = this.arrows.length - 1; i >= 0; i--) { const a = this.arrows[i], t = this.wt - a.born; if (a.h.dead || t > a.life) { a.h.f?.stop(); a.h.dead = true; this.arrows.splice(i, 1); continue; } a.h.pos(t, a.h.p); a.h.f?.pos.copy(a.h.p); }
    for (let i = this.em.length - 1; i >= 0; i--) { const e = this.em[i]; if ((e.h.w ? this.wt : this.t) > e.h.end) { this.em.splice(i, 1); continue; } let g = 0; while (e.next <= this.t && g++ < 3) { e.fn(); e.next += e.every; } if (e.next < this.t) e.next = this.t; }
    if (this.trails.length || this.tm.visible) this._trails(adv); this._text(rd);
    for (const l of this.lights) { const u = l.userData; u.t += adv; l.intensity = u.t < u.d ? u.p * (1 - u.t / u.d) ** 2 : 0; }
    for (let i = this.flashed.length - 1; i >= 0; i--) { const e = this.flashed[i]; e.t -= rd; if (e.t <= 0) { e.m.material = e.mat; this.flashed.splice(i, 1); } else if (e.t < e.d * .35) e.m.material = this.mFlash2; }
    for (const g of this.ghosts) if (g.k < 1) { g.k = Math.min(1, g.k + adv / g.life); g.mat.uniforms.uK.value = this.style === 'cel' ? Math.floor(g.k * 5) / 5 : g.k; if (g.k >= 1) g.parts.forEach(m => m.visible = false); }
    const s = this.scr, as = this.camera.aspect || 1; if (s.t < s.d) { s.t += rd; const k = cl(1 - s.t / s.d); s.u.uP.value.z = s.t; s.u.uQ.value.set(s.f * Math.max(0, 1 - (s.t / Math.min(s.d, .08)) ** 2), s.l * Math.sqrt(k), s.im && s.t < .05 ? 1 : s.pr ? .25 : 0, as); s.m.material.blendDstAlpha = s.im && s.t < .05 ? s.e.material.blendDstAlpha : THREE.OneFactor; s.m.visible = k > 0; } else s.m.visible = false; if (s.et < s.ed) { s.et += rd; const k = cl(s.et / s.ed); s.eu.uP.value.z = s.et; s.eu.uQ.value.w = as; s.eu.uE.value.w = s.ek * (k < .15 ? k / .15 : 1 - sm(.15, 1, k)); s.e.visible = s.eu.uE.value.w > .01; } else s.e.visible = false;
    for (const p of [this.spr, this.pln, this.deb]) p.flush(this.t); this.arw.flush(this.wt); this.stk.visible = this.arw.mesh.visible; this.stk.geometry.instanceCount = this.arw.hi; const st = this.stats; st.sprites = this.spr.hi; st.debris = this.deb.hi; st.draws = 0; for (const m of this._all()) if (m.visible) st.draws++; for (const g of this.ghosts) for (const m of g.parts) if (m.visible) st.draws++;
  }
  _all() { return this.ms ||= [this.spr.mesh, this.pln.mesh, this.deb.mesh, this.arw.mesh, this.stk, this.tm, this.txt.mesh, this.scr.m, this.scr.e]; }
  /** 開場先編譯所有 shader、上傳貼圖 */
  prewarm(renderer) { const m = this._all(), o = m.map(x => x.visible); m.forEach(x => x.visible = true); const rt = renderer.getRenderTarget(); if (this.art?.post && !rt) renderer.setRenderTarget(this._wrt ||= new THREE.WebGLRenderTarget(2, 2, {type: THREE.HalfFloatType})); renderer.compile(this.scene, this.camera); renderer.setRenderTarget(rt); for (const t of [this.U.uMap.value, this.U.uNoise.value, this.U.uCrack.value, this.gt]) if (!t.pending) renderer.initTexture(t); m.forEach((x, i) => x.visible = o[i]); }
  clear() { for (const w of this.warns) { w.off = true; w.un?.(); w.un = null; } for (const p of [this.spr, this.pln, this.deb, this.arw]) p.clear(); for (const k of ['trails', 'arrows', 'em', 'q', 'items', 'tags', 'nums', 'pools', 'warns']) this[k].length = 0; this.fin = null; this.cw.t = this.cw.brk = this.ht.t = this.kt = -9; this.cw.it = null; this.cw.n = 0; this._bm = -9; const s = this.scr, n = this.pn; s.t = s.et = 1; s.d = s.ed = 0; s.last = -9; for (const f of this.flashed) f.m.material = f.mat; this.flashed.length = 0; for (const g of this.ghosts) { g.k = 1; g.parts.forEach(m => m.visible = false); } this.tm.visible = false; this.recent = n.stop = n.slow = n.sh = n.ps = 0; n.kick.set(0, 0, 0); n.spent = []; for (const l of this.lights) l.intensity = 0; }
  dispose() { this.clear(); for (const p of [this.spr, this.pln, this.deb, this.arw, this.txt]) p.geo.dispose(); for (const m of this._all()) { this.scene.remove(m); m.geometry.dispose(); } this.lights.forEach(l => this.scene.remove(l)); for (const g of this.ghosts) g.parts.forEach(m => { this.scene.remove(m); m.skeleton?.boneTexture?.dispose(); }); this.own.forEach(m => m.dispose()); for (const t of [this.U.uMap.value, this.U.uNoise.value, this.U.uCrack.value, this.gt]) t.dispose(); }
}
const X1 = v3(), Y1 = v3(), eb = x => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2;

// 毛筆字：楷體加粗 → 邊緣抖動 → 飛白 → 甩墨點。回傳每像素兩個數：筆畫、外擴的墨邊
let gcv, gcx; const LW = new Map();
// 英文字母照字型真正的寬度排（中文字一律一格）。字是用 0.7 格高畫的，row() 還會乘 0.92
function latW(ch, font) { let w = LW.get(font + ch); if (!w) { const x = document.createElement('canvas').getContext('2d'); x.font = `700 100px ${font}`; LW.set(font + ch, w = x.measureText(ch).width / 100 * .7 / .92 + .03); } return w; }
// 字先用畫布畫出來（這段只能在主程式做，很快），剩下的交給 glyphData
function glyphSrc(ch, Z, font) {
  if (!gcv) { gcv = document.createElement('canvas'); gcx = gcv.getContext('2d', {willReadFrequently: true}); } if (gcv.width !== Z) gcv.width = gcv.height = Z; const x = gcx, r = rng(ch.codePointAt(0)), num = /[0-9!]/.test(ch); x.clearRect(0, 0, Z, Z); x.font = `700 ${Z * .7}px ${font}`; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; const m = x.measureText(ch), bx = Z / 2 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, by = Z / 2 + (ch <= '~' ? Z * .24 : (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); x.fillStyle = x.strokeStyle = '#fff'; x.lineJoin = 'round'; x.fillText(ch, bx, by); let dn = 0; { const q = x.getImageData(0, 0, Z, Z).data; for (let i = 3; i < q.length; i += 16) dn += q[i]; dn = cl((dn * 4 / 255 / Math.max(1, (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) * (m.actualBoundingBoxLeft + m.actualBoundingBoxRight)) - .24) / .16); } x.lineWidth = Z * (num ? .045 : mx(.034, .003, dn)); if (dn < .95 || num) x.strokeText(ch, bx, by);
  const src = x.getImageData(0, 0, Z, Z).data, al = new Uint8Array(Z * Z); for (let i = 0; i < al.length; i++) al[i] = src[i * 4 + 3]; return [ch, Z, al, dn];
}
const inkGlyph = (ch, Z, font) => glyphData(...glyphSrc(ch, Z, font));

/** 介面版詞軌（不進 3D，直接放進網頁）：el 裡會長出 n 個圓格。
 *  t.stamp(第幾格, 字) 墨跡 80 毫秒暈開；t.swap(['一','刀']) 80 毫秒墨抹過去換字；t.gold() 放大閃金 200 毫秒後清空；t.fade() 300 毫秒淡掉；t.clear() */
export function inkTrack(el, {n = 4, size = 44, gap = 6, font = FONT, style = 'real', ink = null, text = null, gold = '#ffc83a'} = {}) {
  noiseTables(); const dp = Math.min(3, window.devicePixelRatio || 1), Z = Math.round(size * 1.3 * dp), C0 = DEF[style], hx = c => { tc.set(Array.isArray(c) ? c[0] : c); const h = tc.getHex(THREE.SRGBColorSpace); return [h >> 16, h >> 8 & 255, h & 255]; }, ci = hx(ink || C0.ink[0]), ct = hx(text || C0.text[0]), cg = hx(gold); el.style.display = 'flex'; el.style.gap = gap + 'px'; let raf = 0;
  const cells = Array.from({length: n}, (_, i) => { const c = document.createElement('canvas'); c.width = c.height = Z; c.style.cssText = `width:${size * 1.3}px;height:${size * 1.3}px;margin:${-size * .15}px;display:block;pointer-events:none`; el.appendChild(c); return {c, x: c.getContext('2d'), im: new ImageData(Z, Z), ch: '', g: null, old: null, t0: 0, st: '', i}; });
  const draw = (k, now) => { const t = now - k.t0, d = k.im.data, s = k.st; let busy = false, A1 = 1, bl = 1, wp = 2, gd = 0; if (s === 'stamp') { bl = cl(t / 80); busy = t < 80; } else if (s === 'swap') { wp = cl(t / 80) * 1.5 - .1; busy = t < 80; } else if (s === 'gold') { gd = 1; const q = cl(t / 200); k.c.style.transform = `scale(${1 + .3 * Math.sin(Math.min(1, q * 1.6) * 1.57)})`; busy = true; if (q >= 1) { k.st = ''; k.g = null; k.c.style.transform = ''; return draw(k, now) || true; } } else if (s === 'fade') { A1 = 1 - cl(t / 300); busy = true; if (t >= 300) { k.st = ''; k.g = null; return draw(k, now) || true; } }
    for (let y = 0; y < Z; y++) for (let x = 0; x < Z; x++) { const i = y * Z + x, u = x / Z * 2 - 1, v = y / Z * 2 - 1, r = Math.hypot(u, v), nz = tap(F, x / Z * .8 + k.i * .27, y / Z * .8), br = tap(S, x / Z * .6 + k.i * .3, y / Z * .9), disc = sm(.8, .7, r + (nz - .5) * .16) * (br > .8 && r > .4 ? .6 : 1); let g = k.g ? k.g[i * 2] / 255 : 0, full = k.g ? 1 : 0; if (s === 'swap') { const e = u * .5 + .5 + (br - .5) * .3; if (e > wp) g = k.old ? k.old[i * 2] / 255 : 0; else if (e > wp - .35) g *= sm(0, .35, wp - e); } if (s === 'stamp') { g *= sm(r - .12, r + .1, bl * 1.15 + (nz - .5) * .4); full = bl; }
      const a = disc * mx(.35, .86, full), c = gd ? cg : ct, o = i * 4; d[o] = mx(ci[0], c[0], g); d[o + 1] = mx(ci[1], c[1], g); d[o + 2] = mx(ci[2], c[2], g); d[o + 3] = Math.max(a, g * .98) * 255 * (s === 'fade' ? mx(.4, 1, A1) : 1); if (s === 'fade') { d[o] = mx(ci[0], d[o], A1); d[o + 1] = mx(ci[1], d[o + 1], A1); d[o + 2] = mx(ci[2], d[o + 2], A1); } } k.x.putImageData(k.im, 0, 0); return busy; };
  const tick = () => { raf = 0; const now = performance.now(); let b = false; for (const k of cells) if (k.st) b = draw(k, now) || b; if (b) raf = requestAnimationFrame(tick); }, go = (k, st) => { k.st = st; k.t0 = performance.now(); if (!raf) raf = requestAnimationFrame(tick); }; cells.forEach(k => draw(k, 0));
  const t = {cells, stamp(i, ch) { const k = cells[i]; if (!k) return; k.old = k.g; k.g = inkGlyph(ch, Z, font); k.ch = ch; go(k, 'stamp'); }, swap(chs) { chs.forEach((ch, i) => { const k = cells[i]; if (!k || k.ch === ch && k.g) return; k.old = k.g; k.g = inkGlyph(ch, Z, font); k.ch = ch; go(k, 'swap'); }); }, gold() { cells.forEach(k => k.g && go(k, 'gold')); }, fade() { cells.forEach(k => k.g && k.st !== 'gold' && go(k, 'fade')); }, clear() { cells.forEach(k => { k.g = k.old = null; k.st = ''; k.ch = ''; draw(k, 0); }); }, text() { return cells.map(k => k.g ? k.ch : '').join(''); }}; return t;
}

// 找出角色身上要做殘影的部件：骨頭完全一樣的皮膚網格併成一個幾何（只算一次），其餘照大小排
// 合字時每個部件從哪一邊飛進來：[x, y, 大小]
const FUSE = {lr: [[-1, 0], [1, 0]], tb: [[0, 1], [0, -1]], in: [[0, 0, 1.35], [1, 0, .7]], pin: [[0, .95], [-.95, -.75], [.95, -.75]]};
const GEOS = new WeakMap();
// 低面版：把靠得很近的頂點併成一個（位置和法線取平均、蒙皮用離平均最近的那個），拿掉變成一條線的三角形。給殘影這種只看剪影、半秒就散掉的東西用
export function lowGeo(g, max = 1800) {
  const ix = g.index, p = g.attributes.position, nr = g.attributes.normal, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, V = p.count, T = ix ? ix.count : V; if (T / 3 <= max || !nr) return g;
  g.computeBoundingBox(); const b = g.boundingBox, X = new Float32Array(V * 3), rep = new Uint32Array(V); for (let i = 0; i < V; i++) { X[i * 3] = p.getX(i); X[i * 3 + 1] = p.getY(i); X[i * 3 + 2] = p.getZ(i); }
  for (let cell = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) / 38 * Math.max(1, Math.sqrt(T / 3 / 6500)); ; cell *= 1.12) {
    const at = new Map(); let n = 0; for (let i = 0; i < V; i++) { const k = (Math.round((X[i * 3] - b.min.x) / cell) * 64 + Math.round((X[i * 3 + 1] - b.min.y) / cell)) * 64 + Math.round((X[i * 3 + 2] - b.min.z) / cell); let c = at.get(k); if (c === undefined) at.set(k, c = n++); rep[i] = c; }
    const seen = new Set(), out = []; for (let i = 0; i < T; i += 3) { const u = rep[ix ? ix.getX(i) : i], v = rep[ix ? ix.getX(i + 1) : i + 1], w = rep[ix ? ix.getX(i + 2) : i + 2]; if (u === v || v === w || u === w) continue; const lo = Math.min(u, v, w), hi = Math.max(u, v, w), k = (lo * 4096 + u + v + w - lo - hi) * 4096 + hi; if (seen.has(k)) continue; seen.add(k); out.push(u, v, w); }
    if (out.length / 3 > max || n > 4095) continue;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Uint16Array(n), D = new Float32Array(n).fill(Infinity), B = new Uint32Array(n); for (let i = 0; i < V; i++) { const c = rep[i] * 3; C[rep[i]]++; P[c] += X[i * 3]; P[c + 1] += X[i * 3 + 1]; P[c + 2] += X[i * 3 + 2]; N[c] += nr.getX(i); N[c + 1] += nr.getY(i); N[c + 2] += nr.getZ(i); }
    for (let c = 0; c < n * 3; c++) P[c] /= C[c / 3 | 0]; for (let i = 0; i < V; i++) { const c = rep[i], d = (X[i * 3] - P[c * 3]) ** 2 + (X[i * 3 + 1] - P[c * 3 + 1]) ** 2 + (X[i * 3 + 2] - P[c * 3 + 2]) ** 2; if (d < D[c]) { D[c] = d; B[c] = i; } }
    for (let c = 0; c < n; c++) { const l = Math.hypot(N[c * 3], N[c * 3 + 1], N[c * 3 + 2]), i = B[c]; if (l < C[c] * .25) { N[c * 3] = nr.getX(i); N[c * 3 + 1] = nr.getY(i); N[c * 3 + 2] = nr.getZ(i); } else for (let j = 0; j < 3; j++) { N[c * 3 + j] /= l; P[c * 3 + j] += N[c * 3 + j] * cell * .16; } }   // 兩面布的法線會互相抵消，抵消掉就用原本的；平均會讓手腳變細，往外推回來一點
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(P, 3)); q.setAttribute('normal', new THREE.BufferAttribute(N, 3)); if (si) { const I = new Uint16Array(n * 4), W = new Float32Array(n * 4); for (let c = 0; c < n; c++) for (let j = 0; j < 4; j++) { I[c * 4 + j] = si.getComponent(B[c], j); W[c * 4 + j] = sw.getComponent(B[c], j); } q.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4)); q.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4)); } q.setIndex(out); return q;
  }
}
function ghostParts(obj) {
  const all = [], out = []; obj.traverse(m => { if (m.isMesh && m.name !== 'fx' && !m.userData.artOutline && !m.userData.artSkip) all.push(m); });
  for (const m of all) { const o = m.isSkinnedMesh && out.find(o => o.m.isSkinnedMesh && o.m.skeleton.bones.length === m.skeleton.bones.length && o.m.skeleton.bones.every((b, i) => b === m.skeleton.bones[i])); if (o) o.l.push(m); else out.push({m, l: [m]}); }
  for (const o of out) { const g0 = o.m.geometry; o.slim = true; o.n = o.l.reduce((a, m) => a + m.geometry.attributes.position.count, 0); const id = o.l.map(m => m.geometry.uuid).join(); const c = GEOS.get(g0); if (c && c.id === id) { o.g = c.g; continue; }          /* 要整串零件都一樣才沿用：兩件披風可能剛好同樣多點 */
    if (o.l.length < 2) { o.g = lowGeo(g0); GEOS.set(g0, {id, g: o.g}); continue; }
    const g = new THREE.BufferGeometry(), ix = [], w = {position: 3, normal: 3, skinIndex: 4, skinWeight: 4}, d = {}; let v = 0; for (const k in w) d[k] = new (k === 'skinIndex' ? Uint16Array : Float32Array)(o.n * w[k]);
    for (const m of o.l) { const q = m.geometry, n = q.attributes.position.count; for (const k in w) for (let i = 0; i < n; i++) for (let j = 0; j < w[k]; j++) d[k][(v + i) * w[k] + j] = q.attributes[k].getComponent(i, j); if (q.index) for (let i = 0; i < q.index.count; i++) ix.push(v + q.index.getX(i)); else for (let i = 0; i < n; i++) ix.push(v + i); v += n; }
    for (const k in w) g.setAttribute(k, new THREE.BufferAttribute(d[k], w[k])); g.setIndex(ix); o.g = lowGeo(g); GEOS.set(g0, {id, g: o.g}); }
  return out.sort((a, b) => b.n - a.n);
}

// 碎塊幾何：20 個三角形、三組頂點（以前三種形狀都送去算，一顆 86 個，畫出來的只有其中一種）。石塊、木條和以前一模一樣；半面盾是一片盾面 6＋盾邊 12＋斷口 2
function chunkGeo() {
  const g = new THREE.InstancedBufferGeometry(), F = 60, r = rng(9), pack = (q, b = () => 1) => { q = q.index ? q.toNonIndexed() : q; q.computeVertexNormals(); const p = q.attributes.position, n = q.attributes.normal, P = new Float32Array(F * 4), N = new Float32Array(F * 3); for (let i = 0; i < p.count; i++) { P.set([p.getX(i), p.getY(i), p.getZ(i), b(i / 3 | 0)], i * 4); N.set([n.getX(i), n.getY(i), n.getZ(i)], i * 3); } return [P, N]; };   // 不到 20 面的，剩下的縮成一點
  const s = new THREE.IcosahedronGeometry(1, 0), p = s.attributes.position, m = new Map(); for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(2)).join(); if (!m.has(k)) m.set(k, .72 + r() * .5); const q = m.get(k); p.setXYZ(i, p.getX(i) * q, p.getY(i) * q, p.getZ(i) * q); } s.computeVertexNormals();
  const bx = new THREE.BoxGeometry(2, 2, 2); { const q = bx.attributes.position; for (let i = 0; i < q.count; i++) if (q.getZ(i) > 0) q.setXYZ(i, q.getX(i) * .7, q.getY(i) * (q.getX(i) > 0 ? .2 : 1), q.getZ(i) * (q.getX(i) > 0 ? .8 : 1.1)); }
  const V = [], S = 6, e = .065, at = i => [Math.sin(i / S * Math.PI) * 1.04, -Math.cos(i / S * Math.PI) * 1.04]; for (let i = 0; i < S; i++) { const a = at(i), b = at(i + 1); V.push(0, 0, .04, ...a, .04, ...b, .04); } for (let i = 0; i <= S; i++) { const a = at(i), b = i < S ? at(i + 1) : at(0); V.push(...a, e, ...a, -e, ...b, -e, ...a, e, ...b, -e, ...b, e); } const hd = new THREE.BufferGeometry(); hd.setAttribute('position', new THREE.Float32BufferAttribute(V, 3));
  const [P1, N1] = pack(bx), [P2, N2] = pack(hd, f => f < S ? (f % 2 ? .9 : 1.08) : .5), A = (k, a, w) => g.setAttribute(k, new THREE.BufferAttribute(a, w)); A('position', s.attributes.position.array, 3); A('normal', s.attributes.normal.array, 3); A('p1', P1, 4); A('n1', N1, 3); A('p2', P2, 4); A('n2', N2, 3); return g;
}
function arrowGeo(L) { const P = [], N = [], K = [], w = rgb(L.wood), m = rgb(L.metal), f = rgb(L.cloth), r = .008, q = [[r, r], [-r, r], [-r, -r], [r, -r]], h = [[.024, 0], [0, .012], [-.024, 0], [0, -.012]], tri = (a, b, c, col) => { A.set(...b).sub(D.set(...a)); B.set(...c).sub(D); C.crossVectors(A, B).normalize(); for (const v of [a, b, c]) { P.push(...v); N.push(C.x, C.y, C.z); K.push(...col); } };
  for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], c = h[i], d = h[(i + 1) % 4]; tri([...a, -.72], [...b, -.72], [...b, -.06], w); tri([...a, -.72], [...b, -.06], [...a, -.06], w); tri([...c, -.05], [...d, -.05], [0, 0, .06], m); tri([...d, -.05], [...c, -.05], [0, 0, -.09], m); } for (let i = 0; i < 3; i++) { const a = i / 3 * TAU, x = Math.cos(a), y = Math.sin(a), t = .05; tri([x * r, y * r, -.54], [x * t, y * t, -.68], [x * r, y * r, -.7], f); tri([x * t, y * t, -.68], [x * t, y * t, -.74], [x * r, y * r, -.7], f); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); return g; }
