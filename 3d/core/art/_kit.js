// 三種美術共用的底層：雜訊貼圖、細節貼圖、霧、陰影、燈光時段、後製管線、換材質。
// 用法（real / cel / paint 介面都一樣）：
//   import art from './art/real.js';
//   art.init({renderer, scene, camera});        // 建立燈光和天空並加進 scene
//   art.light('dusk'); art.sky('dusk');          // 換時段
//   art.light('night','dawn',.4) 或 art.sky(同樣參數)  // 兩個時段之間 0～1 混合（兩支共用同一個狀態，叫一支就夠）
//   art.setTime('dawn', 6)                       // 自動用 6 秒漸變，由 art.update 推進
//   mesh.material = art.material('metal', {color:0x8890a0, pattern:'lamellar'});
//   art.applyCharacter(gltf.scene);              // 主角、同伴、敵將：依材質／網格名稱判斷種類（cel 會加背面外擴外框，多一次 draw call）
//   art.applyCharacter(root, {crowd:true});      // 一般敵人：不加外擴模型，cel 由合成那一道順便描邊，不多 draw call
//   const pp = art.post(renderer, scene, camera); 每格：art.update(dt, camera, focus); pp.render();
//   art.fire(1.2)  回傳一個火焰 Group（火光寫進一張共用的光場貼圖，火再多也不加燈；拿掉時叫 art.untrackFire(group)）
//   art.flash(root, 1, 0xffffff)  受擊閃白，0～1；art.post(...).punch(x,y,強度) 命中時畫面往命中點擠一下
//   art.setTime(0～1)  白天→黃昏→夜晚連續變化；art.ghost(root) 墨影與由下往上實體化；art.lamp／pulse／litAt 照明
//   art.palette.danger / weak / text  地面紅色預兆、金色弱點字、一般字；不受光的材質請用 art.unlit(顏色) 取色，過了調色仍然鮮明；墨線晚上改用 palette.inkLineNight／inkLineHorseNight（art.U.uSil.value > .5 就是晚上），不然黑線看不見
// material 的 opts：color map vertexColors side pattern('mail'|'lamellar'|'wave') wind wave world far flat scale emissive transparent opacity blade(草葉，uv.y 由根到尖) leaf(葉片面片) hard(方正物件，cel 稜線描邊) far(遠山)
//   face／band：材質叫 skin_face、hair_cel 時自動打開（comic 用：臉的大塊乾淨陰影、鬍髮一條亮帶）
//   splat：地面用，頂點色 R＝草的多寡 0～1、G＝潮濕；local：合批過的木頭用，另帶 aO／aN 兩個屬性＝原本零件座標與法線，木紋方向才會對
import * as THREE from 'three';

export const TIMES = ['dawn', 'day', 'dusk', 'night'];
export const KINDS = ['skin', 'cloth', 'leather', 'metal', 'wood', 'stone', 'ground', 'foliage', 'water', 'fire', 'hair'];
export const rnd = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, sm = t => t * t * (3 - 2 * t), ss = (a, b, x) => sm(clamp((x - a) / (b - a)));

