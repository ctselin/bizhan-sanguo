// 動漫賽璐璐：兩階硬邊陰影（影子偏藍紫不變黑）、主角背面外擴外框、一般敵人和場景在合成那一道描邊、
// 頭髮天使光圈、金屬塊狀亮帶、手繪感積雲。描邊編號存在畫面的 alpha：不同物件編號不同，相鄰像素編號不同就畫線。
import { THREE, makeArt, patch, detailTex, SCALE, dome, motes, BILL_V, SRGB, BLEND, leafTex, smoothNormals, rnd } from './_kit.js';

const KIND = { skin: '#eab088', cloth: '#c63339', leather: '#8a5636', metal: '#8d98b4', wood: '#a06c45', stone: '#9a9cae', ground: '#c9a877', foliage: '#5aa63e', water: '#2fa0cf', hair: '#2e2230' };
// lit／sh1／sh2 是人物的亮面、影子、深影倍率；env 是場景（地面石頭木頭）再乘一次，讓人物從場景跳出來
const presets = {
  dawn: { sun: [205, 20], sunCol: '#ffd9b0', sunI: 1, hemi: '#ffffff', gnd: '#ffffff', hemiI: 0, zen: '#4f9cf0', mid: '#a9d8f8', hor: '#ffd9bf', cloud: '#ffeedd', cloudD: '#f3b0aa', cloudS: '#a7a2dd', cloudA: 1, fog: '#bcd4f0', fogSun: '#ffdcc0', fogD: .0075, fogH: .05, fogPow: 4, lit: [1.1, 1, .9], sh1: [.68, .60, .84], sh2: [.58, .50, .77], env: [1, .97, .98, 0], rim: '#fff0dc', torch: .55, rays: .5, bloomT: 1.12, star: 0 },
  day: { sun: [222, 50], sunCol: '#fff8e8', sunI: 1, hemi: '#ffffff', gnd: '#ffffff', hemiI: 0, zen: '#1c74ea', mid: '#4fb2fa', hor: '#c2f0ff', cloud: '#ffffff', cloudD: '#bcd6f6', cloudS: '#7ca8e6', cloudA: 1, fog: '#a6dafa', fogSun: '#e6f8ff', fogD: .005, fogH: .04, fogPow: 4, lit: [1.08, 1.05, .99], sh1: [.62, .61, .86], sh2: [.53, .51, .78], env: [1, 1, 1, 0], rim: '#ffffff', torch: .25, rays: .2, bloomT: 1.2, star: 0 },
  dusk: { sun: [207, 16], sunCol: '#ffb870', sunI: 1, hemi: '#ffffff', gnd: '#ffffff', hemiI: 0, zen: '#3440a8', mid: '#a45cb0', hor: '#ffae62', cloud: '#ffe08e', cloudD: '#ff7f6e', cloudS: '#6a4ab0', cloudA: 1, fog: '#b478a8', fogSun: '#ffb868', fogD: .0085, fogH: .06, fogPow: 3, lit: [1.15, .9, .68], sh1: [.68, .45, .74], sh2: [.56, .36, .67], env: [.98, .9, .98, 0], rim: '#ffd890', torch: .7, rays: .7, bloomT: 1.12, star: 0 },
  night: { sun: [235, 47], sunCol: '#a9c8ff', sunI: .8, hemi: '#ffffff', gnd: '#ffffff', hemiI: 0, zen: '#101c4e', mid: '#1c3267', hor: '#46588c', cloud: '#5a72b4', cloudD: '#36498a', cloudS: '#202e62', cloudA: 1, fog: '#2a3f7c', fogSun: '#4a62a4', fogD: .011, fogH: .06, fogPow: 4, lit: [1.0, .99, 1.12], sh1: [.52, .52, .80], sh2: [.42, .42, .70], env: [.17, .26, .56, .72], rim: '#c6d8ff', sil: 1, torch: .46, rays: .3, bloomT: 1.0, star: 1 },
};

