// настольный вид не изменился: прямоугольники всех видимых элементов интерфейса на двух страницах при нескольких размерах окна. node deskcmp.js <old> <new>
const { chromium } = require('playwright'); const path=require('path'), fs=require('fs');
(async()=>{ const [oldP, newP]=process.argv.slice(2); const ROOT='/home/user/knot-editor', three=fs.readFileSync(path.join(ROOT,'test/node_modules/three/build/three.min.js')), orbit=fs.readFileSync(path.join(ROOT,'test/node_modules/three/examples/js/controls/OrbitControls.js'));
  const b=await chromium.launch(); const sizes=(process.env.SIZES||'1280x800,1500x900,1920x1080,1024x768,700x600,601x900,900x480').split(',').map(s=>s.split('x').map(Number)); const out={};
  const snap=async(pg, W, H)=>{ const ctx=await b.newContext({viewport:{width:W,height:H}, deviceScaleFactor:1});
    await ctx.route('**/*', async route=>{ const u=route.request().url(); if(/three\.min\.js/.test(u)) return route.fulfill({status:200, contentType:'application/javascript', body:three}); if(/OrbitControls\.js/.test(u)) return route.fulfill({status:200, contentType:'application/javascript', body:orbit}); if(/^file:/.test(u)) return route.fallback(); return route.abort(); });
    const p=await ctx.newPage(); await p.goto('file://'+pg); await p.waitForFunction(()=>typeof randomKnot==='function' && !!document.getElementById('gl'), null, {timeout:60000}); await p.waitForTimeout(400);
    await p.evaluate(()=>{ let sd=7; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; const f=document.getElementById('randN'); f.value='30'; f.dispatchEvent(new Event('change',{bubbles:true})); document.getElementById('randKnot').click(); }); await p.waitForTimeout(500);
    const r=await p.evaluate(()=>{ const o={}; const all=[...document.querySelectorAll('#app, #app *')]; let k=0; for(const e of all){ const cs=getComputedStyle(e); if(cs.display==='none') continue; const b=e.getBoundingClientRect(); if(b.width<=0 && b.height<=0) continue; const id=(e.id||e.className||e.tagName)+'#'+(k++);
        o[id]=[b.left,b.top,b.width,b.height].map(v=>Math.round(v*100)/100).join(',')+'|'+cs.fontSize+'|'+cs.padding+'|'+cs.borderRadius+'|'+cs.order+'|'+cs.touchAction; } o.__canvas=[document.getElementById('draw').width, document.getElementById('draw').height, document.getElementById('gl').width, document.getElementById('gl').height].join(','); o.__v2=JSON.stringify(_v2); o.__n=crossings.length; return o; });
    await ctx.close(); return r; };
  for(const [W,H] of sizes){ const a=await snap(oldP, W, H), c=await snap(newP, W, H); const ks=[...new Set([...Object.keys(a), ...Object.keys(c)])]; const diff=[];
    for(const k of ks){ if(a[k]===c[k]) continue; const A=(a[k]||'').split('|'), C=(c[k]||'').split('|'); if(A.slice(0,5).join('|')===C.slice(0,5).join('|')) continue;   // touch-action — известная невидимая разница
      if(/appVer/.test(k)) continue; diff.push(k+': '+a[k]+'  →  '+c[k]); }
    out[W+'x'+H]={n:ks.length, diff:diff.slice(0,12), nDiff:diff.length}; }
  console.log(JSON.stringify(out,null,1)); await b.close(); })();
