// 圖示都從這裡拿：共用的毛筆圖示（core/icons.js）＋這一關自己要的幾個形狀（只有 ?nozh=1 沒中文時才用到）。
import { icon as base, ICONS } from '../core/icons.js';
const OWN = {
  small: 'M12 9l4 7H8z', big: 'M12 2l10 19H2z', mouth: 'M3 4h18v16H3zM7 8v8h10V8z', deep: 'M3 5h18v3h-4l-2 12H9L7 8H3z', fence: 'M3 6l2-3 2 3v3h3V6l2-3 2 3v3h3V6l2-3 2 3v15h-4v-3h-3v3h-4v-3H7v3H3zM7 12v3h3v-3zM14 12v3h3v-3z', spike: 'M4 21L8 3l3 12 3-14 2 14 4-9 1 15z', pit: 'M2 9c3-4 17-4 20 0l-3 10c-3 3-11 3-14 0zM6 10c3 2 9 2 12 0-3-2-9-2-12 0z',
  rocks: 'M7 11L9 4l5-1 3 4-1 4zM2 21l1-8 6-1 2 4-1 5zM12 21l1-7 6-2 3 5-1 4z', plank: 'M2 14L17 4l5 4L7 19zM8 13l9-6 1 1-9 6z', dummy: 'M9 2h6v5h-2v2h8v3h-8v10h-2V12H3V9h8V7H9z', rain: 'M7 12a4 4 0 0 1 0-8 5 5 0 0 1 9.500-1A4.500 4.500 0 0 1 17 12zM7 14h2l-2 7H5zM12 14h2l-2 7h-2zM17 14h2l-2 7h-2z', chest: 'M3 10c0-7 18-7 18 0zM3 12h7v3h4v-3h7v8H3z', kick: 'M8 2h5l-1 9 9 6v4H8z', push: 'M3 10h9V5l9 7-9 7v-5H3z', ghost: 'M4 21V10a8 8 0 0 1 16 0v11l-3-2-2 2-3-2-3 2-2-2z', bow: 'M5 2c9 1 14 7 14 10S14 21 5 22l1-2c5-1.500 9-5 9-8S11 5.500 6 4zM3 11h15v2H3z',
};
/** 內嵌圖示的 HTML。icon('axe',{size:22})；顏色跟文字，第二色用 CSS 變數 --ink2 */
export const icon = (n, { size = 22 } = {}) => ICONS[n] ? base(n, { size }) : `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="${OWN[n] || OWN.mouth}"/></svg>`;
// 字 → 圖示名稱
const Z = { 木: 'tree', 石: 'stone', 水: 'water', 火: 'fire', 土: 'earth', 冊: 'scroll', 小: 'small', 大: 'big', 口: 'mouth', 亢: 'deep', 由: 'oiljar', 反: 'back', 柵: 'fence', 尖: 'spike', 坑: 'pit', 油: 'oiljar', 炎: 'torch', 磊: 'rocks', 板: 'plank', 呆: 'dummy', 杏: 'apricot', 沐: 'rain', 呂: 'horse', 取: 'torch', 拓: 'brush', 踢: 'kick', 推: 'push', 轉: 'reload', '✕': 'cross', 射: 'crossbow', 拆: 'cross', 開: 'chest', 完成: 'check', 步: 'sword', 弓: 'bow', 騎: 'horse', 波: 'glaive' };
export const zi = (ch, o) => Z[ch] ? icon(Z[ch], o) : '';
