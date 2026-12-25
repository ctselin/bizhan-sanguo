// 身上的裝備：存檔裡穿什麼就穿什麼，結算換了馬上看得到。數字在 tune.js 的 WEAPON。
import * as SAVE from '../core/save.js';
import { WEAPON, GEAR } from './tune.js';
import { makeGladius } from './gear.js';

/** 換一格。整套一起換用 dress */
export async function wear(g, ...a) { if (await swap(g, ...a) && !g.hero.c.slimWait) g.fx.remake(g.hero.c.root); }
// 每個人、每一格各記「第幾次換」。檔案要等，等到的時候玩家可能又換了別件：不是最新的那次就什麼都不做
const TURN = new WeakMap(), has = id => Object.hasOwn(WEAPON, id);
// 載不下來回傳 null；已經掛上去、後面整理時才出錯的，東西留著用
async function hang(c, slot, url, o = {}) { const was = c.equipped[slot]; try { return await c.equip(slot, url, o); } catch (e) { const a = c.equipped[slot]; if (!a || a === was) return null; console.warn('[a-slash] 裝備掛上去了，後面整理出錯', slot, e.message); return a; } }
async function swap(g, slot, id, save = true) {
  const h = g.hero, c = h.c; if (slot === 'main' && !has(id)) id = 'main_daqin'; if (save) SAVE.equip(slot, id); h.gear = { ...h.gear, [slot]: id };
  const T = TURN.get(c) || TURN.set(c, {}).get(c), no = T[slot] = (T[slot] || 0) + 1, last = () => T[slot] === no, url = id && `gear/${id}.glb`;
  if (slot === 'main') {
    const W = h.wp = WEAPON[id]; h.swings = 0; c.blade = W.blade; const o = await hang(c, 'main', url, W.hands ? { hands: W.hands } : {}); if (!last()) return false;
    if (!o) { await c.equip('main', makeGladius()); if (!last()) return false; }      // 這一次真的沒有檔案，才用程式做的短劍
    for (const p of c.equipped.main.parts) if (!p.isSkinnedMesh) p.scale.setScalar(W.scale); await left(c, h.gear); return true;
  }
  if (slot === 'offhand') { await left(c, h.gear); return last(); }
  if (slot === 'shoulder') g.input.tune.parry = id === 'shoulder_cheng' ? GEAR.parry : 200;
  if (id) await hang(c, slot, url); else c.unequip(slot); return last();
}
// 左手：雙刀兩手都拿滿了，盾和弩先收起來（存檔照記），換回單手武器再拿出來
async function left(c, G) { const id = WEAPON[G.main]?.hands ? null : G.offhand || null; if (c.offId === id) return; c.offId = id; if (!id) return c.unequip('offhand'); const o = await hang(c, 'offhand', `gear/${id}.glb`); if (!o && c.offId === id) c.unequip('offhand'); }
const WORN = ['chest', 'cape', 'bracer', 'helmet', 'shoulder', 'main', 'offhand'];
/** 存檔裡穿了什麼。名字怪怪的當成沒穿；這一關不會用的兵器（斧頭）換回短劍 */
export function outfit() { const E = SAVE.load().gear.equipped, o = {}; for (const s of WORN) o[s] = typeof E[s] === 'string' && /^\w+$/.test(E[s]) ? E[s] : null; if (!has(o.main)) o.main = 'main_daqin'; return o; }
// 一次穿很多件，全部穿好才整理一次
const together = async (c, fn) => { c.slimWait = true; try { await Promise.all(WORN.map(fn)); } finally { c.slimWait = false; c.tidy(); } };
/** 進關：照存檔一次穿好。哪一件沒有檔案就跳過，其他照穿 */
export function dress(g) { const E = outfit(); return together(g.hero.c, s => wear(g, s, E[s], false)).then(() => g.fx.remake(g.hero.c.root)); }
/** 只換外表（預熱用） */
export const costume = (c, E) => together(c, s => E[s] && !(s === 'offhand' && WEAPON[E.main]?.hands) ? hang(c, s, `gear/${E[s]}.glb`, s === 'main' && WEAPON[E.main]?.hands ? { hands: 2 } : {}) : c.unequip(s));