// 皮膚：貼圖是什麼色，亮面在畫面上就是什麼色（先把後製加的飽和和對比扣回來）；暗面用固定倍率乘。時間的光色只留一點點，不會發橘
const SKIN = 'float lm=dot(diffuseColor.rgb,vec3(.3,.59,.11)),mx=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b));diffuseColor.rgb=pow(max(mix(vec3(lm),diffuseColor.rgb,.908),1e-4),vec3(.961))*mix(vec3(.94),vec3(.913,.923,.906),smoothstep(.05,.35,1.-min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b))/(mx+1e-4)));';
const SKIN_L = 'const vec3 LW=vec3(.3,.59,.11);tl=mix(vec3(1.),uLit/dot(uLit,LW),.18);t1=vec3(.514,.428,.386)*mix(vec3(1.),uSh1/dot(uSh1,LW),.12);';
const PARS = `uniform vec3 uLit,uSh1,uSh2,uRimC;uniform vec4 uEnv;uniform float uRim;
float st(float t,float x){float w=fwidth(x)*.9+.004;return smoothstep(t-w,t+w,x);}`;
const LIGHT = (o, k) => `
vec3 Nw=inverseTransformDirection(normal,viewMatrix),Vw=normalize(cameraPosition-vW);vec3 base=diffuseColor.rgb;float nl=dot(Nw,uSun),nv=saturate(dot(Nw,Vw));
#if NUM_DIR_LIGHT_SHADOWS>0 && defined(USE_SHADOWMAP)
if(receiveShadow){DirectionalLightShadow S=directionalLightShadows[0];getShadow(directionalShadowMap[0],S.shadowMapSize,S.shadowIntensity,S.shadowBias,S.shadowRadius,vDirectionalShadowCoord[0]);}
#endif
float jj=0.;${k.pre || ''}
float la=st(${k.t1 ?? '.06'},nl+jj)*gSh,lb=st(${k.t2 ?? '-.55'},nl+jj);vec3 tl=uLit,t1=uSh1,t2=uSh2;${k.tint || ''}
vec3 artOut=${k.env ? 'mix(base,vec3(dot(base,vec3(.3,.59,.11))),uEnv.w)*uEnv.rgb' : 'base'}*mix(mix(t2,t1,lb),tl,la);${k.spec || ''}
${o.far ? '' : `vec4 fl=artFire();if(fl.w>.004){float fq=fl.w*(${k.wrap || 'smoothstep(-.25,.5,dot(Nw,fl.xyz))'})*(1.+(texture2D(uNoise,vW.xz*.22+vW.y*.1).g-.5)*.9);float w1=st(.34,fq),w2=st(.85,fq),w3=st(1.9,fq);vec3 hot=base*mix(mix(vec3(.80,.50,.40),vec3(1.18,.72,.36),w2),vec3(1.55,1.06,.56),w3);artOut=mix(artOut,max(artOut*vec3(1.,.9,.7),hot),w1*(.45+.3*w2+.2*w3)*mix(.45,1.,uSil));artOut+=base*vec3(.5,.22,.08)*smoothstep(0.,.6,fq)*.22;}`}
${o.rim ? `float rf=(1.-nv)*(.5+.5*smoothstep(-.3,.5,nl))+.12*saturate(dot(-Vw,uSun));artOut=mix(artOut,uRimC*uLit*mix(base*1.15+.10,base*.55+.42,uSil),st(.74,rf)*uRim*max(.35+.65*gSh,uSil));` : ''}
${o.crowd ? 'artOut*=mix(1.,.45,st(.86,1.-nv));' : ''}
artOut+=totalEmissiveRadiance;`;

