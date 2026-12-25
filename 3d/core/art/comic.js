// 美式漫畫：黑墨線粗細有變化（背光側、下緣粗，受光側細，越遠越細）、暗部大塊純黑、明暗交界用排線、大面積漸層用網點、飽和平塗色。
// 排線和網點都用畫面像素算（uPat＝間距），固定在螢幕上，不跟著鏡頭或人物游動；間距最少 6 個像素，遠處的人不畫排線，手機上才不會閃。
// 對外名稱沿用 'cel'（特效、樹木挖洞、關卡提亮都認這個名字），要分辨請看 art.look === 'comic'。網址 ?art=comic。
// 新角色的材質名稱：skin_face＝臉（法線用整顆頭的大弧面，陰影一大塊、不被五官切碎，眉眼嘴一定清楚）；hair_cel＝鬍髮（近黑、一條乾淨的藍色亮帶）。
// 描邊編號存在畫面的 alpha：場景 0～.9（越遠越小＝線越淡），小兵和道具人物 1.2 以上，主角武將（有外擴外框）、地面、水、天空 0，草 -.5，看穿網點 -1。
import { THREE, makeArt, patch, detailTex, SCALE, dome, motes, BILL_V, SRGB, BLEND, leafTex, smoothNormals, rnd } from './_kit.js';

const KIND = { skin: '#e8a070', cloth: '#d02a30', leather: '#8a4a26', metal: '#8e9cc0', wood: '#a8622e', stone: '#8f93b0', ground: '#d2a260', foliage: '#4fae35', water: '#1f8fd8', hair: '#15131c' };
// lit 亮面、sh1 暗面（畫面再加純黑）；env 是場景再乘一次＋第四個數字是去色，讓人物跳出來；rim 是背光側那道反光的顏色
const presets = {
  dawn: { sun: [205, 20], sunCol: '#ffd9a0', sunI: 1, hemi: '#ffffff', gnd: '#ffffff', hemiI: 0, zen: '#2f6fe0', mid: '#ff9a6a', hor: '#ffe08a', cloud: '#fff0d0', cloudD: '#f08a8a', cloudS: '#7a62c8', cloudA: 1, fog: '#e8b0a0', fogSun: '#ffdca0', fogD: .008, fogH: .05, fogPow: 4, lit: [1.18, 1.04, .84], sh1: [.52, .42, .74], env: [.78, .76, .80, .18], rim: '#9fe8ff', torch: .55, rays: .3, bloomT: 1.2, star: 0 },
  day: { sun: [222, 50], sunCol: '#fff6dc', sunI: 1, hemi: '#ffffff', gnd: '#ffffff', hemiI: 0, zen: '#0f5fe0', mid: '#38a4ff', hor: '#c8f2ff', cloud: '#ffffff', cloudD: '#a8d0ff', cloudS: '#5a8ce8', cloudA: 1, fog: '#9ad8ff', fogSun: '#e6f8ff', fogD: .0022, fogH: .04, fogPow: 4, lit: [1.14, 1.09, .98], sh1: [.36, .35, .60], env: [.98, .92, .82, .0], rim: '#bfeaff', torch: .25, rays: .15, bloomT: 1.25, star: 0 },
  dusk: { sun: [207, 31], sunCol: '#ffc468', sunI: 1, hemi: '#ffffff', gnd: '#ffffff', hemiI: 0, zen: '#c4502f', mid: '#ee6a30', hor: '#ffb648', cloud: '#ffb55a', cloudD: '#e8613a', cloudS: '#a04a5c', cloudA: 1, fog: '#7d5a72', fogSun: '#d87a48', fogD: .0038, fogH: .05, fogPow: 3, lit: [1.22, 1.0, .74], sh1: [.46, .33, .42], env: [.92, .82, .74, .30], rim: '#6fe0ff', torch: .7, rays: .35, bloomT: 1.2, star: 0 },
  night: { sun: [235, 47], sunCol: '#a9c8ff', sunI: .8, hemi: '#ffffff', gnd: '#ffffff', hemiI: 0, zen: '#070d38', mid: '#123a86', hor: '#2f76c0', cloud: '#5a8ad8', cloudD: '#24489c', cloudS: '#101c58', cloudA: 1, fog: '#173a86', fogSun: '#3a6ac0', fogD: .006, fogH: .06, fogPow: 4, lit: [1.18, 1.12, 1.04], sh1: [.62, .62, .90], env: [.09, .26, .66, .86], rim: '#8fe4ff', sil: 1, torch: .46, rays: .25, bloomT: 1.05, star: 1 },
};

// 鬍髮設定：節點名「xx_hair」的 xx 找這張表，加人只要加一行；沒寫的用 _（材質要叫 hair_cel）。顏色就是畫面上看到的顏色。
//   ink 束和束中間的線、dark 背光面、base 受光面、hi 束上的亮片；n 每格貼圖幾束（越大越細）、len 一束多長（越大越短）、gap 黑縫多寬（0～1）
//   long: true ＝長而直的黑髮，近黑底加三條固定位置的亮線（關羽專用，位置在下面的 HL）
//   map: true ＝照貼圖：亮面就是貼圖原色，不畫程式髮束和亮帶；暗面整片乘一個顏色，貼圖是 lit 的地方會變成 dark，畫好的線照樣看得到
const HAIR = {
  _: { ink: '#0c0c10', dark: '#2b2b3a', base: '#3e3e50', hi: '#4c4c62', n: 3, len: 1.1, gap: .34 },
  guanyu: { long: true },
  jianyong: { ink: '#0c0c0e', dark: '#30303e', base: '#424253', hi: '#4e4e62', n: 3, len: 1.1, gap: .36 },
  zhangfei: { ink: '#0c0c0e', dark: '#30303e', base: '#424253', hi: '#4e4e62', n: 3, len: 1.1, gap: .36 },
  chengyuanzhi: { ink: '#0a0a0c', dark: '#26262b', base: '#36363c', hi: '#46464e', n: 4, len: 1.1, gap: .36 },
  dengmao: { ink: '#0c0b0b', dark: '#2c2928', base: '#3d3836', hi: '#4d4744', n: 4, len: 1.0, gap: .36 },
  bocai: { ink: '#0c0c0e', dark: '#38383f', base: '#4f4f58', hi: '#8c8c96', n: 4, len: 1.0, gap: .32 },
  hero: { map: true, lit: '#fed366', dark: '#b8771f' },          // 主角：捲髮和墨線直接畫在貼圖上
  blond: { ink: '#3a1a06', dark: '#b8771f', base: '#e9b840', hi: '#ffdf86', n: 3, len: 1.1, gap: .26 },         // 金髮（程式畫髮束），備用
  brown: { ink: '#2a160c', dark: '#8a5a34', base: '#c08a55', hi: '#deb07a', n: 3, len: 1.1, gap: .28 },         // 淺棕，備用
  auburn: { ink: '#260c08', dark: '#742c18', base: '#a84a28', hi: '#cc6e40', n: 3, len: 1.1, gap: .28 },        // 紅棕，備用
};
const HAIR_P = `uniform vec3 uHr[4];uniform vec4 uHn;
float lf(float X,float y,float s,float g,out vec2 h){float c=floor(X),r=fract(sin(c*12.99+s)*43758.5),Y=y+r*.4+s,k=floor(Y),t=Y-k,q=fract(sin((c+k*7.)*78.2+s)*9631.3),x=(X-c-.5)*2.+(q-.5)*1.5*(t-.3)*(t+.2);h=vec2(x+(q>.5?-.24:.24),t);return 2.88*pow(t,.6)*(1.-t)*(1.12-.24*q)-g-abs(x);}
vec2 tuft(vec2 p,float d){float X=p.x*uHn.x,y=p.y*uHn.y,w=fwidth(X)*2.+.01,g=uHn.z+d;vec2 a,b;float A=lf(X,y,0.,g,a),B=lf(X+.5,y,.5,g,b);b=A>-.09?a:b;float e=A>-.09?A:B,o=smoothstep(.45,1.5,w),l=max(smoothstep(.02,.02+w,abs(b.x)-.03),smoothstep(.55,.35,b.y));
 return vec2(mix(smoothstep(-w*.6,w*.6,e)*l,.66-d,o),smoothstep(-w,w,.20*(1.-pow(abs(b.y-.40)/.26,2.))-abs(b.x*.8+(b.x>0.?-.34:.34)))*(1.-o));}`;
