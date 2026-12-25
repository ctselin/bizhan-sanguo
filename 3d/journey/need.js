// 第二批裝備怎麼拿：全部看存檔算，關卡不用改。達成了由旅程頁寫進 save.gear.owned（跟三關給裝備同一個地方），舊存檔已經達成的也會補給。
//   rank [哪一關, 第幾級]　win 三關都打贏　high 三關都拿到第三級以上　words 用過幾個不同的詞（save.words 的 use ≥1）　facts「真的假的？」猜對幾張　all 1～3 章的 6 張都猜對
import * as SAVE from '../core/save.js';
import { CHAPTERS, FACT_IDS } from './data.js';
const LV = CHAPTERS.filter(c => c.key), n0 = (o, k) => Object.entries(o || {}).filter(k).length;
/** 打贏幾次（整數）、最高第幾級（1～4 的整數，沒贏過是 0）。地圖、章節卡、送裝備都用這兩個算，壞掉的存檔也不會多給 */
export const wins = (s, k) => { const n = Math.floor(s.best?.[k]?.clears); return n >= 1 ? n : 0; }, best = (s, k) => wins(s, k) ? Math.max(1, Math.min(4, Math.floor(s.best[k].rank) || 1)) : 0;
export const used = s => n0(s.words, ([k, x]) => k[0] !== '#' && x?.use >= 1), right = s => FACT_IDS.filter(id => s.facts?.[id] === 1).length;
// 順序＝同時達成好幾件的時候，先秀哪一件
export const NEED = {
  cape_red: ['rank', 'a', 2], off_scatter: ['words', 10], off_daqin: ['facts', 3], bracer_wolf: ['rank', 'b', 3], main_hammer: ['win', 3], main_twin: ['words', 20], shoulder_general: ['rank', 'a', 4], chest_general: ['rank', 'b', 4], helm_general: ['high', 3], helm_ghost: ['all', FACT_IDS.length], cape_general: ['words', 30],      // 一般玩完三章大約用到 25～33 個，全部最多大約 41 個
};
/** 這一件的條件和進度：{ have, goal, zh, en, unit, unitEn, marks, chapter }。marks＝三關的小印章 [字, 拿到了沒] */
export function need(id, s) {
  const N = NEED[id]; if (!N) return null; const [k, a, b] = N, high = LV.filter(c => best(s, c.key) >= 3), won = LV.filter(c => best(s, c.key) > 0);
  if (k === 'rank') { const c = LV.find(q => q.key === a), r = best(s, a); return { have: Math.min(r, b), goal: b, chapter: c.n, zh: `第 ${c.n} 章 拿到「${c.rank[b - 1]}」`, en: `Chapter ${c.n}: get rank ${c.rank[b - 1]}`, enNo: `Chapter ${c.n}: get ${b} stars`, marks: c.rank.slice(0, b).map((x, i) => [x, r > i]) }; }
  if (k === 'win') return { have: won.length, goal: a, zh: '三章都打贏', en: 'Win all 3 chapters', marks: LV.map(c => [String(c.n), won.includes(c)]) };
  if (k === 'high') return { have: high.length, goal: a, zh: '每一章都拿到：', en: 'Get these ranks in chapters 1–3', enNo: 'Get 3 stars in all 3 chapters', marks: LV.map(c => [c.rank[2], high.includes(c)]) };
  if (k === 'words') return { have: Math.min(used(s), a), goal: a, zh: `用過 ${a} 個詞`, en: `Use ${a} different words`, unit: '個詞', unitEn: 'words' };
  return { have: Math.min(right(s), a), goal: a, zh: k === 'all' ? '真的假的？六張全猜對' : `真的假的？猜對 ${a} 張`, en: k === 'all' ? 'Real or made up? Get all 6 right' : `Real or made up? Get ${a} right`, unit: '張', unitEn: 'cards' };
}
/** 達成了、還沒拿到的：寫進存檔，回傳編號（照 NEED 的順序） */
export function settle() {
  const s = SAVE.load(), L = Object.keys(NEED).filter(id => { const n = need(id, s); return !s.gear.owned.includes(id) && n.have >= n.goal; });
  if (L.length) SAVE.update(o => { for (const id of L) if (!o.gear.owned.includes(id)) o.gear.owned.push(id); }); return L;
}
