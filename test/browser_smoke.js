// browser_smoke.js — дымовой тест кнопок Stir 1 / Stir 2 в настоящем браузере (Playwright + Chromium, WebGL программный; 5.01-exp, дополнен в 5.02-exp и 5.03-exp:
// кнопки Stir не прячутся, а гаснут, и действуют прямо во время P; строка статуса в две части; запятая и стрелки в полях отладки).
// 5.07-exp: Stir 3 убран по слову владельца — кнопок две, в полосе отладки только поля Stir 2; сценарии, где нажимался Stir 3, переписаны на Stir 1 / Stir 2
// (совместная работа двух методов и переключение на ходу, свой конец раунда, конец раунда на распутанном узле), проверка фона волн Stir 3 заменена проверкой
// «при горящем Stir 1 фон самоотталкивания есть и у груш с bg 0»; заодно проверяется, что #stir3 и полей s3* на странице нет.
// НЕ через harness.js:   node test/browser_smoke.js        (страница — index.html; BS_PAGE=<файл> — другая; нужен пакет playwright с Chromium:
// в облачной сессии он установлен заранее, на Mac — npm i playwright). Копия страницы с локальным three.js и снимки — в test/out/browser_smoke/.
// Шаги: загрузка → трилистник → Physics → финал → две кнопки видны и не горят → Stir 2 (горит, статус называет Stir 2, шаги идут) →
// Stir 1 (горят обе) → снова Stir 1 (горит только Stir 2) → Stir 2 (раунд кончается, P до «P done», кнопки не горят) → раунд Stir 2 до
// собственного конца → Stir 1+2 и Stop посреди раунда → первый кадр → Stir во время P → груши без фона и с Stir 1 → раунд Stir 2 на
// распутанном узле кончается сам → запятая, стрелки, вставка → изменённое значение переживает перезагрузку (localStorage) →
// нет ошибок консоли и страницы; снимки верхней панели с горящими кнопками (top_lit.png) и всего окна (full_lit.png), 1500×900.
// 5.04-exp: вид 3D за размером узла — кольцо радиуса 66 (распутанный узел Хакена) видно целиком (ring66.png), кадр идёт за раздувающимся узлом и не сбрасывает зум (unknot_ring.png).
'use strict';
const path=require('path'), fs=require('fs');
const { chromium }=require('playwright');
const ROOT=path.resolve(__dirname, '..'), DIR=path.join(ROOT, 'test/out/browser_smoke');
const SRC=process.env.BS_PAGE? path.resolve(process.env.BS_PAGE) : path.join(ROOT, 'index.html'), COPY=path.join(DIR, 'page.html');
const FIELDS=['s2n','s2a','s2z','s2w','s2v','s2b','s2l','s2p','s2j'];   // поля полосы отладки в порядке разметки (5.07-exp: только Stir 2; s2j — груши по требованию)
const GONE=['stir3','s3n','s3a','s3w','s3v','s3b','s3l'];   // 5.07-exp: убраны вместе со Stir 3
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
  const btns=()=>page.evaluate(()=>['stir1','stir2'].map(id=>{ const b=document.getElementById(id), r=b.getBoundingClientRect(); return {id, hidden:b.hidden, disabled:b.disabled, shown:r.width>0 && r.height>0, on:b.classList.contains('on'), pressed:b.getAttribute('aria-pressed'), text:b.textContent, x:Math.round(r.left), y:Math.round(r.top), w:Math.round(r.width)}; }));
  const lit=b=>b.map(q=>(q.on && q.pressed==='true')? 1 : (!q.on && q.pressed==='false')? 0 : 9).join('');
  const vis=b=>b.map(q=>(!q.hidden && q.shown && !q.disabled)? 1 : 0).join('');   // 5.03-exp: «доступна» — на месте и не погашена (кнопки больше не прячутся)
  const xs=b=>b.map(q=>q.x+':'+q.w).join(',');
  const setField=async(id, v)=>{ await page.fill('#'+id, String(v)); await page.press('#'+id, 'Enter'); await page.evaluate(id=>document.getElementById(id).blur(), id); };
  try{
    await page.goto('file://'+COPY); await page.waitForFunction(()=>typeof window.__stirDbg==='function' && !!document.getElementById('gl'), null, {timeout:60000}); await sleep(800);
    await page.evaluate(()=>{ try{ localStorage.removeItem('knotEditorSettings'); }catch(e){} }); await page.reload(); await page.waitForFunction(()=>typeof window.__stirDbg==='function', null, {timeout:60000}); await sleep(800);   // чистые настройки: умолчания страницы
    // --- загрузка: кнопки на месте, но погашены; отладочные поля на месте, с умолчаниями и подсказками
    const b0=await btns();
    const fields=await page.evaluate(F=>F.map(id=>{ const el=document.getElementById(id); return el? {id, value:el.value, type:el.type, title:(el.title||'').slice(0,60), min:el.min, max:el.max, vis:el.getBoundingClientRect().width>0} : {id, missing:true}; }), FIELDS);
    const strip=await page.evaluate(()=>{ const s=document.getElementById('stirDbg'), r=s.getBoundingClientRect(); return {text:s.textContent.replace(/\s+/g,' ').trim().slice(0,80), h:Math.round(r.height), w:Math.round(r.width), title:(s.title||'').slice(0,50)}; });
    const gone=await page.evaluate(G=>({left:G.filter(id=>!!document.getElementById(id)), inputs:document.querySelectorAll('#stirDbg input').length, stirBtns:[...document.querySelectorAll('button.stir')].map(b=>b.id).join(','), dbgButtons:window.__stirDbg().buttons.length}), GONE);
    out.steps.load={tag:await page.evaluate(()=>window.__buildTag), buttons:b0, fields, strip, gone, cfg:await page.evaluate(()=>window.__stirCfg())};
    C.loadButtonsDisabled=vis(b0)==='00' && b0.every(q=>q.shown && !q.hidden && q.disabled) && lit(b0)==='00' && b0.map(q=>q.text).join('|')==='Stir 1|Stir 2' && gone.stirBtns==='stir1,stir2' && gone.dbgButtons===2 && gone.left.length===0;
    // --- 5.03-exp (разбор): погашенная кнопка под курсором выглядит так же, как без него (раньше пропадала заливка и появлялось свечение — подпись почти не читалась)
    { const look=()=>page.evaluate(()=>{ const b=document.getElementById('stir1'), c=getComputedStyle(b); return {bg:c.backgroundImage, filter:c.filter, border:c.borderTopColor, shadow:c.boxShadow, hover:b.matches(':hover'), disabled:b.disabled}; });
      await page.mouse.move(5, 5); await sleep(350); const dim0=await look(); const r=await page.evaluate(()=>{ const q=document.getElementById('stir1').getBoundingClientRect(); return {x:q.left+q.width/2, y:q.top+q.height/2}; });
      await page.mouse.move(r.x, r.y); await sleep(350); const dim1=await look(); await page.mouse.move(5, 5); await sleep(100);
      out.steps.disabledHover={idle:dim0, hover:dim1}; C.disabledHoverSame=dim0.disabled && !dim0.hover && dim1.hover && /gradient/.test(dim0.bg) && dim0.bg===dim1.bg && dim0.filter===dim1.filter && dim0.border===dim1.border && dim0.shadow===dim1.shadow; }
    C.debugFields=fields.every(f=>!f.missing && f.type==='number' && f.vis && f.title.length>10) && fields.map(f=>f.value).join(',')==='4,10,0,0.05,0.25,1,40,1,1' && gone.inputs===FIELDS.length && JSON.stringify(Object.keys(out.steps.load.cfg).sort())===JSON.stringify(FIELDS.slice().sort()) && /Stir debug/.test(strip.text) && /temporary/i.test(strip.text) && /Temporary/.test(strip.title);
    // --- трилистник → Physics → финал
    await setField('msN', 2); const built=await page.evaluate(()=>{ const b=document.querySelector('button.ex[data-knot="trefoil"]'); b.click(); return {crossings:crossings.length, det:knotDet, N, status:document.getElementById('status').textContent}; });   // пресеты в этой сборке скрыты стилем (display:none) — нажатие через DOM, как в прежних проверках
    out.steps.built=built; await sleep(300); const bBuilt=await btns(); await page.click('#play');
    // 5.03-exp: строка статуса в две части — слова сверху, числа снизу в ячейках постоянной ширины: пока состав ячеек тот же, их левые края и правые края значений не двигаются
    const stat={sigs:{}, n:0}; let bRun=null;
    for(let q=0;q<240;q++){ const v=await page.evaluate(()=>{ const nums=document.getElementById('stNums'), full=document.getElementById('status'), fr=full.getBoundingClientRect();   // опрос каждые 15 мс: на быстрой машине вся попытка трилистника — доли секунды
        return {running, full:full.textContent, fullW:fr.width, text:document.getElementById('stText').textContent, hidden:nums.hidden, cells:[...nums.querySelectorAll('.c')].map(c=>{ const r=c.getBoundingClientRect(), w=c.querySelector('.v').getBoundingClientRect(); return {l:(c.querySelector('.l')||{}).textContent||'', v:c.querySelector('.v').textContent, x:r.left, vr:w.right}; })}; });
      if(v.running && v.cells.length){ if(!bRun) bRun=await btns(); const sig=v.cells.map(c=>c.l).join('|'), g=stat.sigs[sig]||(stat.sigs[sig]={n:0, x:v.cells.map(c=>[c.x,c.x]), vr:v.cells.map(c=>[c.vr,c.vr]), vals:new Set(), sample:v});
        g.n++; v.cells.forEach((c,i)=>{ g.x[i][0]=Math.min(g.x[i][0],c.x); g.x[i][1]=Math.max(g.x[i][1],c.x); g.vr[i][0]=Math.min(g.vr[i][0],c.vr); g.vr[i][1]=Math.max(g.vr[i][1],c.vr); }); g.vals.add(v.cells.map(c=>c.v).join(' ')); stat.n++; }
      if(!v.running && /^P done/.test(v.full)) break; await sleep(15); }
    const sg=Object.values(stat.sigs); out.steps.statusView={samples:stat.n, groups:sg.map(g=>({n:g.n, distinct:g.vals.size, labels:g.sample.cells.map(c=>c.l), text:g.sample.text, full:g.sample.full, drift:Math.max(...g.x.map(a=>a[1]-a[0]), ...g.vr.map(a=>a[1]-a[0]))}))};
    C.statusTwoParts=stat.n>=3 && sg.length>=1 && sg.every(g=>g.sample.fullW<=2 && /^P \(Physics\)/.test(g.sample.text) && !/\d%|step \d|E \d/.test(g.sample.text) && g.sample.cells.some(c=>c.l==='E') && g.sample.cells.some(c=>c.l==='motion') && Math.max(...g.x.map(a=>a[1]-a[0]), ...g.vr.map(a=>a[1]-a[0]))<0.05) && sg.some(g=>g.vals.size>=2);   // числа менялись (не меньше двух разных наборов значений при одном составе ячеек), а ячейки стояли
    const p1=await waitStatus(/^P done/, 180000); const b1=await btns(); out.steps.physics={ms:p1.ms, status:p1.s.slice(0,120), buttons:b1};
    const endView=await page.evaluate(()=>({text:document.getElementById('stText').textContent, hidden:document.getElementById('stNums').hidden, full:document.getElementById('status').textContent}));
    C.statusAtRest=p1.ok && endView.hidden && endView.text===endView.full && /^P done/.test(endView.text);
    C.afterPhysicsVisibleUnlit=p1.ok && vis(b1)==='11' && lit(b1)==='00';
    C.buttonsStayPut=!!bRun && xs(bBuilt)===xs(b0) && xs(bRun)===xs(b0) && xs(b1)===xs(b0) && vis(bRun)==='11';   // 5.03-exp: кнопки Stir стоят на одном месте до счёта, во время P и после него (раньше появлялись и исчезали, а кнопка Physics меняла ширину — соседи прыгали под курсором); во время P одной нитью они доступны
    // --- 5.07-exp: ГРУШИ ПО ТРЕБОВАНИЮ (поле J, s2j). Трилистник в покое, умолчания страницы (J 1, фон bg 1). У трилистника в покое пряди касаются
    //     (пары на расстоянии одного зазора — ближе JAM.d = 1.5 зазора), поэтому первые сотни шагов множитель груш между 0 и 1; самоотталкивание
    //     разводит пряди, сглаженная доля близких пар падает ниже JAM.r1 — множитель W.jamG = 0, груши стоят, в статусе «· pears idle» (на прогоне
    //     5.07-exp — около 800-го шага из ~1040 шагов обхода при v 0.25). J 0, набранный в поле посреди раунда, выключает правило (jam.g null, пометки нет,
    //     груши толкают в полную силу); J 1 снова — первая же доля берётся как есть (пряди уже разошлись) — пометка и нулевой множитель возвращаются.
    //     Тонкость времени: при стоящих грушах трилистник под простым самоотталкиванием быстро замирает, и прежний сторож раунда (stirStalled: раз в 400
    //     шагов, ни одна вершина не сдвинулась на 1 % радиуса) кончает раунд «stopped, knot stalled». Поэтому опрос — внутри страницы каждые 4 мс, и в тот же
    //     миг, когда груши встали, страница замедляет их ход до 0.01 (тем же путём, что поле s2v, — иначе обход при 0.25 кончает раунд) и ставит фокус
    //     в поле J; тест сразу набирает 0 с клавиатуры (выделить всё, цифра, Tab — событие change). Конец — Stop внутри страницы в момент второго «idle», затем P до покоя.
    { const jamPoll=(want, i0, ms)=>page.evaluate(([want, i0, ms])=>new Promise(res=>{ const t0=performance.now();
        (function poll(){ const d=window.__stirDbg(), j=(d.sw && d.sw.jam)? d.sw.jam : null, full=document.getElementById('status').textContent, words=document.getElementById('stText').textContent;
          const r={g:j? j.g : undefined, rho:j? j.rho : undefined, n:j? j.n : -1, idle:j? j.idle : -1, i:_sw? _sw.i : -1, stir:!!_stir, full:full.slice(0,140), words:words.slice(0,140), ms:Math.round(performance.now()-t0)};
          const hit=want!=='off'? (r.g===0 && r.i>i0 && /pears idle/.test(words) && /pears idle/.test(full)) : (r.g===null && r.rho===null && r.i>i0+2 && !/pears idle/.test(full) && !/pears idle/.test(words));
          if(hit){ r.ok=true;
            if(want==='idle1'){ const el=document.getElementById('s2v'); el.value='0.01'; el.onchange(); r.slowed=window.__stirCfg().s2v; document.getElementById('s2j').focus(); r.focus=document.activeElement.id; }
            if(want==='idle2'){ document.getElementById('play').click(); r.stopped=document.getElementById('status').textContent.slice(0,80); r.stirAfter=!!_stir; }
            res(r); return; }
          if(!_stir || performance.now()-t0>ms){ r.ok=false; res(r); return; } setTimeout(poll, 4); })(); }), [want, i0, ms]);
      const typeJ=async(v, focus)=>{ if(focus) await page.focus('#s2j'); await page.keyboard.press('Control+A'); await page.keyboard.type(String(v)); await page.keyboard.press('Tab');
        return page.evaluate(()=>({cfg:window.__stirCfg().s2j, val:document.getElementById('s2j').value, i:_sw? _sw.i : -1, stir:!!_stir, focused:document.activeElement && document.activeElement.id})); };
      const jl=await page.evaluate(()=>{ const el=document.getElementById('s2j'), lb=el.closest('label'); return {label:lb? lb.textContent.trim() : null, title:el.title, cfg:window.__stirCfg(), jam:window.__jamCfg()}; });
      await page.click('#stir2'); const jA=await jamPoll('idle1', -1, 30000);
      const t0=await typeJ(0, false); const jB=await jamPoll('off', t0.i, 20000);
      const t1=await typeJ(1, true); const jC=await jamPoll('idle2', t1.i, 20000);
      await page.waitForFunction(()=>!running && !_stir, null, {timeout:180000}).catch(()=>{});
      const jX=await status(); await setField('s2v', 0.25); let jP={ok:true, s:jX};
      if(!/^P done/.test(jX)){ await page.click('#play'); jP=await waitStatus(/^P done/, 180000); }   // после Stop — P до покоя (если раунд кончился сам, P уже прошла)
      const bJ=await btns();
      out.steps.pearsOnDemand={field:{label:jl.label, title:jl.title.slice(0,120)}, cfg0:{s2j:jl.cfg.s2j, s2b:jl.cfg.s2b, s2v:jl.cfg.s2v}, jam:jl.jam, idle:jA, typed0:t0, off:jB, typed1:t1, back:jC, afterStop:jX, rest:jP.s.slice(0,100)};
      C.pearsOnDemand=jl.label==='J' && /on demand/.test(jl.title) && jl.cfg.s2j===1 && jl.cfg.s2b===1 && jl.cfg.s2v===0.25 &&
        jA.ok && jA.n>=2 && jA.idle>=1 && jA.idle<jA.n && jA.slowed===0.01 && jA.focus==='s2j' && /^S \(Stir 2: 4 pears on self-repulsion\) · round 1 · pears idle$/.test(jA.words) && /^S \(Stir 2: 4 pears on self-repulsion\) · round 1 · pears idle · /.test(jA.full) &&   // первый шаг — в полную силу (idle < n), потом груши встали
        t0.cfg===0 && t0.val==='0' && t0.stir && jB.ok && jB.stir && t1.cfg===1 && t1.val==='1' && t1.stir && jC.ok && jC.stir && jC.idle>jB.idle && jC.n>jB.n &&
        /^S cancelled/.test(jC.stopped||'') && jC.stirAfter===false && /^S cancelled/.test(jX) && jP.ok && lit(bJ)==='00' && vis(bJ)==='11'; }
    // --- поле отладки действует: груши медленнее (раунд дольше — успеть переключить методы на занятой машине)
    // 5.07-exp: сценарии ниже до «груш без фона» держат долгий раунд Stir 2 на трилистнике — им нужны ДЕЙСТВУЮЩИЕ груши: при J 1 они на трилистнике встают
    // (см. pearsOnDemand), узел под простым самоотталкиванием замирает, и сторож stirStalled кончает раунд через 1200 шагов. Поэтому J 0 — явно, полем; J 1 возвращается перед грушами без фона
    await setField('s2j', 0); await setField('s2v', 0.01); const cfgSlow=await page.evaluate(()=>window.__stirCfg()); C.fieldApplies=cfgSlow.s2v===0.01 && cfgSlow.s2n===4 && cfgSlow.s2j===0;   // 5.07-exp: самый медленный ход груш — обход трилистника (N≈260) в 26 тысяч шагов: раунд держит Stir 2, пока тест переключает кнопки и снимает экран. Окно Stir 1 (0.1 вершины за шаг, поля скорости нет) проходит свой обход за ~2600 шагов — секунды; закончивший обход метод горит дальше, пока свои обходы не пройдут остальные
    // --- Stir 2: горит, статус называет Stir 2, шаги идут
    await page.click('#stir2'); const s2=await waitStatus(/^S \(Stir 2: 4 pears on self-repulsion\) · round 1/, 20000); const b2=await btns();
    const st2a=await page.evaluate(()=>({step:stepCounter, i:_sw? _sw.i : -1, running, stir:!!_stir, pears:_sw? _sw.pears.length : -1, ext:!!_rodExt, mul:!!_rodMul, play:document.getElementById('play').textContent})); await sleep(700);
    const st2b=await page.evaluate(()=>({step:stepCounter, i:_sw? _sw.i : -1, E:_ePrev})); C.buttonsStayPutInRound=xs(b2)===xs(b0);
    out.steps.stir2={status:s2.s, ms:s2.ms, buttons:b2, a:st2a, b:st2b};
    C.stir2Lit=s2.ok && lit(b2)==='01' && vis(b2)==='11' && st2a.running && st2a.stir && st2a.pears===4 && st2a.ext && !st2a.mul && st2a.play==='Stop';
    C.stir2StepsAdvance=st2b.i>st2a.i && st2a.i>=0;
    // --- Stir 1 посреди раунда Stir 2: горят обе, действуют оба метода (окно жёсткости и груши)
    await page.click('#stir1'); const s12=await waitStatus(/^S \(Stir 1\+2: stiff window ×10000 under self-repulsion \+ 4 pears\) · round 1/, 20000); const b12=await btns();
    const st12=await page.evaluate(()=>({w1:_sw? _sw.waves.length : -1, pears:_sw? _sw.pears.length : -1, mul:!!_rodMul, ext:!!_rodExt, dbg:window.__stirDbg().lit, on:_sw? _sw.on.slice() : null}));
    out.steps.stir12={status:s12.s, buttons:b12, st:st12}; C.stir12BothLit=s12.ok && lit(b12)==='11' && st12.w1===1 && st12.pears===4 && st12.mul && st12.ext && st12.dbg.join()==='1,2';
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
    // --- снова Stir 1: горит только Stir 2 (окно исчезло — жёсткость обычная, груши и фон остались). 5.07-exp: раньше здесь гасили Stir 2 и оставался Stir 3 с медленными волнами;
    //     оставить один Stir 1 нельзя — его окно успевает пройти свой обход за время снимков, и раунд кончается раньше нажатия
    await page.click('#stir1'); const s1=await waitStatus(/^S \(Stir 2: 4 pears on self-repulsion\) · round 1/, 20000); const b1o=await btns();
    const st1=await page.evaluate(()=>({pears:_sw? _sw.pears.length : -1, w1:_sw? _sw.waves.length : -1, ext:!!_rodExt, mul:!!_rodMul, kind:_rpKind, running, lit:window.__stirDbg().lit}));
    out.steps.stir2only={status:s1.s, buttons:b1o, st:st1}; C.stir1OffStir2Stays=s1.ok && lit(b1o)==='01' && st1.pears===4 && st1.w1===0 && st1.ext && !st1.mul && st1.kind===3 && st1.running && st1.lit.join()==='2';
    // --- Stir 2: раунд кончается обычным путём, P до «P done», кнопки не горят
    await page.click('#stir2'); const afterRel=await page.evaluate(()=>({stir:!!_stir, sw:!!_sw, ext:!!_rodExt, mul:!!_rodMul, noAuto:_stirNoAuto, lit:window.__stirDbg().lit}));
    const pEnd=await waitStatus(/^P done \(round 1 after S\)/, 120000); const b4=await btns();
    out.steps.release={after:afterRel, status:pEnd.s, ms:pEnd.ms, buttons:b4};
    C.releaseEndsRound=!afterRel.stir && !afterRel.sw && !afterRel.ext && !afterRel.mul && afterRel.noAuto && afterRel.lit.length===0 && pEnd.ok && /\(Stir 1\+2\) released \(\d+ steps\)/.test(pEnd.s) && lit(b4)==='00' && vis(b4)==='11';
    // --- раунд до собственного конца (быстрые груши: обход за N/2 шагов, у трилистника — один обход), затем P; автоповтора у трилистника нет
    await setField('s2v', 2);
    // статус раунда и вид кнопок снимаются одним опросом внутри страницы (каждые 4 мс): на быстрой машине весь раунд — 131 шаг — короче, чем два обращения теста к странице подряд
    const capN=page.evaluate(()=>new Promise(res=>{ const t0=performance.now(); (function poll(){ const st=document.getElementById('status').textContent;
      if(/^S \(Stir 2: /.test(st)){ res({ok:true, s:st, lit:['stir1','stir2'].map(id=>{ const b=document.getElementById(id); return (b.classList.contains('on') && b.getAttribute('aria-pressed')==='true')? 1 : 0; }).join('')}); return; }
      if(performance.now()-t0>20000){ res({ok:false, s:st, lit:''}); return; } setTimeout(poll, 4); })(); }));
    await page.click('#stir2'); const sN=await capN; const bN=sN.lit; const pN=await waitStatus(/^P done \(round 2 after S\)/, 120000); const bN2=await btns();
    out.steps.natural={start:sN.s, lit:bN, end:pN.s, ms:pN.ms, buttons:bN2}; C.naturalEnd=sN.ok && bN==='01' && pN.ok && /S: pears ×4 on self-repulsion \(Stir 2\) done \(\d+ steps\)/.test(pN.s) && lit(bN2)==='00' && vis(bN2)==='11';
    // --- Stop посреди раунда — отмена
    await setField('s2v', 0.01); await page.click('#stir1'); await waitStatus(/^S \(Stir 1: stiff window ×10000 under self-repulsion\) · round 3/, 20000); await page.click('#stir2'); const sC=await waitStatus(/^S \(Stir 1\+2: /, 20000); const bC=await btns();
    await page.click('#play'); const sX=await status(); const bX=await btns(); const stX=await page.evaluate(()=>({stir:!!_stir, running, ext:!!_rodExt, mul:!!_rodMul, play:document.getElementById('play').textContent, round:_spRound}));
    out.steps.cancel={mid:sC.s, litMid:lit(bC), status:sX, buttons:bX, st:stX}; C.cancel=sC.ok && lit(bC)==='11' && sX==='S cancelled · Physics runs P from this shape' && lit(bX)==='00' && vis(bX)==='11' && !stX.stir && !stX.running && !stX.ext && !stX.mul && stX.play==='Physics' && stX.round===2;
    // --- первый кадр после нажатия (в браузере старт раунда отложен на кадр): второе нажатие в той же задаче — раунд стартует сразу с двумя методами
    const ff=await page.evaluate(()=>{ document.getElementById('stir2').click(); const a={mode:_stir? _stir.mode : null, sw:!!_sw, lit:window.__stirDbg().lit, status:document.getElementById('status').textContent}; document.getElementById('stir1').click();
      return {a, b:{mode:_stir? _stir.mode : null, sw:!!_sw, lit:window.__stirDbg().lit, status:document.getElementById('status').textContent, btn:['stir1','stir2'].map(id=>document.getElementById(id).classList.contains('on')? 1 : 0).join('')}}; });
    const sFF=await waitStatus(/^S \(Stir 1\+2: /, 20000); const ffSet=await page.evaluate(()=>_sw? {set0:window.__stirDbg().sw.set0, pears:_sw.pears.length, w1:_sw.waves.length, vg:_sw.vg, lead:_sw.lead} : null);
    await page.click('#play'); const sFFc=await status(); out.steps.firstFrame={clicks:ff, status:sFF.s, set:ffSet, cancelled:sFFc};
    C.firstFrame=ff.a.mode==='remap?' && !ff.a.sw && ff.a.lit.join()==='2' && ff.a.status==='S (Stir 2) · starting…' && ff.b.mode==='remap?' && !ff.b.sw && ff.b.lit.join()==='1,2' && ff.b.btn==='11' && ff.b.status==='S (Stir 1+2) · starting…' &&
      sFF.ok && !!ffSet && ffSet.set0.join()==='1,2' && ffSet.pears===4 && ffSet.w1===1 && ffSet.lead===2 && ffSet.vg===0.01 && /^S cancelled/.test(sFFc);   // ведущий — Stir 2: груши при 0.01 вершины за шаг идут свой обход дольше окна Stir 1 (0.1)
    // --- 5.03-exp: во время P кнопки доступны, нажатие накладывает эффект на идущую физику (Stop не нужен); отпустили — физика идёт дальше до покоя
    const dP=await page.evaluate(()=>{ document.getElementById('play').click(); const b=()=>['stir1','stir2'].map(id=>{ const q=document.getElementById(id); return (q.hidden || q.disabled)? 1 : 0; }).join(''); const r={running, off:b(), round0:_spRound};
      document.getElementById('stir2').click(); r.afterClick={stir:!!_stir, lit:window.__stirDbg().lit, round:_spRound}; return r; });   // Physics и сразу нажатие Stir 2 в той же задаче: P уже идёт — раунд стартует с её формы
    const sP=await waitStatus(/^S \(Stir 2: /, 20000); await sleep(400); const stP=await page.evaluate(()=>({running, stir:!!_stir, ext:!!_rodExt, i:_sw? _sw.i : -1})); const bP1=await btns();
    await page.click('#stir2'); const relP=await page.evaluate(()=>({stir:!!_stir, running, ext:!!_rodExt}));
    const pP=await waitStatus(/^P done \(round \d+ after S\)/, 120000); const bP2=await btns(); out.steps.duringP={st:dP, round:sP.s.slice(0,80), mid:stP, released:relP, end:pP.s.slice(0,160), buttonsAfter:bP2};
    C.stirOverRunningPhysics=dP.running && dP.off==='00' && dP.afterClick.stir && dP.afterClick.lit.join()==='2' && dP.afterClick.round===dP.round0+1 && sP.ok && stP.running && stP.stir && stP.ext && stP.i>0 && lit(bP1)==='01' &&
      !relP.stir && !relP.ext && pP.ok && /\(Stir 2\) released \(\d+ steps\)/.test(pP.s) && vis(bP2)==='11' && lit(bP2)==='00';
    // --- груши без фонового самоотталкивания (bg 0): статус без «on self-repulsion», сила груш включена (список пар — груш без фона, kind 2)
    await setField('s2j', 1); await setField('s2b', 0); await page.click('#stir2'); const sB=await waitStatus(/^S \(Stir 2: 4 pears\) · round \d+/, 20000);
    await sleep(300); const stB=await page.evaluate(()=>({ext:!!_rodExt, mul:!!_rodMul, kind:_rpKind, pears:_sw? _sw.pears.length : -1, jam:window.__stirDbg().sw && window.__stirDbg().sw.jam, s2j:window.__stirCfg().s2j, status:document.getElementById('status').textContent.slice(0,120)}));   // 5.07-exp: без фона правило «груши по требованию» не действует (jam.g null, пометки «pears idle» нет) — груши здесь толкают при J 1 не случайно, а по правилу
    // 5.07-exp (вместо проверки фона волн Stir 3): зажгли Stir 1 в том же раунде — фон самоотталкивания включается и у груш с bg 0 (kind 3), окно жёсткости действует; Stop — отмена
    await page.click('#stir1'); const sG=await waitStatus(/^S \(Stir 1\+2: stiff window ×10000 under self-repulsion \+ 4 pears\) · round \d+/, 20000);
    const stG=await page.evaluate(()=>({ext:!!_rodExt, mul:!!_rodMul, kind:_rpKind, pears:_sw? _sw.pears.length : -1, w1:_sw? _sw.waves.length : -1, lit:window.__stirDbg().lit}));
    await page.click('#play'); const sBc=await status(); await setField('s2b', 1);
    out.steps.noBackground={status:sB.s, st:stB, withStir1:{status:sG.s, st:stG}, cancelled:sBc}; C.pearsWithoutBackground=sB.ok && stB.ext && !stB.mul && stB.kind===2 && stB.pears===4 && stB.s2j===1 && !!stB.jam && stB.jam.g===null && stB.jam.rho===null && !/pears idle/.test(stB.status) && /^S cancelled/.test(sBc);
    C.stir1BringsBackground=sG.ok && stG.ext && stG.mul && stG.kind===3 && stG.pears===4 && stG.w1===1 && stG.lit.join()==='1,2';
    // --- 5.02-exp (наблюдение владельца в 5.01-exp: «после Stir 3 по кругу тривиального узла бежит волна»): раунд на уже распутанном узле кончается сам — «тень» нити без самопересечений
    //     (5.07-exp: Stir 3 нет — то же правило проверяется на грушах Stir 2: у тривиального узла им положено 40 обходов и пробы Physics, но раунд кончается сразу)
    const unk=await page.evaluate(()=>{ let s=4711; const rnd=()=>{ s=(Math.imul(s,1103515245)+12345)&0x7fffffff; return s/0x7fffffff; };
      const wig=(K)=>{ const A=[], B=[]; for(let k=1;k<=K;k++){ const w=0.8/Math.pow(k,0.55); A.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); B.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); }
        const M=900, pts=[]; for(let i=0;i<M;i++){ const t=2*Math.PI*i/M; let x=Math.cos(t), y=Math.sin(t); for(let k=1;k<=K;k++){ x+=A[k-1][0]*Math.cos(k*t+A[k-1][1]); y+=B[k-1][0]*Math.cos(k*t+B[k-1][1]); } pts.push({x,y}); } return pts; };
      document.getElementById('clear').onclick(); let best=null;
      for(let K=3;K<=12;K++){ s=4711; raw=fitToCanvas(wig(K), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, true); const nc=crossings.length; if(!best || Math.abs(nc-14)<Math.abs(best.nc-14)) best={K, nc}; }
      s=4711; raw=fitToCanvas(wig(best.K), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, false);
      for(const c of crossings){ c.over=(c.sA<c.sB)? 'A':'B'; c.pending=false; } updateCrossInfo(); updateKnotType(); return {nc:crossings.length, det:knotDet, isUnknot}; });   // нисходящая диаграмма — заведомо тривиальный узел (как в test/unknot.js)
    await sleep(300); await page.click('#play'); const pU=await waitStatus(/^P done/, 180000); const eU=await page.evaluate(()=>({E:normE(), free:shadowFree()}));
    await setField('s2v', 0.1); await page.click('#stir2'); const sU=await waitStatus(/^P done \(round \d+ after S\)/, 60000); const mU=/\(Stir 2\) (untangled|loosened) the knot \((\d+) steps\)/.exec(sU.s);
    const stU=await page.evaluate(()=>({stir:!!_stir, running, mul:!!_rodMul, ext:!!_rodExt, E:normE()})); const bU=await btns();
    out.steps.stir2OnUnknot={knot:unk, physics:pU.s.slice(0,90), before:eU, status:sU.s, ms:sU.ms, steps:mU? +mU[2] : null, st:stU, buttons:bU};
    C.stir2EndsOnUntangledKnot=unk.isUnknot && pU.ok && eU.free===true && sU.ok && !!mU && +mU[2]<=200 && !stU.stir && !stU.running && !stU.mul && !stU.ext && stU.E<1.05 && lit(bU)==='00' && vis(bU)==='11';
    // --- 5.03-exp: запятая в дробном поле вводит точку (раньше браузер её отбрасывал: «0,07» становилось 7 и упиралось в предел); стрелка ↑ шагает на 0.01, а не на единицу,
    //     в поле зоны Z — на 0.5 (5.07-exp: прежде здесь был множитель Stir 3 с шагом в тысячу)
    await page.fill('#s2w', ''); await page.type('#s2w', '0,07'); await page.press('#s2w', 'Enter'); const comma=await page.evaluate(()=>({cfg:window.__stirCfg().s2w, val:document.getElementById('s2w').value}));
    await page.focus('#s2w'); await page.press('#s2w', 'ArrowUp'); const arrow=await page.evaluate(()=>({cfg:window.__stirCfg().s2w, val:document.getElementById('s2w').value, step:document.getElementById('s2w').step}));
    await page.focus('#s2z'); await page.press('#s2z', 'ArrowUp'); const arrowM=await page.evaluate(()=>({cfg:window.__stirCfg().s2z, val:document.getElementById('s2z').value})); await page.evaluate(()=>document.activeElement && document.activeElement.blur()); await setField('s2z', 0); await setField('s2w', 0.05);
    // вставка из буфера «0,05» — тоже 0.05 (разбор 5.03: вставлялось «005»)
    await page.fill('#s2w', ''); await page.focus('#s2w'); const pasted=await page.evaluate(()=>{ const el=document.getElementById('s2w'), dt=new DataTransfer(); dt.setData('text/plain', '0,05'); const ev=new ClipboardEvent('paste', {clipboardData:dt, bubbles:true, cancelable:true}); const notPrevented=el.dispatchEvent(ev); return {prevented:!notPrevented, val:el.value}; });
    await page.press('#s2w', 'Enter'); const paste=await page.evaluate(()=>({cfg:window.__stirCfg().s2w, val:document.getElementById('s2w').value}));
    await setField('s2w', 0.05);
    out.steps.fieldKeys={comma, arrow, arrowM, pasted, paste}; C.commaAndArrows=comma.cfg===0.07 && comma.val==='0.07' && Math.abs(arrow.cfg-0.08)<1e-12 && arrow.step==='0.01' && arrowM.cfg===0.5 && arrowM.val==='0.5' && pasted.prevented && paste.cfg===0.05 && paste.val==='0.05';
    // --- изменённое значение переживает перезагрузку
    await setField('s2n', 6); await setField('s2a', 250); await setField('s2w', 7);   // 7 — вне пределов: поле и значение встают на 0.5
    const beforeReload=await page.evaluate(()=>({cfg:window.__stirCfg(), s2w:document.getElementById('s2w').value, ls:JSON.parse(localStorage.getItem('knotEditorSettings')||'{}')}));
    await page.reload(); await page.waitForFunction(()=>typeof window.__stirDbg==='function', null, {timeout:60000}); await sleep(600);
    const afterReload=await page.evaluate(F=>({cfg:window.__stirCfg(), vals:F.map(id=>document.getElementById(id).value), msN:document.getElementById('msN').value}), FIELDS);
    out.steps.reload={before:beforeReload, after:afterReload};
    C.settingsSurviveReload=beforeReload.cfg.s2n===6 && beforeReload.cfg.s2a===250 && beforeReload.cfg.s2w===0.5 && beforeReload.s2w==='0.5' && beforeReload.ls.s2n===6 && beforeReload.ls.s2a===250 && beforeReload.ls.s2z===undefined && beforeReload.ls.s2l===undefined && beforeReload.ls.s2p===undefined && beforeReload.ls.s2j===undefined &&
      GONE.every(id=>!(id in beforeReload.ls)) && afterReload.cfg.s2n===6 && afterReload.cfg.s2a===250 && afterReload.cfg.s2w===0.5 && afterReload.cfg.s2v===0.1 && afterReload.cfg.s2z===0 &&
      afterReload.vals.join(',')==='6,250,0,0.5,0.1,1,40,1,1' && afterReload.cfg.s2j===1 && afterReload.msN==='2';   // в настройках только изменённые поля (s2z вернули к умолчанию — его там нет); s2v 0.1 — с раунда на распутанном узле
    await page.evaluate(()=>{ try{ localStorage.removeItem('knotEditorSettings'); }catch(e){} });
    // --- 5.04-exp: ВИД 3D ЗА РАЗМЕРОМ УЗЛА (жалоба владельца: «После Stir узел плохо визуализируется, масштабирование скачет в процессе»).
    // (а) кольцо размером с распутанный узел Хакена (длина 416, радиус 66) при Thick. 1 видно ЦЕЛИКОМ: у каждой из 72 точек кольца на снимке есть пиксели нити
    //     (до 5.04 дальняя плоскость камеры стояла на 200 при расстоянии камеры 240 — оставалось 22 точки из 72), пол и тень — в масштабе узла;
    { await page.evaluate(()=>{ const el=document.getElementById('thick'); el.value='1'; el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); }); await sleep(300);
      await page.evaluate(()=>{ const a=[], R=66.2, n=906; for(let i=0;i<n;i++){ const t=2*Math.PI*i/n; a.push([R*Math.cos(t), R*Math.sin(t)*Math.sin(0.5), R*Math.sin(t)*Math.cos(0.5)]); } window.__knotSetVerts(a); }); await sleep(1200);
      const m=await page.evaluate(()=>{ const cv=document.getElementById('gl'), r=cv.getBoundingClientRect(); camera.updateMatrixWorld(); const pts=[], n=verts.length;
        for(let k=0;k<72;k++){ const v=verts[Math.floor(k*n/72)].clone().project(camera); pts.push({x:r.left+(v.x+1)/2*r.width, y:r.top+(1-v.y)/2*r.height}); }
        const sc=keyLight.shadow.camera; return {pts, rect:{x:r.left, y:r.top, w:r.width, h:r.height}, camD:camera.position.length(), near:camera.near, far:camera.far, R:knotRadius(), phys:tubeRadius, drawn:tubeMesh.geometry.parameters.radius, floor:floor.scale.x, grid:grid.scale.x, shadow:sc.right, view:window.__viewCfg()}; });
      const png=path.join(DIR, 'ring66.png'); await page.screenshot({path:png}); const PNG=require(path.join(ROOT, 'test/node_modules/pngjs')).PNG, img=PNG.sync.read(fs.readFileSync(png)); let seen=0, off=0;
      for(const q of m.pts){ if(q.x<m.rect.x+4 || q.x>m.rect.x+m.rect.w-4 || q.y<m.rect.y+4 || q.y>m.rect.y+m.rect.h-4){ off++; continue; } let best=0;
        for(let dy=-4;dy<=4;dy++) for(let dx=-4;dx<=4;dx++){ const X=Math.round(q.x)+dx, Y=Math.round(q.y)+dy; if(X<0 || Y<0 || X>=img.width || Y>=img.height) continue; const o=4*(Y*img.width+X), sat=img.data[o+1]-Math.max(img.data[o], img.data[o+2]); if(sat>best) best=sat; }
        if(best>=18) seen++; }
      out.steps.bigRing={camD:+m.camD.toFixed(1), near:+m.near.toFixed(3), far:+m.far.toFixed(1), R:+m.R.toFixed(1), phys:+m.phys.toFixed(4), drawn:+m.drawn.toFixed(4), floor:+m.floor.toFixed(2), grid:+m.grid.toFixed(2), shadow:+m.shadow.toFixed(1), seen, offscreen:off};
      C.bigRingWhole=off===0 && seen===72 && m.far>=m.camD+m.R && m.near<m.camD-m.R && Math.abs(m.floor-m.R/5)<0.01*m.floor && Math.abs(m.grid-m.floor)<1e-9 && m.shadow>=1.9*m.R && m.drawn>2*m.phys && Math.abs(m.drawn-m.view.minR*m.R)<1e-6; }
    // (б) кадр идёт за узлом и НЕ сбрасывает зум пользователя: тривиальный узел в 40 пересечений за несколько секунд P раздувается в кольцо вчетверо больше исходного;
    //     зум ×0.6, заданный до счёта, цел после него (до 5.04 первый же рывок кадра возвращал расстояние по умолчанию), узел в кадре, в конце кадр — точно по узлу
    { await setField('msN', 1);
      const ub=await page.evaluate(()=>{ let _s=3; const rnd=()=>{ _s=(Math.imul(_s,1103515245)+12345)&0x7fffffff; return _s/0x7fffffff; };
        const wig=(K)=>{ const A=[], B=[]; for(let k=1;k<=K;k++){ const w=0.8/Math.pow(k,0.55); A.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); B.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); } const M=Math.max(900, Math.min(24000, 20*K*K)), pts=[];
          for(let i=0;i<M;i++){ const t=2*Math.PI*i/M; let x=Math.cos(t), y=Math.sin(t); for(let k=1;k<=K;k++){ x+=A[k-1][0]*Math.cos(k*t+A[k-1][1]); y+=B[k-1][0]*Math.cos(k*t+B[k-1][1]); } pts.push({x, y}); } return pts; };
        _smoothCap=3000; raw=fitToCanvas(wig(24), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, false); for(const c of crossings){ c.over=(c.sA<c.sB)? 'A':'B'; c.pending=false; }   // нисходящие проходы — тривиальный узел (как в test/unknot.js)
        updateCrossInfo(); updateKnotType(); renderDraw(); return {nc:crossings.length, det:knotDet, isUnknot, R0:knotRadius()}; }); await sleep(500);
      await page.evaluate(()=>{ camera.position.multiplyScalar(0.6); window.__vrec=[]; const f=()=>{ let R=0; for(const v of verts){ const d=v.length(); if(d>R) R=d; } const w=window.__viewCfg(); window.__vrec.push([camera.position.length(), R, w.fitD, running? 1 : 0, camera.far]); window.__vrecId=requestAnimationFrame(f); }; window.__vrecId=requestAnimationFrame(f); });
      await page.click('#play'); const pu=await waitStatus(/^P done/, 240000);
      for(let q=0;q<100;q++){ await sleep(300); if(await page.evaluate(()=>{ const w=window.__viewCfg(); return w.viewR===w.viewT; })) break; }   // кадр в покое доезжает до узла плавно (0.3 с; при программной отрисовке в 5 кадров/с — дольше)
      const vr=await page.evaluate(()=>{ cancelAnimationFrame(window.__vrecId); const w=window.__viewCfg(); return {rec:window.__vrec, zoom:camera.position.length()/w.fitD, viewR:w.viewR, R:knotRadius(), fitExact:w.fitD/fitDist(Math.max(2, knotRadius())), status:document.getElementById('status').textContent.slice(0,80)}; });
      let worstFill=0, clipped=0, zmin=9, zmax=0; for(const r of vr.rec){ const fill=r[1]/(r[2]/3.62); if(fill>worstFill) worstFill=fill; if(r[0]+r[1]>r[4]) clipped++; const z=r[0]/r[2]; if(z<zmin) zmin=z; if(z>zmax) zmax=z; }
      await page.screenshot({path:path.join(DIR, 'unknot_ring.png')});
      out.steps.follow={built:ub, status:vr.status, ms:pu.ms, frames:vr.rec.length, grew:+(vr.R/ub.R0).toFixed(2), zoomEnd:+vr.zoom.toFixed(4), zoomRange:[+zmin.toFixed(4), +zmax.toFixed(4)], worstFill:+worstFill.toFixed(3), clippedFrames:clipped, fitExact:+vr.fitExact.toFixed(5)};
      C.cameraFollowsKeepsZoom=pu.ok && ub.isUnknot && vr.R>2*ub.R0 && Math.abs(vr.zoom-0.6)<0.002 && zmin>0.598 && zmax<0.602 && worstFill<1.45 && clipped===0 && Math.abs(vr.fitExact-1)<1e-3; }
  }catch(e){ out.error=String(e && e.stack || e).slice(0,1500); try{ await page.screenshot({path:path.join(DIR, 'fail.png')}); }catch(_){} }
  // страница после каждого конца счёта молча шлёт телеметрию дев-серверу http://127.0.0.1:8742 (serve.py); здесь он не запущен, и браузер пишет в консоль
  // «Failed to load resource: net::ERR_CONNECTION_REFUSED» — так же ведёт себя базовая страница (см. base_control). Эти сообщения считаются отдельно
  const errs=log.console.filter(m=>m.type==='error'), teleFail=log.failed.filter(u=>/127\.0\.0\.1:8742\/save-telemetry/.test(u)).length, teleErr=errs.filter(m=>/Failed to load resource: net::ERR_CONNECTION_REFUSED/.test(m.text)).length;
  out.errors={console:errs.length, telemetryServerRefused:teleErr, failedTelemetryRequests:teleFail, other:errs.filter(m=>!/Failed to load resource: net::ERR_CONNECTION_REFUSED/.test(m.text)), otherFailed:log.failed.filter(u=>!/127\.0\.0\.1:8742\/save-telemetry/.test(u)), warnings:log.console.filter(m=>m.type==='warning').length};
  out.log=log; C.noErrors=!out.error && log.pageErrors.length===0 && log.dialogs.length===0 && out.errors.other.length===0 && out.errors.otherFailed.length===0 && teleErr<=teleFail;
  out.ok=Object.values(C).length>=28 && Object.values(C).every(Boolean);
  await browser.close();
  console.log(JSON.stringify(out));
})().catch(e=>{ console.error('SMOKE ERROR', e && e.stack || e); process.exit(1); });