const INK = 'vec3(0.)';
// 皮膚：貼圖是什麼色，亮面在畫面上就是什麼色（先把後製加的飽和和對比扣回來）；暗面用固定倍率乘。時間的光色只留一點點，不會發橘
const SKIN = 'float lm=dot(diffuseColor.rgb,vec3(.3,.59,.11)),mx=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b));diffuseColor.rgb=pow(max(mix(vec3(lm),diffuseColor.rgb,.838),1e-4),vec3(.926))*mix(vec3(.92),vec3(.889,.888,.863),smoothstep(.05,.35,1.-min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b))/(mx+1e-4)));';
const SKIN_L = (l = '', d = 'vec3(.524,.480,.459)') => `const vec3 LW=vec3(.3,.59,.11);tl=mix(vec3(1.),uLit/dot(uLit,LW),.18)${l};t1=${d}*mix(vec3(1.),uSh1/dot(uSh1,LW),.12);`;
// 膚色設定：節點名「xx_head」「xx」的 xx 找這張表（材質叫 skin_face／skin），加人只要加一行；沒寫的照上面的固定倍率，亮面就是貼圖的顏色。
// lit 亮面、dark 暗面，都是白天在畫面上看到的顏色；貼圖的皮膚要填 lit 那個色。
const SKINS = {
  hero: { lit: '#f6d3bc', dark: '#d99a80' },          // 白人少年：粉橘暖色
};
// ART_CUT：給別的檔案認的記號（樹、敵人擋住主角時用乾淨切邊，不用點陣）
const unS = v => { let a = 0, b = 1; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (m + (m * m * (3 - 2 * m) - m) * .3 < v) a = m; else b = m; } return a; };   // 設定表的顏色 → 後製（對比、飽和）之前的數值，畫面上才會剛好是表裡的顏色
const onScreen = h => { const n = parseInt(h.slice(1), 16), c = [n >> 16, n >> 8 & 255, n & 255].map(x => unS(x / 255)), l = c[0] * .3 + c[1] * .59 + c[2] * .11; return new THREE.Vector3(...c.map(x => { const v = Math.max(l + (x - l) / 1.16, 0); return (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4) / 1.01 + .010; })); };
const LUM = c => c[0] * .3 + c[1] * .59 + c[2] * .11;
// 表裡的顏色 → 亮面、暗面要乘的倍率（算法和 SKIN、SKIN_L 對齊，把白天的光色扣掉）
const skinK = t => {
  if (!t) return [new THREE.Vector3(1, 1, 1), new THREE.Vector3(.524, .480, .459)];
  const n = parseInt(t.lit.slice(1), 16), c = [n >> 16, n >> 8 & 255, n & 255].map(x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }), l = LUM(c), sat = 1 - Math.min(...c) / Math.max(...c), q = Math.min(1, Math.max(0, (sat - .05) / .3)), h = q * q * (3 - 2 * q);
  const b = c.map((x, i) => (l + (x - l) * .838) ** .926 * (.92 + ([.889, .888, .863][i] - .92) * h)), P = presets.day, tint = (v, k) => v.map(x => 1 + (x / LUM(v) - 1) * k), A = tint(P.lit, .18), B = tint(P.sh1, .12), f = (hex, w) => { const v = onScreen(hex).toArray(); return new THREE.Vector3(...v.map((x, i) => x / b[i] / w[i])); };
  return [f(t.lit, A), f(t.dark, B)];
};
// 照貼圖的頭髮：在著色器裡做 onScreen（貼圖色 → 後製之前的數值），畫面上才會是貼圖原色
const MAP_P = `uniform vec3 uHd;
vec3 unP(vec3 c){c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(.41667))-.055,step(.0031308,c));vec3 m=c;m-=(m*(.7+m*(.9-.6*m))-c)/(.7+1.8*m*(1.-m));m-=(m*(.7+m*(.9-.6*m))-c)/(.7+1.8*m*(1.-m));float l=dot(m,vec3(.3,.59,.11));m=max(l+(m-l)/1.16,0.);return mix(m/12.92,pow((m+.055)/1.055,vec3(2.4)),step(.04045,m))/1.01+.010;}`;
const PARS = `
#define ART_CUT
#define HL(X,Y,H,K,W) (((W)*(1.-(vO.y-(Y))/(H)*(vO.y-(Y))/(H))-abs(vO.x-(X)-(vO.y-(Y))*(K)-sin(vO.y*30.)*.004))*200.)
#define ls(a,b,x) clamp(((x)-(a))/((b)-(a)),0.,1.)
uniform vec3 uLit,uSh1,uRimC;uniform vec4 uEnv;uniform float uRim,uPat,uPj,uInkW;
float st(float t,float x){float w=fwidth(x)*.9+.004;return smoothstep(t-w,t+w,x);}
float hatch(float b){return abs(fract((gl_FragCoord.x+gl_FragCoord.y)/uPat+b)-.5)*2.;}`;
const FIRE_W = k => `float fq=fl.w*(${k.wrap || 'smoothstep(-.25,.5,dot(Nw,fl.xyz))'})*(1.+(texture2D(uNoise,vW.xz*.09+vW.y*.05).g-.5)*.55),w1=st(mix(.34,.15,uSil),fq),w2=st(mix(.85,.32,uSil),fq),w3=st(mix(1.9,.72,uSil),fq);`;
// 火光：地面和東西換成「被火照亮的土色」（畫面上 #B4602E → #CF7E38 → #E9A24A），不跟夜晚的藍色混（混了會變粉紅）
const FIRE = k => `vec4 fl=artFire();if(fl.w*1.32>mix(.32,.14,uSil)){${FIRE_W(k)}float bl=dot(base,vec3(.3,.59,.11));vec3 hot=mix(mix(vec3(.388,.142,.058),vec3(.529,.225,.078),w2),vec3(.714,.355,.117),w3);${k.ct ? 'hot*=clamp(.80+bl*.9,.86,1.12);' : 'hot=mix(hot,base/(bl+.02)*dot(hot,vec3(.3,.59,.11)),.30)*clamp(bl*3.4,.30,1.35);'}float ns=smoothstep(.05,.5,uSil);artOut=mix(artOut,mix(max(artOut,hot),hot,ns),w1*mix(.45,1.,ns)${k.fk || ''});}`;
// 人站在火光裡：受光面是原色再加亮加暖，一定比旁邊的地亮
const FIRE_C = k => `vec4 fl=artFire();if(fl.w*1.32>mix(.32,.14,uSil)){${FIRE_W({ wrap: 'smoothstep(-.45,.25,dot(Nw,fl.xyz))' })}fw=w1;artOut=mix(artOut,max(artOut,(base+${k.face ? '0.' : '.02'})*${k.face ? 'mix(vec3(1.),mix(vec3(1.08,1.,.90),vec3(1.16,1.04,.90),w2),ls(.05,.35,dot(base,vec3(.3,.59,.11))))' : k.skin ? 'mix(vec3(1.22,1.08,.92),vec3(1.38,1.18,.95),w2)' : 'mix(vec3(1.62,1.30,.92),vec3(2.0,1.55,1.0),w2)'}),w1*mix(.45,1.,uSil));}`;
const SHADOW = `
#if NUM_DIR_LIGHT_SHADOWS>0 && defined(USE_SHADOWMAP)
if(receiveShadow){DirectionalLightShadow S=directionalLightShadows[0];getShadow(directionalShadowMap[0],S.shadowMapSize,S.shadowIntensity,S.shadowBias,S.shadowRadius,vDirectionalShadowCoord[0]);}
#endif
`;
// 人物：平塗亮面＋平塗暗面＋純黑，黑和暗面之間用一排由粗到細的斜線接過去。光的方向用「鏡頭側上方、太陽那一邊」，逆光也有立體感。
// 背光那側壓一道窄的冷色反光（英雄漫畫常見的雙側光）。
// sk 是皮膚（用貼圖原色認：橘、帶一點藍），畫面上是一般小麥色，暗面是暖棕色
const CROWD = clean => (clean ? 'float mxc=max(base.r,max(base.g,base.b))+1e-4;' : 'float mxc=max(base.r,max(base.g,base.b))+1e-4,ym=ls(.45,.62,(min(base.r,base.g)-base.b)/mxc)*ls(.10,.30,mxc),tn=ls(.09,.03,base.b/mxc)*step(1.45,vO.y)*ls(.06,.2,mxc),bt=ls(.74,.80,vO.y)*ls(1.47,1.43,vO.y)*ls(.46,.40,abs(vO.x));base*=mix(vec3(1.05),vec3(1.50,1.16,.40),ls(.05,.40,(base.r-base.b)/mxc)*ls(.03,.12,mxc)*bt);ym=max(ym,tn);float hd=max(ls(1.45,1.49,vO.y),ls(.40,.48,abs(vO.x)))*(1.-ym);base=mix(base,mix(vec3(dot(base,vec3(.3,.59,.11))),base,.62)*1.25,hd);base=mix(base,vec3(.95,.62,.045)*(.55+.45*mxc),ym*.8);mxc=max(base.r,max(base.g,base.b))+1e-4;') + `base*=(mxc<.42?mxc:.80-.1444/(mxc-.04))/mxc;
float sr=gRaw.r+1e-4,sk=ls(.06,.11,gRaw.b/sr)*ls(.44,.36,gRaw.b/sr)*ls(.30,.37,gRaw.g/sr)*ls(.68,.60,gRaw.g/sr)*ls(${clean ? '.30,.42' : '.07,.16'},gRaw.r)*max(ls(1.42,1.47,vO.y),ls(.27,.33,abs(vO.x)));if(sk>0.){vec4 diffuseColor=vec4(gRaw*${clean ? '.96' : 'mix(1.,min(2.2,.78/sr),.8)'},1.);${SKIN}base=mix(base,diffuseColor.rgb,sk);}`;
const CROWD_L = `if(sk>0.){vec3 a0=tl,b0=t1;${SKIN_L()}tl=mix(a0,tl,sk);t1=mix(b0,t1,sk);}`;
const CHAR = (o, k) => `
vec3 Nv=normalize(mix(nonPerturbedNormal,normal,${k.nm || '.30'})),Nw=inverseTransformDirection(Nv,viewMatrix),Vw=normalize(cameraPosition-vW);vec3 base=diffuseColor.rgb;float nl=dot(Nw,uSun),nv=saturate(dot(Nw,Vw));${SHADOW}
${o.crowd ? CROWD(k.clean) : ''}float jj=0.;vec3 ng0=nonPerturbedNormal;${k.pre || ''}
float fr=uPj*.9/length(vViewPosition),near=smoothstep(.15,.34,fr),sml=(1.-smoothstep(.10,.24,fr))*mix(.6,1.,uSil),sd=clamp((viewMatrix[0].x*uSun.x+viewMatrix[1].x*uSun.y+viewMatrix[2].x*uSun.z)*5.,-1.,1.),nk=Nv.x*sd*.84+Nw.y*.49+nv*.21+jj+(artO.r-.86)*.7;
float la=st(${k.t1 ?? '.02'},nl+jj)*gSh,lb=st(${k.t2 ?? '.12'},nk);vec3 tl=uLit,t1=uSh1;${o.crowd ? CROWD_L : k.tint || ''}
float oc=0.;${k.gear ? '' : OCC(o)}
base*=1.+sml*.28;base+=max(0.,.10-dot(base,vec3(.3,.59,.11)))*sml*vec3(1.1,.95,.95);t1=mix(t1,tl*.72,sml*.6);vec3 artOut=base*mix(t1,mix(mix(t1,tl,${o.crowd ? '.80' : k.mid || '.60'}),tl,la),lb);${k.spec || ''}
${k.spec || k.nohi ? '' : `artOut=mix(artOut,artOut*1.16+base*.10,st(.90,Nw.y*.62+Nv.x*sd*.62+nv*.24)*la*lb*(1.-uSil*.5));`}
float fw=0.;if(uSil>.02){${FIRE_C(k)}}
float ik=1.-st(${k.tb ?? '-.32'}-uSil*.14,nk+la*.12-oc*(1.-uSil*${o.crowd ? '.75' : '.35'})*(1.-.8*sml)+sml*${kind0(o)}${o.crowd ? '+max(ls(1.45,1.49,vO.y)*.40,ls(.60,.68,abs(vO.x))*1.6)' : ''}+(hatch(ng0.y*1.3)-.5)*${k.hw ?? '.30'}*near);artOut=mix(artOut,${INK},ik*(1.-fw*.45*uSil)*${k.ink ?? '1.'});
${o.crowd ? '' : `if(uSil>.01){float ng=saturate(dot(ng0,normalize(vViewPosition)));artOut=mix(artOut,base*.85+.05,uSil*st(.70,1.-ng)*smoothstep(.0015,.008,fwidth(ng))*uRim*.7);}`}
${o.crowd ? 'if(uSil>.01)artOut+=uSil*base*st(.80,Nw.y+(1.-nv)*.45)*.35;artOut*=min(1.,1./(max(artOut.r,max(artOut.g,artOut.b))+1e-4));' : ''}
artOut+=totalEmissiveRadiance;`;
const OCC = o => !o.map ? '' : o.face ? 'oc=.95*ls(1.525,1.49,vO.y);' : `{float ax=abs(vO.x),sx=vO.x>=0.?1.:-1.,inw=-vON.x*sx,dn=-vON.y,T=step(ax,.30);
oc=ls(.15,.6,inw)*step(vO.y,.98)*.55;
oc+=ls(.45,.85,-inw)*ls(1.02,1.12,vO.y)*ls(1.46,1.40,vO.y)*ls(.27,.23,ax)*.30;
oc+=ls(.35,.8,dn)*(step(1.15,vO.y)*ls(.60,.40,ax)*.45+step(vO.y,1.0)*T*.40);
oc+=ls(.055,.0,abs(vO.y-1.50))*step(ax,.11)*step(.02,vO.z)*.55;}${o.side === THREE.DoubleSide && o.map ? 'if(!gl_FrontFacing)oc+=.7;' : ''}`;
const kind0 = o => o.crowd ? '.34' : '.30';
const LIGHT = (o, k) => o.rim ? CHAR(o, k) : `
vec3 Nv=normal,Nw=inverseTransformDirection(normal,viewMatrix),Vw=normalize(cameraPosition-vW);vec3 base=diffuseColor.rgb;float nl=dot(Nw,uSun),nv=saturate(dot(Nw,Vw));${SHADOW}
float jj=0.,sd=1.,lb=1.;${k.pre || ''}
float la=st(${k.t1 ?? '.06'},nl+jj)*gSh;vec3 tl=uLit,t1=uSh1;${k.tint || ''}
vec3 artOut=${k.env ? 'mix(base,vec3(dot(base,vec3(.3,.59,.11))),uEnv.w)*uEnv.rgb' : 'base'}*mix(t1,tl,la);${k.spec || ''}
${k.tb ? `float fd=length(vViewPosition);artOut=mix(artOut,artOut*.10+${INK},(1.-st(${k.tb}-uSil*.2,nl*.55+Nw.y*.55+jj+(hatch(0.)-.5)*.30*smoothstep(16.,7.,fd)))*smoothstep(46.,24.,fd));` : ''}${k.ct ? `artOut=mix(artOut,artOut*.22+${INK},gCt*.85);` : ''}
${o.far ? '' : k.ct ? FIRE(k) : `if(uSil>.02){${FIRE(k)}}`}
artOut+=totalEmissiveRadiance;`;

