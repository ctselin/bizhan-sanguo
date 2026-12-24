// 地上的標記，全部合成 1 個 draw call：主角的青白腳環、敵人腳前的短紅弧、衝撞區（紅實邊＋深外框＋朝前的箭齒）、樹會倒的地方（淡黃斜紋＋箭頭）。
// 顏色用 art.unlit 取，白天晚上一樣清楚；高低照 world.js 的 height()，斜坡上也貼著地。
import { THREE } from '../core/engine.js';
import { HILL, RIVER } from './data/level1.js';
const KIND = { hero: 0, foe: 1, lane: 2, fell: 3 }, f = v => (+v).toFixed(3), MAX = 48;
const VS = `attribute vec4 iA; attribute vec4 iB; attribute vec2 iC; varying vec2 q; varying vec4 vB; varying vec2 vC; varying float vK;
float ss(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.,1.); return t*t*(3.-2.*t); }
float H(vec2 p){ float d=length((p-vec2(${f(HILL[0])},${f(HILL[1])}))/vec2(${f(HILL[2])},${f(HILL[3])})); return mix(${f(HILL[4])}*ss(1.,.25,d), -1.15, ss(${f(RIVER.half + .75)},${f(RIVER.half - .55)},abs(p.y-${f(RIVER.z)}))); }
void main(){ vK=iA.w; vB=iB; vC=iC; float m=.3; float u=position.x*2.*(iB.x+m), v=iA.w<1.5 ? position.z*2.*(iB.x+m)-iB.x-m : position.z*(iB.y+m*2.)-m; q=vec2(u,v); vec2 d=vec2(sin(iA.z),cos(iA.z)), r=vec2(d.y,-d.x), w=iA.xy+r*u+d*v; gl_Position=projectionMatrix*viewMatrix*vec4(w.x,H(w)+.06,w.y,1.); }`;
const FS = `uniform float t; uniform vec3 cA,cB,cR,cD,cY,cG; varying vec2 q; varying vec4 vB; varying vec2 vC; varying float vK;
float bx(float d,float w){ return 1.-smoothstep(w,w+.035,d); }
void main(){ float R=vB.x, L=vB.y, k=vB.z, hot=vB.w; vec4 c=vec4(0.); float u=q.x, v=q.y;
 if(vK<.5){ float r=length(q); float ring=bx(abs(r-R*.9),.055); c=vec4(cA,.62*bx(r,R)); c=mix(c,vec4(cB,1.),ring); c.a=max(c.a,.75*bx(abs(r-R-.02),.05)); }
 else if(vK<1.5){ float r=length(q), a=abs(atan(u,v)), n=k; float e=bx(abs(r-R),.05+R*.03)*(1.-smoothstep(n-.08,n,a)); float o=bx(abs(r-R),.1+R*.04)*(1.-smoothstep(n,n+.12,a)); c=vec4(cD,.7*o); c=mix(c,vec4(cR,1.),e); }
 else if(vK<2.5){ float au=abs(u), d=min(R-au,min(v,L-v)); if(d<-.2) discard; float ed=smoothstep(0.,.03,d)*(1.-smoothstep(.13,.17,d)), out_=1.-smoothstep(-.02,.02,d), s=v+au*.75-t*3.2, ch=smoothstep(.0,.05,mod(s,1.9))*(1.-smoothstep(.42,.47,mod(s,1.9)))*step(.24,d); float go=step(v,k*L); c=vec4(mix(cD,cR,.3+.25*go),step(0.,d)*(.34+.24*go)); c=mix(c,vec4(cR,1.),ch*(.6+.4*go)); c=mix(c,vec4(cR,1.),ed); c=mix(c,vec4(cD,.85),out_*step(-.16,d)); }
 else { float au=abs(u), h=1.9, tip=(L-v)/h*(R+.35), body=step(v,L-h); float d=mix(tip-au, R*.82-au, body); d=min(d,v); if(d<-.12) discard; float st=smoothstep(.0,.05,mod(u+v-t*.9,.8))*(1.-smoothstep(.4,.45,mod(u+v-t*.9,.8))); vec3 y=mix(cY,cG,hot); float in_=smoothstep(-.02,.02,d); c=vec4(y,in_*mix(.16+.36*st,.62+.2*sin(t*9.),max(hot*.8,1.-body))); c=mix(c,vec4(y,1.),(1.-smoothstep(.07,.1,d))*in_); c=mix(c,vec4(cD,.55),1.-in_); }
 c.a*=vC.x; if(c.a<.01) discard; gl_FragColor=c;
#include <colorspace_fragment>
}`;
export class Marks {
  constructor(g) {
    this.g = g; this.list = []; const E = g.engine, P = new THREE.PlaneGeometry(1, 1, 1, 18).rotateX(-Math.PI / 2).translate(0, 0, .5), G = this.geo = new THREE.InstancedBufferGeometry(); G.index = P.index; G.setAttribute('position', P.attributes.position); for (const [n, s] of [['iA', 4], ['iB', 4], ['iC', 2]]) { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * s), s); a.setUsage(THREE.DynamicDrawUsage); G.setAttribute(n, a); } G.instanceCount = 0;
    this.u = { t: { value: 0 } }; for (const k of ['cA', 'cB', 'cR', 'cD', 'cY', 'cG']) this.u[k] = { value: new THREE.Color() }; const M = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); g.own(M);
    const m = this.mesh = new THREE.Mesh(G, M); m.name = 'marks'; m.frustumCulled = false; m.userData.artSkip = true; m.renderOrder = 2; m.onBeforeShadow = () => {}; E.stage.add(m); this.n = 0;
  }
  // follow：跟著這個人的腳；time：幾秒走滿（世界時間），滿了再留 keep 秒
  add(o) { const m = { x: 0, z: 0, yaw: 0, r: .6, len: 0, k: 0, hot: 0, on: true, a: 0, t: 0, keep: 0, ...o, id: KIND[o.kind], remove: () => { const i = this.list.indexOf(m); if (i >= 0) this.list.splice(i, 1); }, end: () => { m.out = true; } }; this.list.push(m); return m; }
  // 衝撞區。跟 fx.warn 一樣回傳 end()
  lane({ pos, dir, len, w, time, keep = 0 }) { return this.add({ kind: 'lane', x: pos.x, z: pos.z, yaw: Math.atan2(dir.x, dir.z), r: w / 2, len, time, keep }); }
  get danger() { return this.list.some(m => m.id === 2 && !m.out); }
  tick(dt) { for (let i = this.list.length; i--;) { const m = this.list[i]; if (m.time) { m.t += dt; m.k = Math.min(1, m.t / m.time); if (m.t > m.time + m.keep) m.out = true; } if (m.out && m.a <= .02) this.list.splice(i, 1); } }
  frame(dt) {
    this.u.t.value += dt; const A = this.g.engine.art; if (--this.n < 0) { this.n = 20; for (const [k, c] of [['cA', '#163047'], ['cB', '#93fff1'], ['cR', '#ff493d'], ['cD', '#2a0b08'], ['cY', '#ffefa8'], ['cG', '#ffb52e']]) this.u[k].value.copy(A.unlit ? A.unlit(c) : new THREE.Color(c)); }
    const { iA, iB, iC } = this.geo.attributes; let n = 0; for (const m of this.list) { m.a += ((m.on && !m.out ? 1 : 0) - m.a) * (1 - Math.exp(-(m.out ? 11 : 18) * dt)); if (m.a < .02 || n >= MAX) continue; const c = m.follow, p = c ? c.root.position : m; iA.setXYZW(n, p.x, p.z, c ? c.yaw : m.yaw, m.id); iB.setXYZW(n, m.r, m.len, m.k, m.hot); iC.setXY(n++, m.a, 0); }
    this.geo.instanceCount = n; this.mesh.visible = n > 0; iA.needsUpdate = iB.needsUpdate = iC.needsUpdate = true;
  }
}
// 最近的缺口：虛線畫出柵欄會長什麼樣子，旁邊寫要多少木頭
export class Gap {
  constructor(g) {
    this.g = g; const P = [], N = [], S = (x0, y0, x1, y1) => { const l = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(l / .3)), dx = (x1 - x0) / l, dy = (y1 - y0) / l; for (let i = 0; i < n; i++) { const a = (i + .16) / n * l, b = (i + .78) / n * l, w = .035, X = -dy * w, Y = dx * w, q = [[x0 + dx * a + X, y0 + dy * a + Y], [x0 + dx * a - X, y0 + dy * a - Y], [x0 + dx * b - X, y0 + dy * b - Y], [x0 + dx * b + X, y0 + dy * b + Y]]; for (const j of [0, 1, 2, 0, 2, 3]) P.push(q[j][0], q[j][1], 0); } };
    for (const [x, h] of [[-.75, 1.75], [-.25, 1.95], [.25, 1.8], [.75, 1.95]]) { S(x - .17, .05, x - .17, h - .3); S(x + .17, .05, x + .17, h - .3); S(x - .17, h - .3, x, h); S(x + .17, h - .3, x, h); } S(-1, .7, 1, .7); S(-1, 1.2, 1, 1.2); S(-1, .04, 1, .04);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); this.mat = g.own(new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })); const m = this.m = new THREE.Mesh(geo, this.mat); m.name = 'gap'; m.userData.artSkip = true; m.visible = false; m.renderOrder = 4; g.engine.stage.add(m); this.at = null; this.t = 0; this.w = 0;
  }
  tick(dt) {
    if ((this.w -= dt) > 0) return; this.w = .12; const g = this.g, h = g.hero, p = h.h.pos, N = g.night; let b = null; if ((g.step === 'free' || N.on && !N.won) && g.ui.made.柵 && h.mode === 'act' && h.down <= 0 && !g.ui.open && !g.tearing) { let d = N.started ? 7 : 15; for (const s of g.SLOTS) { const l = Math.hypot(s[0] - p.x, s[1] - p.z); if (l < d && g.build.grid.can('柵', s[0], s[1], s[2]).ok) { d = l; b = s; } } }
    if (b && this.at && b !== this.at && g.build.grid.can('柵', this.at[0], this.at[1], this.at[2]).ok && Math.hypot(this.at[0] - p.x, this.at[1] - p.z) < Math.hypot(b[0] - p.x, b[1] - p.z) + .5) b = this.at; this.at = b;
  }
  frame(dt) { const g = this.g, s = this.at && !g.over ? this.at : null, m = this.m; m.visible = !!s; g.ui.need(s, s && g.build.woodFor('柵')); if (!s) return; this.t += dt; m.position.set(s[0], .04, s[1]); m.rotation.y = -s[2] * Math.PI / 2; const c = g.engine.art.unlit?.(g.res.木 >= 2 ? '#fff3b0' : '#ff9a80'); if (c) this.mat.color.copy(c); this.mat.opacity = .72 + .24 * Math.sin(this.t * 4); }
}
