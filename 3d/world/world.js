// 場景零件載入小工具。三關共用，美術模組可換。
//   import { loadWorld } from '../world/world.js';
//   const W = await loadWorld(['zha','she','shu'], { art });      // art＝core/art/*.js 或 engine.art
//   scene.add(W.mesh('she'));                                      // 整件（含屋頂、樹冠、門板；換字面叫 xx_text…）
//   W.mesh('she','damaged')  W.mesh('she','she_roof')              // 受損版／單一節點
//   for (const {geometry, material} of W.geos('zha')) new Instances(geometry, material, 80);   // 大量重複用
//   W.shards('zha')  → [{mesh, home}]                             // 碎片，home＝在完整物件裡的位置
//   W.see(主角座標)                                                 // 每格叫一次：擋在鏡頭和主角之間的樹冠自動變透明（全部的樹都算，不多花 draw call）；W.see(null) 關掉。選項 { r:2.4 主角身邊幾公尺內看得穿（0.6r 以內全透明）, min:0 最少留幾成, y:1 胸口高 }
//   scene.add(W.treeline([[x,z,縮放],…], { y:(x,z)=>高度 }))         // 外圍樹林：遠景樹，不投影，整圈 2 個 draw call、一棵 39～83 面（要先載入 'yuanshu','yuanshu2'）
//   W.setText(mesh, texture)                                      // 把字的貼圖換到這件的所有可換字平面（背面會自動左右翻）
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const BASE = new URL('./', import.meta.url).href;
const SEE_TRUNK = new Set(['dashu', 'shu2', 'shu']);   // 會擋住人的樹，樹幹也跟著變透明（範圍比樹冠小）
// 在美術模組的材質後面再接一段著色器；同一個材質只接一次
const hook = (m, tag, fn) => { if (m.userData[tag]) return m; m.userData[tag] = true; const f = m.onBeforeCompile, k = m.customProgramCacheKey; m.onBeforeCompile = (s, r) => { f.call(m, s, r); if (s.fragmentShader.includes('varying vec3 vW')) fn(s); }; m.customProgramCacheKey = () => k.call(m) + tag; return m; };
const swap = (s, a, b) => { s.fragmentShader = s.fragmentShader.replace(a, () => b); };
// 土路邊緣：頂點色透明度＋世界座標雜訊，咬出不規則的邊；每一段都不一樣，接縫也不會重複
const edge = (m, cel) => { if (!cel) m.alphaToCoverage = true; return hook(m, 'wEdge', s => {
  swap(s, '#include <map_fragment>', 'float eA=smoothstep(.0,.09,vColor.a-.06-.80*clamp((texture2D(uNoise,vW.xz*.11).g-.5)*1.5+(texture2D(uNoise,vW.zx*.43).r-.5)*.9+(texture2D(uNoise,vW.xz*1.3).b-.5)*.35+.42,0.,1.));if(eA<.02)discard;\n#include <map_fragment>');
  swap(s, '#include <dithering_fragment>', `#include <dithering_fragment>\n${cel ? 'if(eA<.5)discard;gl_FragColor.a=0.;' : 'gl_FragColor.a=eA;'}`); }); };
