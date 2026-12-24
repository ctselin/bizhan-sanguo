// 寫實電影感：物理材質＋程式細節法線／粗糙度、天空反射、逆光輪廓、塵霧、光束、電影調色。
import { THREE, makeArt, patch, detailTex, SCALE, dome, motes, mist, BILL_V, SRGB, BLEND, leafTex } from './_kit.js';

const KIND = { // 顏色、粗糙、金屬、法線強度、是否反射天空、逆光邊
  skin: ['#b97f5c', .56, 0, .09, 0, .5], cloth: ['#8f302b', .86, 0, .75, 0, .55], leather: ['#714332', .6, 0, .8, 1, .4], metal: ['#7d8290', .36, .92, .9, 1, .6], wood: ['#7a5a3c', .86, 0, 1, 0, .2], stone: ['#8a857b', .9, 0, 1, 0, .15],
  ground: ['#8a7152', .95, 0, 1, 0, 0], foliage: ['#5f7136', .8, 0, .4, 0, 0], water: ['#2c4a4c', .08, 0, .3, 1, 0], hair: ['#2a1c14', .5, 0, .5, 0, .7],
};
// 逆光邊、受光邊共用；gSh 是陰影值（影子裡就沒有亮邊）
const OUT = `vec3 Nw=inverseTransformDirection(normal,viewMatrix),Vw=normalize(cameraPosition-vW);
float nv=saturate(dot(Nw,Vw)),bk=saturate(dot(-Vw,uSun)*.6+.4);
float ri=pow(1.-nv,3.2)*smoothstep(-.35,.5,dot(Nw,uSun)+.25)*(.25+.75*gSh)*bk;outgoingLight+=uSunC*ri*uRim*(.10+diffuseColor.rgb*.5);
outgoingLight+=uFog*pow(1.-nv,4.)*uRim*.35*(.3+diffuseColor.rgb);
outgoingLight+=vec3(.16,.24,.38)*uSil*uSilK*pow(1.-nv,2.2)*(.4+diffuseColor.rgb);`;
// 火光：漫射＋一點反光（金屬最明顯）
const FIRE = w => `{vec4 fl=artFire();if(fl.w>.004){vec3 fN=inverseTransformDirection(normal,viewMatrix),fV=normalize(cameraPosition-vW);float fd=${w || 'saturate(dot(fN,fl.xyz)*.8+.2)'};float fr=max(roughnessFactor,.12),fh=pow(saturate(dot(fN,normalize(fl.xyz+fV))),2./(fr*fr)+.5);vec3 fc=uFire*fl.w;outgoingLight+=fc*(material.diffuseColor*fd+material.specularColor*fh*(.35/(fr*fr)+.2)*.32);}}`;

