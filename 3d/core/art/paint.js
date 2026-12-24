// 厚塗低多邊形：大切面＋成組筆觸（每一筆各自偏冷偏暖、各自受光）、藍綠分層霧、暖光束、篝火。
import { THREE, makeArt, patch, detailTex, SCALE, dome, motes, mist, BILL_V, SRGB, BLEND, leafTex, dataTex, rnd } from './_kit.js';

const KIND = { skin: '#cf9468', cloth: '#aa392b', leather: '#6e4128', metal: '#4a4f62', wood: '#895637', stone: '#8b8f9a', ground: '#a07c4c', foliage: '#3f7038', water: '#1f7c86', hair: '#3a2418' };
const presets = {
  dawn: { sun: [150, 24], sunCol: '#ffd48c', sunI: 1.22, hemi: '#ffffff', gnd: '#ffffff', hemiI: 0, zen: '#3f86a2', mid: '#7fb9c4', hor: '#cfe0c8', cloud: '#fff0cf', cloudD: '#86b0bc', fog: '#6fa9b4', fogSun: '#f2dc9c', fogSunMul: 1, fogD: .0105, fogH: .13, fogPow: 5, sha: [.27, .42, .50], shb: [.15, .24, .34], bnc: [.16, .14, .05], rim: '#ffe6a8', torch: .8, exp: 1.02, rays: 1.2, bloomT: 1.15, star: 0, shaft: .5, cov: .45 },
  day: { sun: [145, 40], sunCol: '#fff0bc', sunI: 1.22, hemi: '#ffffff', gnd: '#ffffff', hemiI: 0, zen: '#2d86b4', mid: '#74bcd2', hor: '#b9dde0', cloud: '#fffbe8', cloudD: '#9cc6d4', fog: '#90c4d2', fogMul: .85, fogSun: '#e8e6bc', fogD: .0062, fogH: .05, fogPow: 5, sha: [.31, .41, .52], shb: [.19, .26, .38], bnc: [.14, .13, .05], rim: '#fff2c4', torch: .45, exp: 1, rays: .8, bloomT: 1.3, star: 0, shaft: .3, cov: .45 },
  dusk: { sun: [152, 16], sunCol: '#ffa550', sunI: 1.42, hemi: '#ffffff', gnd: '#ffffff', hemiI: 0, zen: '#2f4c78', mid: '#8d7192', hor: '#ffab62', cloud: '#ffc484', cloudD: '#66608a', fog: '#6c7898', fogSun: '#ffa862', fogSunMul: 1.05, fogD: .015, fogH: .1, fogPow: 4, sha: [.27, .33, .54], shb: [.15, .18, .36], bnc: [.20, .10, .05], rim: '#ffc880', torch: 1.2, exp: 1.04, rays: 1.2, bloomT: 1.12, star: 0, shaft: .4, cov: .5 },
  night: { sun: [212, 42], sunCol: '#9cc0ea', sunI: .34, hemi: '#ffffff', gnd: '#ffffff', hemiI: 0, zen: '#0c1c38', mid: '#1b3a5c', hor: '#3a6476', cloud: '#4a7690', cloudD: '#152e48', fog: '#143144', fogSun: '#2f5a6c', fogD: .017, fogH: .09, fogPow: 4, sha: [.046, .080, .145], shb: [.022, .038, .080], bnc: [.0, .015, .03], rim: '#a8d4ea', sil: 1, torch: 2.1, exp: 1.18, rays: .5, bloomT: .85, star: 1, shaft: .16, cov: .48 },
};
// 筆觸貼圖：R、G 是每一筆各自的亂數（決定這一筆偏哪邊、多亮），B 是毛刷痕
let _br; function brushTex() {
  if (_br) return _br; const n = 512, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }), r = rnd(909); g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, n, n);
  for (let k = 0; k < 1500; k++) { const x = r() * n, y = r() * n, an = -.9 + (r() - .5) * 1.5, L = 44 + r() * 62, W = 13 + r() * 17, R = r() * 255 | 0, G = r() * 255 | 0, nb = 7, br = Array.from({ length: nb }, () => [r() * 9, r() * 12, 90 + r() * 165 | 0]);
    for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) { const X = x + ox, Y = y + oy; if (X < -70 || Y < -70 || X > n + 70 || Y > n + 70) continue; g.save(); g.translate(X, Y); g.rotate(an); for (let j = 0; j < nb; j++) { g.fillStyle = `rgb(${R},${G},${br[j][2]})`; g.fillRect(-L / 2 + br[j][0], -W / 2 + j * W / nb, L - br[j][0] - br[j][1], W / nb + .7); } g.restore(); } }
  return _br = dataTex(new Uint8Array(g.getImageData(0, 0, n, n).data.buffer), n, 2);
}
const PARS = `uniform sampler2D uBrush;uniform vec3 uSha,uShb,uBnc,uRimC;uniform float uRim,uFacet,uBs;vec4 aB=vec4(.5);vec2 bG1,bG2;
vec4 artBrush(float s){vec4 t=artDetail(uBrush,s);bG1=aG1;bG2=aG2;return t;}`;
const LIGHT = (o, k) => `
vec3 Nw=inverseTransformDirection(normal,viewMatrix),Vw=normalize(cameraPosition-vW);vec3 base=diffuseColor.rgb;float nl=dot(Nw,uSun),nv=saturate(dot(Nw,Vw));
#if NUM_DIR_LIGHT_SHADOWS>0 && defined(USE_SHADOWMAP)
if(receiveShadow){DirectionalLightShadow S=directionalLightShadows[0];getShadow(directionalShadowMap[0],S.shadowMapSize,S.shadowIntensity,S.shadowBias,S.shadowRadius,vDirectionalShadowCoord[0]);}
#endif
${k.pre || ''}
float x=nl+(aB.r-.5)*${k.j || '.16'}${k.off || ''};float la=(smoothstep(-.03,.12,x)*.50+smoothstep(.26,.46,x)*.32+smoothstep(.62,.84,x)*.26)*gSh;
float sky=smoothstep(-.7,.9,Nw.y+(aB.g-.5)*.2);vec3 amb=mix(uShb,uSha,sky)+uBnc*smoothstep(.3,-.8,Nw.y);
vec3 artOut=base*(amb+uSunC*la);${k.spec || ''}
${o.far ? '' : `vec4 fl=artFire();if(fl.w>.004){vec3 tc=uFire*fl.w*smoothstep(-.35,.75,${k.wrap || 'dot(Nw,fl.xyz)'}+(aB.r-.5)*.35);tc=tc/(1.+max(tc.r,tc.g)*.32);artOut+=(base*.95+.02)*tc;}`}
float ri=smoothstep(.5,.85,1.-nv)*smoothstep(-.35,.45,nl+.2)*(.3+.7*gSh);artOut+=uRimC*uSunC*ri*uRim*(base*.8+.1);if(uRim>.9)artOut+=uRimC*uSil*.13*smoothstep(.45,.8,1.-nv);
${o.crowd ? `float kd=smoothstep(3.,13.,length(cameraPosition-vW)),mxc=max(base.r,max(base.g,base.b)),yl=smoothstep(.40,.58,(min(base.r,base.g)-base.b)/(mxc+.01))*smoothstep(.03,.10,mxc);artOut*=1.15+.35*kd;artOut+=base*yl*(vec3(.95,.80,.35)*(.62+.55*la)+uSha*.7);artOut+=mix(uRimC,uSunC,.35)*smoothstep(.42,.86,1.-nv)*(.07+.19*kd)*(1.-.35*uSil);` : ''}
artOut+=totalEmissiveRadiance;`; // 小兵：黃巾提亮、越遠輪廓光越明顯，才不會和背景混在一起
// 霧用筆觸打散成一層一層，像刷上去的淡彩
const FOG = `{float fk=artFogK();vec3 fr=vW-cameraPosition;float fb=texture2D(uBrush,vec2(atan(fr.x,fr.z)*1.6,fr.y/max(length(fr),1.)*3.2)).r-.5;float f=1.-exp(-fk),ly=f*6.+fb*.45;f=mix(f,clamp((floor(ly)+smoothstep(.3,.75,fract(ly)))/6.,0.,1.),.55*smoothstep(.08,.3,f));outgoingLight=mix(outgoingLight,artFogC(normalize(fr)),min(f,.95));}`;

