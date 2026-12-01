// ДЕФЕКТ ЯДРА (найден 2026-12-01 после приёмки 4.39-exp): освобождённый узел не расслабляется — шаг по времени схлопывается.
// Путь: лифт rand30 → покой → setTarget(L/16) → набухание прервано, когда оно «ползёт» (рост sEff < 2 % за 25 шагов) →
// setTarget(s) → покой (Ê 30.23) → второй такой же импульс → setTarget(s): ядро делает два шага, затем линейное решение
// возвращает смещение ~1e154·δ (расходится внутренняя итерация при 0 активных контактов), шаги отвергаются по энергии,
// τ делится на 10 каждый шаг до пола 1e-9 и не возвращается; через 400–5000 шагов ползания — 'stalled' при Ê ≈ 75–80.
// СВЕЖЕЕ ядро из той же формы приходит к Ê 30.2338 за 250 шагов ('equilibrium'), то есть виновато состояние решателя.
// Чувствительно к мелочам: сброс в setTarget одних только delta/tauCap/tau помогает в одном прогоне и не помогает в другом.
// Запуск: node test/rodlab/seed/stall_after_settarget.js [DBG=3,9 — внутренняя трасса проб τ на этих шагах] [ENGINE=<путь к ядру>]
// Нужен лифт test/out/rodlab/rand30.json (cd test && node harness.js rodlab/dump_lifts.js). Признак исправления: 'end true equilibrium E 30.23…'.
const fs=require('fs'), path=require('path'); const L=require('../lab.js'); const {makeRod}=require(process.env.ENGINE? path.resolve(process.env.ENGINE) : '../engines/rod.js');
const J=JSON.parse(fs.readFileSync(path.join(__dirname,'../../out/rodlab/rand30.json'),'utf8')); const x=Float64Array.from(J.x), s=J.sTarget, N=x.length/3; let per=0; for(let i=0;i<N;i++){ const j=(i+1)%N; per+=Math.hypot(x[3*j]-x[3*i],x[3*j+1]-x[3*i+1],x[3*j+2]-x[3*i+2]); }
const rod=makeRod({x, sTarget:s}); const rest=(cap)=>{ let k=0; while(!rod.done && k<(cap||20000)){ rod.step(); k++; } return k; };
const up=()=>{ rod.setTarget(per/16); const ring=[rod.sEff]; let k=0; while(k<618){ rod.step(); k++; ring.push(rod.sEff); if(rod.done) break; if(k>=25 && ring[k]<ring[k-25]*1.02) break; } return k; };
rest(); console.log('rest0 E', L.normE(rod.x).toFixed(3)); console.log('up1', up(), 'L/s', (per/rod.sEff).toFixed(1)); rod.setTarget(s); console.log('back1', rest(), rod.reason, 'E', L.normE(rod.x).toFixed(3));
console.log('up2', up(), 'L/s', (per/rod.sEff).toFixed(1), 'E', L.normE(rod.x).toFixed(2));
rod.setTarget(s); const D=(process.env.DBG||'').split(',').map(Number);
for(let k=1;k<=6000 && !rod.done;k++){ if(rod._dbgT) rod._dbgT(D.length===2 && k>=D[0] && k<=D[1]); const i=rod.step(); if(k<=12 || k%100===0) console.log(k, 'moved', (i.moved/rod.L0).toExponential(2), 'delta', (i.delta/rod.L0).toExponential(2), 'dt', (+i.dt).toExponential(2), 'E', L.normE(rod.x).toFixed(3), 'contacts', i.contacts, 'rej', i.rejected, 'why', i.why||''); }
console.log('end', rod.done, rod.reason, 'E', L.normE(rod.x).toFixed(3), 'clear', (()=>{ const c=L.clearance(rod.x, rod.sEff); return (c.clear!==undefined? c.clear : c).toFixed(5); })());