// fill：從鏡頭右前上方補臉的冷天光，強度約主光三分之一（不投影子）
const presets = {
  dawn: { sun: [200, 12], sunCol: '#ffc794', sunI: 5, fill: '#a9c2e2', fillI: 1.3, hemi: '#93abca', gnd: '#5a4c42', hemiI: 1.25, zen: '#4a6a9c', hor: '#eac7a4', glow: '#ff9a5a', glowI: 1, cloud: '#ffe0c6', cloudD: '#7d88a4', cover: .5, fog: '#8c9db4', fogMul: .8, fogSun: '#ffc79a', fogSunMul: 1.2, fogD: .017, fogH: .15, fogPow: 5, torch: 1.3, exp: 1.08, rays: 1, bloomT: 1.6, star: 0, lift: [.012, .018, .034], gain: [1.05, .99, .95], sat: 1.05, con: 1.08 },
  day: { sun: [222, 46], sunCol: '#fff0d8', sunI: 6.6, fill: '#bcd2ee', fillI: 1.7, hemi: '#a8c6ea', gnd: '#8a7458', hemiI: 2.1, zen: '#2560ac', hor: '#a9c6dd', glow: '#fff0d0', glowI: .5, cloud: '#ffffff', cloudD: '#8fa0b4', cover: .5, fog: '#a3b7c8', fogMul: .9, fogSun: '#fff0da', fogSunMul: 1.1, fogD: .0065, fogH: .06, fogPow: 5, torch: .6, exp: .86, rays: .4, bloomT: 2.4, star: 0, lift: [.0, .008, .02], gain: [1.03, 1, .965], sat: 1.02, con: 1.12 },
  dusk: { sun: [207, 15], sunCol: '#ffb068', sunI: 6.6, fill: '#b4c6e6', fillI: 3.0, hemi: '#98a6cc', gnd: '#66503f', hemiI: 1.7, zen: '#46567f', hor: '#f0a068', glow: '#ff7a34', glowI: .8, cloud: '#f7946e', cloudD: '#5f6488', cover: .52, fog: '#7482a4', fogMul: .60, fogSun: '#ffa764', fogSunMul: .9, fogD: .0125, fogH: .12, fogPow: 10, torch: 2.2, exp: 1.04, rays: .9, bloomT: 1.7, star: 0, lift: [.006, .012, .03], gain: [1.03, .99, .96], sat: 1.12, con: 1.14 },
  night: { sun: [155, 38], sunCol: '#8fb2ea', sunI: 2.6, fill: '#5673a8', fillI: .5, hemi: '#4a6498', gnd: '#1b1b26', hemiI: 1.1, zen: '#050b18', hor: '#182844', glow: '#7f9fd0', glowI: .16, cloud: '#33456a', cloudD: '#070c18', cover: .5, fog: '#16233f', fogMul: .6, fogSun: '#4a648f', fogSunMul: .5, fogD: .015, fogH: .1, fogPow: 6, sil: 1, torch: 4.2, exp: 1.35, rays: .4, bloomT: .9, star: 1, lift: [.0, .008, .026], gain: [.97, 1, 1.08], sat: 1, con: 1.08 },
};