function material(kind, o, U, A) {
  const flash = { uFlash: { value: 0 }, uFlashC: { value: new THREE.Color(1, .96, .86) } };
  if (kind === 'fire') return new THREE.ShaderMaterial({ ...BLEND(false), side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uNoise: U.uNoise, uBrush: U.uBrush }, vertexShader: BILL_V, fragmentShader: `varying vec2 vUv;varying float vS;uniform float uTime;uniform sampler2D uNoise,uBrush;void main(){vec2 p=vUv*vec2(2.,1.)-vec2(1.,0.);float t=uTime+vS;vec4 b=texture2D(uBrush,vec2(p.y*.30-t*.42,p.x*.30+vS));vec4 b2=texture2D(uBrush,vec2(p.y*.5-t*.7,p.x*.55-vS));float n=texture2D(uNoise,vec2(p.x*.2+vS,p.y*.25-t*.5)).g;p.x+=(n-.5)*p.y*1.3;float w=.56*pow(max(1.-p.y*1.05,0.),.7)*smoothstep(-.06,.15,p.y);float e=w-abs(p.x)+(b.r-.5)*.34*p.y+(b2.b-.5)*.1;float a=smoothstep(0.,.06,e)*smoothstep(.12,.3,b2.r+.45*(1.-p.y));float h=e*2.1+(b2.r-.5)*.3-p.y*.35;vec3 c=mix(vec3(1.05,.16,.04),vec3(1.9,.62,.1),smoothstep(.05,.3,h));c=mix(c,vec3(2.2,1.5,.58),smoothstep(.38,.66,h));gl_FragColor=vec4(c*(.85+.3*b.g),a);}` });
  const pat = o.pattern && o.pattern !== 'wave', det = pat ? o.pattern : 'skin';
  const m = new THREE.MeshToonMaterial({ color: o.color ?? ((o.vertexColors && !o.splat) || o.map ? '#ffffff' : KIND[kind] || KIND.cloth), map: o.map || (o.leaf ? leafTex('paint') : null), vertexColors: !!o.vertexColors, side: o.side ?? (o.blade || o.leaf || o.wave ? THREE.DoubleSide : THREE.FrontSide), transparent: !!o.transparent, opacity: o.opacity ?? 1 });
  if (o.emissive) { m.emissive.set(o.emissive); m.emissiveIntensity = o.emissiveIntensity ?? 1; } if (o.leaf) { m.alphaTest = .45; }
  const BS = { skin: 1.7, cloth: 1, leather: 1.5, metal: 1.7, wood: .7, stone: .34, ground: .17, hair: 2.2, water: .2, foliage: .3 }[kind] || .8;
  m.userData.u = { ...flash, uDetail: { value: detailTex(det) }, uScale: { value: o.scale || SCALE[det] || 4 }, uBs: { value: o.far ? .015 : BS }, uRim: { value: o.rim ? o.wave ? .5 : 1.1 : .28 }, uFacet: { value: { skin: o.nrm ? .16 : .35, hair: .7, cloth: .85, metal: .8, leather: .8, wood: .85, stone: 1, ground: .25, foliage: 1 }[kind] ?? .7 } };
  const f = { pars: PARS, shadow: o.rim ? 'brushFine' : 'brush', fog: FOG }, k = {}, STROKE = (a, b) => `diffuseColor.rgb*=${(1 - a / 2).toFixed(2)}+${a}*aB.g;diffuseColor.rgb*=.95+.10*aB.b;diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*mix(vec3(.84,.98,1.16),vec3(1.18,1.0,.80),aB.r),${b});`;
  f.bump = '{vec3 fN=normalize(cross(dFdx(-vViewPosition),dFdy(-vViewPosition)));normal=normalize(mix(normal,fN,uFacet));aG1=bG1;aG2=bG2;normal=artBump(normal,(aB.rg-.5)*' + ({ skin: '.05', ground: '.45', stone: '.22', hair: '.3', metal: '.35' }[kind] || '.26') + ');}';
  if (kind === 'ground') f.albedo = `aB=artBrush(uBs);vec4 g1=texture2D(uNoise,vW.xz*.021),g2=texture2D(uNoise,vW.xz*.11+.3),b2=texture2D(uBrush,vW.zx*.41);float g=${o.splat ? 'vColor.r+(g2.g-.5)*.5' : 'g1.r*.7+g2.g*.45-.02'}+(aB.r-.5)*.10;vec3 dirt=diffuseColor.rgb*mix(vec3(.74,.74,.82),vec3(1.2,1.1,.92),g2.r*.6+aB.g*.4);vec3 gr=mix(vec3(.07,.17,.06),vec3(.22,.33,.08),aB.g*.45+g2.b*.4+g1.g*.15);diffuseColor.rgb=mix(dirt,gr,smoothstep(.46,.50,g));diffuseColor.rgb*=.88+.24*b2.b;`;
  else if (kind === 'foliage') { const card = o.blade || o.leaf; f.albedo = (card ? 'aB=texture2D(uBrush,vW.xy*.23+vW.z*.17);' : 'aB=artBrush(uBs);') + STROKE('.44', '.6') + (o.blade ? 'diffuseColor.rgb*=mix(vec3(.42,.58,.62),vec3(1.4,1.25,.8),uvY)*(.8+.4*vI);' : o.leaf ? 'diffuseColor.rgb*=.8+.45*vI;' : 'diffuseColor.rgb*=.78+.5*vI;'); if (o.blade) { f.pars += 'varying float uvY;'; f.vert = 'uvY=uv.y;'; f.bladeW = .024; f.bladeH = .9; } if (card) { f.bump = 'normal=normalize(vNormal);'; k.j = o.blade ? '.15' : '.4'; k.off = o.blade ? '+.25' : ''; k.wrap = '.35'; } k.spec = `float tr=pow(saturate(dot(-Vw,uSun)),2.);artOut+=base*uSunC*vec3(1.15,1.1,.4)*tr*(.12+.5*gSh)*${o.blade ? 'uvY' : '(.3+.8*aB.g)'};`; }
  else if (kind === 'water') { f.albedo = 'aB=texture2D(uBrush,vW.xz*vec2(.12,.42)+vec2(0.,uTime*.018));diffuseColor.rgb*=.75+.5*aB.g;'; f.bump = 'normal=normalize((viewMatrix*vec4((aB.r-.5)*.16,1.,(aB.g-.5)*.22,0.)).xyz);'; k.spec = 'vec3 rv=reflect(-Vw,Nw);vec3 sk=mix(uFog,uFogSun,pow(max(dot(rv,uSun),0.),4.));artOut=mix(artOut,sk*(.8+.4*aB.b),.12+.55*pow(1.-nv,3.));artOut+=uSunC*smoothstep(.965,.985,dot(rv,uSun))*1.2;float fo=texture2D(uNoise,vW.xz*vec2(.12,.2)+vec2(0.,uTime*.03)+(aB.rg-.5)*.1).a;artOut=mix(artOut,uSha+uSunC*.7,smoothstep(.80,.88,fo)*.6);'; }
  else {
    f.albedo = 'aB=artBrush(uBs);' + STROKE({ skin: '.07', metal: '.26', cloth: '.30' }[kind] || '.34', { skin: '.16', metal: '.45' }[kind] || '.55');
    if (pat) f.albedo += 'aD=artDetail(uDetail,uScale);diffuseColor.rgb*=mix(.45,1.3,aD.a);';
    if (kind === 'wood') f.albedo += `diffuseColor.rgb*=.75+.5*vI;diffuseColor.rgb*=.82+.36*smoothstep(.2,.8,texture2D(uBrush,artSel(vO,abs(vON)).yx*vec2(.4,2.)).b);`;
    if (kind === 'stone' && !o.far) f.albedo += 'diffuseColor.rgb*=.84+.32*vI;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.15,.25,.06),smoothstep(.76,.82,normalize(vON).y*.55+aB.r*.35+.08)*' + (o.moss === false ? '0.' : '.9') + ');';
    if (!o.far) f.albedo += 'diffuseColor.rgb*=mix(vec3(.74,.77,.88),vec3(1.),smoothstep(-.1,.7,vW.y));'; // 腳邊壓暗，像畫上去的接地影
    if (kind === 'metal') k.spec = 'vec3 rv=reflect(-Vw,Nw);float sk2=smoothstep(-.2,.9,rv.y+(aB.r-.5)*.4);artOut=mix(artOut,mix(uShb*.9,uFog*1.05,sk2)*(base*1.4+.10),.34);float sp=pow(saturate(dot(rv,uSun)),14.);artOut+=uSunC*smoothstep(.22,.5,sp+(aB.g-.5)*.2)*(.3+.7*gSh)*(base*.7+.35)*.56;';
    if (kind === 'skin') k.j = '.05';
    if (kind === 'skin') k.spec = 'artOut+=base*uSunC*vec3(.20,.06,.02)*smoothstep(-.5,-.02,x)*(1.-smoothstep(-.02,.35,x));';
    if (kind === 'hair') k.spec = 'float hh=dot(normal,normalize(vec3(.1,.85,.5)));artOut+=(base*1.6+.03)*uSunC*smoothstep(.72,.92,hh)*(.25+.5*gSh);';
    if (kind === 'cloth' && o.wave) k.spec = 'artOut+=base*uSunC*pow(saturate(dot(-Vw,uSun)),2.)*.2*(.4+.6*gSh);';
  }
  f.light = LIGHT(o, k);
  return patch(m, U, { ...o, world: kind === 'ground' || o.world }, f, 'paint' + kind + det + (o.leaf ? 'L' : '') + (o.moss === false ? 'M' : ''));
}
const SKY = `float h=d.y,hh=max(h,0.);float a=atan(d.z,d.x)*.15915;vec4 b=texture2D(uBrush,vec2(a*6.,h*.9+.1)),b2=texture2D(uBrush,vec2(a*3.-.3,h*.45+uTime*.0004));
float q=hh+(b.r-.5)*.09+(b2.g-.5)*.10;c=mix(uHor,uMid,smoothstep(-.02,.26,q));c=mix(c,uZen,smoothstep(.2,.72,q));c*=.96+.08*b.b;float s=max(dot(d,uSun),0.);
c+=uSunC*(pow(s,6.)*.14+pow(s,30.)*.3)*(.8+.4*b.g);vec2 p=d.xz/(h+.22)*.06+uTime*.0005;float n=texture2D(uNoise,p+(b.rg-.5)*.03).r*.65+texture2D(uNoise,p*2.7+.4).g*.35+(b2.r-.5)*.12;float m=smoothstep(1.-uCov,1.05-uCov,n+.06)*smoothstep(.015,.14,h);
vec3 k=mix(uCloudD,uCloud,smoothstep(.3,.8,b.g*.35+(n-.4)*.6+pow(s,3.)*.5+h*.3));c=mix(c,k,m*.8);
if(uStar>.01){vec3 g=floor(d*90.),f=fract(d*90.)-.5;float r=fract(sin(dot(g,vec3(12.98,78.23,37.72)))*43758.55),mo=smoothstep(.5,1.,uStar);c+=uStar*step(.988,r)*smoothstep(.34,.12,length(f))*smoothstep(.06,.4,h)*vec3(.7,.95,1.1)*(1.-m);float md=acos(min(s,1.));md+=(b.r-.5)*.012;c=mix(c,vec3(1.3,1.45,1.35)*(.88+.2*b2.g),mo*(1.-smoothstep(.066,.074,md)));c+=mo*vec3(.12,.26,.32)*exp(-md*6.)*(.8+.5*b.r);}
{float md=acos(min(s,1.))+(b.r-.5)*.012;c=mix(c,vec3(1.9,1.55,1.),(1.-smoothstep(0.,.5,uStar))*(1.-smoothstep(.052,.062,md)));}
vec3 fc=mix(uFog,uFogSun,pow(s,uFogP.w));c=mix(c,fc,exp(-hh*(9.+(b.r-.5)*4.))*.85);if(h<0.)c=fc;`;

