// 第一關的地圖和可調參數。座標：公尺，北＝−Z、東＝+X，原點是帥旗。
export const TUNE = {
  run: 5.5, reach: 2.2, front: Math.PI / 3 * 1.08,
  rhythm: [.30, .55],                    // 上一下命中後幾秒內按＝「準」
  chopStop: .04, tilt: .085,
  warn: .25, fall: .65, trunkHp: 80, treeDmg: 60, treeBuild: 30,
  foot: { hp: 30, speed: 3, dmg: 8, bdmg: 6, cd: 1.2, wind: .5, fan: { r: 1.95, a: 1.266 } /* 揮刀範圍：畫的紅扇形和打得到的地方都用這一組（半徑、半角） */, aggro: 5, aggroSec: 4 },
  bow: { hp: 20, speed: 2.6, dmg: 6, cd: 2.5, draw: .8, range: 14, flag: 1 }, horse: { hp: 45, speed: 7, dmg: 20, flag: 4 },
  crew: 2, flagCrew: 2, rushCrew: 7, flagHit: 3, rushHit: 12, rushMore: .6, rush: 1.4,       // 一座牆最多幾人同時拆、帥旗最多幾人同時打、路口沒牆時跑多快
  hero: { hp: 100, atk: [12, 14, 20], heavy: 35, shot: 18, range: 14, reload: .8 },
  bookLate: 6, magnet: 3,
};
// 主角站在樹的東南邊，一刀下去樹就倒向西北；兩個斥候從路上跑下來，正好停在那條線上（stops），站 wait 秒才衝過來
export const START = { hero: [.95, -8.3], tree: [0, -9.5], scouts: [[-3.6, -17.3], [-2.4, -18.2]], stops: [[-2.7, -12.9], [-3.5, -14]], wait: 3.2 };
export const NORTH = [0, -27.5];
export const FLAG = 300;                 // 帥旗血
// [種類, x, z]
export const TREES = [
  ['shu', 0, -9.5], ['shu', 3, -11],
  ['shu', -4.6, -20.5], ['shu2', 4.8, -17.6], ['shu', 7.6, -14.4], ['shu2', 10.8, -18.5], ['shu', -13.5, -9.5], ['shu', -15.5, -3.5], ['shu2', -14, 6.4], ['shu', -16.5, 10.5],
  ['shu', 13.6, -8.2], ['shu2', 15.8, -4.2], ['shu', 14.6, 7.2], ['shu', 17.4, 11.4], ['shu2', 12.6, 13.2], ['shu', -8.4, 14.2], ['shu', -12.4, 15], ['shu2', -20.5, -12], ['shu', 19.5, -13.5], ['shu', 5.6, -23.5],
  ['dashu', 2.5, 15.2], ['dashu', 10.4, 15.6],
];
export const ROCKS = [[-10.5, -17.4], [-8.2, -18.6], [-5.2, -18.2], [-12, -14.6], [-3.6, -16.6], [-12.6, -17.2], [2, 25], [4.5, 26.5], [9, 25.4], [11.5, 24.4]];
export const MOUNDS = [[-4, -5], [14, -14]];
export const WELL = [-3.4, 4.6], CAMP = [2.6, 1.6], BOARD = [-1.8, 2.2], CART = [4.2, 3.4];
export const LEARN = [['亢', 16, 1, 'stele'], ['反', 8.6, 17.2, 'stele'], ['由', -18, 6, 'scroll'], ['口', ...BOARD, 'board']];
export const CHEST = [6.8, 25.4], CAMP2 = [9.6, 27.4];          // 南岸：寶箱（鐵斧）、小營火
export const SIGNS = [['石橋', -5.6, -12.2], ['竹林', 12.6, -3.2], ['淺灘', -12.2, -2.9]];
export const RIVER = { z: 20.5, half: 2.05 }, BRIDGE = { x: 6.5, z: 20.5 };
export const HILL = [-7.6, -15.2, 5.2, 4.6, 2.6];   // x z 半徑x 半徑z 高
// 舊柵圈：半徑 9.5 的方圈，北東西各留 6 公尺缺口（三段）
export const RING = [], SLOTS = [];
for (const s of [4, 6, 8]) for (const k of [-1, 1]) { RING.push([s * k, -9.5, 0], [9.5, s * k, 1], [-9.5, s * k, 1]); }
for (let x = -8; x <= 8; x += 2) RING.push([x, 9.5, 0]);
for (const s of [-2, 0, 2]) SLOTS.push([s, -9.5, 0, 'n'], [9.5, s, 1, 'e'], [-9.5, s, 1, 'w']);
