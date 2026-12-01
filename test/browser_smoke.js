// browser_smoke.js — дымовой тест кнопок Stir 1 / Stir 2 / Stir 3 в настоящем браузере (Playwright + Chromium, WebGL программный; 5.01-exp, дополнен в 5.02-exp).
// НЕ через harness.js:   node test/browser_smoke.js        (страница — index.html; BS_PAGE=<файл> — другая; нужен пакет playwright с Chromium:
// в облачной сессии он установлен заранее, на Mac — npm i playwright). Копия страницы с локальным three.js и снимки — в test/out/browser_smoke/.
// Шаги: загрузка → трилистник → Physics → финал → три кнопки видны и не горят → Stir 2 (горит, статус называет Stir 2, шаги идут) →
// Stir 3 (горят обе) → снова Stir 2 (горит только Stir 3) → Stir 3 (раунд кончается, P до «P done», кнопки не горят) → раунд до
// собственного конца → Stop посреди раунда → отладочные поля есть, изменённое значение переживает перезагрузку (localStorage) →
// нет ошибок консоли и страницы; снимки верхней панели с горящими кнопками (top_lit.png) и всего окна (full_lit.png), 1500×900.
'use strict';
const path=require('path'), fs=require('fs');
const { chromium }=require('playwright');
const ROOT=path.resolve(__dirname, '..'), DIR=path.join(ROOT, 'test/out/browser_smoke');
const SRC=process.env.BS_PAGE? path.resolve(process.env.BS_PAGE) : path.join(ROOT, 'index.html'), COPY=path.join(DIR, 'page.html');
const FIELDS=['s2n','s2a','s2z','s2w','s2v','s2b','s2l','s3n','s3a','s3w','s3v','s3b','s3l'];   // поля полосы отладки в порядке разметки
fs.mkdirSync(DIR, {recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r, ms));
(async ()=>{
  const out={page:path.basename(SRC), steps:{}, checks:{}}; const C=out.checks;
  // копия страницы: два тега three.js с CDN → локальные файлы стенда (браузер здесь до CDN может не достать)
  let html=fs.readFileSync(SRC, 'utf8'); const n0=html.length;
  html=html.replace('<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>', '<script src="file://'+path.join(ROOT, 'test/node_modules/three/build/three.min.js')+'"></script>')
           .replace('<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"></script>', '<script src="file://'+path.join(ROOT, 'test/node_modules/three/examples/js/controls/OrbitControls.js')+'"></script>');
  if(html.length===n0 || html.indexOf('cdnjs.cloudflare.com/ajax/libs/three.js')>=0 && /<script src="https:\/\/cdnjs/.test(html)) throw new Error('three.js script tags not found in the page');
  fs.writeFileSync(COPY, html);
  const browser=await chromium.launch({headless:true, args:['--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl']});
  const ctx=await browser.newContext({viewport:{width:1500, height:900}, deviceScaleFactor:1});
  const log={console:[], pageErrors:[], failed:[], dialogs:[]}; const t0=Date.now();
  const page=await ctx.newPage();
  page.on('console', m=>{ const t=m.type(); if(t==='error' || t==='warning') log.console.push({t:Date.now()-t0, type:t, text:m.text().slice(0,400)}); });
  page.on('pageerror', e=>{ log.pageErrors.push({t:Date.now()-t0, text:String(e && e.stack || e).slice(0,800)}); });
  page.on('requestfailed', r=>{ log.failed.push(r.url().slice(0,160)+' :: '+(r.failure() && r.failure().errorText)); });
  page.on('dialog', async d=>{ log.dialogs.push({t:Date.now()-t0, text:d.message().slice(0,300)}); try{ await d.dismiss(); }catch(e){} });
  const status=()=>page.evaluate(()=>document.getElementById('status').textContent);
  const waitStatus=async(re, ms)=>{ const t=Date.now(); let s=''; while(Date.now()-t<ms){ s=await status(); if(re.test(s)) return {ok:true, ms:Date.now()-t, s}; await sleep(100); } return {ok:false, ms:Date.now()-t, s}; };
  const btns=()=>page.evaluate(()=>['stir1','stir2','stir3'].map(id=>{ const b=document.getElementById(id), r=b.getBoundingClientRect(); return {id, hidden:b.hidden, shown:r.width>0 && r.height>0, on:b.classList.contains('on'), pressed:b.getAttribute('aria-pressed'), text:b.textContent, x:Math.round(r.left), y:Math.round(r.top), w:Math.round(r.width)}; }));
  const lit=b=>b.map(q=>(q.on && q.pressed==='true')? 1 : (!q.on && q.pressed==='false')? 0 : 9).join('');
  const vis=b=>b.map(q=>(!q.hidden && q.shown)? 1 : 0).join('');
  const setField=async(id, v)=>{ await page.fill('#'+id, String(v)); await page.press('#'+id, 'Enter'); await page.evaluate(id=>document.getElementById(id).blur(), id); };
  try{
    await page.goto('file://'+COPY); await page.waitForFunction(()=>typeof window.__stirDbg==='function' && !!document.getElementById('gl'), null, {timeout:60000}); await sleep(800);
    await page.evaluate(()=>{ try{ localStorage.removeItem('knotEditorSettings'); }catch(e){} }); await page.reload(); await page.waitForFunction(()=>typeof window.__stirDbg==='function', null, {timeout:60000}); await sleep(800);   // чистые настройки: умолчания страницы
    // --- загрузка: кнопки скрыты, отладочные поля на месте, с умолчаниями и подсказками
    const b0=await btns();
    const fields=await page.evaluate(F=>F.map(id=>{ const el=document.getElementById(id); return el? {id, value:el.value, type:el.type, title:(el.title||'').slice(0,60), min:el.min, max:el.max, vis:el.getBoundingClientRect().width>0} : {id, missing:true}; }), FIELDS);
    const strip=await page.evaluate(()=>{ const s=document.getElementById('stirDbg'), r=s.getBoundingClientRect(); return {text:s.textContent.replace(/\s+/g,' ').trim().slice(0,80), h:Math.round(r.height), w:Math.round(r.width), title:(s.title||'').slice(0,50)}; });
    out.steps.load={tag:await page.evaluate(()=>window.__buildTag), buttons:b0, fields, strip, cfg:await page.evaluate(()=>window.__stirCfg())};
    C.loadButtonsHidden=vis(b0)==='000' && lit(b0)==='000' && b0.map(q=>q.text).join('|')==='Stir 1|Stir 2|Stir 3';
    C.debugFields=fields.every(f=>!f.missing && f.type==='number' && f.vis && f.title.length>10) && fields.map(f=>f.value).join(',')==='4,10,0,0.05,0.25,1,40,3,10000,0.04,0.1,0,6' && /Stir debug/.test(strip.text) && /temporary/i.test(strip.text) && /Temporary/.test(strip.title);
    // --- трилистник → Physics → финал
    await setField('msN', 2); const built=await page.evaluate(()=>{ const b=document.querySelector('button.ex[data-knot="trefoil"]'); b.click(); return {crossings:crossings.length, det:knotDet, N, status:document.getElementById('status').textContent}; });   // пресеты в этой сборке скрыты стилем (display:none) — нажатие через DOM, как в прежних проверках
    out.steps.built=built; await sleep(300); await page.click('#play');
    const p1=await waitStatus(/^P done/, 180000); const b1=await btns(); out.steps.physics={ms:p1.ms, status:p1.s.slice(0,120), buttons:b1};
    C.afterPhysicsVisibleUnlit=p1.ok && vis(b1)==='111' && lit(b1)==='000';
    // --- поле отладки действует: груши медленнее (раунд дольше — успеть переключить методы на занятой машине)
    await setField('s2v', 0.02); const cfgSlow=await page.evaluate(()=>window.__stirCfg()); C.fieldApplies=cfgSlow.s2v===0.02;
    // --- Stir 2: горит, статус называет Stir 2, шаги идут
    await page.click('#stir2'); const s2=await waitStatus(/^S \(Stir 2: 4 pears on self-repulsion\) · round 1/, 20000); const b2=await btns();
    const st2a=await page.evaluate(()=>({step:stepCounter, i:_sw? _sw.i : -1, running, stir:!!_stir, pears:_sw? _sw.pears.length : -1, ext:!!_rodExt, mul:!!_rodMul, play:document.getElementById('play').textContent})); await sleep(700);
    const st2b=await page.evaluate(()=>({step:stepCounter, i:_sw? _sw.i : -1, E:_ePrev}));
    out.steps.stir2={status:s2.s, ms:s2.ms, buttons:b2, a:st2a, b:st2b};
    C.stir2Lit=s2.ok && lit(b2)==='010' && vis(b2)==='111' && st2a.running && st2a.stir && st2a.pears===4 && st2a.ext && !st2a.mul && st2a.play==='Stop';
    C.stir2StepsAdvance=st2b.i>st2a.i && st2a.i>=0;
    // --- Stir 3: горят обе
    await page.click('#stir3'); const s23=await waitStatus(/^S \(Stir 2\+3: 4 pears \+ 3 stiff waves ×10000 on self-repulsion\) · round 1/, 20000); const b23=await btns();
    const st23=await page.evaluate(()=>({w3:_sw? _sw.w3.length : -1, pears:_sw? _sw.pears.length : -1, mul:!!_rodMul, ext:!!_rodExt, dbg:window.__stirDbg().lit}));
    out.steps.stir23={status:s23.s, buttons:b23, st:st23}; C.stir23BothLit=s23.ok && lit(b23)==='011' && st23.w3===3 && st23.pears===4 && st23.mul && st23.ext;
    // снимки с двумя горящими кнопками: панель 3D с полосой отладки и всё окно
    const rect=await page.evaluate(()=>{ const tb=document.querySelector('#right .topbar').getBoundingClientRect(), sd=document.getElementById('stirDbg').getBoundingClientRect(); return {x:Math.floor(tb.left)-6, y:Math.floor(tb.top)-6, width:Math.ceil(Math.max(tb.width, sd.width))+12, height:Math.ceil(sd.bottom-tb.top)+12}; });
    await page.screenshot({path:path.join(DIR, 'top_lit.png'), clip:rect}); await page.screenshot({path:path.join(DIR, 'full_lit.png')});
    const layout=await page.evaluate(()=>{ const tb=document.querySelector('#right .topbar'), kids=[...tb.children].filter(e=>{ const r=e.getBoundingClientRect(); return r.width>0 && r.height>0; }), r=tb.getBoundingClientRect();
      const rowsOf=els=>{ const m=els.map(e=>{ const q=e.getBoundingClientRect(); return q.top+q.height/2; }).sort((a,b)=>a-b); let n=m.length? 1 : 0; for(let i=1;i<m.length;i++) if(m[i]-m[i-1]>8) n++; return n; };   // строка — середины элементов в пределах 8 px (зажжённая кнопка утоплена на 1 px)
      const rows=rowsOf(kids), right=Math.max(...kids.map(e=>e.getBoundingClientRect().right));
      const sd=document.getElementById('stirDbg'), sk=[...sd.children], sm=rowsOf(sk), sr=sd.getBoundingClientRect();
      const pane=document.getElementById('right').getBoundingClientRect();
      return {topbar:{h:Math.round(r.height), w:Math.round(r.width), rows, kidsRight:Math.round(right), right:Math.round(r.right)}, strip:{h:Math.round(sr.height), rows:sm, right:Math.round(sr.right), kidsRight:Math.round(Math.max(...sk.map(e=>e.getBoundingClientRect().right)))}, pane:{left:Math.round(pane.left), right:Math.round(pane.right)},
        docW:document.documentElement.scrollWidth, winW:innerWidth, docH:document.documentElement.scrollHeight, winH:innerHeight}; });
    out.steps.layout=layout;
    C.layoutFits=layout.topbar.rows===1 && layout.topbar.kidsRight<=layout.topbar.right && layout.strip.rows<=2 && layout.strip.kidsRight<=layout.strip.right && layout.strip.right<=layout.pane.right && layout.docW<=layout.winW && layout.docH<=layout.winH;
    // --- снова Stir 2: горит только Stir 3
    await page.click('#stir2'); const s3=await waitStatus(/^S \(Stir 3: 3 stiff waves ×10000\) · round 1/, 20000); const b3=await btns();
    const st3=await page.evaluate(()=>({pears:_sw? _sw.pears.length : -1, w3:_sw? _sw.w3.length : -1, ext:!!_rodExt, mul:!!_rodMul, running}));
    out.steps.stir3only={status:s3.s, buttons:b3, st:st3}; C.onlyStir3Lit=s3.ok && lit(b3)==='001' && st3.pears===0 && st3.w3===3 && !st3.ext && st3.mul && st3.running;
    // --- Stir 3: раунд кончается обычным путём, P до «P done», кнопки не горят
    await page.click('#stir3'); const afterRel=await page.evaluate(()=>({stir:!!_stir, sw:!!_sw, ext:!!_rodExt, mul:!!_rodMul, noAuto:_stirNoAuto, lit:window.__stirDbg().lit}));
    const pEnd=await waitStatus(/^P done \(round 1 after S\)/, 120000); const b4=await btns();
    out.steps.release={after:afterRel, status:pEnd.s, ms:pEnd.ms, buttons:b4};
    C.releaseEndsRound=!afterRel.stir && !afterRel.sw && !afterRel.ext && !afterRel.mul && afterRel.noAuto && afterRel.lit.length===0 && pEnd.ok && /\(Stir 2\+3\) done \(\d+ steps\)/.test(pEnd.s) && lit(b4)==='000' && vis(b4)==='111';
    // --- раунд до собственного конца (быстрые волны: обход за N/2 шагов), затем P; автоповтора у трилистника нет
    await setField('s3v', 2); await page.click('#stir3'); const sN=await waitStatus(/^S \(Stir 3: /, 20000); const bN=await btns(); const pN=await waitStatus(/^P done \(round 2 after S\)/, 120000); const bN2=await btns();
    out.steps.natural={start:sN.s, lit:lit(bN), end:pN.s, ms:pN.ms, buttons:bN2}; C.naturalEnd=sN.ok && lit(bN)==='001' && pN.ok && /S: stiff waves ×3 \(Stir 3\) done \(\d+ steps\)/.test(pN.s) && lit(bN2)==='000' && vis(bN2)==='111';
    // --- Stop посреди раунда — отмена
    await setField('s3v', 0.05); await page.click('#stir1'); await waitStatus(/^S \(Stir 1: stiff window ×10000 under self-repulsion\) · round 3/, 20000); await page.click('#stir3'); const sC=await waitStatus(/^S \(Stir 1\+3: /, 20000); const bC=await btns();
    await page.click('#play'); const sX=await status(); const bX=await btns(); const stX=await page.evaluate(()=>({stir:!!_stir, running, ext:!!_rodExt, mul:!!_rodMul, play:document.getElementById('play').textContent, round:_spRound}));
    out.steps.cancel={mid:sC.s, litMid:lit(bC), status:sX, buttons:bX, st:stX}; C.cancel=sC.ok && lit(bC)==='101' && sX==='S cancelled · Physics runs P from this shape' && lit(bX)==='000' && vis(bX)==='111' && !stX.stir && !stX.running && !stX.ext && !stX.mul && stX.play==='Physics' && stX.round===2;
    // --- первый кадр после нажатия (в браузере старт раунда отложен на кадр): второе нажатие в той же задаче — раунд стартует сразу с двумя методами
    const ff=await page.evaluate(()=>{ document.getElementById('stir2').click(); const a={mode:_stir? _stir.mode : null, sw:!!_sw, lit:window.__stirDbg().lit, status:document.getElementById('status').textContent}; document.getElementById('stir3').click();
      return {a, b:{mode:_stir? _stir.mode : null, sw:!!_sw, lit:window.__stirDbg().lit, status:document.getElementById('status').textContent, btn:['stir1','stir2','stir3'].map(id=>document.getElementById(id).classList.contains('on')? 1 : 0).join('')}}; });
    const sFF=await waitStatus(/^S \(Stir 2\+3: /, 20000); const ffSet=await page.evaluate(()=>_sw? {set0:window.__stirDbg().sw.set0, pears:_sw.pears.length, w3:_sw.w3.length, vg:_sw.vg} : null);
    await page.click('#play'); const sFFc=await status(); out.steps.firstFrame={clicks:ff, status:sFF.s, set:ffSet, cancelled:sFFc};
    C.firstFrame=ff.a.mode==='remap?' && !ff.a.sw && ff.a.lit.join()==='2' && ff.a.status==='S (Stir 2) · starting…' && ff.b.mode==='remap?' && !ff.b.sw && ff.b.lit.join()==='2,3' && ff.b.btn==='011' && ff.b.status==='S (Stir 2+3) · starting…' &&
      sFF.ok && !!ffSet && ffSet.set0.join()==='2,3' && ffSet.pears===4 && ffSet.w3===3 && ffSet.vg===0.02 && /^S cancelled/.test(sFFc);
    // --- во время P кнопки скрыты и нажатие не действует
    const dP=await page.evaluate(()=>{ document.getElementById('play').click(); const b=()=>['stir1','stir2','stir3'].map(id=>document.getElementById(id).hidden? 1 : 0).join(''); const r={running, hid:b(), step0:stepCounter};
      document.getElementById('stir2').click(); r.afterClick={stir:!!_stir, running, lit:window.__stirDbg().lit, armed:window.__stirDbg().armed}; return r; });   // Physics и сразу нажатие Stir 2 в той же задаче: P уже идёт — кнопки скрыты, нажатие не действует
    const pP=await waitStatus(/^P done/, 120000); const bP2=await btns(); out.steps.duringP={st:dP, end:pP.s.slice(0,80), buttonsAfter:bP2};
    C.hiddenDuringP=dP.running && dP.hid==='111' && !dP.afterClick.stir && dP.afterClick.running && dP.afterClick.lit.length===0 && dP.afterClick.armed.length===0 && pP.ok && vis(bP2)==='111' && lit(bP2)==='000';
    // --- груши без фонового самоотталкивания (bg 0): статус без «on self-repulsion», сила груш включена; Stop — отмена
    await setField('s2b', 0); await page.click('#stir2'); const sB=await waitStatus(/^S \(Stir 2: 4 pears\) · round \d+/, 20000);
    const stB=await page.evaluate(()=>({ext:!!_rodExt, mul:!!_rodMul, kind:_rpKind, pears:_sw? _sw.pears.length : -1})); await page.click('#play'); const sBc=await status(); await setField('s2b', 1);
    out.steps.noBackground={status:sB.s, st:stB, cancelled:sBc}; C.pearsWithoutBackground=sB.ok && stB.ext && !stB.mul && stB.kind===2 && stB.pears===4 && /^S cancelled/.test(sBc);
    // --- 5.02-exp: волны Stir 3 под самоотталкиванием (bg 1): статус называет фон, сила включена; Stop — отмена
    await setField('s3b', 1); await page.click('#stir3'); const sG=await waitStatus(/^S \(Stir 3: 3 stiff waves ×10000 on self-repulsion\) · round \d+/, 20000);
    const stG=await page.evaluate(()=>({ext:!!_rodExt, mul:!!_rodMul, kind:_rpKind, w3:_sw? _sw.w3.length : -1})); await page.click('#play'); const sGc=await status(); await setField('s3b', 0);
    out.steps.stir3Background={status:sG.s, st:stG, cancelled:sGc}; C.stir3OnSelfRepulsion=sG.ok && stG.ext && stG.mul && stG.kind===1 && stG.w3===3 && /^S cancelled/.test(sGc);
    // --- 5.02-exp (наблюдение владельца в 5.01-exp: «после Stir 3 по кругу тривиального узла бежит волна»): раунд Stir 3 на уже распутанном узле кончается сам — «тень» нити без самопересечений
    const unk=await page.evaluate(()=>{ let s=4711; const rnd=()=>{ s=(Math.imul(s,1103515245)+12345)&0x7fffffff; return s/0x7fffffff; };
      const wig=(K)=>{ const A=[], B=[]; for(let k=1;k<=K;k++){ const w=0.8/Math.pow(k,0.55); A.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); B.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); }
        const M=900, pts=[]; for(let i=0;i<M;i++){ const t=2*Math.PI*i/M; let x=Math.cos(t), y=Math.sin(t); for(let k=1;k<=K;k++){ x+=A[k-1][0]*Math.cos(k*t+A[k-1][1]); y+=B[k-1][0]*Math.cos(k*t+B[k-1][1]); } pts.push({x,y}); } return pts; };
      document.getElementById('clear').onclick(); let best=null;
      for(let K=3;K<=12;K++){ s=4711; raw=fitToCanvas(wig(K), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, true); const nc=crossings.length; if(!best || Math.abs(nc-14)<Math.abs(best.nc-14)) best={K, nc}; }
      s=4711; raw=fitToCanvas(wig(best.K), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, false);
      for(const c of crossings){ c.over=(c.sA<c.sB)? 'A':'B'; c.pending=false; } updateCrossInfo(); updateKnotType(); return {nc:crossings.length, det:knotDet, isUnknot}; });   // нисходящая диаграмма — заведомо тривиальный узел (как в test/unknot.js)
    await sleep(300); await page.click('#play'); const pU=await waitStatus(/^P done/, 180000); const eU=await page.evaluate(()=>({E:normE(), free:shadowFree()}));
    await setField('s3v', 0.1); await page.click('#stir3'); const sU=await waitStatus(/^P done \(round \d+ after S\)/, 60000); const mU=/\(Stir 3\) (untangled|loosened) the knot \((\d+) steps\)/.exec(sU.s);
    const stU=await page.evaluate(()=>({stir:!!_stir, running, mul:!!_rodMul, ext:!!_rodExt, E:normE()})); const bU=await btns();
    out.steps.stir3OnUnknot={knot:unk, physics:pU.s.slice(0,90), before:eU, status:sU.s, ms:sU.ms, steps:mU? +mU[2] : null, st:stU, buttons:bU};
    C.stir3EndsOnUntangledKnot=unk.isUnknot && pU.ok && eU.free===true && sU.ok && !!mU && +mU[2]<=200 && !stU.stir && !stU.running && !stU.mul && !stU.ext && stU.E<1.05 && lit(bU)==='000' && vis(bU)==='111';
    // --- изменённое значение переживает перезагрузку
    await setField('s2n', 6); await setField('s3a', 2500); await setField('s2w', 7);   // 7 — вне пределов: поле и значение встают на 0.5
    const beforeReload=await page.evaluate(()=>({cfg:window.__stirCfg(), s2w:document.getElementById('s2w').value, ls:JSON.parse(localStorage.getItem('knotEditorSettings')||'{}')}));
    await page.reload(); await page.waitForFunction(()=>typeof window.__stirDbg==='function', null, {timeout:60000}); await sleep(600);
    const afterReload=await page.evaluate(F=>({cfg:window.__stirCfg(), vals:F.map(id=>document.getElementById(id).value), msN:document.getElementById('msN').value}), FIELDS);
    out.steps.reload={before:beforeReload, after:afterReload};
    C.settingsSurviveReload=beforeReload.cfg.s2n===6 && beforeReload.cfg.s3a===2500 && beforeReload.cfg.s2w===0.5 && beforeReload.s2w==='0.5' && beforeReload.ls.s2n===6 && afterReload.cfg.s2n===6 && afterReload.cfg.s3a===2500 && afterReload.cfg.s2w===0.5 && afterReload.cfg.s2v===0.02 && afterReload.cfg.s3v===0.1 &&
      afterReload.vals.join(',')==='6,10,0,0.5,0.02,1,40,3,2500,0.04,0.1,0,6' && afterReload.msN==='2';
    await page.evaluate(()=>{ try{ localStorage.removeItem('knotEditorSettings'); }catch(e){} });
  }catch(e){ out.error=String(e && e.stack || e).slice(0,1500); try{ await page.screenshot({path:path.join(DIR, 'fail.png')}); }catch(_){} }
  // страница после каждого конца счёта молча шлёт телеметрию дев-серверу http://127.0.0.1:8742 (serve.py); здесь он не запущен, и браузер пишет в консоль
  // «Failed to load resource: net::ERR_CONNECTION_REFUSED» — так же ведёт себя базовая страница (см. base_control). Эти сообщения считаются отдельно
  const errs=log.console.filter(m=>m.type==='error'), teleFail=log.failed.filter(u=>/127\.0\.0\.1:8742\/save-telemetry/.test(u)).length, teleErr=errs.filter(m=>/Failed to load resource: net::ERR_CONNECTION_REFUSED/.test(m.text)).length;
  out.errors={console:errs.length, telemetryServerRefused:teleErr, failedTelemetryRequests:teleFail, other:errs.filter(m=>!/Failed to load resource: net::ERR_CONNECTION_REFUSED/.test(m.text)), otherFailed:log.failed.filter(u=>!/127\.0\.0\.1:8742\/save-telemetry/.test(u)), warnings:log.console.filter(m=>m.type==='warning').length};
  out.log=log; C.noErrors=!out.error && log.pageErrors.length===0 && log.dialogs.length===0 && out.errors.other.length===0 && out.errors.otherFailed.length===0 && teleErr<=teleFail;
  out.ok=Object.values(C).length>=19 && Object.values(C).every(Boolean);
  await browser.close();
  console.log(JSON.stringify(out));
})().catch(e=>{ console.error('SMOKE ERROR', e && e.stack || e); process.exit(1); });
