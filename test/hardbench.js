#!/usr/bin/env node
// Hard-unknot benchmark runner. Usage:
//  node hardbench.js --page <abs page> --set quick|full --jobs 3 --out <json> [--zone Z] [--env 'K=V,...']
const {spawn}=require('child_process'), fs=require('fs'), path=require('path');
const A={}; for(let i=2;i<process.argv.length;i+=2) A[process.argv[i].replace(/^--/,'')]=process.argv[i+1];
const page=A.page||'/home/user/kexp/index.html', set=A.set||'quick', jobs=+(A.jobs||3), outF=A.out||'out/bench/run.json';
const extra={}; (A.env||'').split(',').filter(Boolean).forEach(kv=>{ const k=kv.indexOf('='); extra[kv.slice(0,k)]=kv.slice(k+1); });
if(A.cfg) extra.PAGE_CFG=A.cfg;
const T=path.resolve(__dirname);
const cases=[]; const hk=(s)=>cases.push({name:'haken_s'+s, script:'hb_pdz.js', tmo:1500, env:{HK_FILE:'out/hard/gordian.json',HK_RUN:'1',HK_AUTO:'1',HK_CALM:'1',UK_STIR:'5',HK_SEED:String(s)}});
const dh=(s)=>cases.push({name:'dhaken_s'+s, script:'hb_imgauto.js', tmo:3600, env:{IK_IMG:'out/rg/dhaken.png',UK_STIR:'8',UK_BUD:'60000',HK_SEED:String(s)}});
const seeds=set==='full'?[1,2,3,4]:[1,2]; seeds.forEach(hk); (set==='full'?[1,2]:[1]).forEach(dh);
if(set==='full'){ // KL hard unknots, if generated: out/hard/kl_*.json
  try{ fs.readdirSync(path.join(T,'out/hard')).filter(f=>/^kl_.*\.json$/.test(f)&&f!=='kl_summary.json').slice(0,2).forEach(f=>cases.push({name:f.replace('.json',''), script:'hb_pdz.js', tmo:1500, env:{HK_FILE:'out/hard/'+f,HK_RUN:'1',HK_AUTO:'1',HK_CALM:'1',UK_STIR:'5',HK_SEED:'1'}})); }catch(e){} }
if(A.cases){ const w=A.cases.split(','); for(let i=cases.length-1;i>=0;i--) if(!w.includes(cases[i].name)) cases.splice(i,1); }
const results=[]; let next=0, running=0;
function run(c){ return new Promise(res=>{ const t0=Date.now(); let out='', err='';
  const p=spawn('node',['harness.js',c.script],{cwd:T,env:Object.assign({},process.env,{KNOT_PAGE:page},c.env,extra,A.zone?{UK_ZONE:A.zone}:{})});
  const to=setTimeout(()=>{p.kill('SIGKILL');},c.tmo*1000);
  p.stdout.on('data',d=>out+=d); p.stderr.on('data',d=>{err+=d; if(err.length>20000) err=err.slice(-10000);});
  p.on('close',()=>{ clearTimeout(to); const wall=+((Date.now()-t0)/1000).toFixed(1); let j=null;
    try{ j=JSON.parse(out.trim().split('\n').pop()); }catch(e){}
    const tr=(j&&j.tries)||[], last=tr[tr.length-1]||{};
    const r={case:c.name, ok:!!(j&&j.ok), timeout:!j&&wall>=c.tmo, wall, cpu:j&&j.sec!=null?j.sec:null, rounds:Math.max(0,tr.length-1), E:last.E!=null?last.E:null, cross:last.cross!=null?last.cross:null};
    if(!j) r.err=(err.slice(-300)||'no JSON output'); res(r); }); }); }
(async()=>{ await new Promise(done=>{ const pump=()=>{ while(running<jobs&&next<cases.length){ const c=cases[next++]; running++; run(c).then(r=>{ results.push(r); console.error(JSON.stringify(r)); running--; if(next>=cases.length&&running===0) done(); else pump(); }); } }; pump(); });
  const solved=results.filter(r=>r.ok).map(r=>r.wall).sort((a,b)=>a-b), med=solved.length?solved[Math.floor((solved.length-1)/2)]:null;
  const sum={page,set,zone:A.zone||null,env:extra,solved:solved.length,total:results.length,medianWallSolved:med};
  fs.mkdirSync(path.dirname(path.resolve(outF)),{recursive:true}); fs.writeFileSync(outF,JSON.stringify({summary:sum,results},null,1)); console.log(JSON.stringify(sum)); })();
