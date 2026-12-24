// 圖示只從這裡拿。網頁上用 ico('shield')（彩色 SVG）；畫布和特效大字用 G.shield（icons.ttf 的一個字，單色）。不用系統表情符號。
import { icon } from '../core/icons.js';
import * as zh from '../core/zh.js';
const NAMES = 'sword saber glaive axe hammer pickaxe bucket repair crossbow reload firearrow oiljar torch shield dodge launch slam lock horse tree stone water fire earth apricot bun flag heart brush star tag scroll tap swipe hold pin alert check cross up pause play retry gear sound mute map back share'.split(' ');   // 順序和 test/mkicons.py 印出來的一樣
export const ico = (name, size = 22, title = '') => icon(name, { size, title });
export const G = Object.fromEntries(NAMES.map((n, i) => [n, String.fromCharCode(0xE100 + i)]));
export const FX_FONT = 'BZIcon,"BiauKaiTC","BiauKai","DFKai-SB","Kaiti TC","STKaiti","KaiTi","TW-Kai","Songti TC","Noto Serif CJK TC",serif';
// 看不懂中文也能玩的模式（?nozh=1）：這一關會出現的字換成圖
export const WORD_ICON = { 斬: 'sword', 劈: 'axe', 閃: 'dodge', 擋: 'shield', 無雙: 'fire', 字: 'scroll', 斷: 'axe', 破: 'firearrow', 掃: 'retry', 天: 'launch', 包: 'bun', 癒: 'heart', 降: 'slam', 盾: 'shield', 弓: 'crossbow', 步: 'saber', 程: 'glaive', 令: 'flag', 再來: 'retry', 來: 'retry', 守: 'shield', 攻: 'sword', 橫掃: 'retry', 突刺: 'glaive', 跳劈: 'slam', 再戰: 'retry', 回營地: 'back', 沖: 'launch', 飛: 'launch', 掄: 'axe', 起: 'launch' };
export async function loadIcons() {
  zh.setIcons({ ...Object.fromEntries(Object.entries(WORD_ICON).map(([w, n]) => [w, G[n]])), 勇: '★', 猛: '★★', 霸: '★★★', 神: '★★★★' });
  try { const f = new FontFace('BZIcon', `url(${new URL('icons.ttf', import.meta.url)})`, { unicodeRange: 'U+E100-E1FF' }); document.fonts.add(await f.load()); } catch (e) { console.warn('圖示字型沒載到', e); }
}