function material(kind, o, U, A) {
  const flash = { uFlash: { value: 0 }, uFlashC: { value: new THREE.Color(1, 1, 1) } };
  if (kind === 'fire') return new THREE.ShaderMaterial({ ...BLEND(false), side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uNoise: U.uNoise }, vertexShader: BILL_V, fragmentShader: `varying vec2 vUv;varying float vS;uniform float uTime;uniform sampler2D uNoise;void main(){vec2 p=vUv*vec2(2.,1.)-vec2(1.,0.);float t=floor((uTime*1.1+vS)*12.)/12.;float n=texture2D(uNoise,vec2(p.x*.16+vS,p.y*.22-t*.5)).g;p.x+=(n-.5)*p.y*1.5;float y=p.y;float w=.5*pow(max(1.-y*1.12,0.),.72)*smoothstep(-.05,.16,y);float teeth=(texture2D(uNoise,vec2(p.x*.35+vS*.3,y*.2-t*.7)).g-.5)*.75*y;float e=w-abs(p.x)+teeth;float a=smoothstep(0.,.03,e);if(a<.02)discard;float k1=smoothstep(.0,.025,e-.09-y*.05),k2=smoothstep(.0,.025,e-.2-y*.17);vec3 c=mix(vec3(1.25,.22,.04),mix(vec3(1.6,.6,.08),vec3(1.9,1.5,.6),k2),k1);gl_FragColor=vec4(c,a);}` });
  const det = o.pattern && o.pattern !== 'wave' ? o.pattern : kind === 'water' || kind === 'hair' ? 'cloth' : kind, col = new THREE.Color(o.color ?? ((o.vertexColors && !o.splat) || o.map ? '#ffffff' : KIND[kind] || KIND.cloth));
  const m = new THREE.MeshToonMaterial({ color: col, map: o.map || (o.leaf ? leafTex('cel') : null), vertexColors: !!o.vertexColors, side: o.side ?? (o.blade || o.leaf || o.wave ? THREE.DoubleSide : THREE.FrontSide), transparent: !!o.transparent, opacity: o.opacity ?? 1 });
  if (o.emissive) { m.emissive.set(o.emissive); m.emissiveIntensity = o.emissiveIntensity ?? 1; } if (o.leaf) m.alphaTest = .5;
  m.userData.u = { ...flash, uDetail: { value: detailTex(det) }, uScale: { value: o.scale || SCALE[det] || 4 }, uRim: { value: o.rim ? o.wave ? .3 : 1 : 0 } };
  const VIV = 'float lm=dot(diffuseColor.rgb,vec3(.3,.59,.11));diffuseColor.rgb=max(mix(vec3(lm),diffuseColor.rgb,1.22),0.);', f = { pars: PARS, shadow: 'crisp', albedo: VIV }, k = {};
  k.env = !o.rim && !o.crowd && kind !== 'skin' && kind !== 'fire';
  if (kind === 'ground') f.albedo = `vec4 g1=texture2D(uNoise,vW.xz*.021),g2=texture2D(uNoise,vW.xz*.11+.3),g3=texture2D(uNoise,vW.xz*.35);vec4 g4=texture2D(uNoise,vW.xz*vec2(.5,.31)+.1);float g=${o.splat ? 'vColor.r+(g2.g-.5)*.5' : 'g1.r*.7+g2.g*.45-.02'}+(g3.b-.5)*.07;${VIV}vec3 sand=diffuseColor.rgb;
diffuseColor.rgb*=mix(1.,.86,st(.60,g2.r+(g3.g-.5)*.2));diffuseColor.rgb*=mix(1.,.90,st(.60,g4.g+(g3.b-.5)*.25));diffuseColor.rgb*=mix(1.,1.12,st(.66,1.-g4.r+(g3.b-.5)*.2));diffuseColor.rgb*=mix(1.,.74,st(.80,1.-g3.a)*st(.52,g2.b));
vec3 gr=vec3(.15,.33,.09),gr2=vec3(.25,.46,.12);diffuseColor.rgb=mix(diffuseColor.rgb,sand*vec3(.62,.62,.52),st(.505,g));diffuseColor.rgb=mix(diffuseColor.rgb,mix(gr,gr2,st(.52,g2.b*.5+g3.r*.5)),st(.52,g));`;
  else if (kind === 'foliage') { f.albedo = VIV + (o.blade ? 'diffuseColor.rgb*=mix(vec3(.5,.62,.5),vec3(1.35,1.25,.95),st(.55,uvY)*.55+uvY*.45)*(.9+.2*vI);' : 'diffuseColor.rgb*=mix(vec3(.82,.95,1.),vec3(1.2,1.08,.7),vI);'); if (o.blade) { f.pars += 'varying float uvY;'; f.vert = 'uvY=uv.y;'; } if (o.blade || o.leaf) f.bump = 'normal=normalize(vNormal);'; f.bladeW = .016; k.t1 = o.blade ? '-.2' : '.15'; k.t2 = '-.4'; k.pre = o.blade ? '' : 'jj=(texture2D(uNoise,vW.xy*.35+vW.z*.2).g-.5)*.5;'; k.wrap = '.75'; }
  else if (kind === 'water') { f.albedo = ''; k.pre = 'vec2 q=vW.xz*.16+vec2(uTime*.012,0.)+(texture2D(uNoise,vW.xz*.05+uTime*.01).rg-.5)*.16;float wv=texture2D(uNoise,q).a,w2=texture2D(uNoise,q*1.9-uTime*.01).a;'; k.t1 = '-9.'; k.spec = 'vec3 sk=mix(uFog,vec3(1.),.2);artOut=mix(artOut*mix(vec3(.62,.72,.9),vec3(1.),st(.45,wv)),sk,pow(1.-nv,3.)*.55);artOut=mix(artOut,vec3(1.05)*uLit,st(.80,wv)*.75+st(.86,w2)*.35);'; }
  else {
    const line = { leather: 'diffuseColor.rgb*=mix(.84,1.,st(.62,aD.a));', wood: 'diffuseColor.rgb*=mix(vec3(.70,.64,.70),vec3(1.),st(.6,aD.a))*(.86+.28*vI);', stone: 'diffuseColor.rgb*=mix(vec3(.82,.80,.88),vec3(1.),st(.70,aD.a))*(.9+.2*vI);', metal: o.pattern ? 'diffuseColor.rgb*=mix(vec3(.46,.46,.58),vec3(1.04),st(.5,aD.a));' : '' }[kind] ?? '';
    f.albedo = VIV + (line ? 'aD=artDetail(uDetail,uScale);' + line : '');
    if (kind === 'skin') { k.t1 = '-.02'; k.t2 = '-9.'; k.tint = SKIN_L; f.albedo = SKIN; }
    if (kind === 'metal') { k.pre = 'float mv=normal.y*.8+normal.x*.45+.1;jj=.08;'; k.spec = `float hi=st(.5,mv),lo=1.-st(-.12,mv),s1=st(.63,mv)*(1.-st(.78,mv)),s2=st(.83,mv)*(1.-st(.87,mv));vec3 gl=mix(vec3(1.),uLit,.45);artOut*=mix(1.,.68,lo);artOut=mix(artOut,artOut*1.22+.03,hi);artOut=mix(artOut,gl*(base*.4+.68),(s1+s2)*(.35+.65*la)*${o.pattern ? '.35*st(.5,aD.a)' : '.95'});`; }
    if (kind === 'hair') { k.t2 = '-.4'; k.pre = 'vec3 vo=normalize(vON);float an=atan(vo.x,vo.z);jj=(texture2D(uNoise,vec2(an*1.3,.3)).b-.5)*.25;'; k.spec = 'float zz=abs(fract(an*3.2)-.5)*.16+abs(fract(an*7.7+.3)-.5)*.07;float hb=dot(normal,normalize(vec3(.1,.86,.5)));float ring=st(.80+zz,hb)*(1.-st(.93-zz*.6,hb));' + (o.band ? 'ring*=smoothstep(1.52,1.47,vO.y);' : '') + 'artOut=mix(artOut,(base*1.7+vec3(.16,.13,.2))*mix(vec3(1.),uLit,.6),ring*(.35+.65*la));'; }
    if (kind === 'leather') k.spec = 'float lh=st(.93,dot(normal,normalize(vec3(.35,.75,.55))));artOut=mix(artOut,artOut*1.45+.04,lh*(.3+.7*la));';
    if (kind === 'stone') { k.t1 = '.1'; k.pre = 'jj=(texture2D(uNoise,vO.xy*.4+vO.z*.3).g-.5)*.2;'; }
    if (o.far) { k.pre = 'jj=(texture2D(uNoise,vec2(atan(vW.x,vW.z)*2.,vW.y*.01)).g-.5)*.6;'; k.t1 = '.2'; k.spec = ''; f.albedo = VIV; }
  }
  f.light = LIGHT(o, k);
  // 描邊編號：主角（已有外擴外框）、地面、草、水、遠山是 0；其他每個物件一個編號，霧越濃線越淡
  if (!o.transparent) { const none = o.hero || o.far || ['ground', 'water'].includes(kind), K = { skin: .13, cloth: .37, leather: .61, metal: .83, wood: .29, stone: .52, foliage: .71, hair: .95 }[kind] || .4;
    f.post = o.blade ? 'gl_FragColor.a=-1.;' : none ? 'gl_FragColor.a=0.;' : `float id=abs(fract(vI*3.7+${K}*.5${o.vertexColors ? '+floor(dot(vColor.rgb/(max(vColor.r,max(vColor.g,vColor.b))+.03),vec3(1.1,2.3,3.1))*1.6+.5)*.137' : ''}${o.hard ? '+floor(dot(abs(vON),vec3(1.,2.,3.))+.5)*.21' : ''})*2.-1.);gl_FragColor.a=(.22+.78*id)*exp(-artFogK()*1.6);`; }
  return patch(m, U, { ...o, world: kind === 'ground' || o.world }, f, 'cel' + kind + det + (o.leaf ? 'L' : '') + (o.hero ? 'H' : '') + (o.hard ? 'E' : '') + (o.vertexColors ? 'V' : ''));
}