function material(kind, o, U, A) {
  const flash = { uFlash: { value: 0 }, uFlashC: { value: new THREE.Color(1, 1, 1) } };
  if (kind === 'fire') return new THREE.ShaderMaterial({ ...BLEND(true), side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uNoise: U.uNoise }, vertexShader: BILL_V, fragmentShader: `varying vec2 vUv;varying float vS;uniform float uTime;uniform sampler2D uNoise;void main(){vec2 p=vUv*vec2(2.,1.)-vec2(1.,0.);float t=uTime*1.15+vS;float n=texture2D(uNoise,vec2(p.x*.22+vS,p.y*.3-t*.55)).g,m=texture2D(uNoise,vec2(p.x*.5-vS,p.y*.55-t*.95)).b;p.x+=(n-.5)*p.y*1.25;float w=mix(.52,.05,pow(p.y,.75))*smoothstep(0.,.12,p.y);float d=1.-abs(p.x)/max(w,.001);float f=smoothstep(0.,.9,d-(m*.85+.1)*p.y*1.35+.12)*(1.-smoothstep(.55,1.,p.y));float core=smoothstep(.35,1.,f*(1.2-p.y));vec3 c=mix(vec3(1.6,.22,.02),vec3(3.2,1.15,.18),f)+vec3(2.6,2.,1.1)*core*core;gl_FragColor=vec4(c*f*1.5,1.);}` });
  const K = KIND[kind] || KIND.cloth, det = o.pattern && o.pattern !== 'wave' ? o.pattern : kind === 'hair' ? 'wood' : kind === 'water' ? 'skin' : kind, far = !!o.far;
  const m = new THREE.MeshStandardMaterial({ color: o.color ?? ((o.vertexColors && !o.splat) || o.map ? '#ffffff' : K[0]), map: o.map || (o.leaf ? leafTex('real') : null), vertexColors: !!o.vertexColors, roughness: o.roughness ?? K[1], metalness: o.metalness ?? K[2], side: o.side ?? (o.blade || o.leaf || o.wave ? THREE.DoubleSide : THREE.FrontSide), transparent: !!o.transparent, opacity: o.opacity ?? 1 });
  if (o.emissive) { m.emissive.set(o.emissive); m.emissiveIntensity = o.emissiveIntensity ?? 1; } if (o.leaf) { m.alphaTest = .42; }
  m.userData.u = { ...flash, uDetail: { value: detailTex(det) }, uScale: { value: o.scale || (far ? .035 : SCALE[det] || 4) }, uN: { value: (far ? .5 : 1) * K[3] * (o.bump ?? 1) }, uRim: { value: o.rim ? K[5] * (o.wave ? .7 : 1.5) : K[5] * .35 }, uSilK: { value: o.rim ? o.wave ? .15 : 1 : 0 } }; if (o.nrm) m.userData.u.uN.value *= kind === 'cloth' ? .22 : .4;
  if (K[4] && !far) { m.envMap = A.env || null; m.envMapIntensity = A.preset?.envI ?? 1; m.userData.env = true; }
  const pars = 'uniform float uN,uRim,uSilK;', f = { pars, shadow: 'soft', out: OUT }; let fw = '';
  if (kind === 'ground') {
    f.albedo = `vec4 g1=texture2D(uNoise,vW.xz*.021),g2=texture2D(uNoise,vW.xz*.11+.3);aD=artDetail(uDetail,uScale);vec4 aE=texture2D(uDetail,vW.zx*.071+.37);
float gr=${o.splat ? 'smoothstep(.35,.65,vColor.r+(g2.g-.5)*.7)' : 'smoothstep(.42,.62,g1.r*.7+g2.g*.45-.02)'},wet=smoothstep(.6,.72,g1.g*.75+g2.r*.35)*(1.-gr*.7);vec3 dirt=diffuseColor.rgb*(.55+.75*aD.a*aE.a);vec3 grs=vec3(.105,.12,.042)*(.6+.8*aD.a);
diffuseColor.rgb=mix(dirt,grs,gr*.75)*(.78+.45*g2.r);diffuseColor.rgb*=mix(1.,.6,wet);`;
    f.rough = 'roughnessFactor=mix(clamp(.72+aD.b*.35,0.,1.),.16,wet*smoothstep(.72,.5,aD.a+aE.a*.3));'; f.bump = 'normal=artBump(normal,((aD.xy*2.-1.)+(aE.xy*2.-1.)*.7)*uN*(1.-wet*.75));';
    f.out = `vec3 Vw=normalize(cameraPosition-vW),Nw=inverseTransformDirection(normal,viewMatrix);float fr=pow(1.-saturate(dot(Nw,Vw)),5.);outgoingLight+=mix(uFog,uFogSun,pow(saturate(dot(-Vw,uSun)),3.))*fr*(wet*.75+.05);`;
  } else if (kind === 'foliage') {
    const card = o.blade || o.leaf; f.albedo = `aD=${card ? 'vec4(.5,.5,.6,1.)' : 'artDetail(uDetail,uScale)'};vec4 g1=texture2D(uNoise,vW.xz*.03);diffuseColor.rgb*=(.62+.7*vI)*${card ? '1.' : '(.25+1.05*aD.a)'};diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.75,1.28,.62),smoothstep(.4,.75,g1.r)*.75);` + (o.blade ? 'float ty=uvY;diffuseColor.rgb*=mix(.28,1.25,ty);' : 'diffuseColor.rgb*=mix(.5,1.15,smoothstep(-.6,.9,vON.y));');
    if (o.blade) { f.pars += 'varying float uvY;'; f.vert = 'uvY=uv.y;'; f.bladeH = .82; } f.rough = ''; f.bump = card ? 'normal=normalize(vNormal);' : 'normal=artBump(normal,(aD.xy*2.-1.)*1.3);';
    f.out = `vec3 Vw=normalize(cameraPosition-vW);float tr=pow(saturate(dot(-Vw,uSun)),2.5);outgoingLight+=diffuseColor.rgb*uSunC*tr*(.08+.42*gSh)*${o.blade ? 'mix(.2,1.,uvY)' : o.leaf ? '.75' : '.55*aD.a'}*(1.-.7*uSil);`;
  } else if (kind === 'water') {
    f.albedo = 'aD=vec4(.5,.5,.1,1.);'; f.bump = `vec2 w1=texture2D(uNoise,vW.xz*.09+uTime*vec2(.012,.017)).rg-.5,w2=texture2D(uNoise,vW.zx*.23-uTime*vec2(.02,.013)).gb-.5;normal=normalize((viewMatrix*vec4(normalize(vec3(w1.x*.5+w2.x*.22,1.,w1.y*.5+w2.y*.22)),0.)).xyz);`; f.out = '';
  } else {
    f.albedo = `aD=artDetail(uDetail,uScale);vec4 aM=texture2D(uNoise,artSel(vO+vI*3.,abs(vON))*uScale*.13);diffuseColor.rgb*=mix(1.,aD.a,${kind === 'metal' ? '.85' : kind === 'skin' ? '.35' : '1.'})*${kind === 'skin' ? '1.02' : '1.18'};
${kind === 'skin' ? 'diffuseColor.rgb*=mix(vec3(1.),vec3(1.1,.9,.86),aM.g*.6);' : kind === 'metal' ? 'float rust=smoothstep(.6,.82,aM.r+(1.-aD.a)*.18);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.2,.115,.07),rust*.55);' : 'diffuseColor.rgb*=.78+.42*aM.r;'}
${kind === 'stone' || kind === 'wood' ? `float up=saturate(normalize(vON).y);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.075,.095,.035),${kind === 'stone' ? 'smoothstep(.45,.8,up*.6+aM.g*.5)*.65' : 'smoothstep(.75,.95,aM.r)*.3'});diffuseColor.rgb*=.75+.5*vI;` : ''}
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.2,.155,.105),(1.-smoothstep(-.05,.55,vW.y))*${kind === 'metal' ? '.25' : kind === 'skin' ? '.1' : '.4'}*(.5+aM.b*.8));`; // 靠近地面沾泥
    f.rough = `${kind === 'hair' ? 'roughnessFactor=max(roughnessFactor,.8);' : ''}roughnessFactor=clamp(roughnessFactor+(aD.b-.5)*${kind === 'metal' ? '.55' : '.4'}${kind === 'metal' ? '+rust*.4' : ''},.08,1.);${kind === 'metal' ? '' : ''}`; f.bump = 'normal=artBump(normal,(aD.xy*2.-1.)*uN);';
    if (kind === 'skin') f.out = OUT + 'float sd=dot(Nw,uSun);outgoingLight+=diffuseColor.rgb*uSunC*vec3(.05,.016,.008)*smoothstep(-.45,.05,sd)*(1.-smoothstep(.05,.5,sd));';
    if (kind === 'cloth') f.out = OUT + 'outgoingLight+=diffuseColor.rgb*(uFog*.5+uSunC*.035*gSh)*pow(1.-nv,2.5);' + (o.wave ? 'outgoingLight+=diffuseColor.rgb*uSunC*pow(saturate(dot(-Vw,uSun)),2.)*.1*(.3+.7*gSh);' : '');
    if (kind === 'hair') f.mat = 'material.specularColor*=.25;material.specularF90*=.25;';
    // 金屬高光減三成、布減一半，少掉的補一點本色，甲片才像鐵不像塑膠
    else if (kind === 'metal' || kind === 'cloth' || o.rim || o.crowd) f.mat = 'float sK=mix(.5,.7,metalnessFactor);material.specularColor*=sK;material.specularF90*=sK;material.diffuseColor+=diffuseColor.rgb*metalnessFactor*.50;';
    if (kind === 'hair') f.out = OUT + 'vec3 T=normalize(cross(Nw,vec3(0.,0.,1.)));T=normalize(vec3(0.,1.,0.)-Nw*Nw.y);float th=dot(T,normalize(uSun+Vw))+(aD.a-.6)*.5;outgoingLight+=uSunC*(.25+.75*gSh)*pow(max(1.-th*th,0.),18.)*.05;';
  }
  if (kind === 'foliage') fw = '.6'; if (!far) f.out = (f.out || '') + FIRE(fw);
  return patch(m, U, { ...o, world: kind === 'ground' || o.world }, f, 'real' + kind + det + (o.leaf ? 'L' : ''));
}

