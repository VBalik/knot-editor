'use strict';
// inter_stress.js — instance independence: K engines of different knots stepped in a pseudo-random order (fixed seed), with new
// engines constructed and makeRod.prewarm() called in the middle; every engine must give exactly the per-step bits it gives alone.
//   node inter_stress.js <engine.js> [seed=1]      prints one md5 per knot (equal for two engines = bit-identical) and the verdict
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const eng = require(path.resolve(process.argv[2]));
const DUMPS = (function () { let d = __dirname; for (let k = 0; k < 6; k++) { if (fs.existsSync(path.join(d, 'rodlab', 'stirlab.js'))) return path.join(d, 'out', 'rodlab'); d = path.dirname(d); } throw new Error('test/rodlab not found above ' + __dirname); })();
let seed = +(process.argv[3] || 1); const rnd = function () { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
const CASES = [['trefoil', 'thin', 400], ['rand12', 'thin', 300], ['rand30', 'thin', 160], ['unknot50_s1', 'thin', 300], ['figure8', 'thick', 400], ['rand60', 'thick', 60], ['cinquefoil', 'thin', 300]];
function load(c) { const d = JSON.parse(fs.readFileSync(path.join(DUMPS, c[0] + '.json'), 'utf8')); let s = d.sTarget; if (c[1] === 'thin') s *= Math.max(1, 5 - 4 * (d.crossings || 0) / 100) / 5; return { x: d.x, s: s }; }
function mk(c) { const d = load(c); return { rod: eng.makeRod({ x: Float64Array.from(d.x), sTarget: d.s }), h: crypto.createHash('md5'), k: 0, cap: c[2] }; }
function one(o) { o.rod.step(); o.k++; o.h.update(Buffer.from(o.rod.x.buffer, o.rod.x.byteOffset, o.rod.x.byteLength)); }
const live = function (o) { return !o.rod.done && o.k < o.cap; };
const solo = CASES.map(function (c) { const o = mk(c); while (live(o)) one(o); return o.h.digest('hex') + ':' + o.k; });
// interleaved: the first four engines start together, the others are constructed after 50, 120 and 200 mixed steps; prewarm after 80
const E = CASES.map(function () { return null; }); for (let i = 0; i < 4; i++) E[i] = mk(CASES[i]);
let mixed = 0, next = 4; const at = [50, 120, 200];
for (;;) {
  if (next < CASES.length && mixed >= at[next - 4]) { E[next] = mk(CASES[next]); next++; }
  if (mixed === 80 && typeof eng.makeRod.prewarm === 'function') eng.makeRod.prewarm();
  const cand = []; for (let i = 0; i < E.length; i++) if (E[i] && live(E[i])) cand.push(i);
  if (!cand.length) { if (next < CASES.length) { E[next] = mk(CASES[next]); next++; continue; } break; }
  const i = cand[Math.floor(rnd() * cand.length)], burst = 1 + Math.floor(rnd() * 3);
  for (let b = 0; b < burst && live(E[i]); b++) { one(E[i]); mixed++; }
}
let bad = 0;
CASES.forEach(function (c, i) { const t = E[i].h.digest('hex') + ':' + E[i].k, ok = t === solo[i]; if (!ok) bad++; console.log((c[0] + ':' + c[1]).padEnd(20), solo[i], ok ? 'interleaved = alone' : 'INTERLEAVED DIFFERS ' + t); });
console.log(bad ? 'INSTANCES ARE NOT INDEPENDENT (' + bad + ')' : 'ALL ' + CASES.length + ' INSTANCES INDEPENDENT', '| mixed steps', mixed);
process.exit(bad ? 1 : 0);