function material(kind, o, U, A) {
  const flash = { uFlash: { value: 0 }, uFlashC: { value: new THREE.Color(1, 1, 1) } };
  if (kind === 'fire') return new THREE.ShaderMaterial({ ...BLEND(false), side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uNoise: U.uNoise }, vertexShader: BILL_V, fragmentShader: `varying vec2 vUv;varying float vS;uniform float uTime;uniform sampler2D uNoise;void main(){vec2 p=vUv*vec2(2.,1.)-vec2(1.,0.);float t=floor((uTime*1.1+vS)*12.)/12.;float n=texture2D(uNoise,vec2(p.x*.16+vS,p.y*.22-t*.5)).g;p.x+=(n-.5)*p.y*1.5;float y=p.y;float w=.5*pow(max(1.-y*1.12,0.),.72)*smoothstep(-.05,.16,y);float teeth=(texture2D(uNoise,vec2(p.x*.35+vS*.3,y*.2-t*.7)).g-.5)*.75*y;float e=w-abs(p.x)+teeth;float a=smoothstep(0.,.03,e);if(a<.02)discard;float k0=smoothstep(.0,.02,e-.035),k1=smoothstep(.0,.025,e-.11-y*.05),k2=smoothstep(.0,.025,e-.22-y*.17);vec3 c=mix(vec3(.05,.005,.0),mix(vec3(1.35,.20,.02),mix(vec3(1.7,.62,.04),vec3(1.9,1.6,.5),k2),k1),k0);gl_FragColor=vec4(c,a);}` });
  const det = o.pattern && o.pattern !== 'wave' ? o.pattern : kind === 'water' || kind === 'hair' ? 'cloth' : kind, col = new THREE.Color(o.color ?? ((o.vertexColors && !o.splat) || o.map ? '#ffffff' : KIND[kind] || KIND.cloth));
  const m = new THREE.MeshToonMaterial({ color: col, map: o.map || (o.leaf ? leafTex('cel') : null), vertexColors: !!o.vertexColors, side: o.side ?? (o.blade || o.leaf || o.wave ? THREE.DoubleSide : THREE.FrontSide), transparent: !!o.transparent, opacity: o.opacity ?? 1 });
  if (o.emissive) { m.emissive.set(o.emissive); m.emissiveIntensity = o.emissiveIntensity ?? 1; } if (o.leaf) m.alphaTest = .5;
  const hs = o.band && HAIR[o.hair || '_'], tuft = hs && !hs.long && !hs.map, hm = hs && hs.map, sk = kind === 'skin' && skinK(SKINS[o.tone]);
  m.userData.u = { ...flash, ...(tuft ? { uHr: { value: [hs.ink, hs.dark, hs.base, hs.hi].map(onScreen) }, uHn: { value: new THREE.Vector4(hs.n, hs.len, hs.gap, 0) } } : {}), ...(hm ? { uHd: { value: onScreen(hs.dark).divide(onScreen(hs.lit)) } } : {}), ...(sk ? { uSkL: { value: sk[0] }, uSkD: { value: sk[1] } } : {}), uDetail: { value: detailTex(det) }, uScale: { value: o.scale || SCALE[det] || 4 }, uRim: { value: o.rim ? o.wave ? .4 : 1 : 0 } };
  const clean = !!(o.rim && o.map && !o.nrm && !o.orm);   // 新角色：貼圖已經是定案的平塗色和內線，照原色用
  const VIV = clean ? '' : `float lm=dot(diffuseColor.rgb,vec3(.3,.59,.11));diffuseColor.rgb=max(mix(vec3(lm),diffuseColor.rgb,${kind === 'skin' ? '.92' : o.rim && o.map ? '1.45' : kind === 'ground' ? '1.0' : '1.25'}),0.);`, f = { pars: PARS, shadow: 'crisp', albedo: VIV }, k = { clean }, fold = kind === 'cloth' && o.rim && !o.map && !o.crowd && o.side === THREE.DoubleSide;
  k.env = !o.rim && !o.crowd && kind !== 'skin' && kind !== 'fire';
  if (kind === 'ground') { f.shadow = 'crispCt'; k.ct = true; k.tint = 't1*=mix(.46,.95,uSil);'; f.albedo = `vec4 g1=texture2D(uNoise,vW.xz*.021),g2=texture2D(uNoise,vW.xz*.11+.3),g3=texture2D(uNoise,vW.xz*.35);float g=${o.splat ? 'vColor.r+(g2.g-.5)*mix(.5,.22,uSil)' : 'mix(g1.r*.7+g2.g*.45,g1.r*1.0+g2.g*.12,uSil)-.02'}+(g3.b-.5)*mix(.07,.02,uSil);${VIV}vec3 sand=diffuseColor.rgb;
diffuseColor.rgb*=mix(1.,.80,st(.5,smoothstep(.44,.70,g2.r+(g3.g-.5)*.14)*(1.-uSil)));
vec3 gr=vec3(.19,.27,.09),gr2=vec3(.27,.36,.13);diffuseColor.rgb=mix(diffuseColor.rgb,sand*vec3(.50,.46,.40),st(.505,g));diffuseColor.rgb=mix(diffuseColor.rgb,mix(gr,gr2,st(.5,smoothstep(.40,.62,g2.b*.5+g3.r*.5)*(1.-uSil))),st(.52,g));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(mix(sand,gr,.6),vec3(.34))),uSil*.55);`; }
  else if (kind === 'foliage') { f.albedo = VIV + (o.blade ? 'diffuseColor.rgb*=mix(vec3(.42,.44,.36),vec3(1.12,1.06,.80),st(.42,uvY))*(.9+.2*vI);' : 'diffuseColor.rgb*=mix(vec3(.80,.95,.9),vec3(1.2,1.1,.6),step(.5,vI));'); if (o.blade) { f.pars += 'varying float uvY;'; f.vert = 'uvY=uv.y;'; } if (o.blade || o.leaf) f.bump = 'normal=normalize(vNormal);'; f.bladeW = .018; k.t1 = o.blade ? '-.2' : '.15'; k.pre = o.blade ? '' : 'jj=(texture2D(uNoise,vW.xy*.35+vW.z*.2).g-.5)*.5;'; k.wrap = '.75'; k.fk = '*.55'; if (!o.blade) k.tb = '-.30-.9*uSil'; }
  else if (kind === 'water') { f.albedo = ''; k.pre = 'vec2 q=vW.xz*.16+vec2(uTime*.012,0.)+(texture2D(uNoise,vW.xz*.05+uTime*.01).rg-.5)*.16;float wv=texture2D(uNoise,q).a,w2=texture2D(uNoise,q*1.9-uTime*.01).a;'; k.t1 = '-9.'; k.spec = `artOut*=mix(vec3(.42,.56,.86),vec3(1.),st(.45,wv));artOut=mix(artOut,mix(uFog,vec3(1.),.2),st(.5,pow(1.-nv,3.)*1.5)*.6);artOut=mix(artOut,vec3(1.08)*uLit,st(.80,wv));`; }
  else {
    const line = { leather: 'diffuseColor.rgb*=mix(.70,1.,st(.60,aD.a));', wood: 'diffuseColor.rgb*=mix(vec3(.58,.50,.48),vec3(1.),st(.55,aD.a+smoothstep(6.,14.,length(vViewPosition))*.5))*(.86+.28*vI);', stone: 'diffuseColor.rgb*=mix(vec3(.46,.44,.55),vec3(1.),st(.64,aD.a+smoothstep(9.,26.,length(vViewPosition))*.4))*(.9+.2*vI);', metal: o.pattern ? 'diffuseColor.rgb*=mix(vec3(.14,.14,.2),vec3(1.06),st(.5,aD.a));' : '' }[kind] ?? '';
    f.albedo = (o.rim && o.map && !clean ? `diffuseColor.rgb=mix(diffuseColor.rgb,sqrt(max(diffuseColor.rgb,0.)),${o.crowd ? '.42' : '.22'})*1.16;` : '') + VIV + (line ? 'aD=artDetail(uDetail,uScale);' + line : '');
    if (o.rim && o.map && kind !== 'skin' && !clean) f.mapBias = o.crowd ? 0 : 1.3;                                  // 平塗：貼圖的小花紋先糊掉，線和黑塊由光影來畫
    if (fold) { f.vary = 'varying vec2 vCu;'; f.vert = 'vCu=uv;'; k.pre = 'float fo=sin(vCu.x*20.+sin(vCu.y*2.6+vCu.x*3.)*1.1)*(1.05-vCu.y*.8);jj=fo*.44;'; k.t2 = '.10'; }  // 沒有貼圖的披風：順著布料畫直摺，上面收、下面開
    if (kind === 'skin') { k.t1 = '-.02'; k.t2 = '.06'; k.tb = '-.62'; k.mid = '.88'; k.tint = SKIN_L('*uSkL', 'uSkD'); k.skin = k.face = true; f.albedo = SKIN; f.pars += 'uniform vec3 uSkL,uSkD;'; }
    if (o.rim && (o.face || kind === 'skin' || o.crowd)) {   // 頭：法線換成整顆頭的大弧面，陰影一大塊，不被鼻子眼窩切碎。所有角色骨架相同，頭心在離地 1.61 公尺
      f.nrmV = `{float hw=smoothstep(1.45,1.50,position.y)*smoothstep(.24,.16,abs(position.x))*${o.face ? '.92' : o.crowd ? '.7' : '.85'};objectNormal=normalize(mix(objectNormal,normalize((position-vec3(0.,1.61,-.01))*vec3(1.15,.62,1.)),hw));}`;
      if (o.face) { k.nm = '0.'; k.t2 = '.22'; k.tb = '-.66'; k.hw = '.24'; f.mapBias = -.7; if (!clean) f.albedo += 'float fe=dot(diffuseColor.rgb,vec3(.34));diffuseColor.rgb=mix(' + INK + ',diffuseColor.rgb,smoothstep(.015,.075,fe));'; }    // 眉眼嘴：深色線條壓成墨色
    }
    if (kind === 'metal') { k.pre = 'float mv=Nv.y*.8+Nv.x*.45+.1;jj=.08;'; k.spec = `float s1=st(.55,mv)*(1.-st(.74,mv)),s2=st(.82,mv)*(1.-st(.86,mv)),bk=st(.02,mv)*(1.-st(.20,mv));artOut=mix(artOut,artOut*.10+${INK},bk*${o.rim ? '.30' : '.85'});artOut=mix(artOut,mix(vec3(1.),uLit,.3)*(base*.35+.70),(s1+s2)*(.45+.55*la)*${o.pattern ? '.35*st(.5,aD.a)' : '.80'});`; if (o.rim) { k.gear = true; k.tb = '-9.'; k.tint = 't1=max(t1,tl*.40);'; } else k.tb = '-.45'; }
    if (kind === 'hair') { k.nm = '.10'; f.nrmV = '{float hw=smoothstep(1.55,1.62,position.y);objectNormal=normalize(mix(objectNormal,normalize((position-vec3(0.,1.60,-.02))*vec3(1.1,.9,1.)),hw*.8));}'; k.pre = 'vec3 vo=normalize(vON);float an=atan(vo.x,vo.z),lk=sin(an*' + (o.band ? '9.' : '5.') + '+vO.y*7.);base=mix(' + (clean ? 'base*mix(.35,1.05,smoothstep(.02,.09,dot(base,vec3(.34))))' : 'mix(base*.45,vec3(.016,.014,.024),.65)') + ',vec3(.045,.045,.085),1.-smoothstep(.10,.24,uPj*.9/length(vViewPosition)));'; k.t2 = '.30'; k.tb = '-9.';
      k.spec = 'float hb=Nw.y*.80+Nv.x*sd*.34+Nv.z*.34;float ring=st(.66+lk*.03,hb)*(1.-st(.79+lk*.05,hb)),sx=vO.x*31.+sin(vO.y*24.)*.40+.5,hq=(vO.y-1.352-(fract(floor(sx)*.618)-.5)*.085)/.090;' + (o.band ? 'ring=vO.z>.03?st(0.,HL(.020,1.405,.085,.20,.0045)):vO.z<-.03?max(st(0.,HL(-.052,1.430,.095,.30,.0065)),st(0.,HL(.046,1.405,.075,.30,.0050))):0.;' : 'ring=mix(st(.13,(1.-2.*abs(fract(sx)-.5))*.5-hq*hq*.38)*step(.0,vO.z)*lb,ring,step(1.62,vO.y));') + 'artOut=mix(artOut,vec3(.135,.165,.27)*(.6+.5*uLit),ring*.95);'; }
    // 一片一片的髮束：貼圖座標橫向是束寬、直向是髮根到髮尾（所有新頭都照這個規矩），花紋在這裡畫，貼圖不必改
    if (tuft) { f.pars += HAIR_P; k.pre = 'base=uHr[2];'; k.t2 = '.10';
      k.spec = 'vec2 hq=vec2(vMapUv.x*15.36,(vMapUv.y-.664)*2.977),hf=tuft(hq,.10*(1.-la*lb));hf.x*=smoothstep(.02,.07,hq.y);vec3 hw=mix(vec3(1.),uLit/dot(uLit,vec3(.3,.59,.11)),.18);artOut=mix(uHr[0],mix(uHr[1],mix(uHr[2],uHr[3],hf.y)*hw,la*lb),hf.x);'; }
    if (hm) { f.pars += MAP_P; k.skin = true; k.pre = 'base=unP(base);vec3 hb=base;'; k.t2 = '.10'; k.spec = 'artOut=hb*mix(vec3(1.),uLit/dot(uLit,vec3(.3,.59,.11)),.18)*mix(uHd,vec3(1.),la*lb);'; }
    if (o.rim && o.orm && !['metal', 'hair', 'skin'].includes(kind)) k.spec = `float mt=st(.5,artO.b);if(mt>.01){float mv=Nv.y*.8+Nv.x*.45*(sd>0.?1.:-1.)+.1,s1=st(.58,mv)*(1.-st(.74,mv));artOut=mix(artOut,mix(vec3(1.),uLit,.3)*(base*.5+.45),s1*mt*(.40+.45*la)*.75);}`;
    // 新角色整件衣服一張貼圖：用顏色認出金邊（黃、帶一點點藍；完全不帶藍的赭黃、正黃是布）和甲片（暗的靛色），各給一條乾淨亮帶
    if (clean && !o.crowd && kind === 'cloth') k.spec = `float gd=step(base.b,base.r*.22)*step(base.r*.036+max(.45-base.r,0.)*.075,base.b)*step(base.r*.34,base.g)*step(.30,base.r),ar=step(base.r*1.45,base.b)*step(base.g*1.3,base.b)*step(base.b,.24);if(gd+ar>.5){float mv=Nv.y*.8+Nv.x*.45*(sd>0.?1.:-1.)+.1,s1=st(.56,mv)*(1.-st(.72,mv));artOut=mix(artOut,mix(uLit,vec3(1.),.5)*(base*1.1+mix(.10,.42,gd)),s1*(.35+.5*la));}`;
    if (kind === 'wood') { k.tb = '-.46'; if (o.rim) { k.gear = true; k.tb = '-.80'; } if (!o.rim) k.tint = 't1=mix(t1,tl,.22);'; } if (kind === 'cloth' && !o.rim) k.tb = '-.60';
    if (kind === 'stone') { k.t1 = '.1'; k.tb = '-.52'; k.pre = 'jj=(texture2D(uNoise,vO.xy*.4+vO.z*.3).g-.5)*.2;'; }
    if (o.far) { k.pre = 'jj=(texture2D(uNoise,vec2(atan(vW.x,vW.z)*2.,vW.y*.01)).g-.5)*.6;'; k.t1 = '.2'; k.spec = ''; k.tb = null; k.env = false; f.albedo = 'diffuseColor.rgb=mix(dot(diffuseColor.rgb,vec3(.4))*vec3(.62,.58,1.),uFog,.42)*mix(1.,.5,uSil);'; k.tint = 't1=mix(t1,tl,.35);'; }
  }
  if (o.crowd && o.rim) { f.pars += 'vec3 gRaw=vec3(0.);'; f.albedo = `gRaw=diffuseColor.rgb;
#if defined(USE_COLOR)||defined(USE_COLOR_ALPHA)||defined(USE_INSTANCING_COLOR)||defined(USE_BATCHING_COLOR)
gRaw/=max(vColor.rgb,vec3(1e-3));
#endif
` + (f.albedo || ''); }
  f.light = LIGHT(o, k);
  if (!o.transparent) { const none = (o.hero && !o.rim) || ['ground', 'water'].includes(kind), K = { skin: .13, cloth: .37, leather: .61, metal: .83, wood: .29, stone: .52, foliage: .71, hair: .95 }[kind] || .4;
    if (o.rim && !none) { f.vary = (f.vary || '') + 'varying float vId;'; f.vert = (f.vert || '') + `
#ifdef CHAR_CROWD
vId=1.2+fract(float(gl_InstanceID)*.381966)*1.6;
#else
vId=${(1.2 + K).toFixed(2)};
#endif
vId+=.2*smoothstep(.2,.5,abs(position.x))*step(.7,position.y)+.1*clamp(position.x*8.,-1.,1.)*smoothstep(.95,.5,position.y);`; }
    f.post = o.far ? 'gl_FragColor.a=.42;' : o.blade ? 'gl_FragColor.a=-.5;' : none ? 'gl_FragColor.a=0.;' : o.rim ? (o.hero && !fold ? 'gl_FragColor.a=vId*step(uInkW,.85);' : 'gl_FragColor.a=vId;') : `float id=abs(fract(vI*3.7+${K}*.5${o.vertexColors ? '+floor(dot(vColor.rgb/(max(vColor.r,max(vColor.g,vColor.b))+.03),vec3(1.1,2.3,3.1))*1.6+.5)*.137' : ''}${o.hard ? '+floor(dot(abs(vON),vec3(1.,2.,3.))+.5)*.21' : ''})*2.-1.);gl_FragColor.a=(.15+.75*id)*exp(-max(length(vViewPosition)-5.,0.)*.075)${kind === 'foliage' ? '*(.22-.2*uSil)' : ''};`; }
  return patch(m, U, { ...o, world: kind === 'ground' || o.world }, f, 'comic' + kind + det + (o.leaf ? 'L' : '') + (o.hero ? 'H' : '') + (o.hard ? 'E' : '') + (fold ? 'F' : '') + (clean ? 'N' : '') + (o.vertexColors ? 'V' : '') + (tuft ? 'T' : hm ? 'M' : ''));
}

