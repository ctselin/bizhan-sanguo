// 取名開場：關羽站在帥旗旁邊問名字，誰說話就拍誰。人在畫面左邊、右邊留給大字（直式：人在中間、字在上面），台詞在最下面，都不蓋到臉。
// 拍法和尺寸比照砍殺關（a-slash/open.js）。鏡頭一律直接切，像漫畫一格一格換。遊戲的規則先停住（g.opening），世界照常會動。
import { named } from '../core/name.js';
import * as zh from '../core/zh.js';
import * as SAVE from '../core/save.js';
const Q = new URLSearchParams(location.search), force = Q.has('open');
// 帥旗上寫哪個字：取過名（或跳過取名）的人用存檔裡的旗字，還沒取過名的寫「帥」。開局和取完名都問這裡，重整前後才會一樣
export const flagOf = () => { const s = SAVE.load(), f = s.player.flag; return s.story.seen.includes('naming') && typeof f === 'string' && f ? [...f][0] : '帥'; };
export const wantsOpen = () => !zh.nozh() && Q.get('name') !== '0' && (force || !named());
export async function loadOpen(g) { await Promise.all([g.chars.define('guan', { url: 'guanyu.glb', dummy: { gear: 'soldier', detail: 2, color: 0x2f6b45 } }), g.chars.define('zhang', { url: 'zhangfei.glb', dummy: { gear: 'soldier', detail: 2, color: 0x3a3a44 } })]); }
// 關羽面向北（鏡頭從北往南拍，後面是營地、河和山）；r＝畫面右邊幾公尺，f＝往鏡頭幾公尺
const GX = -.55, GZ = -1.1, YAW = 0, at = (r, f) => ({ pos: { x: GX - r, y: 0, z: GZ - f } });
export async function playOpen(g) {
  const { engine: E, rig, chars, sfx } = g, real = E.time.real, tall = () => E.size.portrait, h = g.hero.h, act = [], live = () => window.camp === g; let zOn = false, cur = null, done = false;
  const guan = chars.spawn('guan', { x: GX, z: GZ, yaw: Math.PI, scale: 1.1 }), zhang = chars.spawn('zhang', { x: GX + 2.35, z: GZ + .1, yaw: Math.PI + .12, scale: 1.06 }); for (const c of [guan, zhang]) { c.autoMove = false; c.data ||= {}; } guan.equip('main', 'gear/gd_dao.glb'); guan.play('poleIdle', { fade: 0 }); zhang.root.visible = zhang.visible = false; const hy = h.yaw, far = zhang.pos.x + 2.6, home = zhang.pos.x;
  const off = E.onTick(() => { for (const f of act) f(1 / 60); }, 5), foot = g.hero.foot; if (foot) foot.on = false; g.hero.detail(true); h.yaw = 0; h.play('idle', { fade: 0 });
  // 每一格：{ r, f 看哪裡, dist, pitch, yaw, look, fov, orbit }；直式拉遠、往左、看低一點
  const shot = o => { const p = tall(), k = p && !o.p ? { dist: o.dist * 1.55, r: o.r - .75, look: o.look - .35 } : p ? o.p : {}, s = { ...o, ...k }; cur = o; guan.visible = guan.root.visible = o !== S.zhang; zhang.visible = zhang.root.visible = zOn && o !== S.guan && o !== S.think; const T = o.hero ? { pos: { x: h.pos.x + s.r, y: 0, z: h.pos.z } } : at(s.r, s.f || 0); rig.shot({ dur: 99, in: .001, out: .001, orbit: 0, ...s, p: undefined, target: T, yaw: (o.hero ? 180 : YAW) + (o.yaw || 0) }); };
  const S = {
    wide: { r: 1.25, f: .7, dist: 5, pitch: 7, yaw: 7, look: 1.25, fov: 44 }, guan: { r: 1.12, dist: 3.1, pitch: 4, yaw: 4, look: 1.42, fov: 40, orbit: 5, p: { r: .25, dist: 4.8, look: 1.42 } }, think: { r: 1.12, dist: 2.8, pitch: 3, yaw: 4, look: 1.5, fov: 38, orbit: 3, p: { r: .25, dist: 4.4, look: 1.4 } },
    zhang: { r: -1.2, dist: 3.1, pitch: 3, yaw: 5, look: 1.42, fov: 42, orbit: -4, p: { r: -2.4, dist: 4.5, look: 1.25 } }, pick: { r: -1.1, dist: 3.4, pitch: 3, yaw: 2, look: 1.45, fov: 50, p: { r: .3, dist: 4.9, look: 1.05, fov: 40 } },
    hero: { hero: 1, r: .5, dist: 2.7, pitch: 5, yaw: -8, look: 1.32, fov: 38, p: { r: 0, dist: 4, look: 1 } }, name: { r: .6, dist: 6.2, pitch: 1, yaw: 3, look: 2.35, fov: 50, p: { r: -1.2, dist: 10, look: 2.95 } },
  };
  const pop = () => { if (zOn) return; zOn = true; zhang.visible = zhang.root.visible = true; zhang.play('run', { fade: 0 }); sfx.play('swingMid', { pos: zhang.pos }); let q = 0; act.push(dt => { if (q >= 1) return; q = Math.min(1, q + dt / .3); zhang.pos.x = far + (home - far) * (1 - (1 - q) ** 2); if (q >= 1) { zhang.play('laugh', { fade: .15 }); g.fx.dust({ x: home + .3, y: .1, z: GZ }, { r: .8, n: 6 }); } }); };
  let naming = false; const say = { guan() { if (cur !== S.pick) shot(naming ? S.guan : cur && cur !== S.wide && cur !== S.hero ? S.guan : S.wide); if (!guan.isPlaying('talk')) guan.play('talk', { fade: .15 }); }, zhang() { pop(); shot(S.zhang); if (zhang.isPlaying('laugh') || zhang.isPlaying('run')) return; zhang.play('talk', { fade: .15 }); }, hero() { shot(S.hero); h.play('talk', { fade: .1 }); } };
  const beat = {
    ask() { shot(S.wide); guan.play('push', { from: .1, stopAt: .28, fade: .2, speed: .7 }); sfx.play('hum', { vol: .5 }); E.after(1.35, () => { if (done || !live() || cur !== S.wide) return; naming = true; guan.release?.(); guan.play('talk', { fade: .25 }); shot(S.guan); }, real); },
    think() { shot(S.think); guan.play('think', { fade: .2 }); },
    pick() { pop(); shot(S.pick); guan.play('think', { fade: .2 }); E.after(.4, () => { if (!done) zhang.play('think', { fade: .2 }); }, real); },
    name(i) { if (!live()) return; g.world.setFlag(g.flagChar = i.flag); naming = true; pop(); if (done) return; shot(S.name); E.after(.35, () => { if (!done) zhang.play('cheer', { fade: .15 }); }, real); guan.play('talk', { fade: .2 }); sfx.play('drum', { level: 3 }); g.world.dropFlag && E.tween(.7, k => { g.world.flag.rotation.z = Math.sin(k * 9) * .05 * (1 - k); }, { clock: real }); },
  };
  let named_ = false; const p = await import('../core/naming.js').then(N => N.runNaming({ mount: E.root, banner: false, again: force, onBeat: (b, i) => { if (!live()) return; if (b === 'name') named_ = true; beat[b]?.(i); }, speaker: who => { if (!live() || !who) return; if (named_ && who === 'guan') { if (cur !== S.name) shot(S.name); return; } say[who]?.(); } })).catch(() => null);
  done = true; off(); if (!live()) return p; g.hero.detail(false); if (flagOf() !== g.flagChar) g.world.setFlag(g.flagChar = flagOf()); guan.remove(); zhang.remove(); if (foot) foot.on = true; h.yaw = hy; h.play('idle', { fade: 0 }); rig._shot = null; rig.snap(); return p;
}