const SKY = `float h=d.y;float s=max(dot(d,uSun),0.);float hh=max(h,0.);
c=mix(uHor,uZen,1.-exp(-hh*3.6));c+=uGlow*(pow(s,5.)*.28*exp(-hh*3.)+pow(s,40.)*.5+pow(s,400.)*1.4);
if(h>0.01){vec2 p=d.xz/(h+.16);vec2 q=p*.055+uTime*.0006;float n=texture2D(uNoise,q).r*.62+texture2D(uNoise,q*3.1+.2).g*.27+texture2D(uNoise,q*8.3).b*.11;float n2=texture2D(uNoise,q+uSun.xz*.018).r*.62+texture2D(uNoise,(q+uSun.xz*.018)*3.1+.2).g*.27+.05;
 float a=smoothstep(1.-uCover,1.-uCover+.3,n+.06)*smoothstep(.01,.16,h);float l=clamp(.5+(n-n2)*4.2,0.,1.);vec3 k=mix(uCloudD,uCloud,l)*(1.+pow(s,6.)*1.6)+uGlow*pow(s,10.)*(1.-a*.6)*.9;c=mix(c,k,a*.88);}
if(uStar>.01){vec3 g=floor(d*170.),f=fract(d*170.)-.5;float r=fract(sin(dot(g,vec3(12.98,78.23,37.72)))*43758.55);c+=step(.9965,r)*smoothstep(.3,.0,length(f))*uStar*smoothstep(.05,.4,h)*vec3(.8,.9,1.2)*(.5+r);float md=length(d-uSun),mo=smoothstep(.5,1.,uStar);c+=mo*vec3(1.25,1.4,1.7)*smoothstep(.046,.042,md)*(.7+.5*texture2D(uNoise,d.xy*3.).r)+mo*vec3(.12,.17,.28)*exp(-md*7.);}
c+=uSunC*(smoothstep(.9996,.9998,s)*1.6+smoothstep(.997,1.,s)*.12+smoothstep(.985,1.,s)*.05)*(1.-smoothstep(0.,.5,uStar));
vec3 fg=artF(d);c=mix(c,fg,exp(-hh*9.)*.85);if(h<0.)c=mix(fg,uGndC,smoothstep(0.,-.35,h));`;

