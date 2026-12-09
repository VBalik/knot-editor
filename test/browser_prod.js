// browser_prod.js — РАБОЧАЯ СБОРКА в настоящем Chromium (5.10-exp). НЕ через harness.js:  node test/browser_prod.js
//   BP_PAGE=<файл> — другая страница (по умолчанию index.html), BP_DIR — папка для копии страницы и снимков (test/out/browser_prod).
// Рабочая сборка (ветка v3, основной сайт) отличается от экспериментальной одной строкой — APP_VER_TAG='' — и текстом в #appVer;
// тест делает из страницы такую копию сам (если она ещё экспериментальная) и проверяет то, что увидят посторонние люди:
//   • номер версии без «-exp»; полосы «Stir test parameters» нет ни на экране, ни в DOM, полей s2* нет, слова «temporary» нет;
//   • сохранённые в браузере тестовые значения Stir (от экспериментальной копии: у страниц с диска хранилище общее) не действуют —
//     параметры раунда равны умолчаниям — и при сохранении обычных настроек не затираются; обычные настройки (Thick.) читаются;
//   • подсказка кнопки Stir не называет полей полосы, числа в ней — умолчания страницы;
//   • пока three.js ещё грузится (ответ задержан на 2.5 с), полосы на экране тоже нет: в разметке она скрыта (hidden); не видно и чипа Tight прежней физики;
//   • страница с публичного адреса (https://site.test) после законченного счёта не шлёт телеметрию никуда — ни на свой сайт, ни на 127.0.0.1 посетителя;
//     та же страница, открытая файлом, по-прежнему обращается к локальному серверу разработки (контроль); язык страницы — en;
//   • панель 3D: под строкой кнопок сразу поле 3D (места от полосы не осталось), при 1280 и 1920 px без наложений;
//   • трилистник → Physics → Stir: раунд идёт и кончается сам, итог «S: pears ×4 (Stir) …», узел тот же; ошибок консоли нет.
//   • 5.11: ползунок Zone (ширина запретной зоны, ×1…×20 шагом 0.5) есть и в рабочей сборке: по умолчанию ×1; трилистник при ×20 — «zone fits at 61% of the
//     set width (×12.2 of ×20)», нить нарисована прежней толщины; значение ×3 переживает перезагрузку страницы;
//   • 5.12: страница по https считает серию попыток в НАСТОЯЩИХ воркерах; Stop до конца первой попытки — в главном виде остаётся форма остановленной
//     попытки (а не исходный лифт), кнопка Stir доступна, кнопка Physics — «Resume»; Stir с этой формы идёт; Stop и Physics досчитывают до покоя, тип узла цел;
// Та же копия без подмены тега (экспериментальная) должна полосу показывать — контроль, что тест различает сборки.
'use strict';
const fs=require('fs'), path=require('path'), {chromium}=require('playwright');
const ROOT=path.resolve(__dirname, '..'), SRC=path.resolve(process.env.BP_PAGE||path.join(ROOT, 'index.html')), DIR=path.resolve(process.env.BP_DIR||path.join(ROOT, 'test/out/browser_prod'));
const FIELDS=['s2n','s2a','s2z','s2w','s2v','s2l','s2e','s2b','s2p','s2j'], DEF={s2n:4, s2a:10, s2z:0, s2w:0.02, s2v:0.25, s2l:2, s2e:0.6, s2b:0, s2p:1, s2j:1};
fs.mkdirSync(DIR, {recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r, ms));
function localThree(html){ const n0=html.length;
  html=html.replace('<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>', '<script src="file://'+path.join(ROOT, 'test/node_modules/three/build/three.min.js')+'"></script>')
           .replace('<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"></script>', '<script src="file://'+path.join(ROOT, 'test/node_modules/three/examples/js/controls/OrbitControls.js')+'"></script>');
  if(html.length===n0) throw new Error('three.js script tags not found in the page'); return html; }
