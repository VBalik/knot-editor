// застрявшее состояние: седло или настоящий минимум? старт из сохранённой формы с шумом разной амплитуды
// Запуск: node test/rodlab/seed/saddle_probe.js <форма.json {verts}> <L/s> [амплитуды шума в L0 через запятую] [семена]
// Узел Гёрица, застрявший при Ê 11.93: шум до 0.2·L0 возвращает ту же форму — это устойчивый минимум, а не седло.
const fs=require('fs'), path=require('path');
const ROOT=path.resolve(__dirname,'../..'); const L=require(path.join(ROOT,'rodlab/lab.js')); const {makeRod}=require(path.join(ROOT,'rodlab/engines/rod.js'));
const file=process.argv[2], ratio=+process.argv[3]||1000, amps=(process.argv[4]||'0,0.01,0.05,0.2,0.5').split(',').map(Number), seeds=(process.argv[5]||'1,2,3').split(',').map(Number);
const J=JSON.parse(fs.readFileSync(file,'utf8')); const V=J.verts||null; const N=V.length; const x0=new Float64Array(3*N); for(let i=0;i<N;i++){ x0[3*i]=V[i][0]; x0[3*i+1]=V[i][1]; x0[3*i+2]=V[i][2]; }
let per=0; for(let i=0;i<N;i++){ const j=(i+1)%N; per+=Math.hypot(x0[3*j]-x0[3*i],x0[3*j+1]-x0[3*i+1],x0[3*j+2]-x0[3*i+2]); } const L0=per/N, s=per/ratio;
function run(x, maxSteps){ const rod=makeRod({x, sTarget:s}); let info=null, t0=Date.now(); for(let k=0;k<maxSteps && !rod.done;k++) info=rod.step(); return {E:+L.normE(rod.x).toFixed(4), steps:info?info.step:0, reason:rod.reason, done:rod.done, ms:Date.now()-t0, x:rod.x}; }
console.log('file',path.basename(file),'N',N,'L/s',ratio,'E0',L.normE(x0).toFixed(4));
for(const a of amps){ const row=[]; for(const sd of (a===0?[0]:seeds)){ const rnd=L.mulberry32(1000+sd); const x=Float64Array.from(x0); if(a>0) for(let i=0;i<3*N;i++) x[i]+=a*L0*(2*rnd()-1); const r=run(x, 20000); row.push(r.E+' ('+r.steps+' st, '+r.reason+')'); } console.log('noise',a,'L0 →',row.join(' | ')); }
