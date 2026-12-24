// 敵人路線的墨線：三個入口、步兵黑、騎兵藍。蓋好一座就當場彎過去，舊的路用紅線淡掉，讓人看得懂「我改了他們的路」。
import { InkLine } from '../core/ground.js';
import { GATES } from './data/waves.js';
export class Paths {
  constructor(g) { this.g = g; this.on = false; this.version = 0; this.old = 0; this.L = {}; this.K = []; }
  load() {
    const g = this.g, E = g.engine, o = { ground: g.physics.ground, max: 160 }; for (const k in GATES) for (const kind of ['foot', 'horse']) { const l = { k, kind, key: k + ':' + kind, line: new InkLine(E, { ...o, color: kind, width: .17, dash: 1.7, gap: .45, opacity: .9 }), on: false, pts: null, until: 0, hot: 0 }; this.L[l.key] = l; this.K.push(l); }
    this.main = this.L['n:foot']; this.red = new InkLine(E, { ...o, color: 0xc23a22, width: .16, dash: .55, gap: .4, speed: 0, opacity: 0, y: .04 }); (g._offs ||= []).push(E.on('flow', () => { if (g.paths === this) this.redraw(); }));
  }
  dispose() { for (const l of this.K) l.line.dispose(); this.red?.dispose(); this.K = []; }
  get pts() { return this.main?.pts; }
  _path(l) { const G = GATES[l.k], f = this.g.flow; return f.types?.has?.(l.kind) === false ? [] : f.path(l.kind, G.x * .97, G.z * .97); }
  // 白天只畫北邊；夜裡紅點亮了的入口才畫。sec＝只看幾秒（點地名預覽）
  gate(k, kind = 'foot', on = true, sec = 0) { const l = this.L[k + ':' + kind]; if (!l) return; if (sec) { l.until = sec; if (!l.on) { l.on = 'peek'; l.pts = null; this._draw(l); } return; } l.until = 0; if (!!on === (l.on === true)) return; l.on = !!on; if (on) { l.pts = null; this._draw(l); } else l.line.hide(); }
  off() { for (const l of this.K) { l.on = false; l.line.hide(); } this.red.hide(); this.on = false; }
  show(on) { this.on = on; this.gate('n', 'foot', on); }
  _draw(l) { const P = this._path(l); if (P.length < 2) return null; const O = l.pts; let far = 0, at = null; if (O) for (const p of P) { let d = 9; for (const q of O) d = Math.min(d, Math.hypot(p.x - q.x, p.z - q.z)); if (d > far) { far = d; at = p; } } l.pts = P; l.line.set(P); return far > .75 ? { l, O, far, at } : null; }
  redraw() {
    const g = this.g; if (!g.flow) return; let B = null; for (const l of this.K) if (l.on) { const b = this._draw(l); if (b) { l.hot = .7; l.line.color(0xd8641e); if (!B || b.far > B.far) B = b; } } if (this.K.some(l => l.on)) g.log('lineUpdate', { ms: +(g.flow.latency * 1000).toFixed(0) }); if (!B) return;
    this.version++; this.bend = { far: +B.far.toFixed(2), x: +B.at.x.toFixed(1), z: +B.at.z.toFixed(1), k: B.l.k }; this.red.set(B.O, false); this.red.mat.uniforms.p.value.w = 999; this.old = 1.3; g.sfx.play('inkRise', { vol: .7 }); g.log('repath', this.bend); g.emit('repath', this.bend);
  }
  frame(dt) {
    // 有衝撞區的時候，路線的墨線先退到後面，不跟紅線搶
    const dim = this.g.marks?.danger ? .18 : .9; if (Math.abs((this.dim ??= .9) - dim) > .01) { this.dim += (dim - this.dim) * Math.min(1, dt * 12); for (const l of this.K) l.line.mat.uniforms.p.value.z = this.dim; }
    // 正在打的時候只留有敵人（或馬上要來）的那幾條，其他先收起來；全都沒敵人時又全部看得到
    if ((this.mt = (this.mt || 0) - dt) <= 0) { this.mt = .3; const N = this.g.night, G = Object.keys(GATES), hot = N?.started && !N.won && !this.g.over ? G.filter(k => N.hot(k)) : []; for (const l of this.K) if (l.on === true && l.pts) l.line.mesh.visible = !hot.length || hot.includes(l.k); }
    if (this.old > 0) { this.old -= dt; this.red.mat.uniforms.p.value.z = Math.max(0, this.old / 1.3) * .8; if (this.old <= 0) this.red.hide(); }
    for (const l of this.K) { if (l.hot > 0 && (l.hot -= dt) <= 0) l.line.color(l.kind); if (l.until > 0 && (l.until -= dt) <= 0 && l.on === 'peek') { l.on = false; l.line.hide(); } }
  }
}