// ───────── 可無縫接的雜訊 ─────────
export function fbm(n, cells, oct, seed, gain = .5) {
  const out = new Float32Array(n * n); let amp = 1, sum = 0;
  for (let o = 0; o < oct; o++) {
    const c = cells << o, r = rnd(seed + o * 97), g = Float32Array.from({ length: c * c }, r);
    for (let y = 0; y < n; y++) {
      const fy = y / n * c, iy = fy | 0, ty = sm(fy - iy), y0 = iy * c, y1 = (iy + 1) % c * c;
      for (let x = 0; x < n; x++) {
        const fx = x / n * c, ix = fx | 0, tx = sm(fx - ix), x1 = (ix + 1) % c;
        const a = g[y0 + ix], b = g[y0 + x1], d = g[y1 + ix], e = g[y1 + x1];
        out[y * n + x] += amp * (a + (b - a) * tx + (d + (e - d) * tx - a - (b - a) * tx) * ty);
      }
    }
    sum += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}
export function worley(n, c, seed) {
  const r = rnd(seed), px = Float32Array.from({ length: c * c }, r), py = Float32Array.from({ length: c * c }, r), id = Float32Array.from({ length: c * c }, r);
  const f1 = new Float32Array(n * n), f2 = new Float32Array(n * n), ids = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const fx = x / n * c, fy = y / n * c, ix = fx | 0, iy = fy | 0; let a = 9, b = 9, w = 0;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const k = (iy + j + c) % c * c + (ix + i + c) % c, dx = ix + i + px[k] - fx, dy = iy + j + py[k] - fy, d = dx * dx + dy * dy;
      if (d < a) { b = a; a = d; w = id[k]; } else if (d < b) b = d;
    }
    const k = y * n + x; f1[k] = Math.sqrt(a); f2[k] = Math.sqrt(b); ids[k] = w;
  }
  return { f1, f2, id: ids };
}
export function dataTex(data, n, aniso = 1) {
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
let _noise; // R 大雲 G 中 B 細 A 格狀
export function noiseTex() {
  if (_noise) return _noise; const n = 256, a = fbm(n, 4, 5, 11), b = fbm(n, 8, 4, 23), c = fbm(n, 24, 3, 37), w = worley(n, 12, 5), d = new Uint8Array(n * n * 4);
  const st = v => { let lo = 9, hi = -9; for (const x of v) { if (x < lo) lo = x; if (x > hi) hi = x; } return x => 255 * (x - lo) / (hi - lo); }, sa = st(a), sb = st(b), sc = st(c);
  for (let i = 0; i < n * n; i++) { d[i * 4] = sa(a[i]); d[i * 4 + 1] = sb(b[i]); d[i * 4 + 2] = sc(c[i]); d[i * 4 + 3] = 255 * clamp(w.f1[i] * 1.1); }
  return _noise = dataTex(d, n, 2);
}

// ───────── 細節貼圖：RG 法線、B 粗糙度、A 凹陷明暗（一張貼圖一次取樣就夠，手機省頻寬） ─────────
const _det = new Map();
export function detailTex(key) {
  if (_det.has(key)) return _det.get(key);
  const n = 256, N = n * n, h = new Float32Array(N), ro = new Float32Array(N).fill(.5), al = new Float32Array(N).fill(1); let k = 2;
  const each = f => { for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) f(i, x / n, y / n); };
  if (key === 'cloth') { const a = fbm(n, 6, 4, 3), b = fbm(n, 64, 1, 9); k = 2.4; each((i, u, v) => { const X = u * 32, Y = v * 32, o = ((X | 0) + (Y | 0)) & 1, tx = Math.sin((X % 1) * Math.PI), ty = Math.sin((Y % 1) * Math.PI), t = o ? tx * (.6 + .4 * ty) : ty * (.6 + .4 * tx); h[i] = t * .5 + b[i] * .3 + a[i] * 1.6; ro[i] = .55 + .2 * b[i]; al[i] = .72 + .2 * t + .18 * (a[i] - .5); }); }
  else if (key === 'leather') { const w = worley(n, 22, 4), a = fbm(n, 4, 5, 8), b = fbm(n, 3, 3, 18); k = 3; each(i => { const e = ss(0, .28, w.f2[i] - w.f1[i]); h[i] = e * .6 + a[i] * 1.4; ro[i] = .62 - .3 * ss(.45, .7, b[i]) + .15 * (1 - e); al[i] = .7 + .22 * e + .3 * (a[i] - .5); }); }
  else if (key === 'metal') { const a = fbm(n, 4, 5, 6), b = fbm(n, 40, 2, 7), r = rnd(5), sc = new Float32Array(N); for (let s = 0; s < 90; s++) { let x = r() * n, y = r() * n; const an = r() * 6.28, L = 10 + r() * 70, d = .3 + r() * .7; for (let j = 0; j < L; j++) { sc[((y + n * 9) % n | 0) * n + ((x + n * 9) % n | 0)] = d; x += Math.cos(an); y += Math.sin(an); } } k = 1.6; each(i => { h[i] = a[i] * 2.2 - sc[i] * .35 + b[i] * .25; ro[i] = .36 + .5 * ss(.42, .75, a[i]) + sc[i] * .15; al[i] = .74 + .26 * (1 - ss(.5, .8, a[i])) + sc[i] * .1; }); }
  else if (key === 'mail') { const a = fbm(n, 4, 3, 6); k = 5; each((i, u, v) => { const Y = v * 16, row = Y | 0, X = u * 14 + (row & 1) * .5; let m = 0, dip = 0; for (const [ox, oy] of [[.5, .5], [0, -.5 + .5], [1, 0]]) { const dx = (X % 1) - ox, dy = (Y % 1) - oy, d = Math.hypot(dx, dy * .9); m = Math.max(m, 1 - Math.min(1, Math.abs(d - .42) / .15)); } h[i] = Math.sqrt(m); ro[i] = .42 + .3 * a[i]; al[i] = .25 + .75 * Math.sqrt(m); }); }
  else if (key === 'lamellar') { const a = fbm(n, 5, 4, 6); k = 5; each((i, u, v) => { const Y = v * 5, row = Y | 0, X = u * 7 + (row & 1) * .5, x = X % 1, y = Y % 1, ex = Math.min(x, 1 - x), edge = ss(.0, .09, ex) * ss(0, .1, y) * ss(0, .035, 1 - y), bulge = 1 - Math.pow(Math.abs(x - .5) * 2, 2) * .55, hole = (1 - ss(.03, .055, Math.hypot(x - .5, (y - .74) * 1.4))) + (1 - ss(.03, .055, Math.hypot(x - .5, (y - .26) * 1.4))); h[i] = edge * bulge * (.65 + .6 * (1 - y)) + a[i] * .25 - hole * .5; ro[i] = .34 + .35 * a[i] + (1 - edge) * .3; al[i] = (.28 + .72 * edge) * (1 - hole * .6) * (.85 + .3 * (a[i] - .5)); }); }
  else if (key === 'tile') { const a = fbm(n, 5, 4, 6); k = 5; each((i, u, v) => { const x = u * 8 % 1, y = v * 5 % 1, r = Math.sqrt(Math.max(0, 1 - Math.pow((x - .5) / .36, 2))), g = Math.abs(x - .5) > .36 ? 0 : r; h[i] = g * .9 + (1 - y) * .35 * (g > 0 ? 1 : .4) + a[i] * .2; ro[i] = .5 + .3 * a[i]; al[i] = (.42 + .58 * Math.sqrt(g)) * (.62 + .38 * ss(0, .16, y)) * (.86 + .28 * (a[i] - .5)); }); }
  else if (key === 'wood') { const a = fbm(n, 2, 4, 31), b = fbm(n, 40, 2, 32), kx = worley(n, 3, 3); k = 3.4; each((i, u, v) => { const y = (i / n) | 0, x = i % n, wob = a[y * n + ((x >> 2) % n)] * 1.1; const g = Math.sin((u * 9 + wob * 1.3) * 6.283 * 1) * .5 + .5, f = b[((y >> 4) * n + x) % N]; const crack = ss(.82, .97, g) * ss(.4, .7, f); h[i] = g * .5 + f * .8 - crack * 1.6; ro[i] = .7 + .2 * f; al[i] = .62 + .25 * g * f + .22 * f - crack * .3; }); }
  else if (key === 'stone') { const a = fbm(n, 4, 6, 41, .55), w = worley(n, 5, 42), w2 = worley(n, 18, 43); k = 4; each(i => { const c = ss(0, .12, w.f2[i] - w.f1[i]); h[i] = a[i] * 3 + c * .5 + w2.f1[i] * .35; ro[i] = .6 + .3 * a[i]; al[i] = .5 + .55 * a[i] + .1 * c; }); }
  else if (key === 'ground') { const a = fbm(n, 5, 6, 51, .55), w = worley(n, 20, 52), m = fbm(n, 3, 4, 53); k = 4; each(i => { const peb = w.id[i] > .86 ? (1 - ss(.08, .38, w.f1[i])) * (.35 + (w.id[i] * 37 % 1) * .65) : 0; h[i] = a[i] * 3.6 + peb * .8; ro[i] = .5 + .4 * m[i] + peb * .05; al[i] = .55 + .5 * a[i] + peb * .22; }); }
  else if (key === 'foliage') { const a = fbm(n, 5, 4, 61), h1 = new Float32Array(N), r = rnd(62); for (let q = 0; q < 2600; q++) { const x = r() * n, y = r() * n, an = r() * 6.283, L = 7 + r() * 8, W = 1.5 + r() * 1.6, v = .35 + .65 * q / 2600; for (let j = 0; j <= L; j++) { const w = W * Math.sin(Math.min(1, j / L + .08) * Math.PI); for (let b = -w; b <= w; b += .7) { const X = (x + Math.cos(an) * j - Math.sin(an) * b + n * 2) % n | 0, Y = (y + Math.sin(an) * j + Math.cos(an) * b + n * 2) % n | 0; h1[Y * n + X] = v * (1 - .3 * Math.abs(b) / (w + .1)); } } } k = 2.2; each(i => { h[i] = h1[i] * 1.5 + a[i]; ro[i] = .5 + .25 * (1 - h1[i]); al[i] = .18 + .95 * h1[i] * (.7 + .6 * a[i]); }); } // 一片片疊起來的葉子
  else { const w = worley(n, 48, 71), a = fbm(n, 6, 4, 72); k = 1.4; each(i => { h[i] = w.f1[i] * .5 + a[i]; ro[i] = .5 + .25 * (a[i] - .5); al[i] = .9 + .12 * a[i]; }); } // skin
  const d = new Uint8Array(N * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, dx = (h[y * n + (x + n - 1) % n] - h[y * n + (x + 1) % n]) * k, dy = (h[((y + n - 1) % n) * n + x] - h[((y + 1) % n) * n + x]) * k, l = 1 / Math.hypot(dx, dy, 1);
    d[i * 4] = 127.5 + 127.5 * dx * l; d[i * 4 + 1] = 127.5 + 127.5 * dy * l; d[i * 4 + 2] = 255 * clamp(ro[i]); d[i * 4 + 3] = 255 * clamp(al[i]);
  }
  const t = dataTex(d, n, key === 'ground' ? 4 : 2); _det.set(key, t); return t;
}
export const SCALE = { skin: 11, cloth: 6, leather: 5, metal: 3.2, mail: 9, lamellar: 3.4, tile: .75, wood: 1.6, stone: .55, ground: .3, foliage: .8, hair: 6 };

