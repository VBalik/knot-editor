// «импульс толщины до упора»: покой при заданной толщине → набухание к недостижимой толщине (L/s = 3.3) с ранним концом
// Запуск: [CAP=шагов] [BUDGET_MS=мс на набухание] node test/rodlab/seed/pulse2.js <лифт test/out/rodlab/*.json или форма {verts, ratio}> …
// Результаты 4.39-exp — в PROMPT-v2.md (якоря ropelength и находка «импульс толщины»).
// на окружности (Ê < 1.3) или при jammed/пределе шагов → возврат к заданной толщине → покой. Сравнение Ê до и после.
const fs=require('fs'), path=require('path');
const ROOT=path.resolve(__dirname,'../..'); const L=require(path.join(ROOT,'rodlab/lab.js')); const {makeRod}=require(path.join(ROOT,'rodlab/engines/rod.js'));
const CAP=+(process.env.CAP||3000), BUDGET=+(process.env.BUDGET_MS||120000);
for(const file of process.argv.slice(2)){
  const J=JSON.parse(fs.readFileSync(file,'utf8')); let x, s;
  if(J.x){ x=Float64Array.from(J.x); s=J.sTarget; } else { const V=J.verts; x=new Float64Array(3*V.length); V.forEach((v,i)=>{x[3*i]=v[0];x[3*i+1]=v[1];x[3*i+2]=v[2];}); }
  const N=x.length/3; let per=0; for(let i=0;i<N;i++){ const j=(i+1)%N; per+=Math.hypot(x[3*j]-x[3*i],x[3*j+1]-x[3*i+1],x[3*j+2]-x[3*i+2]); } if(!s) s=per/(J.ratio||1000);
  const inv0=L.knotInvariant(x); const t0=Date.now(); const rod=makeRod({x, sTarget:s}); let k0=0; while(!rod.done && k0<20000){ rod.step(); k0++; }
  const E0=L.normE(rod.x), t1=Date.now(); rod.setTarget(per/3.3); let k1=0, early='';
  while(!rod.done && k1<CAP && Date.now()-t1<BUDGET){ rod.step(); k1++; if(k1%10===0 && L.normE(rod.x)<1.3){ early='circle'; break; } }
  const fit=per/rod.sEff, Eup=L.normE(rod.x), upWhy=early||(rod.done? rod.reason : (k1>=CAP? 'cap' : 'budget')), t2=Date.now();
  rod.setTarget(s); let k2=0; while(!rod.done && k2<20000){ rod.step(); k2++; }
  const E1=L.normE(rod.x), ok=L.sameKnotInvariant(inv0, L.knotInvariant(rod.x)), cl=L.clearance(rod.x, rod.sEff);
  console.log(path.basename(file).padEnd(22),'N',N,'L/s',(per/s).toFixed(0).padStart(5),'| P:',String(k0).padStart(5),'st E0',E0.toFixed(4),'| up:',String(k1).padStart(5),'st',upWhy.padEnd(11),'L/sEff',fit.toFixed(2).padStart(7),'E',Eup.toFixed(2).padStart(8),((t2-t1)/1000).toFixed(1)+'s','| back:',String(k2).padStart(5),'st',rod.reason,'E1',E1.toFixed(4),((Date.now()-t2)/1000).toFixed(1)+'s','| type kept',ok,'clear',(cl.clear!==undefined?cl.clear:cl).toFixed? (cl.clear!==undefined?cl.clear:cl).toFixed(5) : JSON.stringify(cl).slice(0,40));
}