// 主角、武將的外框：模型背面沿平滑法線往外推。背光側和下緣粗、受光側細，像沾墨水筆畫的
const OUTL = { v: `#include <common>
#include <skinning_pars_vertex>
#include <morphtarget_pars_vertex>
attribute vec3 aSmooth;uniform vec2 uRes,uInkD;uniform float uPx;varying vec3 vW;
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
vec2 e=q.xy/max(length(q.xy),.45);float px=clamp(uPx*6./max(-mv.z,.1),1.,uPx*1.7)*uRes.y/720.*(1.05-.60*dot(e,uInkD));gl_Position.xy+=e*px*2./uRes*gl_Position.w;gl_Position.z+=.00035*gl_Position.w;
}`, f: `uniform vec3 uFog;uniform vec4 uFogP;varying vec3 vW;void main(){float k=1.-exp(-uFogP.x*length(vW-cameraPosition)*.6);gl_FragColor=vec4(mix(${INK},uFog,k*.5),0.);}` };
const RES = { value: new THREE.Vector2(1280, 720) };
function outline(mesh, A, U) {
  const g = mesh.geometry; if (!g.attributes.normal) return; smoothNormals(g);
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: OUTL.v, fragmentShader: OUTL.f, uniforms: { ...U, uRes: RES, uPx: { value: (mesh.userData.outlinePx || 1.7) * 1.9 } } });
  let o; if (mesh.isSkinnedMesh) { o = new THREE.SkinnedMesh(g, m); o.bindMode = mesh.bindMode; o.bind(mesh.skeleton, mesh.bindMatrix); } else if (mesh.isInstancedMesh) { o = new THREE.InstancedMesh(g, m, 0); o.instanceMatrix = mesh.instanceMatrix; o.count = mesh.count; o.onBeforeRender = () => { o.count = mesh.count; }; } else o = new THREE.Mesh(g, m);
  if (mesh.morphTargetInfluences) { o.morphTargetInfluences = mesh.morphTargetInfluences; o.morphTargetDictionary = mesh.morphTargetDictionary; } o.frustumCulled = mesh.frustumCulled; o.userData.artOutline = true; o.name = 'outline'; o.castShadow = false; mesh.add(o);
}