// ───────── 著色器共用片段 ─────────
export const GLSL_V = `
varying vec3 vW,vO,vON;varying float vI;uniform float uTime;uniform vec3 uFocus;uniform vec4 uWind;`;
export const GLSL_F = `
varying vec3 vW,vO,vON;varying float vI;
uniform float uTime;uniform vec3 uFog,uFogSun,uSun,uSunC;uniform vec4 uFogP;uniform sampler2D uNoise,uDetail,uField;uniform vec4 uFieldP;uniform vec3 uFire;uniform float uScale,uFlash,uTorch,uSil;uniform vec3 uFlashC;
// 光場：xyz＝光來的方向（世界座標）、w＝強度
vec4 artFire(){vec4 t=texture2D(uField,(vW.xz-uFieldP.xy)*uFieldP.z+.5);vec2 e=abs((vW.xz-uFieldP.xy)*uFieldP.z);float i=t.r*4.*(1.-smoothstep(.42,.5,max(e.x,e.y)))*(1.-smoothstep(2.2,8.,vW.y));vec2 d=t.gb*2.-1.;return vec4(normalize(vec3(d.x,.42+max(0.,1.1-vW.y)*.35,d.y)),i*uTorch*uFieldP.w);}
float gSh=1.,gCt=0.;vec3 artO=vec3(1.,1.,0.);vec4 aD=vec4(.5,.5,.5,1.);vec2 aG1,aG2;
vec2 artSel(vec3 p,vec3 a){return a.x>a.y&&a.x>a.z?p.zy:a.y>a.z?p.xz:p.xy;}
vec4 artDetail(sampler2D t,float s){
#ifdef ART_WORLD
 vec3 p=vW,a=vec3(0.,1.,0.);
#else
 vec3 p=vO+vI*7.3,a=abs(vON);
#endif
 aG1=artSel(dFdx(p),a)*s;aG2=artSel(dFdy(p),a)*s;return textureGrad(t,artSel(p,a)*s,aG1,aG2);}
vec3 artBump(vec3 N,vec2 b){vec3 q0=mat3(viewMatrix)*dFdx(vW),q1=mat3(viewMatrix)*dFdy(vW),a=cross(q1,N),c=cross(N,q0),T=a*aG1.x+c*aG2.x,B=a*aG1.y+c*aG2.y;float d=max(dot(T,T),dot(B,B)),s=d==0.?0.:inversesqrt(d);return normalize(T*(b.x*s)+B*(b.y*s)+N);}
float artFogK(){vec3 r=vW-cameraPosition;float d=length(r),b=uFogP.y,t=r.y*b;return uFogP.x*d*exp(-max(cameraPosition.y-uFogP.z,0.)*b)*(abs(t)>1e-3?(1.-exp(-t))/t:1.);}
vec3 artFogC(vec3 v){return mix(uFog,uFogSun,pow(max(dot(v,uSun),0.),uFogP.w));}
`;
const SH_NEW = {
  soft: `vec2 f=fract(q*z),c=(floor(q*z)+.5)*t,k=t*r;float s=(1.-f.y)*((1.-f.x)*aCmp(m,c-k,p.z)+aCmp(m,c+vec2(0.,-k.y),p.z)+f.x*aCmp(m,c+vec2(k.x,-k.y),p.z))+((1.-f.x)*aCmp(m,c+vec2(-k.x,0.),p.z)+aCmp(m,c,p.z)+f.x*aCmp(m,c+vec2(k.x,0.),p.z))+f.y*((1.-f.x)*aCmp(m,c+vec2(-k.x,k.y),p.z)+aCmp(m,c+vec2(0.,k.y),p.z)+f.x*aCmp(m,c+k,p.z));s*=.25;`,
  crisp: `vec2 g=q*z-.5,f=fract(g),c=(floor(g)+.5)*t;float s=mix(mix(aCmp(m,c,p.z),aCmp(m,c+vec2(t.x,0.),p.z),f.x),mix(aCmp(m,c+vec2(0.,t.y),p.z),aCmp(m,c+t,p.z),f.x),f.y);s=smoothstep(.38,.62,s);`,
  // 地面用：同樣四次取樣，順便看擋光的東西離地多近（.0052＝四十公分左右），gCt＝腳底、箱底的接觸影
  crispCt: `vec2 g=q*z-.5,f=fract(g),c=(floor(g)+.5)*t;vec4 d=p.z-vec4(aDep(m,c),aDep(m,c+vec2(t.x,0.)),aDep(m,c+vec2(0.,t.y)),aDep(m,c+t)),w=step(d,vec4(0.)),k=vec4((1.-f.x)*(1.-f.y),f.x*(1.-f.y),(1.-f.x)*f.y,f.x*f.y);float s=smoothstep(.38,.62,dot(w,k));gCt=smoothstep(.38,.62,dot(step(d,vec4(.0052)),k))*(1.-s);`,
  brush: `q+=(texture2D(uBrush,vW.xz*.33+vW.y*.21).rg-.5)*t*7.;vec2 g=q*z-.5,f=fract(g),c=(floor(g)+.5)*t;float s=mix(mix(aCmp(m,c,p.z),aCmp(m,c+vec2(t.x,0.),p.z),f.x),mix(aCmp(m,c+vec2(0.,t.y),p.z),aCmp(m,c+t,p.z),f.x),f.y);`,
  brushFine: `q+=(texture2D(uBrush,vW.xz*.33+vW.y*.21).rg-.5)*t*1.2;vec2 g=q*z-.5,f=fract(g),c=(floor(g)+.5)*t;float s=mix(mix(aCmp(m,c,p.z),aCmp(m,c+vec2(t.x,0.),p.z),f.x),mix(aCmp(m,c+vec2(0.,t.y),p.z),aCmp(m,c+t,p.z),f.x),f.y);`, // 人物用：抖動小，臉上才不會出現假裂痕
};
const shadowChunk = mode => THREE.ShaderChunk.shadowmap_pars_fragment.replace('float getShadow(', 'float getShadowOld(') + `
#ifdef USE_SHADOWMAP
float aDep(sampler2D m,vec2 u){return unpackRGBAToDepth(textureLod(m,u,0.));}
float aCmp(sampler2D m,vec2 u,float c){return step(c,unpackRGBAToDepth(textureLod(m,u,0.)));}
float getShadow(sampler2D m,vec2 z,float I,float b,float r,vec4 pp){vec3 p=pp.xyz/pp.w;p.z+=b;gSh=1.;if(p.z>1.||p.x<0.||p.x>1.||p.y<0.||p.y>1.)return 1.;vec2 t=1./z,q=p.xy;
 ${SH_NEW[mode]}
 vec2 e=min(p.xy,1.-p.xy);s=mix(1.,s,I*smoothstep(0.,.06,min(e.x,e.y)));gSh=s;return s;}
#endif
`;
const PROJ = o => `
vec4 aW=vec4(transformed,1.);
#ifdef USE_BATCHING
aW=batchingMatrix*aW;
#endif
#ifdef USE_INSTANCING
aW=instanceMatrix*aW;vI=fract(sin(dot(instanceMatrix[3].xz,vec2(12.9898,78.233)))*43758.5453);
#else
vI=0.;
#endif
aW=modelMatrix*aW;
${o.wind ? `{float k=${o.wind.toFixed(2)}*${o.blade ? 'uv.y*uv.y' : 'smoothstep(.6,5.,aW.y-modelMatrix[3].y)'};float g=sin(aW.x*.35+uTime*1.3)*.5+sin(aW.z*.6-uTime*1.9+aW.x*.2)*.35+.4;aW.xz+=uWind.xy*g*k*uWind.z;aW.xz+=k*.12*vec2(sin(uTime*5.+aW.x*3.),cos(uTime*4.3+aW.z*3.));
${o.blade ? 'vec2 pd=aW.xz-uFocus.xz;float pl=length(pd);aW.xz+=pd/max(pl,.01)*uv.y*.45*(1.-smoothstep(.3,1.1,pl));aW.y-=uv.y*.18*(1.-smoothstep(.3,1.1,pl));' : ''}}` : ''}
vW=aW.xyz;vec4 mvPosition=viewMatrix*aW;gl_Position=projectionMatrix*mvPosition;`;
const WAVE = a => `{float k=uv.x*uv.x*${a.toFixed(3)};float w=sin(uv.x*5.-uTime*4.2+uv.y*1.7)+.5*sin(uv.x*11.-uTime*6.1+uv.y*3.);transformed+=normal*w*k;objectNormal=normalize(objectNormal);}`;

