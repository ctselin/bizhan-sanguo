// 擋在鏡頭和主角中間的東西（拒馬、帳篷、旗、麥、背後的敵人）用網點淡掉，看得到主角在做什麼。
// 只淡主角附近那一圈、而且比主角更靠近鏡頭的部分；不加繪製次數。用法：see(材質) 接上、aim(renderer, camera, 主角座標) 每張畫面更新
import * as THREE from 'three';
import { SEE } from './tune.js';
const U = { value: new THREE.Vector4(0, 0, 1, 0) }, size = new THREE.Vector2(), v = new THREE.Vector3(), base = THREE.Material.prototype.customProgramCacheKey;
const CODE = `
{ float sd = 1. / gl_FragCoord.w; if (sd < uHole.w) { vec2 sq = (gl_FragCoord.xy - uHole.xy) / uHole.z; float sk = dot(sq, sq); if (sk < 1.) {
  float sa = mix(${SEE.keep.toFixed(2)}, 1., max(smoothstep(.55, 1., sk), smoothstep(uHole.w * .8, uHole.w, sd))); ivec2 sc = ivec2(gl_FragCoord.xy) & 3;

#ifdef ART_CUT
  if (sa < .6) discard;
#else
  const float SB[16] = float[16](.03, .53, .16, .66, .78, .28, .91, .41, .22, .72, .09, .59, .97, .47, .84, .34); if (SB[sc.y * 4 + sc.x] > sa) discard;
#endif
} } }`;
export function see(m) {
  if (!m || m.isShaderMaterial || m.userData.aSee) return; m.userData.aSee = true; const f = m.onBeforeCompile, k = m.customProgramCacheKey, own = k === base ? f.toString() : null;
  m.onBeforeCompile = function (s, r) { f.call(this, s, r); s.uniforms.uHole = U; s.fragmentShader = 'uniform vec4 uHole;\n' + s.fragmentShader.replace(/void\s+main\s*\(\s*(void)?\s*\)\s*\{/, x => x + CODE); };
  m.customProgramCacheKey = function () { return (own ?? k.call(this)) + '|aSee'; }; m.needsUpdate = true;
}
// 場景裡的布、木頭、草，加上小兵；地面、石頭和主角、關羽、敵將不淡
export function seeStage(g) {
  const keep = new Set(), all = o => Array.isArray(o.material) ? o.material : [o.material]; for (const c of g.chars.chars) c.root?.traverse?.(o => { if (o.isMesh && !c.type?.crowd) for (const m of all(o)) keep.add(m); });
  g.engine.stage.traverse(o => { if (o.isMesh) for (const m of all(o)) if (m && !keep.has(m) && /^(wood|cloth|foliage|leather|metal|hair|skin)$/.test(m.name)) see(m); });
}
export function aim(renderer, cam, p) {
  renderer.getDrawingBufferSize(size); v.set(p.x, p.y + 1, p.z).applyMatrix4(cam.matrixWorldInverse); const d = -v.z; v.applyMatrix4(cam.projectionMatrix);
  U.value.set((v.x * .5 + .5) * size.x, (v.y * .5 + .5) * size.y, size.y * SEE.r, d > .5 ? d - SEE.gap : 0);
}
// 這個人是不是被挖掉了（站在鏡頭和主角中間）：介面要另外給箭頭，不然會被看不見的人打
export function hidden(cam, p) {
  const H = U.value; if (!H.w) return false; v.set(p.x, p.y + 1, p.z).applyMatrix4(cam.matrixWorldInverse); const d = -v.z; if (d < .1 || d > H.w * .92) return false;
  v.applyMatrix4(cam.projectionMatrix); return Math.hypot((v.x * .5 + .5) * size.x - H.x, (v.y * .5 + .5) * size.y - H.y) < H.z * .85;
}