// 立體光束：順著太陽方向的長面片，位置固定在世界格點，代替真正的體積光
function shafts(U) {
  const n = 9, g = new THREE.InstancedBufferGeometry(); g.index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 2, 1, 3]), 1); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3)); const id = new Float32Array(n * 3), r = rnd(64); for (let i = 0; i < n; i++) { id[i * 3] = (i % 3 + r() * .8) / 3; id[i * 3 + 1] = ((i / 3 | 0) + r() * .8) / 3; id[i * 3 + 2] = r(); } g.setAttribute('aI', new THREE.InstancedBufferAttribute(id, 3)); g.instanceCount = n;
  const m = new THREE.ShaderMaterial({ ...BLEND(true), side: THREE.DoubleSide, uniforms: U, vertexShader: `attribute vec3 aI;uniform vec3 uSun;varying vec2 vU;varying float vA,vS;void main(){vec3 c=cameraPosition;vec3 o=vec3(aI.x*34.,0.,aI.y*34.);o.xz=mod(o.xz-c.xz,vec2(34.))-17.+c.xz;float d=length(o.xz-c.xz);vA=smoothstep(5.,9.,d)*(1.-smoothstep(13.,17.,d));vS=aI.z*7.;vU=position.xy;vec3 L=normalize(uSun+vec3(0.,.45,0.));vec3 sd=normalize(cross(L,normalize(c-o)));vec3 w=o+L*(position.y*16.-1.)+sd*position.x*(.5+aI.z*1.1)*(.6+position.y*.5);gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`, fragmentShader: `varying vec2 vU;varying float vA,vS;uniform float uTime,uShaft;uniform vec3 uSunC;uniform sampler2D uNoise,uBrush;void main(){float n=texture2D(uNoise,vec2(vU.x*.12+vS+uTime*.004,vS)).g;float b=texture2D(uBrush,vec2(vU.y*.8+vS,vU.x*.25)).b;float a=smoothstep(1.,.1,abs(vU.x))*smoothstep(0.,.18,vU.y)*smoothstep(1.,.45,vU.y)*smoothstep(.3,.75,n)*(.8+.3*b);gl_FragColor=vec4(uSunC*a*vA*uShaft*.42,1.);}` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 5; o.userData.artSkip = true; return o;
}
const col = () => new THREE.Color(), vec = () => new THREE.Vector3();
export default makeArt({
  name: 'paint', presets, material, unlit: 1.05, expIn: true, uniforms: { uBrush: null, uZen: col(), uMid: col(), uHor: col(), uCloud: col(), uCloudD: col(), uRimC: col(), uSha: vec(), uShb: vec(), uBnc: vec(), uStar: 0, uCov: .5, uShaft: .3 },
  palette: { inkLine: '#181c22', inkLineHorse: '#3a68b8', inkLineNight: '#b4d2dc', inkLineHorseNight: '#7fb0f0', inkSplash: ['#181c22', '#2c3a48', '#55707c'], ghostOk: '#141c26', ghostBad: '#e0351e', danger: '#ff1c26', dangerFill: .5, weak: '#ffd042', text: '#fff6df', textEdge: '#20180f', accent: '#ffaa48', gold: '#f0c04a', fog: '#90c4d2', spark: ['#fff0b8', '#ffaa48', '#e0521a'], fire: ['#ffe28a', '#ff8f2e', '#b8331a'], dust: '#c4a878', smoke: '#4d5a68', slash: '#fff0c4', hit: '#fff4d6', ink: '#1c2430', good: '#f0c04a', bad: '#c43d28', ui: '#fff3d8', uiBg: '#24343c', blend: 'normal' },
  setup(A, E, U) { U.uBrush.value = brushTex(); },
  buildSky(A, U) {
    const g = dome(U, {}, SKY + 'c=max(c,0.);', 'uniform vec3 uZen,uMid,uHor,uCloud,uCloudD;uniform float uStar,uCov;uniform sampler2D uBrush;'), mi = mist(U, 12, 'vec4 b=texture2D(uBrush,vec2(vU.x*.34+vS+uTime*.004,vU.y*.3+vS));float n=texture2D(uNoise,vec2(vU.x*.13+vS+uTime*.005,vU.y*.16)).r;float a=smoothstep(1.,.3,abs(vU.x)+(b.r-.5)*.3)*smoothstep(0.,.2,vU.y)*smoothstep(1.,.4,vU.y+(b.g-.5)*.3)*smoothstep(.3,.62,n+(b.r-.5)*.15);vec3 v=normalize(vW-cameraPosition);gl_FragColor=vec4(mix(uFog,uFogSun,pow(max(dot(v,uSun),0.),uFogP.w))*(.95+.12*b.g),a*vA*.42*clamp(uFogP.x*50.,0.,1.));');
    mi.material.fragmentShader = 'uniform sampler2D uBrush;' + mi.material.fragmentShader; g.add(shafts(U), mi);
    g.add(motes(U, 70, 'float a=1.-smoothstep(.25,.5,length(q*vec2(1.,1.6)));float s=pow(max(dot(normalize(vV),uSun),0.),2.);vec3 c=uSunC*(.10+.35*s);float ff=step(.6,vK)*step(1.6,uTorch);c+=vec3(.9,1.1,.25)*ff*(.5+.5*sin(uTime*2.+vK*60.));gl_FragColor=vec4(c*a*vA*.7,1.);', { size: 26 })); return g;
  },
  onApply(A, U, p) { for (const [k, v] of [['uZen', p.zen], ['uMid', p.mid], ['uHor', p.hor], ['uCloud', p.cloud], ['uCloudD', p.cloudD], ['uRimC', p.rim]]) U[k].value.set(v); U.uSha.value.fromArray(p.sha); U.uShb.value.fromArray(p.shb); U.uBnc.value.fromArray(p.bnc).multiplyScalar(p.sunK ?? 1); U.uStar.value = p.star; U.uCov.value = p.cov; U.uShaft.value = p.shaft; },
  glow: [.38, .15], aaSub: 1, postUniforms: { uExp: { value: 1 } }, onPost(P, S, p) { S.uExp.value = p.exp; }, postPars: 'uniform float uExp;uniform sampler2D uBrush;' + SRGB,
  // 一道全螢幕：筆觸讓輪廓微微歪（像刷子收邊）、亮部收斂、毛刷紋、暗部冷亮部暖
  postFrag: `vec2 u=vUv,hc=(u-uHit.xy)*vec2(uAsp,1.);float hl=length(hc);u-=(u-uHit.xy)*uHit.z*.05*exp(-hl*4.);vec4 br=texture2D(uBrush,vUv*vec2(uAsp,1.)*1.9);vec2 o=(br.rg-.5)*.0032*vec2(1./uAsp,1.);
mediump vec3 c=mix(aaS(u+o),textureLod(tScene,u-o*.6,0.).rgb,.3)+texture2D(tB,u).rgb;c*=uExp;c=c/(1.+max(c-.72,0.)*.75);
c=toS(clamp(c,0.,1.));float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.1);c*=.975+.05*br.b;c+=mix(vec3(-.008,.006,.020),vec3(.020,.008,-.016),smoothstep(.2,.75,l));
vec2 v=vUv-.5;c*=1.-dot(v,v)*.36;gl_FragColor=vec4(clamp(c,0.,1.),1.);`,
});