// 主角外框：模型背面沿平滑法線往外推；近粗遠細，但不會細到斷掉
const OUTL = { v: `#include <common>
#include <skinning_pars_vertex>
#include <morphtarget_pars_vertex>
attribute vec3 aSmooth;uniform vec2 uRes;uniform float uPx;varying vec3 vW,vC;
void main(){vec3 objectNormal=aSmooth;
#include <morphnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
vec3 transformed=position;
#include <morphtarget_vertex>
#include <skinning_vertex>
vec4 p=vec4(transformed,1.);vec3 n=objectNormal;
#ifdef USE_INSTANCING
p=instanceMatrix*p;n=mat3(instanceMatrix)*n;
#endif
p=modelMatrix*p;n=normalize(mat3(modelMatrix)*n);vW=p.xyz;vec4 mv=viewMatrix*p;vec3 q=mat3(viewMatrix)*n;gl_Position=projectionMatrix*mv;
float px=clamp(uPx*6./max(-mv.z,.1),1.,uPx*1.6)*uRes.y/720.;gl_Position.xy+=q.xy/max(length(q.xy),.45)*px*2./uRes*gl_Position.w;gl_Position.z+=.00035*gl_Position.w;
vC=vec3(1.);
#if defined(USE_COLOR)||defined(USE_COLOR_ALPHA)
vC=color.rgb;
#endif
}`, f: `uniform vec3 uC,uFog,uFogSun,uSun,uSh1;uniform vec4 uFogP;varying vec3 vW,vC;void main(){vec3 r=vW-cameraPosition;float k=1.-exp(-uFogP.x*length(r)*.8);vec3 b=uC*vC;float l=dot(b,vec3(.3,.59,.11));gl_FragColor=vec4(mix(max(mix(vec3(l),b,1.5),0.)*.13*uSh1+vec3(.012,.006,.024),uFog,k),0.);}` };
const RES = { value: new THREE.Vector2(1280, 720) };
function outline(mesh, A, U) {
  const g = mesh.geometry; if (!g.attributes.normal) return; smoothNormals(g); const src = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, vertexColors: !!src.vertexColors, vertexShader: OUTL.v, fragmentShader: OUTL.f, uniforms: { ...U, uRes: RES, uPx: { value: mesh.userData.outlinePx || 1.7 }, uC: { value: src.map ? new THREE.Color('#6a4a3a') : src.color.clone() } } });
  let o; if (mesh.isSkinnedMesh) { o = new THREE.SkinnedMesh(g, m); o.bindMode = mesh.bindMode; o.bind(mesh.skeleton, mesh.bindMatrix); } else if (mesh.isInstancedMesh) { o = new THREE.InstancedMesh(g, m, 0); o.instanceMatrix = mesh.instanceMatrix; o.count = mesh.count; o.onBeforeRender = () => { o.count = mesh.count; }; } else o = new THREE.Mesh(g, m);
  if (mesh.morphTargetInfluences) { o.morphTargetInfluences = mesh.morphTargetInfluences; o.morphTargetDictionary = mesh.morphTargetDictionary; } o.frustumCulled = mesh.frustumCulled; o.userData.artOutline = true; o.name = 'outline'; o.castShadow = false; mesh.add(o);
}