// 雲的貼圖：用很多圓堆出雲形，分亮面、中間、暗面三塊（R 是亮度階、G 是形狀）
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
// 天空：五條平塗色帶，邊緣是撕開的橫條雲絲；黃色大太陽；雲有墨線外框
const SKY = `vec3 SD=normalize(vec3(uSun.x,uSun.y*mix(.30,1.,uStar),uSun.z));float h=d.y,hh=max(h,0.),a=atan(d.z,d.x)*.15915;float g=hh+dot(texture2D(uNoise,vec2(a*2.,hh*5.)).rg-.5,vec2(.10,.035));
float gw=fwidth(g)*.9+.004;vec4 gb=clamp((g-vec4(.055,.115,.21,.34))/(gw*1.5)+.5,0.,1.);c=uHor+(uMid-uHor)*(gb.x+gb.y)*.5+(uZen-uMid)*(gb.z+gb.w)*.5;float s=dot(d,SD);
if(uStar>.01){for(int j=0;j<2;j++){vec2 p=vec2(a*(j==0?60.:34.),h*(j==0?22.:12.))+float(j)*7.;vec2 i=floor(p),f=fract(p)-.5;float r=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5);f-=vec2(r-.5,fract(r*17.)-.5)*.6;float z=(.10+.10*fract(r*71.))*(j==0?.7:1.2);float e=min(abs(f.x)*6.+abs(f.y),abs(f.y)*6.+abs(f.x));c+=step(.72,r)*(1.-smoothstep(z*.7,z,e))*vec3(1.1,1.15,1.3)*smoothstep(.04,.25,h)*uStar;}}
if(s>.69){float q=max(1.-s,0.),m=sqrt(2.*q)*(1.+q*(.08333+q*.01875));vec3 T=normalize(vec3(-SD.z,0.,SD.x));vec2 mp=vec2(dot(d,T),dot(d,cross(T,SD)));float ra=abs(fract(atan(mp.y,mp.x)*2.8648)-.5)*2.;
#define sf(t,x) smoothstep((t)-.0018,(t)+.0018,x)
if(uStar>.01){float mo=smoothstep(.5,1.,uStar);c+=mo*vec3(.10,.20,.42)*(1.-sf(.30+ra*.10,m))*.7;float cr=texture2D(uNoise,mp*2.4+.2).g;c=mix(c,mix(vec3(1.35,1.35,1.15),vec3(.85,.95,1.10),smoothstep(.55,.61,cr)),mo*(1.-sf(.100,m)));c*=1.-mo*(sf(.100,m)-sf(.108,m))*.9;}
{float su=1.-smoothstep(0.,.5,uStar);c=mix(c,c*.55+uSunC*.62,su*smoothstep(.47,.53,ra)*(1.-smoothstep(.25,.8,m))*.10);c=mix(c,c*.35+uSunC*.85,su*(1.-sf(.150,m))*.35);c=mix(c,vec3(1.35,1.05,.36),su*(1.-sf(.095,m)));}}
vec2 cu=vec2(a*2.+uTime*.0006,h/.62);if(cu.y>0.&&cu.y<1.){vec2 k=texture2D(uClouds,cu).rg;float kw=fwidth(k.g);if(k.g+kw*1.3>.40){float lt=k.r;vec3 cc=mix(uCloudS,uCloudD,smoothstep(.30,.36,lt));cc=mix(cc,uCloud,smoothstep(.72,.80,lt));float w=min(kw*1.3+.03,.3);float ln=smoothstep(.5-w,.5,k.g)*(1.-smoothstep(.5+w,.5+w*2.,k.g));c=mix(c,cc,smoothstep(.45,.55,k.g)*uCloudA);c=mix(c,c*.12,ln*.8*uCloudA*smoothstep(.02,.10,cu.y));}}
c=mix(c,uFog*1.02,exp(-hh*26.)*.55);if(h<0.)c=uFog;`;