// 由下往上實體化：uCut＝(底 y, 高度, 進度)。切口是不規則的墨邊
const CUT = `{float cn=texture2D(uNoise,vW.xz*.55+vW.y*.2).g*.6+texture2D(uNoise,vW.zx*1.7).b*.4;float ch=uCut.x+uCut.y*uCut.z*1.12-uCut.y*.08+(cn-.5)*.34;if(vW.y>ch)discard;outgoingLight=mix(outgoingLight,uInk,smoothstep(ch-.16,ch-.03,vW.y));}`;
// 改寫內建材質。f：{pars, vary(頂點和像素共用的 varying), albedo, rough, bump, light(整段取代), out, shadow, nrmV(改頂點法線), mapBias(貼圖取模糊一級的，負數更清楚)}
export function patch(mat, U, o, f, key) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, mat.userData.u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + (o.local ? 'attribute vec3 aO,aN;' : '') + (o.blade ? 'varying float uvY;' : '') + (f.vary || '') + GLSL_V)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + (f.nrmV || ''))
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.local ? 'vO=aO;vON=aN;' : 'vO=position;vON=normal;'}${o.wave ? WAVE(o.wave) : ''}${o.blade ? `{vec2 sd=normalize(vec2(normal.z,-normal.x)+1e-5);transformed.xz+=sd*(uv.x-.5)*${(f.bladeW || 0).toFixed(4)}*(1.-uv.y*.6);transformed.y*=${(f.bladeH || 1).toFixed(2)};}` : ''}${f.vert || ''}`)
      .replace('#include <project_vertex>', PROJ(o));
    let s = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + (o.world ? '#define ART_WORLD\n' : '') + (o.build ? 'uniform vec3 uCut;uniform vec3 uInk;\n' : '') + GLSL_F + (f.vary || '') + (f.pars || ''))
      .replace('#include <shadowmap_pars_fragment>', shadowChunk(f.shadow || 'soft'))
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + (o.splat ? '' : '#include <color_fragment>\n') + (f.albedo || '') + '\n#ifdef USE_AOMAP\nartO=texture2D(aoMap,vAoMapUv).rgb;diffuseColor.rgb*=mix(.66,1.,artO.r);\n#endif\n').replace(/#include <color_fragment>(?=[\s\S]{0,40}#include <alphamap_fragment>)/, '')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (f.rough || ''))
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (f.bump || ''))
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + (f.mat || ''))
      .replace('#include <aomap_fragment>', '#ifdef USE_AOMAP\nfloat ambientOcclusion=mix(.42,1.,artO.r);reflectedLight.indirectDiffuse*=ambientOcclusion;reflectedLight.indirectSpecular*=ambientOcclusion;\n#endif'); // 烘焙的遮蔽留底，全黑的地方不會變成一團黑
    if (f.mapBias) s = s.replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', `texture2D( map, vMapUv, ${f.mapBias.toFixed(1)} )`));
    if (f.light) s = s.replace(/#include <lights_toon_fragment>[\s\S]*?#include <lights_fragment_end>/, f.light).replace(/vec3 outgoingLight = [^;]+;/, 'vec3 outgoingLight=artOut;');
    s = s.replace('#include <opaque_fragment>', () => (f.out || '') + '\noutgoingLight=mix(outgoingLight,uFlashC,uFlash);\n' + (o.build ? CUT : '') + (f.fog || 'outgoingLight=mix(outgoingLight,artFogC(normalize(vW-cameraPosition)),min(1.-exp(-artFogK()),.97));') + '\n#include <opaque_fragment>\n' + (f.post || ''));
    sh.fragmentShader = s;
  };
  mat.customProgramCacheKey = () => key + JSON.stringify([o.wind || 0, o.wave || 0, !!o.blade, !!o.world, !!o.far, !!o.rim, !!o.crowd, !!o.transparent, !!o.local, !!o.splat, !!o.build, !!o.face, !!o.band]);
  return mat;
}

// ───────── 光場：地面上每一公尺記「多亮、光從哪來」，火把再多也只取樣一次 ─────────
class Field {
  constructor(n = 96, size = 72) { this.n = n; this.size = size; this.cx = this.cz = 0; this.acc = new Float32Array(n * n * 3); this.data = new Uint8Array(n * n * 4); const t = this.tex = new THREE.DataTexture(this.data, n, n, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; }
  build(list, fx, fz) {
    const { n, size, acc, data } = this, c = size / n; this.cx = Math.round(fx / c) * c; this.cz = Math.round(fz / c) * c; acc.fill(0);
    for (const { x, z, r, i } of list) { const gx = (x - this.cx) / c + n / 2 - .5, gz = (z - this.cz) / c + n / 2 - .5, R = r / c, x0 = Math.max(0, Math.ceil(gx - R)), x1 = Math.min(n - 1, Math.floor(gx + R)), z0 = Math.max(0, Math.ceil(gz - R)), z1 = Math.min(n - 1, Math.floor(gz + R));
      for (let b = z0; b <= z1; b++) for (let a = x0; a <= x1; a++) { const dx = gx - a, dz = gz - b, d = Math.hypot(dx, dz) / R; if (d >= 1) continue; const w = i * (1 - d * d) * (1 - d * d) / (.30 + d * d * 5), k = (b * n + a) * 3, m = 1 / (Math.hypot(dx, dz) + .6); acc[k] += w; acc[k + 1] += w * dx * m; acc[k + 2] += w * dz * m; } }
    for (let k = 0, j = 0; k < acc.length; k += 3, j += 4) { const w = acc[k]; if (w > 0) { data[j] = Math.min(255, w * 63.75); data[j + 1] = 127.5 + 127.5 * acc[k + 1] / w; data[j + 2] = 127.5 + 127.5 * acc[k + 2] / w; } else { data[j] = 0; data[j + 1] = data[j + 2] = 128; } } this.tex.needsUpdate = true;
  }
  at(x, z) { const { n, size } = this, a = Math.round((x - this.cx) / size * n + n / 2 - .5), b = Math.round((z - this.cz) / size * n + n / 2 - .5); return a < 0 || b < 0 || a >= n || b >= n ? 0 : this.acc[(b * n + a) * 3]; }
}

// ───────── 法線平滑（外框線用）：同一位置的面法線相加，硬邊也不會裂開 ─────────
export function smoothNormals(g) {
  if (g.attributes.aSmooth) return; const p = g.attributes.position, nn = g.attributes.normal, m = new Map(), key = new Array(p.count);
  for (let i = 0; i < p.count; i++) { const k = key[i] = Math.round(p.getX(i) * 2e3) + ',' + Math.round(p.getY(i) * 2e3) + ',' + Math.round(p.getZ(i) * 2e3); let v = m.get(k); if (!v) m.set(k, v = [0, 0, 0, []]); const x = nn.getX(i), y = nn.getY(i), z = nn.getZ(i); if (!v[3].some(q => q[0] * x + q[1] * y + q[2] * z > .98)) { v[3].push([x, y, z]); v[0] += x; v[1] += y; v[2] += z; } }
  const a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const v = m.get(key[i]), l = Math.hypot(v[0], v[1], v[2]) || 1; a[i * 3] = v[0] / l; a[i * 3 + 1] = v[1] / l; a[i * 3 + 2] = v[2] / l; }
  g.setAttribute('aSmooth', new THREE.BufferAttribute(a, 3));
}

// ───────── 從名稱猜材質種類（模型同事的 GLB 用材質名或網格名標示即可） ─────────
const GUESS = [['hair', /hair|beard|brow|髮|鬚|horse_?mane/i], ['skin', /skin|face|head|hand|body|flesh|eye|膚/i], ['metal', /metal|steel|iron|bronze|gold|mail|lamel|armou?r|helm|blade|sword|plate|甲|鐵|金/i], ['leather', /leather|belt|boot|strap|shoe|皮/i], ['wood', /wood|shaft|handle|bow|木/i], ['stone', /stone|rock|石/i], ['foliage', /leaf|leaves|grass|葉|草/i], ['cloth', /./]];
export const guessKind = s => GUESS.find(g => g[1].test(s))[0];
const guessPattern = s => /mail|鎖/i.test(s) ? 'mail' : /lamel|札|鱗/i.test(s) ? 'lamellar' : undefined;

// ───────── 美術模組本體 ─────────
const C = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k);
const mixP = (a, b, k) => k <= 0 ? a : k >= 1 ? b : lerpP(a, b, k);
const lerpP = (a, b, k) => { if (typeof a === 'string') return '#' + C(a, b, k).getHexString(); if (typeof a === 'number') return a + (b - a) * k; if (Array.isArray(a)) return a.map((x, i) => lerpP(x, b[i], k)); const o = {}; for (const i in a) o[i] = b[i] === undefined ? a[i] : lerpP(a[i], b[i], k); return o; };
// 兩個時段混合。太陽和月亮不能在天上飛過去：前半段舊的光淡出，過一半換新的光從低處升起
function blendP(a, b, k) { if (k <= 0 || a === b) return a; if (k >= 1) return b; const o = lerpP(a, b, k), n = k < .5 ? a : b, w = Math.abs(2 * k - 1), jump = Math.abs(a.sun[0] - b.sun[0]) > 25 || !!a.star !== !!b.star; if (jump) { o.sun = [n.sun[0], n === b ? n.sun[1] * (.35 + .65 * w) : n.sun[1]]; o.sunCol = n.sunCol; o.sunI = n.sunI; o.sunK = sm(w); o.rays = (n.rays ?? 0) * w; } return o; }

export function makeArt(def) {
  const U = { uTime: { value: 0 }, uFocus: { value: new THREE.Vector3(0, -99, 0) }, uWind: { value: new THREE.Vector4(.8, .35, 1, 0) }, uFog: { value: new THREE.Color() }, uFogSun: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color() }, uFogP: { value: new THREE.Vector4(.01, .1, 0, 6) }, uNoise: { value: null }, uTorch: { value: 0 }, uSil: { value: 0 }, uField: { value: null }, uFieldP: { value: new THREE.Vector4(0, 0, 1 / 72, 1) }, uFire: { value: new THREE.Color('#ff9a4a') }, uInk: { value: new THREE.Color(def.palette.inkLine || '#14100e') } }; const field = new Field(), pulses = []; U.uField.value = field.tex;
  for (const k in def.uniforms || {}) U[k] = { value: def.uniforms[k] };
  for (const k in def.presets) def.presets[k] = { sil: 0, fogMul: 1, fogSunMul: 1, ...def.presets[k] }; // 補齊沒寫的值，兩個時段之間才會平順混合、不會最後一格跳掉
  const mats = new Set(), fires = [], cache = new Map(); let E = null, cur = null, curName = 'dusk', envName = '', mixed = '', from = null, to = null, tk = 0, tdur = 0;
  const A = {
    name: def.name, look: def.look || def.name, palette: def.palette, presets: def.presets, U, lights: null, dome: null,
    init(engine) {
      E = engine; if (A.lights) A.dispose(); U.uNoise.value = noiseTex(); def.setup?.(A, E, U);
      const g = A.lights = new THREE.Group(); g.name = 'art-lights'; const sun = g.sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); const c = sun.shadow.camera, R = A.shadowSize = 13; c.left = c.bottom = -R; c.right = c.top = R; c.near = 1; c.far = 120; sun.shadow.bias = -.0006; sun.shadow.normalBias = .035; sun.shadow.radius = def.shadowRadius || 1;
      g.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1); if (def.fill) { g.fill = new THREE.DirectionalLight(0xffffff, 0); g.add(g.fill, g.fill.target); } g.add(sun, sun.target, g.hemi);
      A.dome = def.buildSky(A, U); A.dome.name = 'art-sky'; E.scene?.add(g, A.dome);
      if (E.renderer) { E.renderer.shadowMap.enabled = true; E.renderer.shadowMap.type = THREE.BasicShadowMap; E.renderer.toneMapping = THREE.NoToneMapping; } if (E.useShadow) E.useShadow(sun); // 有引擎就讓引擎管陰影範圍 // 陰影過濾自己做，所以用最便宜的 Basic
      A.setTime(curName); return A;
    },
    light(a, b, k) { if (a) b ? A.mix(a, b, k) : a === curName && !from && !mixed ? 0 : A.setTime(a); return A.lights; },
    sky(a, b, k) { A.light(a, b, k); return A.dome; },
    mix(a, b, k) { const P = def.presets, s = a + b + k; if (s === mixed) return A; mixed = s; from = null; cur = blendP(P[a] || P.day, P[b] || P.day, k); apply(); const n = k < .5 ? a : b; if (n !== envName) { envName = n; def.onTime?.(A, U, n, E); } curName = n; if (k <= 0 || k >= 1) mixed = ''; return A; },
    // 不受光材質（預兆圈、字、特效）用的顏色：抵銷這套美術的曝光與調色，畫面上才會接近原色
    unlit(c, gain = 1) { return new THREE.Color(c).multiplyScalar((def.unlit || 1) * gain / (def.expIn ? cur?.exp ?? 1 : 1)); },
    get time() { return curName; }, get preset() { return cur; },
    // 字串＝時段；數字 0～1＝白天 0 → 黃昏 0.5 → 夜晚 1，連續變化
    setTime(t, secs = 0) { if (typeof t === 'number') { t = clamp(t); return t < .5 ? A.mix('day', 'dusk', t * 2) : A.mix('dusk', 'night', t * 2 - 1); } if (!def.presets[t]) t = 'day'; mixed = ''; if (secs > 0 && cur) { if (t !== curName) { from = curName; to = t; tk = 0; tdur = secs; } } else { from = null; cur = def.presets[t]; curName = t; apply(); envName = t; def.onTime?.(A, U, t, E); } return A; },
    material(kind, opts = {}) {
      const key = kind + JSON.stringify(opts, function (k, x) { const v = this[k]; return v?.isTexture ? v.uuid : v?.isColor ? v.getHex() : x; }); if (!opts.unique && cache.has(key)) return cache.get(key);
      const o = { ...opts }, m = def.material(kind, o, U, A); m.name = kind; if (o.nrm && 'normalMap' in m) { m.normalMap = o.nrm; m.normalScale.setScalar(def.nrm ?? 1); } if (o.orm && 'aoMap' in m) { m.aoMap = o.orm; if (m.isMeshStandardMaterial) { m.roughnessMap = m.metalnessMap = o.orm; m.roughness = opts.roughness ?? 1; m.metalness = opts.metalness ?? 1; } } m.userData.kind = kind; m.userData.opts = opts; mats.add(m); m.addEventListener('dispose', () => { mats.delete(m); cache.delete(key); }); if (!opts.unique) cache.set(key, m); return m;
    },
    // 角色與場景都用這支：讀 mesh.userData.kind / artOpts，沒有就從名稱猜
    apply(root, { character = false, crowd = false, outline = true } = {}) {
      const list = []; root.traverse(o => { if (o.isMesh && !o.userData.artOutline && !o.userData.artSkip) list.push(o); });
      for (const o of list) {
        for (const c of [...o.children]) if (c.userData.artOutline) { o.remove(c); c.material.dispose(); }
        const conv = src => { const was = src.userData?.opts; if (was) { const k = { ...was, unique: undefined }; if (character) { k.rim = true; k.crowd = crowd || undefined; k.hero = !crowd && outline || undefined; } return A.material(src.userData.kind, k); } // 換美術：從舊材質記下的選項重做一份
          const nm = (src.name || '') + ' ' + o.name, kind = o.userData.kind || src.userData?.kind || guessKind(nm); return A.material(kind, { color: src.color && src.color.getHex() !== 0xffffff ? '#' + src.color.getHexString() : undefined, map: src.map || undefined, nrm: src.normalMap || undefined, orm: src.aoMap || src.roughnessMap || undefined, vertexColors: src.vertexColors || !!o.geometry.attributes.color || undefined, side: src.side || undefined, pattern: guessPattern(nm), face: /skin_?face/i.test(nm) || undefined, band: /hair_?cel/i.test(nm) || undefined, rim: character || undefined, crowd: crowd || undefined, hero: character && !crowd && outline || undefined, ...(o.userData.artOpts || {}) }); };
        o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
        if (character) { o.castShadow = true; o.receiveShadow = true; }
        if (def.outline && outline && (character || o.userData.outline)) def.outline(o, A, U);
      } return root;
    },
    applyCharacter(root, opt = {}) { return A.apply(root, { character: true, ...opt, outline: opt.crowd ? false : opt.outline ?? true }); },
    flash(root, k, color = 0xffffff) { root.traverse(o => { if (!o.isMesh || o.userData.artOutline || !o.material?.userData?.kind) return; if (!o.material.userData.priv) { if (k <= 0) return; const s = o.material; o.material = A.material(s.userData.kind, { ...s.userData.opts, unique: true }); o.material.userData.priv = true; } const u = o.material.userData.u; u.uFlash.value = k; u.uFlashC.value.set(color); }); },
    fire(size = 1, { light = true, radius = 8 } = {}) { const g = new THREE.Group(), m = new THREE.Mesh(FLAME, A.material('fire')); m.scale.setScalar(size); m.renderOrder = 5; m.userData.kind = 'fire'; g.add(m); g.userData.flame = { size, light, radius }; fires.push(g); return g; },
    // 沒有火焰模型的燈（燈籠、爐子）：把任何 Object3D 登記成光源
    lamp(obj, { size = 1, radius = 8 } = {}) { obj.userData.flame = { size, light: true, radius }; if (!fires.includes(obj)) fires.push(obj); return obj; },
    pulse(x, z, radius = 6, power = 2, sec = .25) { pulses.push({ x, z, r: radius, i: power, sec, t: 0 }); },   // 爆炸、火花的瞬間亮光
    litAt(x, z) { return field.at(x, z); },   // 這一點被火照到多亮（0 沒照到，0.25 以上算照明範圍內），玩法可以直接用
    // 墨影：const b = art.ghost(root)；b.ok(false) 變紅發抖；b.progress(0～1) 由下往上變成實物；b.done() 還原正常材質
    ghost(root, { height } = {}) {
      root.updateWorldMatrix(true, true); const bx = new THREE.Box3().setFromObject(root), cut = { value: new THREE.Vector3(bx.min.y, height || Math.max(.3, bx.max.y - bx.min.y), 0) }, bad = { value: 0 }, list = [];
      const gm = ghostMat(U, def, cut, bad); root.traverse(o => { if (o.isMesh && !o.userData.artOutline && !o.userData.artSkip) list.push({ o, mat: o.material, cast: o.castShadow }); });
      for (const e of list) { const o = e.o, solid = m => { const n = A.material(m.userData.kind || 'wood', { ...(m.userData.opts || {}), build: true, unique: true }); n.userData.u.uCut = cut; n.userData.u.uInk = U.uInk; return n; }; e.solid = Array.isArray(e.mat) ? e.mat.map(solid) : solid(e.mat); e.g = o.isInstancedMesh ? Object.assign(new THREE.InstancedMesh(o.geometry, gm, 0), { instanceMatrix: o.instanceMatrix, count: o.count }) : new THREE.Mesh(o.geometry, gm); e.g.userData.artSkip = true; e.g.renderOrder = 3; o.add(e.g); o.material = e.solid; o.castShadow = false; }
      return { ok(v) { bad.value = v ? 0 : 1; }, moved() { bx.setFromObject(root); cut.value.x = bx.min.y; }, progress(k) { cut.value.z = clamp(k); for (const e of list) e.o.castShadow = e.cast && k > .5; }, done() { for (const e of list) { e.o.remove(e.g); e.o.material = e.mat; e.o.castShadow = e.cast; for (const m of [].concat(e.solid)) m.dispose(); } gm.dispose(); list.length = 0; } };
    },
    trackFire(g) { if (!fires.includes(g)) fires.push(g); }, untrackFire(g) { const i = fires.indexOf(g); if (i >= 0) fires.splice(i, 1); },
    update(dt, camera, focus) {
      U.uTime.value += dt; if (from) { tk = tk + dt / tdur; if (tk > .9995) tk = 1; const a = from, b = to; A.mix(a, b, tk); if (tk < 1) { from = a; to = b; } else A.setTime(b); }
      camera ||= E?.camera; const L = A.lights; if (!L) return;
      const f = focus || (camera && _v.copy(camera.position).addScaledVector(camera.getWorldDirection(_d), 7)); if (f) { if (focus) U.uFocus.value.copy(f); if (!E?.useShadow) { const q = L.sun.shadow.camera, d = U.uSun.value; if (A.shadowHalf && A.shadowHalf !== A.shadowSize) { const R = A.shadowSize = A.shadowHalf; q.left = q.bottom = -R; q.right = q.top = R; q.updateProjectionMatrix(); } const s = A.shadowSize * 2 / 1024; // 對齊陰影格點，走動時影子不會抖
        _r.set(0, 1, 0).cross(d).normalize(); _u.crossVectors(d, _r); const a = Math.round(f.dot(_r) / s) * s, b = Math.round(f.dot(_u) / s) * s, c = f.dot(d); L.sun.target.position.set(0, 0, 0).addScaledVector(_r, a).addScaledVector(_u, b).addScaledVector(d, c); L.sun.position.copy(L.sun.target.position).addScaledVector(d, 55); } }
      if (camera) { A.dome.position.copy(camera.position); }
      if (f) { const t = U.uTime.value, list = []; for (const g of fires) { const q = g.userData.flame; if (!q.light || !g.visible) continue; g.getWorldPosition(_v2); if (Math.abs(_v2.x - f.x) < 48 && Math.abs(_v2.z - f.z) < 48) list.push({ x: _v2.x, z: _v2.z, r: q.radius, i: q.size * (.90 + .07 * Math.sin(t * 11 + _v2.x * 3) + .06 * Math.sin(t * 23.7 + _v2.z)) }); } for (let i = pulses.length; i--;) { const p = pulses[i]; p.t += dt; if (p.t >= p.sec) { pulses.splice(i, 1); continue; } list.push({ x: p.x, z: p.z, r: p.r, i: p.i * (1 - p.t / p.sec) }); } field.build(list, f.x, f.z); U.uFieldP.value.set(field.cx, field.cz, 1 / field.size, 1); }
      def.tick?.(A, U, dt, camera, f);
    },
    post(renderer, scene, camera) { return new Post(renderer, scene, camera, def, A, U); },
    dispose() { A.lights?.removeFromParent(); A.dome?.removeFromParent(); A.dome?.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); A.lights?.sun.shadow.map?.dispose(); for (const m of [...mats]) m.dispose(); def.teardown?.(A); A.lights = A.dome = null; },
    get stats() { return { materials: mats.size }; },
  };
  const _v2 = new THREE.Vector3(), _v = new THREE.Vector3(), _d = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3();
  function apply() {
    const p = cur, L = A.lights; U.uSun.value.setFromSphericalCoords(1, (90 - p.sun[1]) * Math.PI / 180, p.sun[0] * Math.PI / 180); const sk = p.sunK ?? 1; U.uSunC.value.set(p.sunCol).multiplyScalar(p.sunI * sk); if (E?.shadow?.dir) E.shadow.dir.copy(U.uSun.value);
    U.uFog.value.set(p.fog).multiplyScalar(p.fogMul ?? 1); U.uFogSun.value.set(p.fogSun).multiplyScalar(p.fogSunMul ?? 1); U.uFogP.value.set(p.fogD, p.fogH, 0, p.fogPow ?? 6); U.uTorch.value = p.torch;
    if (L) { L.sun.color.set(p.sunCol); L.sun.intensity = p.sunI * sk; if (L.fill) { L.fill.color.set(p.fill); L.fill.intensity = p.fillI; const f = p.fillDir || [p.sun[0] + 187, 40]; L.fill.position.setFromSphericalCoords(1, (90 - f[1]) * Math.PI / 180, f[0] * Math.PI / 180); } L.hemi.color.set(p.hemi); L.hemi.groundColor.set(p.gnd); L.hemi.intensity = p.hemiI; } U.uSil.value = p.sil ?? 0;
    def.onApply?.(A, U, p);
  }
  return A;
}
// 墨影材質：半透明水墨，邊緣濃、中間淡，墨色慢慢暈動；不能放時變紅並發抖
function ghostMat(U, def, cut, bad) {
  const st = { real: 0, cel: 1, paint: 2 }[def.name], P = def.palette;
  return new THREE.ShaderMaterial({ transparent: true, side: THREE.FrontSide, uniforms: { ...U, uCut: cut, uBad: bad, uA: { value: new THREE.Color(P.ghostOk) }, uB: { value: new THREE.Color(P.ghostBad) } }, vertexShader: `varying vec3 vW,vN;uniform float uTime,uBad;void main(){vec4 p=vec4(position,1.);vec3 n=normal;
#ifdef USE_INSTANCING
p=instanceMatrix*p;n=mat3(instanceMatrix)*n;
#endif
p=modelMatrix*p;p.x+=uBad*.022*sin(uTime*46.)*step(.5,fract(uTime*.9));vW=p.xyz;vN=normalize(mat3(modelMatrix)*n);gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader: `varying vec3 vW,vN;uniform vec3 uCut,uA,uB;uniform float uTime,uBad,uSil;uniform sampler2D uNoise;void main(){float cn=texture2D(uNoise,vW.xz*.55+vW.y*.2).g*.6+texture2D(uNoise,vW.zx*1.7).b*.4;float ch=uCut.x+uCut.y*uCut.z*1.12-uCut.y*.08+(cn-.5)*.34;if(uCut.z>0.&&vW.y<ch-.05)discard;
vec3 v=normalize(cameraPosition-vW);float e=1.-abs(dot(normalize(vN),v));float n=texture2D(uNoise,vec2(vW.x+vW.z,vW.y)*.22+uTime*.012).r*.6+texture2D(uNoise,vec2(vW.x-vW.z,vW.y*1.3)*.7-uTime*.02).g*.4;float a;
${[`a=.34+.5*pow(e,1.6)+(n-.5)*.7;`, `a=.42+.40*smoothstep(.60,.63,e)+.16*step(.52,n);`, `a=.36+.42*smoothstep(.35,.8,e+(n-.5)*.5)+.22*smoothstep(.45,.6,n);`][st]}
a+=(uCut.z>0.?.5*smoothstep(ch+.22,ch,vW.y):0.);a=clamp(a,.16,.92);vec3 c=mix(uA,uB,uBad);c*=.8+.5*n;c+=vec3(.17,.25,.39)*(.16+.9*pow(e,1.4)+.25*smoothstep(.5,.65,n))*uSil*(1.-uBad);gl_FragColor=vec4(c,a);}` });
}
// 火焰用的直立面片：頂點著色器自己轉向鏡頭
export const FLAME = (() => { const g = new THREE.PlaneGeometry(.75, 1.5, 1, 1); g.translate(0, .62, 0); g.computeBoundingSphere(); g.boundingSphere.radius *= 1.6; return g; })();
export const BILL_V = `varying vec2 vUv;varying vec3 vW;varying float vS;void main(){vUv=uv;vec4 c=modelMatrix*vec4(0.,0.,0.,1.);vec3 s=vec3(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz),1.);vS=fract(c.x*.37+c.z*.71)*20.;vec3 r=normalize(vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x));r=normalize(vec3(r.x,0.,r.z));vec4 w=vec4(c.xyz+r*position.x*s.x+vec3(0.,1.,0.)*position.y*s.y,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;

// ───────── 天空罩 ─────────
export function dome(U, u, frag, extra = '') {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...U, ...u }, vertexShader: 'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}', fragmentShader: `varying vec3 vD;uniform vec3 uSun,uSunC,uFog,uFogSun;uniform vec4 uFogP;uniform float uTime;uniform sampler2D uNoise;${extra}
  void main(){vec3 d=normalize(vD);vec3 c;${frag}gl_FragColor=vec4(c,1.);}` });
  const k = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), m); k.frustumCulled = false; k.renderOrder = 1; k.userData.artSkip = true; const g = new THREE.Group(); g.add(k); g.domeMesh = k; return g;
}
export const BLEND = add => ({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: add ? THREE.OneFactor : THREE.SrcAlphaFactor, blendDst: add ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
// 飄塵／火星／花瓣：一次畫完，在鏡頭周圍的盒子裡循環
export function motes(U, n, frag, { size = 14, box = [16, 7, 16], uniforms = {}, add = true, rise = .12 } = {}) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), r = rnd(77); for (let i = 0; i < n * 3; i++) p[i] = r(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.ShaderMaterial({ ...BLEND(add), uniforms: { ...U, uRes: { value: new THREE.Vector2(1, 720) }, ...uniforms }, vertexShader: `uniform float uTime;uniform vec2 uRes;varying float vK,vA;varying vec3 vV;void main(){vec3 b=vec3(${box.map(x => x.toFixed(1))});vec3 s=position*b+vec3(uTime*(.25+position.y*.3),uTime*${rise.toFixed(2)}*(.4+position.x)+sin(uTime*.7+position.z*30.)*.25,uTime*.12+sin(uTime*.5+position.x*40.)*.3);vec3 c=cameraPosition;c.y=0.;vec3 w=mod(s-c,b)-b*vec3(.5,0.,.5)+c;w.y=mod(s.y,b.y);vK=fract(position.x*57.);vV=w-cameraPosition;vec4 v=viewMatrix*vec4(w,1.);gl_Position=projectionMatrix*v;gl_PointSize=clamp((.4+vK)*${size.toFixed(1)}/-v.z*uRes.y/720.,1.,40.);vA=smoothstep(.5,2.,-v.z)*(1.-smoothstep(b.x*.35,b.x*.5,length(vV.xz)));}`, fragmentShader: `varying float vK,vA;varying vec3 vV;uniform vec3 uSun,uSunC;uniform float uTime,uTorch,uSil;void main(){vec2 q=gl_PointCoord-.5;${frag}}` });
  const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 6; o.userData.artSkip = true; o.onBeforeRender = r => r.getDrawingBufferSize(m.uniforms.uRes.value); return o;
}
// 地面霧帶：幾張大面片，固定在世界格點上，不會跟著鏡頭跑
export function mist(U, n, frag, { uniforms = {}, w = 13, h = 3.2 } = {}) {
  const g = new THREE.InstancedBufferGeometry(); g.index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 2, 1, 3]), 1); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3)); const id = new Float32Array(n * 3), r = rnd(31); for (let i = 0; i < n; i++) { id[i * 3] = (i % 4 + r() * .6) / 4; id[i * 3 + 1] = ((i / 4 | 0) + r() * .7) / Math.ceil(n / 4); id[i * 3 + 2] = r(); } g.setAttribute('aI', new THREE.InstancedBufferAttribute(id, 3)); g.instanceCount = n;
  const m = new THREE.ShaderMaterial({ ...BLEND(false), uniforms: { ...U, ...uniforms }, vertexShader: `attribute vec3 aI;uniform float uTime;varying vec2 vU;varying float vS,vA;varying vec3 vW;void main(){vec3 b=vec3(46.,1.,46.);vec3 c=cameraPosition;vec3 o=vec3(aI.x*46.+uTime*.22,0.,aI.y*46.);o.xz=mod(o.xz-c.xz,b.xz)-b.xz*.5+c.xz;vec3 r=normalize(vec3(viewMatrix[0].x,0.,viewMatrix[2].x));float d=length(o.xz-c.xz);vS=aI.z*9.;vU=vec2(position.x,position.y);vA=smoothstep(5.,11.,d)*(1.-smoothstep(17.,23.,d));vec3 w=o+r*position.x*${w.toFixed(1)}*.5*(.7+aI.z*.6)+vec3(0.,(position.y*${h.toFixed(1)}-.25)*(.6+aI.z*.6),0.);vW=w;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`, fragmentShader: `varying vec2 vU;varying float vS,vA;varying vec3 vW;uniform vec3 uFog,uFogSun,uSun,uSunC;uniform vec4 uFogP;uniform float uTime;uniform sampler2D uNoise;void main(){${frag}}` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 4; o.userData.artSkip = true; return o;
}

// ───────── 後製：場景（含 4 倍邊緣平滑）→ 1/4 尺寸亮部＋光束 → 一道全螢幕合成 ─────────
const FS_V = 'varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
class Post {
  // 場景 → 1/8 亮部 → 1/32 → 1/8 合好的光暈光束 → 一道全螢幕（磨平鋸齒、描邊／筆觸、光暈、調色都在裡面）。
  // 不用多重取樣：量過，4 倍取樣加深度解析佔了「後製」九成的時間；改在最後一道找出邊緣再磨平。
  constructor(r, scene, camera, def, A, U) {
    this.r = r; this.scene = scene; this.camera = camera; this.def = def; this.A = A; const g = new THREE.BufferGeometry(), R = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, ...o }), small = { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat }; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.rt = R({ ...(def.alphaId ? { type: THREE.HalfFloatType } : small), depthBuffer: true, resolveDepthBuffer: false }); this.a = R({ type: THREE.HalfFloatType }); this.b = R(small); this.c = R(small); // 不用透明度的都用 32 位元格式，頻寬少一半
    const S = this.S = { tScene: { value: this.rt.texture }, tA: { value: this.a.texture }, tW: { value: this.b.texture }, tB: { value: this.c.texture }, uPx: { value: new THREE.Vector2() }, uSunS: { value: new THREE.Vector4() }, uAsp: { value: 1 }, uTh: { value: 1 }, uBloomK: { value: new THREE.Vector2(...(def.glow || [.36, .11])) }, uHit: { value: new THREE.Vector4(.5, .5, 0, 0) }, ...U, ...(def.postUniforms || {}) };
    const mk = f => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: S, vertexShader: FS_V, fragmentShader: 'varying vec2 vUv;uniform mediump sampler2D tScene,tA,tW,tB;uniform sampler2D uNoise;uniform vec2 uPx,uBloomK;uniform vec4 uSunS,uHit;uniform float uAsp,uTh,uTime;uniform vec3 uSunC;' + f })); m.frustumCulled = false; return m; };
    // 亮部：每 4×4 格先平均再過門檻，四塊再平均（一次縮到 1/8）
    this.m1 = mk(`\n#define BMAX ${(def.bloomMax || 12).toFixed(1)}\n` + 'vec4 q(vec2 o){vec2 u=vUv+o*uPx;vec3 c=min(textureLod(tScene,u+uPx*vec2(-1.,-1.),0.).rgb,vec3(BMAX))+min(textureLod(tScene,u+uPx*vec2(1.,-1.),0.).rgb,vec3(BMAX))+min(textureLod(tScene,u+uPx*vec2(-1.,1.),0.).rgb,vec3(BMAX))+min(textureLod(tScene,u+uPx,0.).rgb,vec3(BMAX));c*=.25;float l=max(c.r,max(c.g,c.b));return vec4(c*smoothstep(uTh*.6,uTh*1.6,l),l);}void main(){gl_FragColor=.25*(q(vec2(-2.,-2.))+q(vec2(2.,-2.))+q(vec2(-2.,2.))+q(vec2(2.,2.)));}');
    // 寬的那層：1/8 → 1/32，九點涵蓋 48 個像素
    this.m2 = mk('void main(){vec2 e=uPx*16.;vec3 g=textureLod(tA,vUv,0.).rgb*4.;g+=(textureLod(tA,vUv+vec2(e.x,0.),0.).rgb+textureLod(tA,vUv-vec2(e.x,0.),0.).rgb+textureLod(tA,vUv+vec2(0.,e.y),0.).rgb+textureLod(tA,vUv-vec2(0.,e.y),0.).rgb)*2.;g+=textureLod(tA,vUv+e,0.).rgb+textureLod(tA,vUv-e,0.).rgb+textureLod(tA,vUv+vec2(e.x,-e.y),0.).rgb+textureLod(tA,vUv+vec2(-e.x,e.y),0.).rgb;gl_FragColor=vec4(g/16.,1.);}');
    // 合起來：近的光圈＋遠的光圈＋從太陽拉出來的光束，全螢幕那道只要讀一次
    this.m3 = mk(`void main(){vec2 h=uPx*4.;vec3 g=textureLod(tA,vUv,0.).rgb*.45+(textureLod(tA,vUv+h,0.).rgb+textureLod(tA,vUv-h,0.).rgb)*.2+textureLod(tW,vUv,0.).rgb*.44;for(int i=0;i<4;i++){float a=float(i)*1.571+.6;vec2 d=vec2(cos(a),sin(a));g+=(textureLod(tW,vUv+d*uPx*44.,0.).rgb+textureLod(tW,vUv+vec2(-d.y+d.x,d.x+d.y)*uPx*62.,0.).rgb)*.058;}
     float s=0.;if(uSunS.z>0.){vec2 d=(uSunS.xy-vUv);float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.23)))*43758.5);for(int i=0;i<6;i++){float t=(float(i)+j)/6.;s+=smoothstep(uTh*.35,uTh*1.3,textureLod(tA,vUv+d*t*.8,0.).a)*(1.-t*.6);}s*=.1667*uSunS.z*smoothstep(1.1,0.,length(d*vec2(uAsp,1.))*.75);}gl_FragColor=vec4(g*uBloomK.x+uSunC*s*uBloomK.y,1.);}`);
    this.m4 = mk(`\n#define AASUB ${(def.aaSub || .75).toFixed(2)}\n#define AAMIN ${def.aaMin || '.035,hi*.11'}\n` + AA + (def.postPars || '') + 'void main(){' + def.postFrag + '}'); this.cam = new THREE.Camera(); this.size = new THREE.Vector2(); this.sun = new THREE.Vector3();
  }
  setSize() { }
  // 畫面被打到的扭曲與閃光：x,y 0～1，strength 0～1（給打擊感用，不多加任何一道後製）
  punch(x, y, s) { this.S.uHit.value.set(x, y, s, 0); }
  render(dt = 0) {
    const { r, S, camera, cam } = this, sz = r.getDrawingBufferSize(this.size); if (this.rt.width !== sz.x || this.rt.height !== sz.y) { this.rt.setSize(sz.x, sz.y); const w = Math.max(1, sz.x >> 3), h = Math.max(1, sz.y >> 3); this.a.setSize(w, h); this.c.setSize(w, h); this.b.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2)); S.uPx.value.set(1 / sz.x, 1 / sz.y); S.uAsp.value = sz.x / sz.y; }
    const p = this.A.preset, s = this.sun.copy(S.uSun.value); const f = -(s.dot(_z.setFromMatrixColumn(camera.matrixWorld, 2))); s.multiplyScalar(500).add(camera.position).project(camera); S.uSunS.value.set(s.x * .5 + .5, s.y * .5 + .5, f > 0 ? Math.min(1, f * 2) * Math.max(0, 1.6 - Math.max(Math.abs(s.x), Math.abs(s.y))) * (p.rays ?? 0) : 0, f); S.uTh.value = p.bloomT ?? 1; this.def.onPost?.(this, S, p);
    S.uHit.value.z *= Math.exp(-dt * 9); r.setRenderTarget(this.rt); if (!r.autoClear) r.clear(); r.render(this.scene, camera); const gl = r.getContext(); gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]); // 深度用完就丟，分塊顯示卡不必寫回記憶體
    r.setRenderTarget(this.a); r.render(this.m1, cam); r.setRenderTarget(this.b); r.render(this.m2, cam); r.setRenderTarget(this.c); r.render(this.m3, cam); r.setRenderTarget(null); r.render(this.m4, cam);
  }
  dispose() { for (const t of [this.rt, this.a, this.b, this.c]) t.dispose(); for (const m of [this.m1, this.m2, this.m3, this.m4]) m.material.dispose(); }
}
// 顏色用半精度（手機省電），座標一定要全精度：1266 像素寬時半精度座標會差半個像素。
// 磨平鋸齒：先看上下左右差多少，平的地方直接回傳；是邊緣才沿著邊找兩頭，算出該往旁邊借多少顏色。
// 亮度先壓過再比（畫面還沒調色，火和太陽的值很大），暗處用平方根拉開，夜景的邊也抓得到。
const AA = `mediump float aL(mediump vec3 c){mediump float l=dot(c,vec3(.3,.59,.11));return sqrt(l/(1.+l));}
#define AT(o) textureLod(tScene,u+(o)*uPx,0.).rgb
mediump vec3 aaS(vec2 u,mediump vec3 cM,mediump vec3 cN,mediump vec3 cS,mediump vec3 cE,mediump vec3 cW){
mediump float M=aL(cM),N=aL(cN),S=aL(cS),E=aL(cE),W=aL(cW),hi=max(M,max(max(N,S),max(E,W))),lo=min(M,min(min(N,S),min(E,W))),r=hi-lo;if(r<max(AAMIN))return cM;
mediump float ne=aL(AT(vec2(1.,1.))),nw=aL(AT(vec2(-1.,1.))),se=aL(AT(vec2(1.,-1.))),sw=aL(AT(vec2(-1.,-1.)));
bool hz=abs(nw+sw-2.*W)+2.*abs(N+S-2.*M)+abs(ne+se-2.*E)>=abs(nw+ne-2.*N)+2.*abs(W+E-2.*M)+abs(sw+se-2.*S);
mediump float a=hz?N:E,b=hz?S:W,ga=abs(a-M),gb=abs(b-M),sg=ga>=gb?1.:-1.,g=max(ga,gb)*.25,av=.5*(M+(ga>=gb?a:b));vec2 nn=(hz?vec2(0.,1.):vec2(1.,0.))*sg,tt=hz?vec2(1.,0.):vec2(0.,1.);
mediump float sb=clamp(abs((2.*(N+S+E+W)+ne+nw+se+sw)/12.-M)/r,0.,1.);sb=sb*sb*(3.-2.*sb);sb=sb*sb*AASUB;
vec2 q=nn*.5;float d1=1.,d2=1.,e1=aL(AT(q-tt))-av,e2=aL(AT(q+tt))-av;bool k1=abs(e1)>=g,k2=abs(e2)>=g;
for(int i=0;i<5;i++){float s=i<2?1.5:i<4?2.:4.;if(!k1){d1+=s;e1=aL(AT(q-tt*d1))-av;k1=abs(e1)>=g;}if(!k2){d2+=s;e2=aL(AT(q+tt*d2))-av;k2=abs(e2)>=g;}if(k1&&k2)break;}
float d=min(d1,d2),ee=d1<d2?e1:e2,of=(ee<0.)!=(M-av<0.)?.5-d/(d1+d2):0.;return AT(nn*max(of,sb));}
mediump vec3 aaS(vec2 u){return aaS(u,AT(vec2(0.)),AT(vec2(0.,1.)),AT(vec2(0.,-1.)),AT(vec2(1.,0.)),AT(vec2(-1.,0.)));}
`;
const _z = new THREE.Vector3();
export const SRGB = 'vec3 toS(vec3 c){return mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));}';
export { THREE };
// 葉片貼圖：同一批樹、同一批葉片面片，三種美術換不同形狀的葉子
const _leaf = new Map();
export function leafTex(style) {
  if (_leaf.has(style)) return _leaf.get(style); const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), r = rnd(style.length * 13 + 4), gray = v => `rgb(${v | 0},${v | 0},${v | 0})`;
  const leaf = (x, y, a, L, W, v) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = gray(v); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(L * .4, -W, L, 0); g.quadraticCurveTo(L * .4, W, 0, 0); g.fill(); if (style === 'real') { g.strokeStyle = gray(v * .72); g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(L * .9, 0); g.stroke(); } g.restore(); };
  if (style === 'real') { for (let k = 0; k < 7; k++) { const a = k / 7 * 6.283 + r() * .5, L = 62 + r() * 48; g.strokeStyle = gray(90); g.lineWidth = 2.5; g.beginPath(); g.moveTo(128, 128); const ex = 128 + Math.cos(a) * L, ey = 128 + Math.sin(a) * L; g.lineTo(ex, ey); g.stroke(); for (let j = 1; j < 9; j++) { const t = j / 8.5, x = 128 + (ex - 128) * t, y = 128 + (ey - 128) * t; for (const s of [-1, 1]) leaf(x, y, a + s * (.75 + r() * .4), 24 + r() * 14, 7 + r() * 3, 130 + r() * 125); } } }
  else if (style === 'cel') { for (let k = 0; k < 34; k++) { const a = r() * 6.283, d = Math.sqrt(r()) * 84; leaf(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, a + (r() - .5) * 1.4, 34 + r() * 16, 15 + r() * 5, 255); } g.fillStyle = '#fff'; g.beginPath(); g.arc(128, 128, 62, 0, 7); g.fill(); }
  else { for (let k = 0; k < 46; k++) { const a = r() * 6.283, d = Math.sqrt(r()) * 84, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, an = a * .5 + r(), L = 34 + r() * 34, W = 9 + r() * 9, v = 150 + r() * 105; g.save(); g.translate(x, y); g.rotate(an); for (let j = 0; j < 7; j++) { g.fillStyle = gray(v * (.86 + r() * .2)); g.fillRect(-L / 2 + r() * 7, -W + j * W * 2 / 7, L - r() * 14, W * 2 / 7 + .6); } g.restore(); } }
  const im = g.getImageData(0, 0, n, n), d = im.data; for (let i = 0; i < n * n; i++) if (d[i * 4 + 3] < 8) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 190; } // 邊緣不要發黑
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), n, n, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; _leaf.set(style, t); return t;
}