// 樹冠透視：離「鏡頭→主角」這條線太近的葉子用網點挖掉；越靠近鏡頭挖越大，主角後面的樹不動。uSee＝主角胸口座標＋半徑，半徑 0＝關
// k＝半徑倍數；樹幹 k 小（主角身邊的樹要看得到才能砍），但靠近鏡頭的樹幹要跟葉子一起挖掉，不然剩一根黑柱子擋在前面
const seeThru = (m, U, cel, k = 1) => hook(m, 'wSee' + k, s => { Object.assign(s.uniforms, U); const K = k === 1 ? '1.' : `mix(1.25,${k.toFixed(2)},smoothstep(.6,.88,t))`;
  swap(s, '#include <common>', '#include <common>\nuniform vec4 uSee;uniform float uSeeMin;float wB2(vec2 a){a=floor(a);return fract(a.x/2.+a.y*a.y*.75);}');
  swap(s, '#include <dithering_fragment>', `#include <dithering_fragment>
if(uSee.w>0.){vec3 a=uSee.xyz-cameraPosition,b=vW-cameraPosition;float t=dot(b,a)/dot(a,a),d=length(b-a*clamp(t,0.,1.))*mix(.6,1./max(t,.5),smoothstep(.4,.75,t));float k=max(smoothstep(uSee.w*.6*${K},uSee.w*${K},d),smoothstep(.93,1.01,t));
#ifdef ART_CUT
if(k<.5)discard;
#else
if(k<.999){vec2 q=gl_FragCoord.xy;if(wB2(q*.5)*.25+wB2(q)>=mix(uSeeMin,1.,k))discard;${cel ? 'gl_FragColor.a=-1.;' : ''}}
#endif
}`); });
export async function loadWorld(ids, { art, base = BASE, loader = new GLTFLoader(), manifest } = {}) {
  const J = manifest || await (await fetch(base + 'world.json')).json(), by = new Map(J.items.map(i => [i.id, i])), ch = new Map(J.items.filter(i => i.ch).reverse().map(i => [i.ch, i]));   // 同一個字有兩件時，先列的優先（油＝C 關火油）
  const find = k => by.get(k) || ch.get(k), src = new Map(), need = (ids || J.items.map(i => i.id)).map(k => { const e = find(k); if (!e) throw Error('world.json 沒有「' + k + '」'); return e; });
  await Promise.all(need.map(async e => { const g = await loader.loadAsync(base + e.file), n = new Map(); for (const o of g.scene.children) n.set(o.userData.name || o.name, o); src.set(e.id, n); }));
  const U = { uSee: { value: new THREE.Vector4(0, 0, 0, 0) }, uSeeMin: { value: 0 } }, cel = art?.name === 'cel';
  const kindOf = o => o.material.userData.kind || o.material.name;
  // 葉片：闊葉（tex='broad'）讓美術模組用自己的葉形；松針、蕨類用模型帶的小剪影
  const mat = (o, e, extra) => { const u = o.userData, s = o.material.side; if (!art) return o.material; const kind = art.name === 'real' && u.artOpts?.realKind && kindOf(o) === 'cloth' ? u.artOpts.realKind : kindOf(o); const trunk = kind === 'wood' && SEE_TRUNK.has(e.id) && o.name === e.id, m = art.material(kind, { ...(trunk ? { trunk: true } : {}), vertexColors: !!o.geometry.attributes.color, ...(s ? { side: s } : {}), ...(o.material.map && u.tex !== 'broad' ? { map: o.material.map } : {}), ...(o.material.transparent ? { transparent: true, opacity: o.material.opacity } : {}), ...(kind === 'foliage' || kind === 'cloth' ? u.artOpts : kind === 'stone' ? u.artOpts : null), ...extra }); if (kind === 'stone' && u.artOpts?.edge) edge(m, cel); if (/_crown$/.test(o.name)) seeThru(m, U, cel); else if (trunk) seeThru(m, U, cel, .4); return m; };
  const which = (e, w) => { const n = src.get(e.id); if (!n) throw Error('還沒載入 ' + e.id); if (!w || w === 'body') return [n.get(e.nodes.body)]; if (w === 'all') return [e.nodes.body, ...(e.nodes.parts || []).filter(p => !p.optional).map(p => p.node), ...(e.nodes.text || []).map(t => t.node)].map(k => n.get(k)); if (w === 'damaged') return [n.get(e.nodes.damaged)]; return [n.get(w)]; };
  const clone = (o, e, shadow) => { const c = o.clone(true); c.traverse(m => { if (m.isMesh) { m.material = mat(m, e); m.castShadow = m.receiveShadow = shadow; } }); return c; };
  return {
    json: J, info: find,
    mesh(id, w = 'all', { shadow } = {}) { const e = find(id); shadow ??= !e.noShadow; const l = which(e, w); if (l.some(x => !x)) throw Error(id + ' 沒有節點 ' + w); if (l.length === 1) return clone(l[0], e, shadow); const g = new THREE.Group(); g.name = e.id; for (const o of l) g.add(clone(o, e, shadow)); return g; },
    geos(id, w = 'body', extra) { const e = find(id), r = []; for (const o of which(e, w)) { o.updateMatrixWorld(true); o.traverse(m => { if (m.isMesh) r.push({ geometry: m.geometry, kind: kindOf(m), material: mat(m, e, extra), pivot: o.position.clone() }); }); } return r; },
    shards(id) { const e = find(id), n = src.get(e.id); return (e.nodes.shards || []).map(k => { const mesh = clone(n.get(k), e, true); return { mesh, home: mesh.position.clone() }; }); },
    see(p, { r = 2.4, min = 0, y = 1 } = {}) { if (p) U.uSee.value.set(p.x, (p.y || 0) + y, p.z, r); else U.uSee.value.w = 0; U.uSeeMin.value = min; },
    treeline(list, { y = () => 0, kinds = ['yuanshu', 'yuanshu2'], shadow = false } = {}) {
      const G = new THREE.Group(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), by = kinds.map(() => []); G.name = 'treeline';
      list.forEach((t, i) => { const h = Math.abs(Math.sin(t[0] * 12.9898 + t[1] * 78.233) * 43758.5453) % 1; by[Math.min(kinds.length - 1, Math.floor(h * kinds.length))].push([t[0], t[1], t[2] || .85 + (h * 7.3 % 1) * .4, h * 40 + i]); });
      kinds.forEach((id, k) => { if (by[k].length) for (const { geometry, material } of this.geos(id)) { const I = new THREE.InstancedMesh(geometry, material, by[k].length); by[k].forEach(([x, z, s, a], i) => I.setMatrixAt(i, M.compose(new THREE.Vector3(x, y(x, z), z), q.setFromAxisAngle(up, a), new THREE.Vector3(s, s, s)))); I.castShadow = shadow; I.receiveShadow = false; I.computeBoundingSphere(); G.add(I); } }); return G;
    },
    setText(root, map, opts) { root.traverse(m => { if (!m.isMesh || !m.userData.text) return; let t = map; if (m.userData.mirror) { t = map.clone(); t.wrapS = THREE.RepeatWrapping; t.repeat.x = -1; t.offset.x = 1; t.needsUpdate = true; } m.material = art ? art.material('cloth', { map: t, ...(m.userData.wave ? { pattern: 'wave', wave: m.userData.wave, side: THREE.FrontSide } : {}), ...opts }) : new THREE.MeshStandardMaterial({ map: t, roughness: .9 }); m.material.userData.kind ||= 'cloth'; }); return root; },
  };
}