const col = () => new THREE.Color(), vec = () => new THREE.Vector3(), _l = new THREE.Vector3(), _x = new THREE.Vector3();
const ART = makeArt({
  name: 'cel', look: 'comic', alphaId: true, nrm: .8, presets, material, outline, uniforms: { uZen: col(), uMid: col(), uHor: col(), uCloud: col(), uCloudD: col(), uCloudS: col(), uCloudA: 1, uStar: 0, uClouds: null, uLit: vec(), uSh1: vec(), uEnv: new THREE.Vector4(), uRimC: col(), uPat: 7, uPj: 2.7, uInkW: 1, uInkS: new THREE.Vector2(.52, 1), uInkD: new THREE.Vector2(.7, .7) },
  palette: { inkLine: '#07060c', inkLineHorse: '#1f5cff', inkLineNight: '#d8e6ff', inkLineHorseNight: '#6aa8ff', inkSplash: ['#07060c', '#1a1430', '#3a2c60'], ghostOk: '#0a0818', ghostBad: '#ff1f2e', danger: '#ff1f2e', dangerFill: .36, weak: '#ffe000', text: '#ffffff', textEdge: '#07060c', accent: '#ff5a14', gold: '#ffc61a', fog: '#173a86', spark: ['#ffffff', '#ffe000', '#ff5a14'], fire: ['#fff08a', '#ff7a14', '#e01a14'], dust: '#a8987c', smoke: '#2a2038', slash: '#ffffff', hit: '#ffffff', ink: '#07060c', good: '#ffd21a', bad: '#ff1f3a', ui: '#ffffff', uiBg: '#10142c', blend: 'normal',
    fx: { spark: '#fff3b0', sparkLow: '#ff9a1f', cut: '#ffffff', cutLow: '#ffb52e', slash: ['#ffffff', '#ffc23a', '#ffc23a'], slashHeavy: ['#ffffff', '#ff8a1f', '#ff8a1f'], ink: ['#000000', '#1a1418'], dust: ['#e8c8a0', '#b08560'], smoke: ['#5a4a48', '#1c1618'], fire: ['#ffc21f', '#f04a12'], line: '#000000', heal: ['#d8ffd0', '#35c060'], gold: ['#fff0a0', '#ffb01f'], wind: ['#ffffff', '#e8d8c0'], crack: '#000000', crackGlow: '#ffa01f', metal: '#b8bcc8', wood: '#8a5432', stone: '#8a7f78', cloth: '#c63528', ghost: ['#ffd23a', '#c63528'], text: ['#fff8e6', '#000000'], amb: '#7a6a68' } },
  setup(A, E, U) { U.uClouds.value = cloudTex(); },
  buildSky(A, U) {
    const g = dome(U, {}, SKY + 'c=max(c,0.);', PARS + 'uniform vec3 uZen,uMid,uHor,uCloud,uCloudD,uCloudS;uniform float uCloudA,uStar;uniform sampler2D uClouds;'); g.domeMesh.material.uniforms.uRim = { value: 0 }; g.domeMesh.material.fragmentShader = g.domeMesh.material.fragmentShader.replace('vec4(c,1.)', 'vec4(c,0.)');
    g.add(motes(U, 40, 'if(uSil>.5){float a=1.-smoothstep(.3,.5,abs(q.x)+abs(q.y));gl_FragColor=vec4(vec3(1.7,.75,.2),a*vA*step(.35,vK));return;}float an=uTime*(1.+vK*2.)+vK*30.;q=mat2(cos(an),sin(an),-sin(an),cos(an))*q;q.y*=1.2+1.3*abs(sin(an*.7));float d=length(q-vec2(.1,0.))+length(q+vec2(.1,0.));float a=1.-smoothstep(.55,.62,d);vec3 c=mix(vec3(1.05,.45,.2),vec3(1.1,.85,.3),step(.55,vK));gl_FragColor=vec4(c,a*vA);', { size: 26, add: false, rise: -.55 })); return g;
  },
  onApply(A, U, p) { for (const [k, v] of [['uZen', p.zen], ['uMid', p.mid], ['uHor', p.hor], ['uCloud', p.cloud], ['uCloudD', p.cloudD], ['uCloudS', p.cloudS], ['uRimC', p.rim]]) U[k].value.set(v); const nk = Math.max(0, Math.min(1, ((p.star || 0) - .15) / .35)), N = presets.night, mx = (a, b) => a.map((v, i) => v + (b[i] - v) * nk); if (nk > 0 && nk < 1 || (p.star || 0) < 1 && nk === 1) p = { ...p, env: mx(p.env, N.env), lit: mx(p.lit, N.lit), sh1: mx(p.sh1, N.sh1) }; const s = p.sunK ?? 1; U.uSh1.value.fromArray(p.sh1); U.uLit.value.fromArray(p.sh1).lerp(_l.fromArray(p.lit), .35 + .65 * s); U.uEnv.value.fromArray(p.env); U.uStar.value = p.star; U.uCloudA.value = p.cloudA; },
  // uPat：排線橫向的間距（畫面像素，一定是整數，垂直線的距離是它的 .7 倍）；uInkD：畫面上光從哪邊來，墨線在另一邊加粗
  onPost(P, S) { RES.value.copy(P.size); const fr = (S.uPj.value = P.camera.projectionMatrix.elements[5]) * .9 / Math.max(1, P.camera.position.distanceTo(S.uFocus.value)), fk = Math.max(0, Math.min(1, (fr - .11) / .15)); const da = 1 - S.uSil.value, fl = .32 + .40 * da; S.uInkW.value = fl + (1 - fl) * fk; S.uInkS.value.set(.52 + .40 * (1 - fk) * da, 1 - .62 * (1 - fk) * da); S.uPat.value = Math.max(7, Math.round(P.size.y / 128)); const sd = Math.max(-1, Math.min(1, _x.setFromMatrixColumn(P.camera.matrixWorld, 0).dot(S.uSun.value) * 5)); S.uInkD.value.set(sd * .8, .6); }, glow: [.32, .07], aaMin: '.08,hi*.28', postPars: SRGB + '\nuniform vec2 uInkD;uniform float uInkW;uniform vec2 uInkS;\n#define TX(X,Y) textureLod(tScene,u+vec2(X,Y)*uPx,0.)\n#define TA(V) textureLod(tScene,u+(V)*uPx,0.).a\n',
  // 一道全螢幕：墨線（人物外圈往光源方向多看 3 個像素，所以背光側粗；人物裡面和場景只看隔壁一個像素＝細線）、磨平鋸齒（墨線蓋住的不用磨）、光暈、對比、受擊時的集中線
  postFrag: `vec2 u=vUv,hc=(u-uHit.xy)*vec2(uAsp,1.);float hl=length(hc);u-=(u-uHit.xy)*uHit.z*.04*exp(-hl*4.);mediump vec4 s0=TX(0.,0.),sE=TX(1.,0.),sW=TX(-1.,0.),sN=TX(0.,1.),sS=TX(0.,-1.);vec2 P=vec2(-uInkD.y,uInkD.x)*2.2*uInkW;mediump vec4 x=vec4(sE.a,sW.a,sN.a,sS.a),y=vec4(TA(uInkD*3.7*uInkW),TA(P),TA(-P),sW.a);mediump float hi=max(s0.a,max(max(x.x,x.y),max(x.z,x.w))),lo=min(s0.a,min(min(x.x,x.y),min(x.z,x.w))),ch=step(1.1,hi);
mediump float ci=step(1.1,s0.a)*smoothstep(.98,.74,uInkW);mediump vec4 dx=max((s0.a-x)*(1.-ci*(1.-step(1.1,x))),(x-s0.a)*ch*(1.-ci))*(1.-ci*.55),oy=abs(step(1.1,y)-step(1.1,s0.a)),ny=s0.a-y;mediump float od=max(max(oy.x,oy.y),max(oy.z,oy.w))*(1.-ci),nd=smoothstep(.22*uInkS.y,.42*uInkS.y,max(max(ny.x,ny.y),max(ny.z,ny.w)))*(1.-ch);
float ed=max(max(smoothstep(.035,.12,max(max(dx.x,dx.y),max(dx.z,dx.w))),nd)*step(-.02,lo+ch),od);mediump vec3 c=ed>.4?s0.rgb:aaS(u,s0.rgb,sN.rgb,sS.rgb,sE.rgb,sW.rgb);c=mix(c,(s0.rgb+sE.rgb+sW.rgb+sN.rgb+sS.rgb)*.2,step(lo,-.9));c=mix(c,mix(c*.16,vec3(0.),max(ch,od)),ed*mix(uInkS.x,.97,max(ch,od)));
c+=texture2D(tB,u).rgb;c=toS(clamp((c-.010)*1.01,0.,1.));float l=dot(c,vec3(.3,.59,.11));c=clamp(mix(vec3(l),c,1.16),0.,1.);c=mix(c,c*c*(3.-2.*c),.30);
if(uHit.z>.03){float an=atan(hc.y,hc.x);float r=texture2D(uNoise,vec2(an*1.9,floor(uTime*20.)*.13)).b;float ln=smoothstep(.62,.7,r)*smoothstep(.28,.75,hl)*uHit.z;c=mix(c,vec3(.02),ln*.85);}
gl_FragColor=vec4(c,1.);`,
});
// 鬍髮（xx_hair）、膚色（xx_head、xx）照節點名找設定，換美術重做材質時也認得
const apply0 = ART.apply;
const toneOf = o => { const w = o.name.toLowerCase().match(/^([a-z0-9]+?)(_head|_skin)?(_\d+)?$/)?.[1]; if (!w || !Object.hasOwn(SKINS, w)) return; for (const m of [].concat(o.material)) if (/skin/i.test(m.name) || m.userData?.kind === 'skin') { o.userData.artOpts = { ...o.userData.artOpts, tone: w }; if (m.userData?.opts) m.userData.opts = { ...m.userData.opts, tone: w }; } };
ART.apply = (root, opt = {}) => { if (opt.character) root.traverse(o => { if (!o.isMesh || o.userData.artOutline) return; toneOf(o); if (!/hair/i.test(o.name)) return; const w = o.name.toLowerCase().match(/^([a-z0-9]+)_hair(_\d+)?$/)?.[1], hair = w && Object.hasOwn(HAIR, w) ? w : undefined;          /* 整個名字都要對：npc_hero_hair 不是主角 */ const on = hair && HAIR[hair].map ? { hair, band: true } : { hair }; o.userData.artOpts = { ...o.userData.artOpts, ...on }; for (const m of [].concat(o.material)) if (m.userData?.opts) m.userData.opts = { ...m.userData.opts, ...on }; }); return apply0(root, opt); };
export default ART;
