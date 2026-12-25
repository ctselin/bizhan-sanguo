// 守不住：帥旗倒下 → 拉高俯瞰 → 紅線重播敵人真的走過的路 → 一句話說破在哪 → 從黃昏再來。快照也在這裡。
import { THREE, clamp } from '../core/engine.js';
import * as zh from '../core/zh.js';
import { GATES } from './data/waves.js';
import { G as GL } from './data/glyphs.js';
import { FLAG } from './data/level1.js';
import * as SAVE from '../core/save.js';
// 獎勵照設計表：丙木盾、乙皮護臂、甲鐵盔、神墨染披風。need＝要拿到的等級；鐵斧在南岸寶箱，拿到了才列出來
const PRIZE = [['off_woodshield', 'offhand', '木盾', 'Wooden Shield', 1], ['bracer_leather', 'bracer', '皮護臂', 'Leather Bracers', 2], ['helm_iron', 'helmet', '鐵盔', 'Iron Helmet', 3], ['cape_ink', 'cape', '墨染披風', 'Ink Cape', 4]], EXTRA = [['main_axe', 'main', '鐵斧', 'Iron Axe', 1], ['cape_daqin', 'cape', '大秦披風', 'Daqin Cape', 1]];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export class End {
  constructor(g) { this.g = g; this.snap = null; this.hot = null; }
  // ── 黃昏那一刻的快照 ──
  save() { const g = this.g; this.snap = { res: { ...g.res }, found: [...g.found], words: [...g.words], recent: [...g.ui.recent], made: { ...g.ui.made }, tried: [...g.ui.tried], ink: g.hero.ink, downs: g.downs, kills: g.foes.kills, trapKills: g.foes.trapKills, pos: [g.hero.h.pos.x, g.hero.h.pos.z], build: g.build.snap(), world: g.world.snap() }; }
  restore() {
    const g = this.g, s = this.snap, h = g.hero; g.round++; g.stopLive(); g.tear(false); this.hot?.remove(); this.hot = null; g.foes.clear(); g.flags.clear(); g.night.clear(); g.ui.dots = {}; g.paths.off(); g.fx.clear(); g.build.wipe(); g.world.restore(s.world, s.found); g.build.restore(s.build); g.world.standFlag(); g.found = new Set(s.found); g.words = new Set(s.words); g.ui.recent = [...s.recent]; g.ui.made = { ...s.made }; g.ui.tried = new Set(s.tried); g.res = { ...s.res }; g.flagHp = FLAG; g.over = false; g.downs = s.downs; g.foes.kills = s.kills; g.foes.trapKills = s.trapKills; g.foes.multi = {}; g.view = null; g.focus = null;
    h.down = 0; h.stow(); h.hp = 100; h.ink = s.ink; h.mode = 'act'; h.h.body.warp(s.pos[0], h.h.pos.y, s.pos[1]); h.h.body.noHit = false; h.h.play('idle'); g.engine.time.world.scale = 1; g.ui.res(); g.ui._paint(); g.ui.mode('act'); g.cam(); g.flow.update();
  }
  // ── 贏了 ──
  count() {
    const g = this.g, N = g.night, F = g.foes, W = [...g.words].filter(c => GL[c]), know = ['A', 'B', 'C'].filter(k => N.know[k] === true).length, bt = N.won && N.bossT ? (N.wonT ?? N.t) - N.bossT : 45, r = Math.round, rows = [['帥旗', 'Flag', r(g.flagHp / FLAG * 25), 25], ['陷阱打倒', 'Trap kills', F.kills ? r(Math.min(1, F.trapKills / F.kills) * 20) : 0, 20], ['合成的字', 'Characters', r(Math.min(15, W.length * 1.5)), 15], ['聽懂軍令', 'Orders read', know * 5, 15], ['打波才', 'Bo Cai speed', r(clamp(10 - Math.max(0, bt - 45) / 3, 0, 10)), 10], ['沒倒地', 'Never fell', Math.max(0, 10 - (g.downs || 0) * 5), 10], ['波才中計', 'Boss traps', Math.min(5, N.boss?.traps.size || 0), 5]];
    const score = clamp(rows.reduce((a, q) => a + q[2], 0), 0, 100); return { score, rank: score >= 85 ? 4 : score >= 70 ? 3 : score >= 50 ? 2 : 1, rows, words: W };
  }
  win() {
    const g = this.g, E = g.engine, h = g.hero.h; if (g.over) return; const S = this.score = this.count(); g.over = true; g.phase = 'win'; if (g.hero.mode === 'place') g.endPlace(); g.ui.close(true); g.ui.hudOff(true); g.ui.boss(0); g.foes.clear(); g.flags.clear(); g.paths.off(); g.fx.clear();
    SAVE.finish('c', S.rank, S.score, Math.round(g.night.wonT ?? g.night.t)); const before = new Set(SAVE.load().gear.owned); for (const p of PRIZE) if (S.rank >= p[4] && !before.has(p[0])) SAVE.addGear(p[0]); SAVE.update(o => { (o.mode.c ||= {}).seen = true; }); const O = SAVE.load().gear, G = [...PRIZE, EXTRA.find(e => O.owned.includes(e[0]))].filter(Boolean).map(([id, slot, zh, en, need]) => ({ id, slot, zh, en, need, own: O.owned.includes(id), fresh: O.owned.includes(id) && !before.has(id), on: O.equipped[slot] === id })).sort((a, b) => b.fresh - a.fresh); this.gear = G; this.want = {};
    g.hero.down = 0; g.hero.stow(); g.hero.detail(true); h.body.noHit = true; h.body.vel.x = h.body.vel.z = 0; h.body.warp(1.4, h.pos.y, 2.6); h.yaw = .35; h.play('cheer', { fade: .15 }); g.hero.tool(g.hero.mainTool()); const k0 = Math.max(0, g.night._k || .9); g.night.on = false; E.tween(2.5, k => E.setTime(k0 * (1 - k)), { clock: E.time.real }); g.sfx.music.stinger('win'); g.sfx.music.intensity(.2);
    const port = E.size.portrait; g.view = port ? V(1.4, 0, 4.4) : V(3.2, 0, 2.8); g.rig.set({ dist: 5.4, pitch: 14, lead: 0, portrait: { dist: 9, pitch: 17 } }, .9); g.ui.say('同心協力，守住了！……我也有出力，我有喊。', 'We held together! ...I helped too. I yelled.', 5); g.later(1.2, () => { h.play('idle', { fade: .2 }); g.ui.result(S, G, q => this.wear(q), () => { g.ui.over(null); E.go('camp'); }); g.sfx.play('seal', { level: 5 }); });
  }
  // 點裝備：穿上（或脫下），主角轉一圈給你看。同一格只認最後點的那一件：模型載好、真的換上了，才改牌面、才存檔；沒載到就什麼都不動，請他再點一次
  async wear(q) {
    const g = this.g, h = g.hero.h, R = g.engine.time.real, n = g.round, s = q.slot, W = this.want, wait = W[s]; if (wait?.id === q.id) return;      // 這一件正在換
    const id = !wait && q.on ? null : q.id, me = W[s] = { id, q }, paint = () => { for (const o of this.gear) o.busy = W[o.slot]?.q === o; g.ui.gearPaint?.(); }; paint(); const ok = await g.hero.put(s, id).catch(() => false); if (g.round !== n || W[s] !== me) return; delete W[s];      // 換到一半又點了同一格的別件，或已經離開結算：這一次不算
    if (!ok) { paint(); g.ui.gearNote('沒換成，再點一次', "Didn't load. Tap again."); g.sfx.play('uiWrong', { vol: .7 }); g.log('wearFail', { id: q.id }); return; }
    SAVE.equip(s, id ?? (s === 'main' ? 'main_daqin' : null)); for (const o of this.gear) if (o.slot === s) o.on = o.id === id; q.fresh = false; paint(); const k = this.wearN = (this.wearN || 0) + 1; g.sfx.play('equip', { level: 4 }); if (q.on) g.fx.levelUp?.(V(h.pos.x, .05, h.pos.z)); const y = .35; g.engine.tween(.8, t => { if (k === this.wearN) h.yaw = y + t * Math.PI * 2; }, { clock: R, done: () => { if (k === this.wearN) h.yaw = y; } }); g.log('wear', { id: q.id, on: q.on }); }
  // ── 輸了 ──
  lose(c) {
    const g = this.g, E = g.engine, R = E.time.real, D = c?.data || {}, tr = (D.tr || []).map(p => ({ x: p[0], z: p[1] })); g.over = true; g.phase = 'lost'; g.log('lose', { t: +g.night.t.toFixed(1) }); if (g.hero.mode === 'place') g.endPlace(); g.hero.stow(); g.ui.close(true); g.ui.hudOff(true); E.time.slow(.2, .8); g.world.dropFlag(); g.sfx.play('treeFall', { pos: V(0, 1, 0), level: 4 }); g.rig.shakePx(6, .4); g.sfx.music.intensity(0);
    let hole = null; for (let i = 1; i < tr.length; i++) { const a = Math.max(Math.abs(tr[i - 1].x), Math.abs(tr[i - 1].z)), b = Math.max(Math.abs(tr[i].x), Math.abs(tr[i].z)); if (a >= 9.5 && b < 9.5) hole = tr[i]; } const G = GATES[D.gate || 'n']; hole ||= { x: G.dx ? -G.dx * 9.5 : 0, z: G.dz ? -G.dz * 9.5 : 0 }; this.hole = hole;
    g.later(.8, () => { E.time.world.scale = 0; for (const l of g.paths.K) l.line.hide(); E.setTime(.72); g.night._k = -1; g.view = V(hole.x * .3, 0, hole.z * .35 + 4.6); g.rig.set({ dist: 38, pitch: 80, maxPitch: 82, zoomMax: 46, lead: 0, portrait: { dist: 42, pitch: 80 } }, .7); });
    g.later(1.5, () => { const L = g.paths.red, u = L.mat.uniforms.p.value; g.paths.old = 0; L.set(tr.length > 1 ? tr : [{ x: G.x, z: G.z }, hole, { x: 0, z: 0 }], false); u.z = 1; u.w = 0; const len = L.mat.uniforms.L.value + 1; E.tween(1.9, k => { u.w = k * len; }, { clock: R, ease: k => k }); this.hot = g.rings.add({ x: hole.x, z: hole.z, r: 2.2, color: 0xff2a1c, pulse: true }); g.sfx.play('uiWrong', { level: 3 }); });
    g.later(3.6, () => { const [t, en] = this.why(D, G); g.ui.over({ t: '帥旗倒了！', en: 'The flag fell!', p: t, pe: en, thin: true, b: [...(this.snap ? [['從黃昏再來', 'Retry from dusk', () => this.retry()]] : []), ['從頭', 'Start over', () => this.again()]] }); g.log('retryShown', {}); });
  }
  why(D, G) {
    const L = this.g.build.lost, at = `${G.zh}`; if (D.kind === 'boss') return ['波才衝到帥旗前了！下次用拒馬攔住他！', 'Bo Cai reached the flag! Stop him with spikes next time!']; if (D.kind === 'horse') return [`${at}${G.place}沒有拒馬，騎兵一下就衝進來了。`, `No spikes at the ${G.pe}, so the cavalry rode straight in.`];
    if (L.fire >= 2 && L.fire > L.foe) return ['火把自己的柵欄燒掉了！油要離木頭遠一點。', 'The fire burned your own fence! Keep oil away from wood.']; if (L.foe >= 1) return [`${at}的柵欄被拆光了。下次在外面加尖和坑。`, `They tore down the ${G.en} fence. Add spikes and pits outside.`]; return [`${at}的洞沒補好，敵人直接走進來了。`, `The ${G.en} gap was open, so they walked right in.`];
  }
  // 還沒到黃昏就輸了沒有快照，只能整局重來
  again() { const g = this.g; g.ui.over(null); g.engine.time.world.scale = 1; g.engine.go('camp'); }
  retry() { if (!this.snap) return this.again(); const g = this.g, hole = this.hole; g.night.tries++; this.restore(); g.ui.over(null); g.ui.hudOff(false); g.ui.wipe(true); const hot = this.hot = g.rings.add({ x: hole.x, z: hole.z, r: 1.8, color: 0xff2a1c, pulse: true }); g.later(6, () => hot.remove()); g.night.dusk(); g.log('retry', { n: g.night.tries }); }
  // 自己蓋的全部拆掉，退回全部材料（一次重試只能按一次）
  wipe() { const g = this.g; g.ui.wipe(false); let n = 0; for (const o of [...g.build.grid.items.values()]) { if (o.name === '舊柵') continue; const c = GL[o.ch || o.name]?.cost || GL.坑.cost; for (const k in c) g.res[k] += c[k]; g.build.remove(o); n++; } g.ui.res(); g.flow.touch(); g.sfx.play('done', { level: 3 }); g.log('wipe', { n }); }
}
