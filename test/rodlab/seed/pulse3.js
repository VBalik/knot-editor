// «импульс толщины» в том виде, в каком он годится для кнопки Stir (опыт 4.39-exp; в приложение не встроен):
// покой при заданной толщине s → цель L/16 (туже не бывает ни у одного настоящего узла: длина верёвки трилистника 16.37) →
// набухание, пока оно идёт охотно: конец фазы — окружность (Ê < 1.3), ответ ядра (jammed / цель достигнута), рост sEff меньше
// GAIN за окно WIN шагов («ползёт») или предел шагов CAP → возврат к s → покой. Печатает Ê до и после, шаги, время, тип узла.
// Запуск: [TOP=16] [GAIN=0.02] [WIN=25] [CAP=шагов] [REPEAT=k — k импульсов подряд] node test/rodlab/seed/pulse3.js <лифт test/out/rodlab/*.json | форма {verts, ratio}> …
const fs=require('fs'), path=require('path');
const ROOT=path.resolve(__dirname,'../..'); const L=require(path.join(ROOT,'rodlab/lab.js')); const {makeRod}=require(process.env.ENGINE? path.resolve(process.env.ENGINE) : path.join(ROOT,'rodlab/engines/rod.js'));
const GAIN=+(process.env.GAIN||0.02), WIN=+(process.env.WIN||25), TOP=+(process.env.TOP||16);
for(const file of process.argv.slice(2)){
  const J=JSON.parse(fs.readFileSync(file,'utf8')); let x, s;
  if(J.x){ x=Float64Array.from(J.x); s=J.sTarget; } else { const V=J.verts; x=new Float64Array(3*V.length); V.forEach((v,i)=>{x[3*i]=v[0];x[3*i+1]=v[1];x[3*i+2]=v[2];}); }
  const N=x.length/3; let per=0; for(let i=0;i<N;i++){ const j=(i+1)%N; per+=Math.hypot(x[3*j]-x[3*i],x[3*j+1]-x[3*i+1],x[3*j+2]-x[3*i+2]); } if(!s) s=per/(J.ratio||1000);
  const CAP=+(process.env.CAP||Math.max(400, N));
  const inv0=L.knotInvariant(x); const rod=makeRod({x, sTarget:s}); let k0=0; while(!rod.done && k0<20000){ rod.step(); k0++; }
  const REP=+(process.env.REPEAT||1); let E0=L.normE(rod.x);
  for(let rep=0; rep<REP; rep++){ if(rep>0) E0=L.normE(rod.x);
  const t1=Date.now(); let k1=0, why='', ring=[rod.sEff], minClr=Infinity;
  if(per/TOP>rod.sEff*1.001){ rod.setTarget(per/TOP);
    while(k1<CAP){ rod.step(); k1++; ring.push(rod.sEff);
      if(k1%10===0){ if(L.normE(rod.x)<1.3){ why='circle'; break; } const c=L.clearance(rod.x, rod.sEff); const cv=(c.clear!==undefined? c.clear : c); if(cv<minClr) minClr=cv; }
      if(rod.done){ why=rod.reason; break; }
      if(k1>=WIN && ring[k1]<ring[k1-WIN]*(1+GAIN)){ why='creep'; break; } }
    if(!why) why='cap'; } else why='already thick';
  const fit=per/rod.sEff, Eup=L.normE(rod.x), t2=Date.now();
  rod.setTarget(s); let k2=0; while(!rod.done && k2<20000){ rod.step(); k2++; }
  const E1=L.normE(rod.x), ok=L.sameKnotInvariant(inv0, L.knotInvariant(rod.x)), c=L.clearance(rod.x, rod.sEff), cv=(c.clear!==undefined? c.clear : c);
  console.log(path.basename(file).padEnd(22),'N',String(N).padStart(4),'L/s',(per/s).toFixed(0).padStart(5),'| E0',E0.toFixed(4).padStart(9),'| up',String(k1).padStart(4),'st',why.padEnd(11),'to L/s',fit.toFixed(1).padStart(6),'E',Eup.toFixed(2).padStart(7),((t2-t1)/1000).toFixed(1).padStart(5)+'s','| back',String(k2).padStart(4),'st',(rod.reason||'?').padEnd(11),'E1',E1.toFixed(4).padStart(9),((Date.now()-t2)/1000).toFixed(1).padStart(5)+'s','| type',ok?'kept':'CHANGED','clear',cv.toFixed(5),'minClrUp',isFinite(minClr)?minClr.toFixed(4):'-', REP>1? '| pulse '+(rep+1)+'/'+REP+' crossings '+(L.knotInvariant(rod.x).crossings) : '');
  if(E1<1.3) break; }
}
