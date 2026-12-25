// 旅程地圖：一張畫好的地面＋一章一組小模型。走到的有顏色，還沒走到的是沒上色的線稿；過關以後下一章會當場塗上顏色。
import { THREE, mergeStatic } from '../core/engine.js';
import * as zh from '../core/zh.js';
import { CHAPTERS, MAP } from './data.js';
import { AREA, PX, paintMap, paintStub, road, strip } from './paint.js';
export const PIECES = ['cun', 'mai', 'liangcang', 'muqiang', 'men', 'huopen', 'zhangpeng', 'zha', 'liangche', 'caodui', 'wanglou', 'jing', 'si', 'gaoshi', 'shibei', 'daqi', 'duanqiao', 'yuanshu', 'yuanshu2', 'lv', 'denglong'];
const H = Math.PI / 2;
// [零件, 往右, 往前, 轉向, 大小]。路在每章前面 1.5 公尺，中間那塊留給主角站
const SET = {
  1: [['cun', -1.5, -1.5, .35, .95], ['cun', .9, -2.1, -.3, .8], ['jing', 2.4, -.9, 0, .5], ['caodui', -3, -.8, .4, .5], ...[...Array(20)].map((_, i) => ['mai', -3.1 + (i % 10) * .62, i < 10 ? 3.1 : 3.8, i * 1.7, .5 + (i * 7 % 5) * .03])],
  2: [['liangcang', 0, -2, 0, .5], ['men', 0, .1, 0, .42], ['muqiang', -2, .1, 0, .46], ['muqiang', 2, .1, 0, .46], ['wanglou', -2.7, -2, .4, .42], ['huopen', -1.6, .75, 0, .75], ['huopen', 1.6, .75, 0, .75], ['caodui', 2.6, -1.6, 1, .42]],
  3: [['zhangpeng', -1.5, -1.7, .2, .46], ['zhangpeng', 1.3, -2, -.25, .42], ['zha', -2.3, .35, .05, .62], ['zha', -.95, .35, -.06, .62], ['zha', 1.6, .3, .5, .62], ['liangche', 2.9, -.9, .9, .4], ['huopen', .3, -.3, 0, .8]],
  4: [['muqiang', -2.1, -.2, 0, .62], ['muqiang', 2.1, -.2, 0, .62], ['men', 0, -.2, 0, .56], ['wanglou', -3, -1.6, .3, .52], ['wanglou', 3, -1.6, -.3, .52], ['cun', 0, -2.3, 0, .9], ['caodui', 2.3, .9, .4, .5]],
  5: [['si', 0, -1.5, 0, 1.15], ['cun', -2.1, -1.3, .5, .85], ['cun', 2.1, -1.4, -.5, .85], ['jing', -1.2, .3, 0, .6]],
  6: [['cun', -1.9, -1.4, .3, .95], ['cun', 0, -2.2, 0, .9], ['cun', 2.1, -1.5, -.4, .95], ['gaoshi', 1.2, .3, -.2, .95], ['shibei', -1.1, .3, .15, .9]],
  7: [['men', 0, -.7, 0, .8], ['muqiang', -3, -.7, 0, .78], ['muqiang', 3, -.7, 0, .78], ['wanglou', -2.7, -2.2, .3, .6], ['wanglou', 2.7, -2.2, -.3, .6], ['lv', 1.55, .75, 0, .62]],
  8: [['men', 0, .1, 0, .6], ['muqiang', -2.4, .1, 0, .62], ['muqiang', 2.4, .1, 0, .62], ['cun', -1.7, -1.8, .3, 1.05], ['si', .2, -2, 0, 1.15], ['cun', 2.1, -1.7, -.3, 1.05]],
};
const clamp = (x, a, b) => a > b ? (a + b) / 2 : Math.max(a, Math.min(b, x)), D = Math.PI / 180;
/** 場景零件載不下來的時候用的替身：只有一面簡單的旗子，其他都是空的 */
export const bareWorld = engine => ({ bare: true, setText(root, map) { root.traverse(m => { if (m.isMesh && m.userData.text) m.material = engine.mat('cloth', { map, side: THREE.DoubleSide }); }); return root; }, mesh(id) { const g = new THREE.Group(); if (id !== 'daqi') return g; const p = new THREE.Mesh(new THREE.CylinderGeometry(.05, .06, 5, 7).translate(-.9, 2.5, 0), engine.mat('wood', {})), f = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.5).translate(.05, 4.1, 0), engine.mat('cloth', {})); f.userData.text = 1; g.add(p, f); return g; } });
/** 兩種地圖共用：插旗、位置。pos(n)＝第幾章在哪、road(t)＝路、pin(n)＝牌子放哪、view(寬高比)＝鏡頭 */
class Base {
  constructor(engine, W) { this.engine = engine; this.W = W; this.root = new THREE.Group(); this.root.name = 'map'; engine.stage.add(this.root); this.flags = []; this.flagOf = {}; this.lit = new Set([1]); }
  /** 哪幾章已經走到（有顏色）；readyColor／color(n, k)＝第 n 章塗到幾成 */
  light(set) { this.lit = new Set(set); }
  readyColor() {}
  color(n, k) { if (k >= 1) this.lit.add(n); }
  /** 插旗：list＝過關的章；fresh＝剛過的那一章，旗子會長出來 */
  setFlags(list, char, fresh) {
    for (const f of this.flags) f.m.removeFromParent(); this.flags = []; const S = this.flagSize, key = zh.nozh() ? '★' : zh.show(char); if (key !== this.flagKey) { this.flagKey = key; this._flagArt(); }
    for (const n of list) { const m = this.flagOf[n] ||= this.dress(this.W.mesh('daqi')); m.visible = true; m.scale.setScalar(S); this.root.add(m); const f = { n, m }; this._flagAt(f); this.flags.push(f); if (fresh === n) { m.visible = false; this.fresh = m; } }
  }
  // 旗面：地圖上每一面、裝備間那一面都用同一張圖、同一份材質；旗字沒換就一直用，回來幾次都不會越積越多。換了字才整份丟掉重做
  _flagArt() {
    for (const m of this.flagMats || []) { m.map?.dispose(); m.dispose(); } this.flagMats = null; this.flagOf = {}; this.flagTex?.dispose(); const t = this.flagTex = new THREE.CanvasTexture(zh.drawText(this.flagKey, { w: 256, h: 224, size: 190, bg: '#c8321f', color: '#ffe9b8', border: '#ffd23c', raw: zh.nozh() })); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  }
  /** 把現在的旗面換到一支旗子上 */
  dress(root) { const T = []; root.traverse(o => { if (o.isMesh && o.userData.text) T.push(o); }); if (this.flagMats) T.forEach((o, i) => { o.material = this.flagMats[i]; }); else { this.W.setText(root, this.flagTex, { transparent: true }); this.flagMats = T.map(o => o.material); } return root; }
  /** 剛插的旗從地上彈出來。k：0～1 */
  raise(k) { const m = this.fresh, S = this.flagSize; if (!m) return; m.visible = k > 0; m.scale.set(S * (1.25 - .25 * Math.min(1, k * 1.4)), S * Math.max(.02, Math.min(1, k * 1.5) * (1 + Math.sin(Math.min(1, k) * Math.PI) * .3)), S); if (k >= 1) { m.scale.setScalar(S); this.fresh = null; } }
}
/** 圖片地圖：阿鐵畫的底圖鋪在地上，主角和旗子是立體的 */
export class PictureMap extends Base {
  constructor(engine, W, stub) {
    super(engine, W); this.stub = stub; this.tex = {}; this.flagSize = .5; const mat = this.mat = engine.mat('cloth', { map: this._tex('land') }); this.mats = { land: mat }; this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-H), mat); this.ground.receiveShadow = true; this.root.add(this.ground);
    const desk = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-H).translate(0, -.05, 0), engine.mat('cloth', { color: '#7a2a1e' })); this.root.add(desk); this.turn(engine.size.portrait);
  }
  _tex(k) { if (this.tex[k]) return this.tex[k]; const M = MAP[k], ok = t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }; return this.tex[k] = ok(M.file && !this.stub ? new THREE.TextureLoader().load(new URL('img/' + M.file, import.meta.url).href, undefined, undefined, () => { const m = this.mats[k]; if (m) { m.map = ok(new THREE.CanvasTexture(paintStub(M))); m.needsUpdate = true; } }) : new THREE.CanvasTexture(paintStub(M))); }      // 圖壞了也有佔位圖可以玩
  turn(tall) { if (this.tall === tall) return; this.tall = tall; const k = tall ? 'tall' : 'land', M = this.M = MAP[k]; this.w = tall ? 19 : 36; this.h = this.w * M.h / M.w; this.ground.material = this.mats[k] ||= this.engine.mat('cloth', { map: this._tex(k), unique: true }); this.ground.scale.set(this.w, 1, this.h); this.flags.forEach(f => this._flagAt(f)); }
  at(x, y) { return { x: (x / this.M.w - .5) * this.w, z: (y / this.M.h - .5) * this.h }; }
  pos(n) { return this.at(...this.M.at[n - 1]); }
  stand(n) { const [x, y] = this.M.at[n - 1]; return this.at(x + this.M.foot[0], y + this.M.foot[1]); }
  road(t) { const i = Math.max(1, Math.min(7, Math.floor(t))), k = Math.min(1, t - i), a = this.stand(i), b = this.stand(i + 1); return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }; }
  pin(n, v) { const [x, y] = this.M.at[n - 1], p = this.at(x, y + this.M.pin); return v.set(p.x, 0, p.z); }
  _flagAt({ n, m }) { const [x, y] = this.M.at[n - 1], p = this.at(x + this.M.flag[0], y + this.M.flag[1]); m.position.set(p.x, 0, p.z); }
  get yaw() { return 0; }
  view(asp) { const wide = this.tall ? 13.2 : 25, v = (this.tall ? 17 : 15) * D, pitch = 64 * D, d = Math.min(wide / 2 / Math.tan(v) / asp, (this.h * .9) / 2 / Math.tan(v)), y = Math.sin(pitch) * d, far = y / Math.sin(pitch - v) * Math.cos(v) * Math.tan(v) * asp; return { pitch, d, fov: v * 2 / D, wide: d * 2 * Math.tan(v) * asp, x0: -this.w / 2 + far, x1: this.w / 2 - far, z0: -this.h / 2 + y / Math.tan(pitch - v) - y / Math.tan(pitch), z1: this.h / 2 - y / Math.tan(pitch) + y / Math.tan(pitch + v) }; }
  keep(p, V) { p.x = clamp(p.x, V.x0, V.x1); p.z = clamp(p.z, V.z0, V.z1); return p; }
}
/** 小模型地圖：程式畫的地面＋場景零件 */
export class JourneyMap extends Base {
  constructor(engine, W) { super(engine, W); this.ch = []; this.pale = []; this.flagSize = .62; this._ground(); this._places(); this._show(); this._trees(); this.turn(engine.size.portrait); }
  _ground() {
    const E = this.engine, w = AREA.x1 - AREA.x0, d = AREA.z1 - AREA.z0; this.cv = document.createElement('canvas'); const t = this.tex = new THREE.CanvasTexture(this.cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = this.ground = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-H).translate(AREA.x0 + w / 2, 0, AREA.z0 + d / 2), E.mat('cloth', { map: t })); m.receiveShadow = true; m.name = 'ground'; this.root.add(m);
    const desk = new THREE.Mesh(new THREE.PlaneGeometry(300, 300).rotateX(-H).translate(32, -.05, 0), E.mat('cloth', { color: '#7a2a1e' })); desk.receiveShadow = false; this.root.add(desk);      // 地圖外面是桌布
  }
  _places() {
    const E = this.engine, W = this.W, ink = kind => E.mat(kind === 'foliage' ? 'cloth' : kind, { color: '#fff6e2', vertexColors: false, hard: true });
    // 每章兩份：上色的和線稿的，看走到哪裡決定顯示哪一份（第 4 章以後還沒有關卡，只做線稿）
    const build = (c, pale) => { const g = new THREE.Group(); g.position.set(c.x, 0, c.z); g.name = (pale ? 'line' : 'ch') + c.n; for (const [id, x, z, yaw, s] of SET[c.n]) { const m = W.mesh(id); m.position.set(x, 0, z); m.rotation.y = yaw; m.scale.setScalar(s); if (pale) m.traverse(o => { if (o.isMesh) o.material = ink(o.material.userData.kind || 'wood'); }); g.add(m); } mergeStatic(g); if (pale) this._ink(g); this.root.add(g); return g; };
    for (const c of CHAPTERS) { this.ch.push(c.go ? build(c) : null); this.pale.push(c.n > 1 ? build(c, true) : null); }
    { const g = this.bridge = new THREE.Group(), b = W.mesh('duanqiao'); b.scale.set(.62, .5, .5); b.rotation.y = H; g.add(b); mergeStatic(g); this.root.add(g); const p = road(2.72); g.position.set(p.x, .02, p.z); g.rotation.y = -.12; }
  }
  // 線稿：轉角的地方補一條黑線（一章一次畫完），不然整塊都是米白色，看不出形狀
  _ink(g) {
    const L = []; for (const m of g.children) if (m.isMesh) { const e = new THREE.EdgesGeometry(m.geometry, 38); L.push(e.attributes.position.array); e.dispose(); } const n = L.reduce((a, b) => a + b.length, 0), P = new Float32Array(n); let o = 0; for (const a of L) { P.set(a, o); o += a.length; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); const l = new THREE.LineSegments(geo, this.inkMat ||= new THREE.LineBasicMaterial({ color: 0x120e0b })); l.userData.artSkip = true; l.name = 'ink'; g.add(l);
  }
  _trees() {
    this.trees?.forEach(t => { t.traverse(o => o.isInstancedMesh && o.dispose()); t.removeFromParent(); }); const L = [], K = []; for (const c of CHAPTERS) for (let i = 0; i < 7; i++) { const h = q => Math.abs(Math.sin(c.n * 31.7 + i * 12.9 + q) * 9631.3) % 1, x = c.x + (i < 5 ? -3.6 + h(1) * 7.2 : (i < 6 ? -1 : 1) * (2.7 + h(1))), z = i < 5 ? -4.3 + h(2) * 1.2 : 6.1 + h(2) * 1.5; (this.lit.has(c.n) ? L : K).push([x, z, (i < 5 ? .42 : .34) + h(3) * .18]); }
    const a = this.W.treeline(L, { shadow: true }), b = this.W.treeline(K, { shadow: true, kinds: ['yuanshu'] }); b.traverse(o => { if (o.isMesh) o.material = this.engine.mat('cloth', { color: '#fff6e2', vertexColors: false, hard: true }); }); this.root.add(a, b); this.trees = [a, b];
  }
  light(set) { this.lit = new Set(set); this._drop(); this._show(); this._trees(); this._paint(); }
  _show() { this.ch.forEach((g, i) => { const on = this.lit.has(i + 1) && !!g; if (g) g.visible = on; if (this.pale[i]) this.pale[i].visible = !on; }); }
  _paint() { paintMap({ tall: this.tall, canvas: this.cv, lit: n => this.lit.has(n) }); this.tex.dispose(); this.tex.needsUpdate = true; }
  _drop() { if (!this.wash) return; this.wash.m.removeFromParent(); this.wash.m.geometry.dispose(); this.wash.m.material.dispose(); this.wash.t.dispose(); this.wash = null; }
  /** 塗色：先準備（會畫一次，開演前做），再每格呼叫 color(n, k)。顏色從左邊（直拿：下面）像刷子一樣推過去 */
  readyColor(n) {
    this._drop(); const [x0, x1] = strip(n), lit = q => q === n || this.lit.has(q), to = paintMap({ tall: this.tall, lit, x0, x1 }), cv = document.createElement('canvas'); cv.width = to.width; cv.height = to.height; const g = cv.getContext('2d'); g.drawImage(this.cv, -Math.round((x0 - AREA.x0) * PX), 0);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, AREA.z1 - AREA.z0).rotateX(-H).translate((x0 + x1) / 2, .012, (AREA.z0 + AREA.z1) / 2), this.engine.mat('cloth', { map: t })); m.receiveShadow = true; this.root.add(m); this.wash = { n, to, cv, g, t, m, k: 0, f: 0, swap: false };
  }
  color(n, k) {
    const w = this.wash; if (!w || w.n !== n || k <= w.k) return; const { g, cv, to } = w, W = cv.width, H2 = cv.height, edge = q => { const x = q * (W + 160) - 80, P = []; for (let y = 0; y <= H2 + 20; y += 22) P.push([x + Math.sin(y * .021) * 34 + Math.sin(y * .083) * 15 + (y / 22 % 2) * 16, y]); return P; };
    if (k < 1 && ++w.f % 2) return; const A = edge(w.k - .04), B = edge(k); g.save(); g.beginPath(); [...A, ...B.reverse()].forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.clip(); g.drawImage(to, 0, 0); g.restore(); if (k >= 1) g.drawImage(to, 0, 0); w.k = k; w.t.needsUpdate = true;
    if (!w.swap && k > .42) { w.swap = true; this.lit.add(n); this._show(); this._trees(); } const q = Math.max(0, Math.min(1, (k - .42) / .4)), s = this.tall ? .84 : 1; this.ch[n - 1]?.scale.set(s, s * (q < 1 ? .75 + .25 * q + Math.sin(q * Math.PI) * .16 : 1), s);
  }
  /** 直拿：每章的小模型和地面上站著的東西都轉過來面對鏡頭 */
  turn(tall) { if (this.tall === tall) return; this.tall = tall; this._drop(); this._paint(); for (const L of [this.ch, this.pale]) L.forEach((g, i) => { if (!g) return; const c = CHAPTERS[i]; g.rotation.y = tall ? -H : 0; g.position.z = c.z - (tall ? 1.75 : 0); g.scale.setScalar(tall ? .84 : 1); }); this.flags.forEach(f => this._flagAt(f)); }
  pos(n) { const c = CHAPTERS[n - 1]; return { x: c.x, z: c.z }; }
  stand(n) { return road(n); }
  road(t) { return road(t); }
  pin(n, v) { const c = CHAPTERS[n - 1], T = this.tall; return v.set(c.x - (T ? 1.5 : 0), 0, c.z + (T ? -1.5 : 2.35)); }
  _flagAt({ n, m }) { const c = CHAPTERS[n - 1]; m.position.set(c.x + (this.tall ? -1 : 2.5), 0, c.z + (this.tall ? .5 : .75)); m.rotation.y = this.yaw; }
  get yaw() { return this.tall ? -H : 0; }
  view(asp) { const P = this.tall, v = (P ? 20 : 16.5) * D, d = P ? clamp(9.2 / (2 * Math.tan(v) * asp), 18, 34) : clamp(20 / (2 * Math.tan(v) * asp), 14, 22); return { pitch: (P ? 50 : 47) * D, d, fov: v * 2 / D, wide: P ? 16 * asp : 20, side: P }; }
  keep(p) { p.x = clamp(p.x, this.tall ? -1 : 0, this.tall ? 54 : 55); p.z = this.tall ? .9 : clamp(p.z, .3, 2); return p; }
}
