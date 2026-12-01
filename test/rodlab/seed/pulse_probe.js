// «импульс толщины»: из застрявшего покоя набухнуть до L/s = R2 (или до jammed), затем вернуться к исходной толщине
// Запуск: node test/rodlab/seed/pulse_probe.js <форма.json {verts:[[x,y,z]…]}> <L/s заданной толщины> <L/s импульсов через запятую> [предел шагов]
// Форму пишут `HK_SAVE=<json>` (pdknot.js) и `UK_SAVE=<префикс>` (unknot.js). Результаты 4.39-exp — в PROMPT-v2.md.
const fs=require('fs'), path=require('path');
const ROOT=path.resolve(__dirname,'../..'); const L=require(path.join(ROOT,'rodlab/lab.js')); const {makeRod}=require(path.join(ROOT,'rodlab/engines/rod.js'));
const file=process.argv[2], ratio=+process.argv[3]||1000, pulses=(process.argv[4]||'100,50,30,20').split(',').map(Number), CAP=+(process.argv[5]||6000);
const J=JSON.parse(fs.readFileSync(file,'utf8')); const V=J.verts; const N=V.length; const x0=new Float64Array(3*N); for(let i=0;i<N;i++){ x0[3*i]=V[i][0]; x0[3*i+1]=V[i][1]; x0[3*i+2]=V[i][2]; }
let per=0; for(let i=0;i<N;i++){ const j=(i+1)%N; per+=Math.hypot(x0[3*j]-x0[3*i],x0[3*j+1]-x0[3*i+1],x0[3*j+2]-x0[3*i+2]); } const s=per/ratio;
const inv0=L.knotInvariant? L.knotInvariant(x0) : null;
function toRest(rod, cap){ let info=null, k=0; for(;k<cap && !rod.done;k++) info=rod.step(); return {k, info}; }
for(const R2 of pulses){ const t0=Date.now(); const rod=makeRod({x:Float64Array.from(x0), sTarget:s}); toRest(rod, 2000);
  rod.setTarget(per/R2); const a=toRest(rod, CAP); const eUp=L.normE(rod.x), fitUp=rod.sEff/(per/R2), reasonUp=rod.reason, doneUp=rod.done;
  rod.setTarget(s); const b=toRest(rod, CAP); const E=L.normE(rod.x);
  const same=(L.sameKnotInvariant && inv0)? L.sameKnotInvariant(inv0, L.knotInvariant(rod.x)) : '?';
  console.log(path.basename(file),'pulse to L/s',R2,': up',a.k,'st', reasonUp||('notdone:'+doneUp),'fit',fitUp.toFixed(3),'E',eUp.toFixed(3),'| back',b.k,'st',rod.reason,'E',E.toFixed(4), 'typeKept',same, ((Date.now()-t0)/1000).toFixed(1)+'s'); }