// 積雲貼圖：用很多圓堆出雲形，分亮面、中間、暗面三塊（R 是亮度階、G 是形狀）
let _cl; function cloudTex() {
  if (_cl) return _cl; const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), t = document.createElement('canvas'); t.width = W; t.height = H; const q = t.getContext('2d'), r = rnd(2024);
  const cloud = (cx, by, w, h, n) => { q.clearRect(0, 0, W, H); const ps = []; for (let i = 0; i < n; i++) { const u = (i / (n - 1) - .5) * 2, e = Math.pow(1 - u * u, .55) * (.55 + r() * .55), R = (.16 + r() * .13) * h * (1.15 - Math.abs(u) * .5); ps.push([cx + u * w * .5, by - e * h * .78 * r() - R * .3, R], [cx + u * w * .46, by - e * h * .78, R * .9]); }
    q.globalCompositeOperation = 'source-over'; q.fillStyle = 'rgb(40,0,0)'; for (const [x, y, R] of ps) { q.beginPath(); q.arc(x, y, R, 0, 7); q.fill(); } q.fillRect(cx - w * .42, by - h * .2, w * .84, h * .2);
    q.globalCompositeOperation = 'source-atop'; for (const [k, dx, dy, s] of [['rgb(130,0,0)', .16, -.26, .92], ['rgb(255,0,0)', .3, -.46, .78]]) { q.fillStyle = k; for (const [x, y, R] of ps) { if (y > by - h * .16) continue; q.beginPath(); q.arc(x + dx * R, y + dy * R, R * s, 0, 7); q.fill(); } }
    q.globalCompositeOperation = 'destination-out'; const gr = q.createLinearGradient(0, by - h * .05, 0, by + 4); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)'); q.fillStyle = gr; q.fillRect(0, by - h * .05, W, H); q.globalCompositeOperation = 'source-over';
    for (const s of [-W, 0, W]) g.drawImage(t, s, 0); };
  for (let i = 0; i < 9; i++) cloud(60 + i * 122 + r() * 40, 500 - r() * 14, 190 + r() * 130, 60 + r() * 70, 9);
  cloud(250, 455, 330, 220, 13); cloud(420, 470, 210, 120, 10); cloud(790, 470, 290, 170, 12); cloud(910, 480, 180, 90, 9); cloud(560, 300, 220, 60, 9); cloud(960, 210, 260, 60, 9); cloud(80, 130, 200, 44, 8);
  const d = g.getImageData(0, 0, W, H).data, D = new Uint8Array(W * H * 2); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, j = ((H - 1 - y) * W + x) * 2; D[j] = d[i]; D[j + 1] = d[i + 3]; }
  _cl = new THREE.DataTexture(D, W, H, THREE.RGFormat); _cl.wrapS = THREE.RepeatWrapping; _cl.magFilter = THREE.LinearFilter; _cl.minFilter = THREE.LinearMipmapLinearFilter; _cl.generateMipmaps = true; _cl.needsUpdate = true; return _cl;
}
const SKY = `float h=d.y,hh=max(h,0.);float a=atan(d.z,d.x)*.15915;
float g=hh+(texture2D(uNoise,vec2(a*3.,hh*.6)).r-.5)*.05;float q=floor(g*9.)/9.+smoothstep(.55,1.,fract(g*9.))/9.;q=mix(g,q,.55);
c=mix(uHor,uMid,smoothstep(0.,.24,q));c=mix(c,uZen,smoothstep(.2,.75,q));float s=dot(d,uSun),m=acos(clamp(s,-1.,1.));
if(uStar>.01){for(int j=0;j<2;j++){vec2 p=vec2(a*(j==0?60.:34.),h*(j==0?22.:12.))+float(j)*7.;vec2 i=floor(p),f=fract(p)-.5;float r=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5);f-=vec2(r-.5,fract(r*17.)-.5)*.6;float z=(.10+.10*fract(r*71.))*(j==0?.7:1.2)*(.75+.25*sin(uTime*2.+r*50.));float e=min(abs(f.x)*6.+abs(f.y),abs(f.y)*6.+abs(f.x));c+=step(.72,r)*(1.-smoothstep(z*.7,z,e))*vec3(1.1,1.15,1.3)*smoothstep(.04,.25,h)*uStar;}
 float mo=smoothstep(.5,1.,uStar);c+=mo*(vec3(.16,.24,.42)*(1.-smoothstep(.16,.165,m))*.6+vec3(.12,.2,.4)*(1.-smoothstep(.26,.265,m))*.5);vec3 T=normalize(cross(uSun,vec3(0.,1.,0.)));vec2 mp=vec2(dot(d,T),dot(d,cross(T,uSun)));float cr=texture2D(uNoise,mp*2.4+.2).g;c=mix(c,mix(vec3(1.35,1.35,1.2),vec3(1.02,1.08,1.15),smoothstep(.58,.6,cr)),mo*(1.-smoothstep(.098,.102,m)));}
{float su=1.-smoothstep(0.,.5,uStar);c=mix(c,c*.6+uSunC*.55,su*(1.-smoothstep(.20,.21,m))*.35);c=mix(c,c*.5+uSunC*.7,su*(1.-smoothstep(.115,.12,m))*.5);c=mix(c,vec3(1.6,1.45,1.15),su*(1.-smoothstep(.055,.058,m)));}
vec2 cu=vec2(a*2.+uTime*.0006,h/.62);if(cu.y>0.&&cu.y<1.){vec2 k=texture2D(uClouds,cu).rg;float lt=k.r;vec3 cc=mix(uCloudS,uCloudD,smoothstep(.30,.36,lt));cc=mix(cc,uCloud,smoothstep(.72,.80,lt));cc=mix(cc,uHor,(1.-smoothstep(0.,.32,cu.y))*.35);cc+=uSunC*.35*pow(max(s,0.),12.);c=mix(c,cc,smoothstep(.35,.65,k.g)*uCloudA);}
c=mix(c,uFog*1.02,exp(-hh*26.)*.75);if(h<0.)c=uFog;`;