export default makeArt({
  name: 'real', presets, material, fill: true, shadowRadius: 1.35, unlit: 1.75, expIn: true, uniforms: { uZen: new THREE.Color(), uHor: new THREE.Color(), uGlow: new THREE.Color(), uCloud: new THREE.Color(), uCloudD: new THREE.Color(), uGndC: new THREE.Color(), uCover: .5, uStar: 0 },
  palette: { inkLine: '#17120f', inkLineHorse: '#2f5fb0', inkLineNight: '#b9c8de', inkLineHorseNight: '#6f9cf0', inkSplash: ['#17120f', '#2e2622', '#5a5048'], ghostOk: '#0f0d0c', ghostBad: '#d42412', danger: '#ff2a14', dangerFill: .34, weak: '#ffc83a', text: '#fff6e4', textEdge: '#1c0f08', accent: '#e8743a', gold: '#e8ac38', fog: '#6f7794', spark: ['#fff3cf', '#ffb347', '#ff6a1a'], fire: ['#fff0b0', '#ff9a2a', '#c83208'], dust: '#a88a68', smoke: '#4a4440', slash: '#ffe9c8', hit: '#fff4dc', ink: '#1a1412', good: '#e8c35a', bad: '#b8321e', ui: '#f3e6cf', uiBg: '#1c1611', blend: 'add' },
  buildSky(A, U) {
    const g = dome(U, {}, SKY, 'uniform vec3 uZen,uHor,uGlow,uCloud,uCloudD,uGndC;uniform float uCover,uStar;vec3 artF(vec3 v){return mix(uFog,uFogSun,pow(max(dot(v,uSun),0.),uFogP.w));}');
    g.add(motes(U, 130, 'float a=smoothstep(.5,.0,length(q));float s=pow(max(dot(normalize(vV),uSun),0.),3.);vec3 c=uSunC*(.03+.16*s);float em=step(.86,vK)*uTorch*.3;c+=vec3(2.2,.7,.12)*em;gl_FragColor=vec4(c*a*vA*.8,1.);', { size: 26 }));
    g.add(mist(U, 10, 'float n=texture2D(uNoise,vec2(vU.x*.16+vS+uTime*.006,vU.y*.17-uTime*.003)).r*.65+texture2D(uNoise,vec2(vU.x*.4-vS,vU.y*.4+uTime*.008)).g*.35;float a=smoothstep(1.,.25,abs(vU.x))*smoothstep(0.,.22,vU.y)*smoothstep(1.,.35,vU.y)*smoothstep(.34,.75,n);vec3 v=normalize(vW-cameraPosition);gl_FragColor=vec4(mix(uFog*1.05,uFogSun,pow(max(dot(v,uSun),0.),uFogP.w)*.8),a*vA*.42*clamp(uFogP.x*70.,0.,1.));'));
    return g;
  },
  onApply(A, U, p) { U.uZen.value.set(p.zen); U.uHor.value.set(p.hor); U.uGlow.value.set(p.glow).multiplyScalar(p.glowI); U.uCloud.value.set(p.cloud); U.uCloudD.value.set(p.cloudD); U.uGndC.value.set(p.gnd); U.uCover.value = p.cover; U.uStar.value = p.star; },
  // 天空反射圖：每個時段算一次，金屬和水才有東西可以反射
  onTime(A, U, t, E) {
    if (!E?.renderer) return; A._envs ||= {}; if (!A._envs[t]) { const pm = new THREE.PMREMGenerator(E.renderer), sc = new THREE.Scene(), k = A.dome.domeMesh.clone(); sc.add(k); const st = U.uStar.value; U.uStar.value = 0; A._envs[t] = pm.fromScene(sc, .02, .1, 10).texture; U.uStar.value = st; pm.dispose(); }
    A.env = A._envs[t]; for (const m of A.envMats()) { const first = !m.envMap; m.envMap = A.env; if (first) m.needsUpdate = true; }
  },
  setup(A) { A._envs = {}; const set = A._em = new Set(), mk = A.material; if (!A.envMats) { A.envMats = () => A._em; A.material = (k, o) => { const m = mk(k, o); if (m.userData.env) A._em.add(m); return m; }; } },
  teardown(A) { for (const t in A._envs) A._envs[t].dispose(); },
  glow: [.34, .11], bloomMax: 1.7, postUniforms: { uLift: { value: new THREE.Vector3() }, uGain: { value: new THREE.Vector3() }, uGr: { value: new THREE.Vector4() } },
  onPost(P, S, p) { S.uLift.value.fromArray(p.lift); S.uGain.value.fromArray(p.gain); S.uGr.value.set(p.exp, p.sat, p.con, 0); },
  postPars: `uniform vec3 uLift,uGain;uniform vec4 uGr;${SRGB}mediump vec3 aces(mediump vec3 x){x=min(x,vec3(60.));return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}`,
  // 一道全螢幕：曝光、光暈、光束、電影曲線、暗部偏藍亮部偏橘、暗角、底片顆粒
  postFrag: `vec2 u=vUv;vec2 hc=(u-uHit.xy)*vec2(uAsp,1.);float hl=length(hc);u-=(u-uHit.xy)*uHit.z*.05*exp(-hl*5.);
mediump vec3 c=aaS(u);if(uHit.z>.02){vec2 o=(u-uHit.xy)*uHit.z*.012;c.r=texture2D(tScene,u+o).r;c.b=texture2D(tScene,u-o).b;}
c+=texture2D(tB,u).rgb;c*=uGr.x*.62;c=aces(c);
float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,uGr.y);c=c*uGain+uLift*(1.-l)*(1.-l);c=toS(max(c,0.));c=mix(vec3(.46),c,uGr.z);
vec2 v=vUv-.5;c*=1.-dot(v,v)*.62;c+=(fract(sin(dot(gl_FragCoord.xy+fract(uTime)*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.022;gl_FragColor=vec4(c,1.);`,
});
