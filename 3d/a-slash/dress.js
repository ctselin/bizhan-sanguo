// 身上的裝備：存檔裡穿什麼就穿什麼，結算換了馬上看得到。數字在 tune.js 的 WEAPON。
import * as SAVE from '../core/save.js';
import { WEAPON, MODEL, GEAR } from './tune.js';
import { makeGladius } from './gear.js';

export async function wear(g, slot, id, save = true) {
  const h = g.hero, c = h.c, url = id && `gear/${id}.glb`; if (save) SAVE.equip(slot, id); h.gear = { ...h.gear, [slot]: id };
  if (slot === 'main') { const W = WEAPON[id] || WEAPON.main_daqin; h.wp = W; h.swings = 0; c.blade = W.blade; const o = await c.equip('main', WEAPON[id] ? url : MODEL.main).catch(() => null); if (!o && !c.equipped.main) await c.equip('main', makeGladius()); for (const p of c.equipped.main?.parts || []) if (!p.isSkinnedMesh) p.scale.setScalar(W.scale); return; }
  if (slot === 'shoulder') g.input.tune.parry = id === 'shoulder_cheng' ? GEAR.parry : 200;
  if (id) await c.equip(slot, url).catch(() => null); else c.unequip(slot);
}
// 進關：照存檔穿好（這一關只認得這三格）
export function dress(g) { const E = SAVE.load().gear.equipped; wear(g, 'main', WEAPON[E.main] ? E.main : 'main_daqin', false); wear(g, 'shoulder', E.shoulder === 'shoulder_cheng' ? E.shoulder : null, false); }
