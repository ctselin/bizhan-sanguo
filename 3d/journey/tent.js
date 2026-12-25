// 裝備間：帳篷、地毯、旗子、箱子，中間站著真的主角。可以轉，換上什麼就做什麼動作。
import { THREE, mergeStatic } from '../core/engine.js';
import { GEAR, SLOTS } from './data.js';
import { paintTent } from './paint.js';
const BIG = { main_daqin: 1.32, main_han: 1.12 };                      // 跟砍殺關一樣把劍放大一點才看得清楚（a-slash/tune.js）
const BY = Object.fromEntries(GEAR.map(g => [g.id, g]));
export class Tent {
  constructor(engine, W, hero) { this.engine = engine; this.W = W; this.c = hero; this.root = new THREE.Group(); this.root.name = 'tent'; this.root.visible = false; engine.stage.add(this.root); this.no = {}; this.worn = {}; this.extra = []; this.yaw = this.want = 0; this.spin = 0; this._room(); }
  _room() {
    const E = this.engine, P = paintTent(), tex = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }, R = this.root, wood = E.mat('wood', { color: '#8a4a22' });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(5.2, 40).rotateX(-Math.PI / 2), E.mat('cloth', { map: tex(P.floor) })); floor.receiveShadow = true; R.add(floor);
    // 帆布牆和屋頂：只做後面大半圈，前面是鏡頭
    const wt = tex(P.wall); wt.wrapS = THREE.RepeatWrapping; wt.repeat.x = 1.5; const cloth = E.mat('cloth', { map: wt, side: THREE.DoubleSide }), wall = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.9, 3, 14, 1, true, Math.PI * .42, Math.PI * 1.16).translate(0, 1.5, 0), cloth), roof = new THREE.Mesh(new THREE.CylinderGeometry(.5, 4.7, 2.5, 14, 1, true, Math.PI * .42, Math.PI * 1.16).translate(0, 4.2, 0), cloth); wall.receiveShadow = roof.receiveShadow = false; R.add(wall, roof);
    const S = new THREE.Group(), put = (id, x, z, yaw, s = 1, y = 0) => { const m = this.W.mesh(id); m.position.set(x, y, z); m.rotation.y = yaw; m.scale.setScalar(s); S.add(m); }, pole = (x, z, h, q = .07) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(q, q * 1.15, h, 7).translate(0, h / 2, 0), wood); m.position.set(x, 0, z); S.add(m); };
    for (const a of [.62, .85, 1.15, 1.38]) pole(Math.sin(a * Math.PI) * 4.4, Math.cos(a * Math.PI) * 4.4, 3.2);
    put('baoxiang', -2.5, -2.3, .5, 1.05); put('muxiang', 2.7, -2.5, -.3, 1); put('muxiang', 2.6, -2.45, .2, .7, .82); put('dun', 3.3, -1.6, -.9, 1); put('taoguan', -3.2, -1.5, 0, 1); put('taoguan', 2, -2.9, 0, 1.1); put('huopen', -3.1, -2.9, 0, 1.1); put('huopen', 3.5, -3, 0, 1.1); mergeStatic(S); R.add(S);
    this.fires = [[-3.1, -2.9], [3.5, -3]].map(([x, z]) => { const f = E.art.fire(.62); f.position.set(x, 1.12, z); R.add(f); return f; });
    const flag = this.flag = this.W.mesh('daqi'); flag.scale.setScalar(.86); flag.position.set(.55, 0, -2.6); R.add(flag);
  }
  /** 換一格。等檔案的時候又點了別件，舊的那次就不算 */
  async wear(slot, id) {
    if (slot === 'main' || slot === 'offhand') this.last = slot;
    const c = this.c, no = this.no[slot] = (this.no[slot] || 0) + 1, s = slot === 'item' ? 'hip' : slot;
    if (!id) { c.unequip(s); this.worn[slot] = null; return true; }
    const o = await c.equip(s, `gear/${id}.glb`).catch(() => null); if (no !== this.no[slot]) return false; if (!o) { this.worn[slot] = null; return false; }
    this.worn[slot] = id; const k = BIG[id]; if (k) for (const p of c.equipped.main.parts) if (!p.isSkinnedMesh) p.scale.setScalar(k); return true;
  }
  dress(E) { return Promise.all(SLOTS.map(s => { const id = BY[E[s.id]] ? E[s.id] : null; return id === (this.worn[s.id] || null) ? 0 : this.wear(s.id, id || (s.id === 'main' ? 'main_daqin' : null)); })); }
  /** 換上以後動一下，讓他看得出來拿的是什麼 */
  act(kind) {
    const c = this.c, E = this.engine, P = (n, o) => c.play(n, { fade: .1, ...o }), n = this.actNo = (this.actNo || 0) + 1, later = (t, f) => E.after(t, () => { if (n === this.actNo && this.root.visible) f(); }); this._clear(); c.aimAt(null); c.stopUpper(.1); this.want = Math.round((this.yaw - .25) / (Math.PI * 2)) * Math.PI * 2 + (({ spin: 2.7, shoot: .9, bow: .9 })[kind] ?? .25);
    const T = () => { if (!c.lib.meta.try_on) return P('cheer'); this._bare(); P('try_on'); later(1.5, () => this._clear()); }, go = () => ({      // try_on 是空手動作，拿著刀會擋到臉
      slash: () => { P('atk1'); later(.42, () => P('atk2')); later(.86, () => P('atk4')); }, twin: () => { P('atk1'); later(.3, () => P('atk2')); later(.62, () => P('atk3')); }, claw: () => { P('atk1'); later(.4, () => P('atk2')); }, ghost: () => P('laugh_big'), heavy: () => P('heavy'), shoot: () => { P('aim', { part: 'upper', loop: true }); later(.5, () => P('shoot', { part: 'upper' })); later(.85, () => P('shoot', { part: 'upper' })); later(1.7, () => c.stopUpper(.2)); },
      bow: () => { this._bare(); later(1.7, () => this._clear()); P('bowDraw', { part: 'upper' }); later(.75, () => P('bowShoot', { part: 'upper' })); later(1.5, () => c.stopUpper(.2)); }, block: () => { P('block'); later(.8, () => P('parry')); }, throw: () => this._throw(P, later), kick: () => P('atk3'), ram: () => P('parry'), guard: () => P('block'), spin: () => { this.spin = 1; later(1.4, () => { this.want = Math.round(this.yaw / (Math.PI * 2)) * Math.PI * 2 + .25; }); }, nod: T, thump: T,
    })[kind]?.(); go();
  }
  /** 黑虎全套：重重踏一步、大吼，火盆衝高、鏡頭一震，再講一句。兩個肩膀加一頂頭盔，剛好三隻老虎（《兩隻老虎》是學中文第一首會唱的歌） */
  roar({ sfx, shout, say }) {
    const c = this.c, E = this.engine, P = (n, o) => c.play(n, { fade: .1, ...o }), n = this.actNo = (this.actNo || 0) + 1, later = (t, f) => E.after(t, () => { if (n === this.actNo && this.root.visible) f(); }); this._clear(); c.aimAt(null); c.stopUpper(.1); this.want = Math.round((this.yaw - .25) / (Math.PI * 2)) * Math.PI * 2 + .1;
    this._bare(2); P('airSlam', { fade: .06 }); later(.2, () => { this.quake = .6; sfx.play('land'); }); later(.55, () => { P('cheer'); this.heat = this.quake = 1; sfx.play('shout', { pitch: .55, level: 5 }); sfx.play('gong'); E.art.pulse?.(0, .6, 5, 2, .4); shout('吼！', 'ROAR!'); });
    later(1.7, () => { P('laugh_big'); say('兩隻老虎？是三隻！', 'Two tigers? Nope. Three!'); }); later(3.7, () => this._clear());
  }
  /** 右手先空出來（拉弓、丟罐子的時候不拿刀） */
  _bare(n = 1) { this.bare = n; for (const s of n > 1 ? ['main', 'offhand'] : ['main']) for (const p of this.c.equipped[s]?.parts || []) p.visible = false; }      // 2＝左手也空出來
  _clear() { this.bare = 0; for (const p of this.c.equipped.main?.parts || []) p.visible = true; for (const o of this.extra) o.removeFromParent(); this.extra = []; }
  /** 火油罐：手上拿一個丟出去，落地燒一下 */
  async _throw(P, later) {
    const E = this.engine, c = this.c, n = this.actNo, jar = await c.lib._gear('gear/item_oiljar.glb'); if (!jar || n !== this.actNo) return; E.art.applyCharacter?.(jar); this._bare(); const hand = c.bones.weaponR, a = new THREE.Vector3(), b = new THREE.Vector3(-.95, 0, 1.15); hand.add(jar); this.extra.push(jar); P('throw', { speed: .8 });
    later(.2, () => { hand.getWorldPosition(a); this.root.add(jar); jar.position.copy(a); E.tween(.45, k => { jar.position.lerpVectors(a, b, k); jar.position.y += Math.sin(k * Math.PI) * .7; jar.rotation.x = k * 9; }); });
    later(.66, () => { jar.removeFromParent(); const f = this.boom ||= E.art.fire(.75); f.position.copy(b); this.root.add(f); this.extra.push(f); }); later(1.7, () => this._clear());
  }
  drag(dx) { this.yaw += dx * .011; this.want = this.yaw; this.v = dx * .011; }
  tick(dt) { if (!this.root.visible) return; const c = this.c; if (!this.held) { if (Math.abs(this.v || 0) > .001) { this.yaw += this.v; this.want = this.yaw; this.v *= .92; } else this.yaw += (this.want - this.yaw) * (1 - Math.exp(-7 * dt)); } c.yaw = this.yaw;
    const H = this.heat || 0; if (H) { this.heat = Math.max(0, H - dt * .55); this.fires.forEach(f => f.scale.setScalar(1 + this.heat * 1.3)); } this.quake = Math.max(0, (this.quake || 0) - dt * 2.2);
    // 雙刀兩隻手都拿滿了。左手又裝了別的：最後換的那一樣拿在手上，另一樣先收起來（存檔照記，進關照用）
    const m = c.equipped.main, o = c.equipped.offhand; if (this.bare > 1) return; if (this.worn.main === 'main_twin' && o && m && !this.bare && !c._r) { const k = this.last === 'offhand', lb = c.bones.weaponL; for (const p of m.parts) if (p.parent === lb) p.visible = !k; for (const p of o.parts) p.visible = k; } else if (o) for (const p of o.parts) p.visible = true;
  }
}