const col = () => new THREE.Color(), vec = () => new THREE.Vector3();
export default makeArt({
  name: 'cel', alphaId: true, nrm: .5, presets, material, outline, uniforms: { uZen: col(), uMid: col(), uHor: col(), uCloud: col(), uCloudD: col(), uCloudS: col(), uCloudA: 1, uStar: 0, uClouds: null, uLit: vec(), uSh1: vec(), uSh2: vec(), uEnv: new THREE.Vector4(), uRimC: col() },
  palette: { inkLine: '#120c22', inkLineHorse: '#2c6cff', inkLineNight: '#c4d2ff', inkLineHorseNight: '#7aa8ff', inkSplash: ['#120c22', '#2a1c4c', '#5a4a8c'], ghostOk: '#150f2a', ghostBad: '#ff2438', danger: '#ff2438', dangerFill: .36, weak: '#ffd21f', text: '#ffffff', textEdge: '#1a1038', accent: '#ff7926', gold: '#ffbf32', fog: '#2a3f7c', spark: ['#ffffff', '#97e9ff', '#ffbf32'], fire: ['#fff0a0', '#ff7926', '#e0301a'], dust: '#8d8aa8', smoke: '#3a2a58', slash: '#97e9ff', hit: '#ffffff', ink: '#1a1030', good: '#ffd23a', bad: '#ff3d5a', ui: '#ffffff', uiBg: '#1c2450', blend: 'normal' },
  setup(A, E, U) { U.uClouds.value = cloudTex(); },
  buildSky(A, U) {
    const g = dome(U, {}, SKY + 'c=max(c,0.);', 'uniform vec3 uZen,uMid,uHor,uCloud,uCloudD,uCloudS;uniform float uCloudA,uStar;uniform sampler2D uClouds;'); g.domeMesh.material.fragmentShader = g.domeMesh.material.fragmentShader.replace('vec4(c,1.)', 'vec4(c,0.)');
    g.add(motes(U, 40, 'if(uSil>.5){float a=1.-smoothstep(.3,.5,abs(q.x)+abs(q.y));gl_FragColor=vec4(vec3(1.7,.75,.2),a*vA*step(.35,vK));return;}float an=uTime*(1.+vK*2.)+vK*30.;q=mat2(cos(an),sin(an),-sin(an),cos(an))*q;q.y*=1.2+1.3*abs(sin(an*.7));float d=length(q-vec2(.1,0.))+length(q+vec2(.1,0.));float a=1.-smoothstep(.55,.62,d);vec3 c=mix(vec3(1.05,.62,.7),vec3(1.1,.9,.5),step(.55,vK))*mix(vec3(1.),uSunC,.4);gl_FragColor=vec4(c,a*vA);', { size: 34, add: false, rise: -.55 })); return g;
  },
  onApply(A, U, p) { for (const [k, v] of [['uZen', p.zen], ['uMid', p.mid], ['uHor', p.hor], ['uCloud', p.cloud], ['uCloudD', p.cloudD], ['uCloudS', p.cloudS], ['uRimC', p.rim]]) U[k].value.set(v); const s = p.sunK ?? 1; U.uSh1.value.fromArray(p.sh1); U.uSh2.value.fromArray(p.sh2); U.uLit.value.fromArray(p.sh1).lerp(_l.fromArray(p.lit), .35 + .65 * s); U.uEnv.value.fromArray(p.env); U.uStar.value = p.star; U.uCloudA.value = p.cloudA; },
  onPost(P) { RES.value.copy(P.size); }, glow: [.42, .10], postPars: SRGB + '\n#define TX(X,Y) textureLod(tScene,u+vec2(X,Y)*uPx,0.)\n',
  // 一道全螢幕：描邊（比八個鄰點的編號，斜角的淡一點，線才不會有階梯；同樣的取樣順便拿來磨平鋸齒）、光暈、對比、受擊時的集中線
  postFrag: `vec2 u=vUv,hc=(u-uHit.xy)*vec2(uAsp,1.);float hl=length(hc);u-=(u-uHit.xy)*uHit.z*.04*exp(-hl*4.);mediump vec4 s0=TX(0.,0.),sE=TX(1.,0.),sW=TX(-1.,0.),sN=TX(0.,1.),sS=TX(0.,-1.);mediump vec4 x=vec4(sE.a,sW.a,sN.a,sS.a),y=vec4(TX(1.,1.).a,TX(-1.,1.).a,TX(1.,-1.).a,TX(-1.,-1.).a),dx=abs(x-s0.a),dy=abs(y-s0.a);
float ed=max(smoothstep(.035,.11,max(max(dx.x,dx.y),max(dx.z,dx.w))),smoothstep(.035,.11,max(max(dy.x,dy.y),max(dy.z,dy.w)))*.4)*step(-.02,min(s0.a,min(min(x.x,x.y),min(x.z,x.w))));mediump vec3 c=aaS(u,s0.rgb,sN.rgb,sS.rgb,sE.rgb,sW.rgb);c=mix(c,c*vec3(.20,.15,.26)+vec3(.006,.003,.016),ed*.9);
c+=texture2D(tB,u).rgb;c=toS(clamp(c,0.,1.));float l=dot(c,vec3(.3,.59,.11));c=clamp(mix(vec3(l),c,1.1),0.,1.);c=mix(c,c*c*(3.-2.*c),.22);
if(uHit.z>.03){float an=atan(hc.y,hc.x);float r=texture2D(uNoise,vec2(an*1.9,floor(uTime*20.)*.13)).b;float ln=smoothstep(.62,.7,r)*smoothstep(.28,.75,hl)*uHit.z;c=mix(c,vec3(1.),ln*.8);}
gl_FragColor=vec4(c,1.);`,
});
const _l = new THREE.Vector3();