(async ()=>{
  const out={page:path.basename(SRC), steps:{}, checks:{}}; const C=out.checks;
  const src=fs.readFileSync(SRC, 'utf8'), isExp=src.indexOf("const APP_VER_TAG='-exp';")>=0;
  // рабочая копия: ровно то, что делает перенос в v3, — суффикс снят в двух местах
  let prod=src; if(isExp){ const a=prod.split("const APP_VER_TAG='-exp';").length-1, b=(prod.match(/<span id="appVer">[0-9.]+-exp<\/span>/g)||[]).length; if(a!==1 || b!==1) throw new Error('version tag lines not found once: '+a+', '+b);
    prod=prod.replace("const APP_VER_TAG='-exp';", "const APP_VER_TAG='';").replace(/(<span id="appVer">[0-9.]+)-exp(<\/span>)/, '$1$2'); }
  out.madeFromExp=isExp;
  const PROD=path.join(DIR, 'page_prod.html'), EXP=path.join(DIR, 'page_exp.html'); fs.writeFileSync(PROD, localThree(prod)); if(isExp) fs.writeFileSync(EXP, localThree(src));
  const browser=await chromium.launch({headless:true, args:['--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl']});
  const ctx=await browser.newContext({viewport:{width:1500, height:900}, deviceScaleFactor:1});
  const log={console:[], pageErrors:[]}; const page=await ctx.newPage();
  page.on('console', m=>{ const t=m.type(); if(t==='error' || t==='warning') log.console.push({type:t, text:m.text().slice(0,300)}); });
  page.on('pageerror', e=>{ log.pageErrors.push(String(e && e.stack || e).slice(0,600)); });
  page.on('dialog', async d=>{ try{ await d.dismiss(); }catch(e){} });
  const teleLocal=[]; page.on('request', r=>{ const u=r.url(); if(/save-telemetry/.test(u)) teleLocal.push(u); });   // страница с диска: телеметрия идёт на локальный сервер разработки (его нет — отказ соединения)
  const status=()=>page.evaluate(()=>document.getElementById('status').textContent);
  const waitStatus=async(re, ms)=>{ const t=Date.now(); let s=''; while(Date.now()-t<ms){ s=await status(); if(re.test(s)) return {ok:true, ms:Date.now()-t, s}; await sleep(100); } return {ok:false, ms:Date.now()-t, s}; };
  const SAVED={thick:'3', s2n:8, s2a:500, s2b:1, s2e:0.05, s2l:40};   // «наследство» экспериментальной копии в общем хранилище
  const look=()=>page.evaluate(F=>{ const strip=document.getElementById('stirDbg'), body=document.body.innerText||'', b=document.getElementById('stir'), ver=document.getElementById('appVer');
    const right=document.getElementById('right'), tb=right.querySelector('.topbar').getBoundingClientRect(), gl=document.getElementById('gl').getBoundingClientRect(), rr=right.getBoundingClientRect();
    return {ver:ver.textContent, tag:window.__buildTag, strip:!!strip, stripShown:!!strip && strip.getBoundingClientRect().height>0, fields:F.filter(id=>!!document.getElementById(id)), words:{test:/Stir test parameters/i.test(body), temp:/\btemporary\b/i.test(body), exp:/-exp\b/.test(body)},
      title:b.title, btn:{disabled:b.disabled, text:b.textContent, w:Math.round(b.getBoundingClientRect().width)}, cfg:window.__stirCfg(), thick:document.getElementById('thick').value,
      lay:{tbBottom:Math.round(tb.bottom), glTop:Math.round(gl.top), glH:Math.round(gl.height), rightW:Math.round(rr.width), tbRight:Math.round(tb.right), docW:document.documentElement.scrollWidth, winW:innerWidth, docH:document.documentElement.scrollHeight, winH:innerHeight,
        kids:Array.from(right.querySelector('.topbar').children).map(e=>{ const q=e.getBoundingClientRect(); return [Math.round(q.left), Math.round(q.right), Math.round(q.top), Math.round(q.bottom)]; })},
      stored:(()=>{ try{ return JSON.parse(localStorage.getItem('knotEditorSettings')||'null'); }catch(e){ return 'err'; } })()}; }, FIELDS);
  try{
    // --- (1) рабочая копия с «наследством» в хранилище
    await page.goto('file://'+PROD); await page.waitForFunction(()=>typeof window.__stirDbg==='function' && !!document.getElementById('gl'), null, {timeout:60000});
    await page.evaluate(S=>{ localStorage.setItem('knotEditorSettings', JSON.stringify(S)); }, SAVED); await page.reload(); await page.waitForFunction(()=>typeof window.__stirDbg==='function', null, {timeout:60000}); await sleep(800);
    const L0=await look(); out.steps.load=L0; await page.screenshot({path:path.join(DIR, 'prod_1500.png')});
    C.versionPlain=/^\d+\.\d\d$/.test(L0.ver) && L0.tag==='v'+L0.ver && !L0.words.exp;
    C.noStrip=!L0.strip && !L0.stripShown && L0.fields.length===0 && !L0.words.test && !L0.words.temp;
    C.savedTestValuesIgnored=FIELDS.every(id=>L0.cfg[id]===DEF[id]) && L0.thick==='3';   // тестовые значения не действуют, обычная настройка (Thick.) прочитана
    C.tooltipNoFields=L0.title.length>200 && !/\bfields?\b|energy exit|background|on demand|Physics probes|test parameter/i.test(L0.title) && /pears/.test(L0.title) && /0\.6 of the rest energy/.test(L0.title) && /after 24 cycles; 8 for a true knot/.test(L0.title) && /as many windows as Tries says/.test(L0.title);   // 5.26-exp: окна Stir
    { const srep=await page.evaluate(()=>window.__srepCfg()), t=L0.title, c=L0.cfg; out.steps.tooltip={title:t, rounds:srep.rounds, lapsKnot:srep.lapsKnot};
      C.tooltipFromDefaults=t.indexOf('pears: '+c.s2n+' short stretches')>=0 && t.indexOf('has fallen to '+c.s2e+' of the rest energy')>=0 && t.indexOf('up to '+c.s2l+' laps of the pears')>=0 && (srep.lapsKnot===0.5? /any other knot half a lap/.test(t) : t.indexOf('any other knot '+srep.lapsKnot+' of a lap')>=0) && t.indexOf('when '+srep.dry+' cycles in a row have found no lower one (or after '+srep.rounds1+' cycles; '+srep.rounds+' for a true knot)')>=0 && srep.rounds1===24 && srep.rounds===8 && srep.dry===3 && srep.dry1===3; }
    const fitsL=L=>L.lay.docW<=L.lay.winW && L.lay.docH<=L.lay.winH && L.lay.glTop-L.lay.tbBottom>=0 && L.lay.glTop-L.lay.tbBottom<=14 && L.lay.glH>300 && L.lay.kids.filter(k=>k[1]>k[0]).every((k,i,a)=>k[1]<=L.lay.tbRight+1 && (i===0 || k[0]>=a[i-1][1]-1 || k[2]>=a[i-1][3]-1));   // видимые элементы строки кнопок: в пределах панели, друг на друга не наезжают (скрытые — нулевого размера — не в счёт)
    const layW={}; for(const [w, h] of [[1280, 800], [1920, 1080]]){ await page.setViewportSize({width:w, height:h}); await sleep(600); layW[w]=await look(); await page.screenshot({path:path.join(DIR, 'prod_'+w+'.png')}); }
    await page.setViewportSize({width:1500, height:900}); await sleep(600); out.steps.layout={1280:layW[1280].lay, 1500:L0.lay, 1920:layW[1920].lay};
    C.layoutNoGap=fitsL(L0) && fitsL(layW[1280]) && fitsL(layW[1920]);
    // --- (2) обычная настройка сохраняется, тестовые значения в хранилище не затёрты
    await page.evaluate(()=>{ const el=document.getElementById('thick'); el.value='5'; el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); }); await sleep(600);
    const L1=await look(); out.steps.afterSave={stored:L1.stored, cfg:L1.cfg};
    C.savedTestValuesKept=!!L1.stored && L1.stored!=='err' && L1.stored.thick==='5' && L1.stored.s2a===500 && L1.stored.s2n===8 && L1.stored.s2b===1 && L1.stored.s2e===0.05 && L1.stored.s2l===40 && FIELDS.every(id=>L1.cfg[id]===DEF[id]);
    // --- (3) трилистник → Physics → Stir: раунд идёт и кончается сам (у настоящего узла — пол-обхода; раунд ничего не изменил — второй сам; две неудачи — конец)
    await page.evaluate(()=>{ document.querySelector('button.ex[data-knot="trefoil"]').click(); }); await sleep(500); await page.click('#play');
    const p1=await waitStatus(/^P done/, 120000); const b1=await page.evaluate(()=>{ const b=document.getElementById('stir'); return {disabled:b.disabled, on:b.classList.contains('on')}; });
    await page.click('#stir'); const s1=await waitStatus(/^S \(Stir: 4 pears\) · round 1/, 20000); const mid=await page.evaluate(()=>({stir:!!_stir, ext:!!_rodExt, cfg:window.__stirCfg(), pears:(window.__stirDbg().sw||{pears:[]}).pears.length, lit:document.getElementById('stir').classList.contains('on')}));
    const pEnd=await waitStatus(/^P done \(round 3 after S\)/, 180000); const end=await page.evaluate(()=>{ const d=window.__stirDbg(); return {run:d.run, fails:d.fails, noAuto:d.noAuto, det:_detRobust(3), E:+normE().toFixed(3), lit:document.getElementById('stir').classList.contains('on'), disabled:document.getElementById('stir').disabled}; });
    out.steps.stir={physics:p1.s, btn:b1, start:s1.s, mid, end:pEnd.s, st:end}; await page.screenshot({path:path.join(DIR, 'prod_after_stir.png')});
    C.stirWorks=p1.ok && !b1.disabled && !b1.on && s1.ok && mid.stir && mid.ext && mid.pears===4 && mid.lit && FIELDS.every(id=>mid.cfg[id]===DEF[id]) && pEnd.ok && /S: pears ×4 \(Stir\) done \(\d+ steps\) · Stir changed nothing$/.test(pEnd.s) && end.run===3 && end.fails===3 && end.noAuto && end.det===3 && !end.lit && !end.disabled && Math.abs(end.E-4.01)<0.05;
    // --- (3а) 5.11: ползунок Zone (есть и в рабочей сборке); 5.21-exp — мягкая зона отталкивания, а не запрет
    { const zinfo=()=>page.evaluate(()=>{ const el=document.getElementById('zone'), v=document.getElementById('zoneVal'), chip=el? el.closest('.chip') : null, tchip=document.getElementById('thick').closest('.chip'), q=el? el.getBoundingClientRect() : {width:0};
        return {exists:!!el, shown:q.width>0, min:el&&el.min, max:el&&el.max, step:el&&el.step, value:el&&el.value, label:v? v.textContent : null, chipText:chip? chip.textContent.trim() : null, title:chip? chip.title : '', thickTitle:tchip? tchip.title : '', zoneCoef:(typeof zoneCoef==='undefined'? null : zoneCoef), key:constsKey()}; });
      const setZ=async z=>{ await page.evaluate(v=>{ const el=document.getElementById('zone'); el.value=String(v); el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); }, z); await sleep(600); };
      const Z0=await zinfo();
      await page.evaluate(()=>{ document.querySelector('button.ex[data-knot="trefoil"]').click(); }); await sleep(400); await setZ(20); const Z20=await zinfo(); await page.click('#play');
      const pz=await waitStatus(/^P done/, 180000); const drawn=await page.evaluate(()=>({tube:tubeRadius/(0.5*thickCoef*unitLen()), fit:+_thickFit.toFixed(4), det:_detRobust(3)})); await page.screenshot({path:path.join(DIR, 'prod_zone20.png')});
      await setZ(3); const Z3=await zinfo(); await page.click('#play'); const p3=await waitStatus(/^P done · Min: [\d.]+ \(1: /, 180000); await page.screenshot({path:path.join(DIR, 'prod_zone3.png')});
      await page.reload(); await page.waitForFunction(()=>typeof window.__stirDbg==='function', null, {timeout:60000}); await sleep(800); const ZR=await zinfo();
      await setZ(1); const Z1=await zinfo();
      // испорченное сохранённое значение (не число) — ползунок остаётся на ×1 (браузер поставил бы середину диапазона, ×10.5)
      await page.evaluate(()=>{ const o=JSON.parse(localStorage.getItem('knotEditorSettings')||'{}'); o.zone='abc'; localStorage.setItem('knotEditorSettings', JSON.stringify(o)); });
      await page.reload(); await page.waitForFunction(()=>typeof window.__stirDbg==='function', null, {timeout:60000}); await sleep(800); const ZJ=await zinfo();
      out.steps.zone={Z0, Z20:{label:Z20.label, zoneCoef:Z20.zoneCoef, key:Z20.key}, jam:pz.s, drawn, Z3:{label:Z3.label, key:Z3.key}, at3:p3.s, reloaded:{value:ZR.value, label:ZR.label, zoneCoef:ZR.zoneCoef}, back:{label:Z1.label, zoneCoef:Z1.zoneCoef, key:Z1.key}, junk:{value:ZJ.value, label:ZJ.label, zoneCoef:ZJ.zoneCoef}};
      C.zoneSlider=Z0.exists && Z0.shown && Z0.min==='1' && Z0.max==='20' && Z0.step==='0.5' && Z0.value==='1' && Z0.label==='×1' && /^Zone/.test(Z0.chipText) && /soft repulsion/.test(Z0.title) && /up to ×20/.test(Z0.title) && /3 diameters/.test(Z0.thickTitle) && Z0.zoneCoef===1 && !/Zone/.test(Z0.key);
      C.zoneWorks=Z20.label==='×20' && Z20.zoneCoef===20 && pz.ok && !/zone fits|thread fits/.test(pz.s) &&   /* 5.21-exp: Zone — мягкая зона: при ×20 трилистник доходит до покоя без «fits» */ Math.abs(drawn.tube-1)<1e-9 && drawn.det===3 && Z3.label==='×3' && p3.ok && !/zone fits/.test(p3.s) &&
        ZR.value==='3' && ZR.label==='×3' && ZR.zoneCoef===3 && Z1.label==='×1' && Z1.zoneCoef===1 && !/Zone/.test(Z1.key) && ZJ.value==='1' && ZJ.label==='×1' && ZJ.zoneCoef===1; }
    C.noConsoleErrors=log.pageErrors.length===0 && log.console.filter(m=>m.type==='error' && !/telemetry|ERR_FILE_NOT_FOUND|Failed to load resource|net::ERR/i.test(m.text)).length===0;
    // --- (3б) пока скрипты не загрузились: страница по https, ответ three.min.js задержан — разметка уже нарисована, а код страницы ещё не шёл. Полосы на экране быть не должно
    { const p2=await ctx.newPage(), ORG='https://site.test', three=fs.readFileSync(path.join(ROOT, 'test/node_modules/three/build/three.min.js')), orbit=fs.readFileSync(path.join(ROOT, 'test/node_modules/three/examples/js/controls/OrbitControls.js'));
      const html=prod.replace('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', ORG+'/three.min.js').replace('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js', ORG+'/OrbitControls.js');
      await p2.route(ORG+'/**', async route=>{ const u=route.request().url();
        if(u===ORG+'/' || u===ORG+'/index.html') return route.fulfill({status:200, contentType:'text/html; charset=utf-8', body:html});
        if(u===ORG+'/three.min.js'){ await sleep(2500); return route.fulfill({status:200, contentType:'application/javascript', body:three}); }
        if(u===ORG+'/OrbitControls.js') return route.fulfill({status:200, contentType:'application/javascript', body:orbit});
        return route.fulfill({status:404, body:''}); });
      const reqs=[]; p2.on('request', r=>reqs.push(r.url())); p2.on('dialog', async d=>{ try{ await d.dismiss(); }catch(e){} });
      p2.goto(ORG+'/index.html').catch(()=>{}); await sleep(1300);
      const snap=()=>p2.evaluate(()=>{ const s=document.getElementById('stirDbg'), body=document.body? (document.body.innerText||'') : ''; const tc=document.getElementById('tightChk'); return {ran:typeof window.__stirDbg==='function', strip:!!s, h:s? s.getBoundingClientRect().height : 0, words:/Stir test parameters|\btemporary\b/i.test(body), tight:/\bTight\b/.test(body) || (tc? tc.getBoundingClientRect().width : 0)>0, lang:document.documentElement.lang, ver:(document.getElementById('appVer')||{}).textContent}; });
      const early=await snap(); await p2.screenshot({path:path.join(DIR, 'prod_early.png')}).catch(()=>{});
      await p2.waitForFunction(()=>typeof window.__stirDbg==='function', null, {timeout:60000}); await sleep(300); const late=await snap();
      // публичный адрес: трилистник → Physics до конца; ни одного запроса телеметрии (ни на свой сайт, ни на localhost посетителя)
      await p2.evaluate(()=>{ document.querySelector('button.ex[data-knot="trefoil"]').click(); }); await sleep(500); await p2.click('#play');
      let pubEnd=''; { const t=Date.now(); while(Date.now()-t<120000){ pubEnd=await p2.evaluate(()=>document.getElementById('status').textContent); if(/^P done/.test(pubEnd)) break; await sleep(200); } } await sleep(1500);
      const tele=reqs.filter(u=>/save-telemetry|last-telemetry|127\.0\.0\.1|localhost/.test(u)), foreign=reqs.filter(u=>u.indexOf(ORG+'/')!==0 && !/^(data|blob):/.test(u) && !/^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net)\//.test(u));   /* шрифт и three.js (его же грузят воркеры параллельной серии) — штатные запросы страницы; всё прочее — нет */ await p2.close();
      out.steps.early={early, late}; out.steps.publicHost={status:pubEnd, requests:reqs.length, tele, foreign, localTele:teleLocal.length};
      C.noStripBeforeScripts=!early.ran && early.h===0 && !early.words && !early.tight && /^\d+\.\d\d$/.test(early.ver||'') && late.ran && !late.strip && !late.words && !late.tight && late.lang==='en';
      C.noTelemetryFromPublicHost=/^P done/.test(pubEnd) && tele.length===0 && foreign.length===0 && teleLocal.length>0 && teleLocal.every(u=>/^http:\/\/127\.0\.0\.1:8742\/save-telemetry$/.test(u)); }
    // --- (3в) 5.12–5.13: параллельная серия в настоящих воркерах (страница по https) — Stop до конца первой попытки: форма остаётся, Stir доступна; Resume досчитывает всю серию; Stir поверх идущей серии; Stop до первого снимка
    { const p3=await ctx.newPage(), ORG='https://site.test', three=fs.readFileSync(path.join(ROOT, 'test/node_modules/three/build/three.min.js')), orbit=fs.readFileSync(path.join(ROOT, 'test/node_modules/three/examples/js/controls/OrbitControls.js'));
      await ctx.route('**/*', async route=>{ const u=route.request().url();   // и для запросов воркеров (importScripts three.js с CDN)
        if(u.indexOf(ORG+'/par/')===0) return route.fulfill({status:200, contentType:'text/html; charset=utf-8', body:prod});
        if(/cdnjs\.cloudflare\.com\/.*three\.min\.js$/.test(u)) return route.fulfill({status:200, contentType:'application/javascript', body:three, headers:{'access-control-allow-origin':'*'}});
        if(/cdn\.jsdelivr\.net\/.*OrbitControls\.js$/.test(u)) return route.fulfill({status:200, contentType:'application/javascript', body:orbit, headers:{'access-control-allow-origin':'*'}});
        return route.fallback(); });
      const errs3=[]; p3.on('pageerror', e=>errs3.push(String(e).slice(0,200))); p3.on('dialog', async d=>{ try{ await d.dismiss(); }catch(e){} });
      await p3.goto(ORG+'/par/index.html'); await p3.waitForFunction(()=>typeof window.__stirDbg==='function' && !!document.getElementById('gl'), null, {timeout:90000}); await sleep(500);
      const st3=()=>p3.evaluate(()=>{ const b=document.getElementById('stir'), p=document.getElementById('play'); const caps=_msWins.map(w=>{ try{ return w.el.querySelector('.msE').textContent; }catch(e){ return ''; } }); return {status:document.getElementById('status').textContent.slice(0,150), play:p.textContent, stirDisabled:b.disabled, lit:b.classList.contains('on'), par:!!_par, running, stir:!!_stir, wins:_msWins.length, done:_msWins.filter(w=>isFinite(w.E)).length, N, E:+normE().toFixed(2), fresh:(_liftFreshOf===verts), rod:!!_rod && _rodFor===verts, capStopped:caps.filter(c=>/^\s*·?\s*stopped$/.test(c)).length, capNotStarted:caps.filter(c=>/not started$/.test(c)).length}; });
      // Stop нажимается ИЗНУТРИ страницы в той же задаче, где условие выполнилось: щелчок мышью на загруженной машине доходит с задержкой в секунды, и первая попытка успевает кончиться
      const stopWhen=(cond, arg, ms)=>p3.evaluate(({src, arg, ms})=>new Promise(res=>{ const f=eval('('+src+')'), t0=performance.now(); const look=()=>{ let ok=false; try{ ok=!!f(arg); }catch(e){} if(ok || performance.now()-t0>ms){ const b=document.getElementById('stir'), p=document.getElementById('play'); let pears=-1; try{ pears=((window.__stirDbg().sw||{}).pears||[]).length; }catch(e){}
        const r={ready:ok, ms:Math.round(performance.now()-t0), status:document.getElementById('status').textContent.slice(0,150), play:p.textContent, stirDisabled:b.disabled, lit:b.classList.contains('on'), par:!!_par, running, stir:!!_stir, wins:_msWins.length, done:_par? _par.done : _msWins.filter(w=>isFinite(w.E)).length, active:_par? _par.active.size : 0, E:+normE().toFixed(2), ext:(typeof _rodExt!=='undefined' && !!_rodExt), spar:(typeof _sp!=='undefined' && !!_sp), pears, cam0:window.__viewCfg().camD}; if(ok) p.click(); r.cam1=window.__viewCfg().camD; res(r); } else setTimeout(look, 15); }; look(); }), {src:cond.toString(), arg, ms});
      const wait3=async(fn, ms)=>{ const t=Date.now(); while(Date.now()-t<ms){ if(await p3.evaluate(fn)) return Date.now()-t; await sleep(120); } return -1; };
      const parOK=await p3.evaluate(()=>parAvailable());
      await p3.evaluate(()=>window.__knotSet({ms:5}));   // 5.26-exp: Physics — одна попытка, серию из пяти (воркеры, Stop/Resume) даёт только люк; поле Tries теперь число окон Stir
      const E0=await p3.evaluate(()=>{ const orig=Math.random; let sd=5; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ let t=0; do{ randomKnot(40); }while(isUnknot && t++<30); } finally{ Math.random=orig; } return normE(); }); await sleep(400);
      const stText=()=>document.getElementById('status').textContent;
      const seedKnot=(n, seed)=>p3.evaluate(({n, seed})=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ let t=0; do{ randomKnot(n); }while(isUnknot && t++<30); } finally{ Math.random=orig; } return normE(); }, {n, seed});
      // (а) Stop до конца первой попытки (жалоба 5.12): Stir доступна, «Resume»; 5.13 — Resume досчитывает ВСЮ серию в воркерах
      await p3.click('#play');   // серия пошла; Stop — когда попытка, за которой следит главный вид, уже распрямляется (Ê заметно ниже лифта), а законченных ещё нет
      const run=await stopWhen((E0)=>{ const P=_par, a=P && P.preview && P.active.get(P.preview.k); return !!a && !!a.verts && a.inflate>=1 && P.done===0 && normE()<0.15*E0 && [...P.active.values()].every(q=>!!q.verts); }, E0, 90000);   // у каждой идущей попытки уже есть снимок (окно без снимка подписано «not started»)
      await sleep(800); const stop=await st3(); await p3.screenshot({path:path.join(DIR, 'prod_par_stopped.png')});
      let w3=-1, res={status:''}, end={status:''}, dets=[0, 1], sr={}, rnd={}, stop2={status:''}, end2={status:''}, dets2=[0, 1], early={}, earlyRes={status:''}, endE={status:''};
      if(!stop.stirDisabled){   // на странице до 5.12 кнопка здесь погашена — дальше идти не с чем, проверка просто не проходит
        await p3.click('#play'); await wait3(()=>!!_par || /^P /.test(document.getElementById('status').textContent), 30000); res=await st3(); res.active=await p3.evaluate(()=>_par? _par.active.size : 0);   // Resume (настоящий щелчок): серия идёт дальше в воркерах
        w3=await wait3(()=>!_par && !running && /^P done/.test(document.getElementById('status').textContent), 300000); end=await st3(); dets=await p3.evaluate(()=>[knotDet, _detRobust(3)]);
        // (б) 5.13: Stir поверх идущей серии — нажатие изнутри страницы в момент, когда попытка в главном виде уже считается (законченных ещё нет)
        await seedKnot(30, 8); await sleep(400); await p3.click('#play');
        sr=await p3.evaluate(()=>new Promise(resolve=>{ const t0=performance.now(); const look=()=>{ const P=_par, a=(P && P.preview)? P.active.get(P.preview.k) : null, ok=!!a && !!a.verts && a.steps>=40 && P.done===0;
          if(ok || performance.now()-t0>90000){ const b=document.getElementById('stir'), r={ready:ok, ms:Math.round(performance.now()-t0), stirDisabledBefore:b.disabled, Eshown:a? a.E : NaN};
            if(ok){ b.click(); r.par=!!_par; r.stir=!!_stir; r.hold=(typeof _parHold!=='undefined' && !!_parHold); r.status=document.getElementById('status').textContent.slice(0,80); r.wins=_msWins.length; r.E=normE(); } resolve(r); } else setTimeout(look, 15); }; look(); }));
        if(sr.stir){ rnd=await stopWhen(()=>!!_stir && ((!!_sw && _sw.i>40) || (typeof _sp!=='undefined' && !!_sp && _sp.last.some(Boolean))), null, 60000);   // раунд идёт — Stop (тоже изнутри: при задержке щелчка раунд кончился бы сам)
          await sleep(800); stop2=await st3(); await p3.click('#play'); await wait3(()=>running || /^P /.test(document.getElementById('status').textContent), 30000); await wait3(()=>!running && !_stir && /^P done/.test(document.getElementById('status').textContent), 240000); end2=await st3(); dets2=await p3.evaluate(()=>[knotDet, _detRobust(3)]); }
        else { await p3.evaluate(()=>{ if(_par) document.getElementById('play').click(); }); await sleep(500); }
        // (в) 5.13: Stop сразу после Physics, до первого снимка воркера: серия ждёт Resume, Stir доступна; Resume — вся серия заново, окон-сирот нет
        await seedKnot(30, 9); await sleep(400);
        early=await p3.evaluate(()=>{ const p=document.getElementById('play'), b=document.getElementById('stir'); p.click(); const started=!!_par; p.click(); const caps=_msWins.map(w=>{ try{ return w.el.querySelector('.msE').textContent; }catch(e){ return ''; } });
          return {started, par:!!_par, hold:(typeof _parHold!=='undefined' && !!_parHold), status:document.getElementById('status').textContent.slice(0,60), play:p.textContent, stirDisabled:b.disabled, notStarted:caps.filter(c=>/not started$/.test(c)).length, wins:_msWins.length, fresh:(_liftFreshOf===verts)}; });
        if(early.hold){ await p3.click('#play'); await wait3(()=>!!_par, 30000); earlyRes=await st3(); await wait3(()=>!_par && !running && /^P done/.test(document.getElementById('status').textContent), 300000); endE=await st3(); } }
      // --- (3г) 5.26-exp: окна Stir на сайте (воркеры по https): Tries — число окон, у каждого своя цепочка, щелчок по окну переводит главный вид, конец — лучший минимум
      let SW={};
      try{ await p3.evaluate(()=>window.__knotSet({ms:1, tries:5})); await p3.evaluate(()=>{ const orig=Math.random; let sd=11; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ let t=0; do{ randomKnot(40); }while(isUnknot && t++<30); } finally{ Math.random=orig; } }); await sleep(400);
        const chipShown=()=>p3.evaluate(()=>{ const c=document.getElementById('triesChip'); return !!c && getComputedStyle(c).display!=='none' && c.getClientRects().length>0; });
        SW.chip0=await chipShown(); await p3.click('#play'); await sleep(300); SW.chipRun=await chipShown(); SW.runningP=await p3.evaluate(()=>running || !!_par);
        await wait3(()=>!running && !_par && /^P done/.test(document.getElementById('status').textContent), 240000); SW.chipRest=await chipShown(); SW.det0=await p3.evaluate(()=>[knotDet, _detRobust(3)]);
        await p3.fill('#msN', '3'); await p3.press('#msN', 'Enter'); SW.tries=await p3.evaluate(()=>STIR_TRIES);
        await p3.click('#stir'); const t0=Date.now(); SW.wins=[]; while(Date.now()-t0<15000){ SW.wins=await p3.evaluate(()=>[...document.querySelectorAll('#msDock .msWin')].filter(e=>e.getClientRects().length>0 && getComputedStyle(e).display!=='none').map(e=>({t:e.querySelector('.msTitle').textContent, c:e.querySelector('.msE').textContent}))); if(SW.wins.length===3 && SW.wins.every(w=>/^(Stir|Physics) \d+ · E /.test(w.c))) break; await sleep(300); }
        SW.chipStir=await chipShown(); SW.stText=await p3.evaluate(()=>document.getElementById('stText').textContent);
        const w2=await p3.evaluate(()=>{ const w=_swWins[1]; return !!w && msSelect(w); }); await sleep(500); SW.stText2=await p3.evaluate(()=>document.getElementById('stText').textContent); SW.sel=w2;
        SW.endMs=await wait3(()=>!_sp && !_stir && !running && /^P done/.test(document.getElementById('status').textContent), 300000);
        SW.end=await p3.evaluate(()=>({status:document.getElementById('status').textContent, caps:[...document.querySelectorAll('#msDock .msWin')].filter(e=>e.getClientRects().length>0 && getComputedStyle(e).display!=='none').map(e=>e.querySelector('.msE').textContent), det:[knotDet, _detRobust(3)]})); }
      catch(e){ SW.error=String(e && e.stack || e).slice(0,300); }
      await p3.close(); await ctx.unroute('**/*');
      out.steps.stirWindows=SW; out.steps.parStop={parOK, E0:+E0.toFixed(0), waited:[run.ms, w3, sr.ms, rnd.ms], running:run, afterStop:stop, resumed:res, end, dets, stirLive:sr, round:rnd, afterStop2:stop2, end2, dets2, early, earlyResumed:earlyRes, earlyEnd:endE, errors:errs3};
      C.stirWindows=!SW.error && SW.chip0===false /* до первой Physics кнопка Stir погашена — Tries скрыто */ && SW.chipRun===false && SW.runningP===true && SW.chipRest===true && SW.chipStir===true && SW.tries===3 && SW.wins.length===3 && SW.wins.map(w=>w.t).join()==='#1,#2,#3' && SW.wins.every(w=>/^(Stir|Physics) \d+ · E /.test(w.c)) &&
        /^Stir · window 1 · (pears|Physics) \d+$/.test(SW.stText) && SW.sel===true && /^Stir · window 2/.test(SW.stText2) && SW.endMs>=0 && /^P done/.test(SW.end.status) && /\(window \d+ of 3, /.test(SW.end.status) && SW.end.caps.length===3 && SW.end.caps.every(c=>/^(done|ring|stopped) · min /.test(c)) && SW.det0[0]===SW.det0[1] && SW.end.det[0]===SW.end.det[1] && errs3.length===0;   // 5.26-exp: три окна Stir с подписями, «window 1», щелчок по окну 2, конец — лучший минимум
      C.stirAfterStopParallel=parOK && run.ready && run.par && run.done===0 && !stop.par && !stop.running && stop.stirDisabled===false && stop.play==='Resume' && /^paused · try \d of 5 stopped at E [\d.e+]+( · swelling \d+%)? \(not at rest\)$/.test(stop.status) && !stop.fresh && stop.rod && stop.E<0.2*E0 &&
        stop.capStopped===run.active && stop.capNotStarted===5-run.active &&   // окна: идущие попытки — «stopped», не начатые воркером — «not started»
        run.cam0>0 && Math.abs(run.cam1/run.cam0-1)<1e-9 && errs3.length===0;   // кадр при Stop не подогнан рывком: в главном виде та же попытка
      C.resumeContinuesSeries=run.stirDisabled===false && res.par && !res.running && res.play==='Stop' && res.active>=1 && /^P \(Physics\) · tries \d\/5 done, \d running/.test(res.status) && res.wins===5 &&   // 5.13: кнопка Stir доступна и пока серия идёт; после Resume считают воркеры
        w3>=0 && /^P done · Min: [\d.]+ \(1: [\d.]+, 2: [\d.]+, 3: [\d.]+, 4: [\d.]+, 5: [\d.]+\).* s parallel$/.test(end.status) && end.wins===5 && end.done===5 && end.play==='Physics' && !end.stirDisabled && dets[0]===dets[1];   // итог — все пять попыток, тип узла цел
      C.stirOverRunningSeries=!!sr.ready && sr.stirDisabledBefore===false && sr.par===false && sr.stir===true && sr.hold===false && /^S \(Stir/.test(sr.status||'') && Math.abs(sr.E/sr.Eshown-1)<0.25 &&   // раунд — с формы попытки, что была на экране
        !!rnd.ready && rnd.stir && rnd.lit && ((rnd.ext && rnd.pears===4) || rnd.spar) &&   /* 5.22-exp: на сайте раунды идут в воркерах (rnd.spar) */ /^S cancelled/.test(stop2.status) && /^P done/.test(end2.status) && dets2[0]===dets2[1];
      C.earlyStopResumable=early.started===true && early.par===false && early.hold===true && early.status==='paused' && early.play==='Resume' && early.stirDisabled===false && early.wins===5 && early.notStarted===5 && early.fresh===true &&
        earlyRes.par===true && /^P done · Min: [\d.]+ \(1: [\d.—]+, 2: [\d.—]+, 3: [\d.—]+, 4: [\d.—]+, 5: [\d.—]+\).* s parallel$/.test(endE.status) && endE.wins===5 && endE.done>=4; }
    // --- (4) контроль: экспериментальная копия той же страницы полосу показывает (тест различает сборки)
    if(isExp){ await page.goto('file://'+EXP); await page.waitForFunction(()=>typeof window.__stirDbg==='function', null, {timeout:60000}); await sleep(800); const E0=await look(); out.steps.expControl={ver:E0.ver, strip:E0.strip, shown:E0.stripShown, fields:E0.fields.length, cfg:E0.cfg, words:E0.words};
      C.expBuildHasStrip=/-exp$/.test(E0.ver) && E0.strip && E0.stripShown && E0.fields.length===FIELDS.length && E0.words.test && E0.cfg.s2a===500 && E0.cfg.s2n===8 && E0.cfg.s2b===1; }   // и сохранённые тестовые значения экспериментальная сборка по-прежнему читает
  }catch(e){ out.error=String(e && e.stack || e).slice(0,800); }
  // --- (5) 5.14: экран телефона (375×812) — Random даёт заданное число пересечений. До 5.15 поле 2D там было шириной 228 px (панели рядом), с 5.17 —
  //     телефонная вёрстка «одна страница с табами»: поле 2D во весь экран (365×663 px), Physics — на странице 3D; сама вёрстка — test/browser_phone.js
  try{ const ctxM=await browser.newContext({viewport:{width:375, height:812}, deviceScaleFactor:2, isMobile:true, hasTouch:true}); const pm=await ctxM.newPage(); const errsM=[]; pm.on('pageerror', e=>errsM.push(String(e).slice(0,200)));
    await pm.goto('file://'+PROD); await pm.waitForFunction(()=>typeof window.__stirDbg==='function' && !!document.getElementById('gl'), null, {timeout:60000}); await sleep(600);
    const field=await pm.evaluate(()=>{ const c=document.getElementById('draw'); return [c.clientWidth, c.clientHeight]; }), rows=[];
    for(const n of [20, 60, 150]){ await pm.evaluate((n)=>{ const f=document.getElementById('randN'); f.value=String(n); f.dispatchEvent(new Event('input', {bubbles:true})); f.dispatchEvent(new Event('change', {bubbles:true})); }, n);
      await pm.tap('#randKnot'); await sleep(900); rows.push(await pm.evaluate((n)=>({asked:n, got:crossings.length, closed:!!closedCurve, status:document.getElementById('status').textContent.slice(0,170)}), n)); }
    await pm.screenshot({path:path.join(DIR, 'prod_phone_random.png')});
    await pm.evaluate(()=>{ const f=document.getElementById('msN') || document.getElementById('ms'); if(f){ f.value='1'; f.dispatchEvent(new Event('input', {bubbles:true})); f.dispatchEvent(new Event('change', {bubbles:true})); } }); await pm.evaluate(()=>{ const f=document.getElementById('randN'); f.value='60'; f.dispatchEvent(new Event('change', {bubbles:true})); }); await pm.tap('#randKnot'); await sleep(900);
    const n60=await pm.evaluate(()=>crossings.length), det60=await pm.evaluate(()=>knotDet);
    const tabs=await pm.evaluate(()=>{ const t=document.getElementById('tabs'), b=t? t.getBoundingClientRect() : null, vis=id=>getComputedStyle(document.getElementById(id)).visibility; return {paged:!!(window.__paged && window.__paged()), w:b? Math.round(b.width) : 0, play:vis('play'), clear:vis('clear')}; });
    if(tabs.paged){ await pm.tap('#tab3d'); await sleep(300); await pm.tap('#play'); } else await pm.evaluate(()=>document.getElementById('play').click());   // 5.17: Physics — на странице 3D (настоящее касание таба и кнопки)
    { const t=Date.now(); while(Date.now()-t<240000){ if(await pm.evaluate(()=>!running && /^P done/.test(document.getElementById('status').textContent))) break; await sleep(300); } }
    const endM=await pm.evaluate(()=>({status:document.getElementById('status').textContent.slice(0,120), det:_detRobust(3)})); await ctxM.close();
    out.steps.phone={field, rows, n60, det60, tabs, end:endM, errors:errsM};
    C.randomOnPhone=field[0]>=340 && field[0]<=375 && field[1]>=500 && field[1]<=700 && tabs.paged && tabs.w>=340 && tabs.play==='hidden' && tabs.clear==='visible' && rows.length===3 && rows.every(r=>r.got===r.asked && r.closed && !/⚠|wavy/.test(r.status)) && !/drawn at/.test(rows[0].status) && /drawn at \d+% scale/.test(rows[2].status) &&   // 20 — сетка помещается; 150 — та же сетка в виртуальном поле, вид уменьшен, число точное (60 на поле 365×663 обычно помещается без уменьшения)
      n60===60 && /^P done/.test(endM.status) && !/error|different knot/.test(endM.status) && endM.det===det60 && errsM.length===0;
  }catch(e){ out.steps.phone={error:String(e && e.stack || e).slice(0,400)}; C.randomOnPhone=false; }
  out.errors=log; out.nChecks=Object.keys(C).length; out.ok=!out.error && out.nChecks>=(isExp? 20 : 19) && Object.keys(C).every(k=>C[k]===true);
  await browser.close(); console.log(JSON.stringify(out));
})();
