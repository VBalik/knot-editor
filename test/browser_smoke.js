// browser_smoke.js — дымовой тест кнопки Stir в настоящем браузере (Playwright + Chromium, WebGL программный; 5.01-exp, дополнен в 5.02-exp и 5.03-exp:
// кнопки Stir не прячутся, а гаснут, и действуют прямо во время P; строка статуса в две части; запятая и стрелки в полях отладки).
// 5.08-exp: кнопка Stir ОДНА (Stir 1 — окно жёсткости — убран, Stir 2 стал просто Stir); груши без случайности — чётное число 4…8 равномерно по нити,
// соседи навстречу; поля полосы тестовых параметров подписаны словами; любое поле действует сразу, и посреди раунда тоже. Сценарии, где нажимались
// две кнопки, переписаны на одну: нажатие, отпускание, раунд до своего конца, Stop, первый кадр, Stir во время P, груши без фона, раунд на распутанном
// узле, груши по требованию. Новое: поле числа груш принимает 4/6/8 и приводит другое значение к допустимому (5 → 6, 7 → 8, 6.9 → 6, 3 → 4, 9 → 8);
// сила (strength), фон (background) и число груш, набранные посреди раунда, действуют на следующем же шаге (груши раскладываются заново: k·N/K, соседи
// навстречу); вёрстка полосы с длинными подписями при окне 1280, 1500 и 1920 px (снимки strip_1280.png, strip_1500.png, strip_1920.png).
// НЕ через harness.js:   node test/browser_smoke.js        (страница — index.html; BS_PAGE=<файл> — другая; BS_DIR=<папка> — куда класть копию страницы
// и снимки, по умолчанию test/out/browser_smoke/; нужен пакет playwright с Chromium: в облачной сессии он установлен заранее, на Mac — npm i playwright).
// 5.04-exp: вид 3D за размером узла — кольцо радиуса 66 (распутанный узел Хакена) видно целиком (ring66.png), кадр идёт за раздувающимся узлом и не сбрасывает зум (unknot_ring.png).
// 5.09-exp: полей десять, новый порядок (pears, strength, zone, width, speed, laps, energy exit, background, Physics probes, on demand), умолчания: background 0,
// laps 6, energy exit 0.6 (строка умолчаний полей «4,10,0,0.02,0.25,6,0.6,0,1,1»); сценарии, которым нужен фон (груши по требованию, долгий раунд на трилистнике
// с пометкой «on self-repulsion»), ставят background = 1 полем; новые сценарии — раунд с умолчаниями (без фона) на запутанном тривиальном узле идёт и кончается
// сам по энергии (energyExitOwnEnd), поле energy exit, набранное посреди раунда, действует со следующей проверки (energyExitLive); energy exit переживает
// перезагрузку (в настройках только изменённые значения); 33 проверки.
'use strict';
const path=require('path'), fs=require('fs');
const { chromium }=require('playwright');
const ROOT=path.resolve(__dirname, '..'), DIR=process.env.BS_DIR? path.resolve(process.env.BS_DIR) : path.join(ROOT, 'test/out/browser_smoke');
const SRC=process.env.BS_PAGE? path.resolve(process.env.BS_PAGE) : path.join(ROOT, 'index.html'), COPY=path.join(DIR, 'page.html');
const FIELDS=['s2n','s2a','s2z','s2w','s2v','s2l','s2e','s2b','s2p','s2j'];   // поля полосы тестовых параметров в порядке разметки (id прежние, с 5.07-exp; 5.09-exp: новое поле s2e, laps — перед energy exit и background)
const LABELS=['pears','strength','zone','width','speed','laps','energy exit','background','Physics probes','on demand'];   // 5.08-exp: подписи словами (было n A Z w v bg laps P J); 5.09-exp: десять полей
const DEFAULTS='4,10,0,0.02,0.25,2,0.6,0,1,1';   // 5.09-exp: умолчания полей в порядке разметки (background 0 — было 1, laps 6 — было 40, energy exit 0.6 — новое)
const NCHECKS=33;   // 5.08-exp: 31 проверка (было 28); 5.09-exp: 33
const GONE=['stir1','stir2','stir3','s3n','s3a','s3w','s3v','s3b','s3l'];   // 5.07-exp: Stir 3 убран; 5.08-exp: Stir 1 убран, Stir 2 стал кнопкой #stir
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
  const btns=()=>page.evaluate(()=>['stir'].map(id=>{ const b=document.getElementById(id), r=b.getBoundingClientRect(); return {id, hidden:b.hidden, disabled:b.disabled, shown:r.width>0 && r.height>0, on:b.classList.contains('on'), pressed:b.getAttribute('aria-pressed'), text:b.textContent, x:Math.round(r.left), y:Math.round(r.top), w:Math.round(r.width)}; }));
  const lit=b=>b.map(q=>(q.on && q.pressed==='true')? 1 : (!q.on && q.pressed==='false')? 0 : 9).join('');
  const vis=b=>b.map(q=>(!q.hidden && q.shown && !q.disabled)? 1 : 0).join('');   // 5.03-exp: «доступна» — на месте и не погашена (кнопки больше не прячутся)
  const xs=b=>b.map(q=>q.x+':'+q.w).join(',');
  const setHid=async(id, v)=>{ await page.evaluate(({id, v})=>{ const f=document.getElementById(id); f.value=String(v); f.dispatchEvent(new Event('input', {bubbles:true})); f.dispatchEvent(new Event('change', {bubbles:true})); }, {id, v}); };   // 5.26-exp: поле Tries (#msN) скрыто, пока нет нити или идёт Physics — Playwright-fill его не берёт
  const setMs=(n)=>page.evaluate(n=>window.__knotSet({ms:n}), n);   // 5.26-exp: серия попыток Physics — только люк
  const setField=async(id, v)=>{ await page.fill('#'+id, String(v)); await page.press('#'+id, 'Enter'); await page.evaluate(id=>document.getElementById(id).blur(), id); };
  try{
    await page.goto('file://'+COPY); await page.waitForFunction(()=>typeof window.__stirDbg==='function' && !!document.getElementById('gl'), null, {timeout:60000}); await sleep(800);
    await page.evaluate(()=>{ try{ localStorage.removeItem('knotEditorSettings'); }catch(e){} }); await page.reload(); await page.waitForFunction(()=>typeof window.__stirDbg==='function', null, {timeout:60000}); await sleep(800);   // чистые настройки: умолчания страницы
    // --- загрузка: кнопка Stir одна, на месте, но погашена; полоса тестовых параметров — девять полей с подписями словами, умолчания и подсказки
    const b0=await btns();
    const fields=await page.evaluate(F=>F.map(id=>{ const el=document.getElementById(id); if(!el) return {id, missing:true}; const lb=el.closest('label');
      return {id, value:el.value, type:el.type, title:(el.title||'').slice(0,80), min:el.min, max:el.max, step:el.step, vis:el.getBoundingClientRect().width>0, label:lb? lb.textContent.trim() : null}; }), FIELDS);
    const strip=await page.evaluate(()=>{ const s=document.getElementById('stirDbg'), r=s.getBoundingClientRect(); return {text:s.textContent.replace(/\s+/g,' ').trim().slice(0,200), h:Math.round(r.height), w:Math.round(r.width), title:(s.title||'').slice(0,80)}; });
    const gone=await page.evaluate(G=>{ const d=window.__stirDbg(); return {left:G.filter(id=>!!document.getElementById(id)), inputs:document.querySelectorAll('#stirDbg input').length, stirBtns:[...document.querySelectorAll('button.stir')].map(b=>b.id).join(','), dbgButtons:d.buttons.length, dbgBtn:d.buttons[0]}; }, GONE);
    // 5.08-exp: слов «Stir 1» / «Stir 2» (и «Stir 3») не видно нигде — ни в тексте страницы, ни в подсказках, ни в подписях
    const words=await page.evaluate(()=>{ const re=/Stir ?[123]\b/, hits=[]; const t=document.body.innerText; if(re.test(t)) hits.push('text: '+t.slice(Math.max(0, t.search(re)-30), t.search(re)+30));
      for(const el of document.querySelectorAll('[title],[aria-label],[placeholder]')) for(const a of ['title','aria-label','placeholder']){ const v=el.getAttribute(a); if(v && re.test(v)) hits.push((el.id||el.tagName)+' '+a+': '+v.slice(0,80)); }
      return hits; });
    out.steps.load={tag:await page.evaluate(()=>window.__buildTag), ver:await page.evaluate(()=>document.getElementById('appVer').textContent), buttons:b0, fields, strip, gone, stirWords:words, cfg:await page.evaluate(()=>window.__stirCfg())};
    C.loadButtonDisabled=b0.length===1 && vis(b0)==='0' && b0.every(q=>q.shown && !q.hidden && q.disabled) && lit(b0)==='0' && b0[0].text==='Stir' && gone.stirBtns==='stir' && gone.dbgButtons===1 && !!gone.dbgBtn && gone.dbgBtn.id==='stir' && gone.dbgBtn.disabled && gone.left.length===0;
    C.noStir12Words=words.length===0;
    // --- 5.03-exp (разбор): погашенная кнопка под курсором выглядит так же, как без него (раньше пропадала заливка и появлялось свечение — подпись почти не читалась)
    { const look=()=>page.evaluate(()=>{ const b=document.getElementById('stir'), c=getComputedStyle(b); return {bg:c.backgroundImage, filter:c.filter, border:c.borderTopColor, shadow:c.boxShadow, hover:b.matches(':hover'), disabled:b.disabled}; });
      await page.mouse.move(5, 5); await sleep(350); const dim0=await look(); const r=await page.evaluate(()=>{ const q=document.getElementById('stir').getBoundingClientRect(); return {x:q.left+q.width/2, y:q.top+q.height/2}; });
      await page.mouse.move(r.x, r.y); await sleep(350); const dim1=await look(); await page.mouse.move(5, 5); await sleep(100);
      out.steps.disabledHover={idle:dim0, hover:dim1}; C.disabledHoverSame=dim0.disabled && !dim0.hover && dim1.hover && /gradient/.test(dim0.bg) && dim0.bg===dim1.bg && dim0.filter===dim1.filter && dim0.border===dim1.border && dim0.shadow===dim1.shadow; }
    C.debugFields=fields.every(f=>!f.missing && f.type==='number' && f.vis && f.title.length>10) && fields.map(f=>f.label).join('|')===LABELS.join('|') && fields.map(f=>f.value).join(',')===DEFAULTS &&
      fields[0].min==='4' && fields[0].max==='8' && fields[0].step==='2' && fields[6].min==='0.05' && fields[6].max==='1' && fields[6].step==='0.05' && /^Stir: energy exit/.test(fields[6].title) && /^Stir: background — 0: only the pears push/.test(fields[7].title) &&
      out.steps.load.cfg.s2b===0 && out.steps.load.cfg.s2l===2 && out.steps.load.cfg.s2e===0.6 && /^\d+\.\d\d-exp$/.test(out.steps.load.ver) && out.steps.load.tag==='v'+out.steps.load.ver && gone.inputs===FIELDS.length && JSON.stringify(Object.keys(out.steps.load.cfg).sort())===JSON.stringify(FIELDS.slice().sort()) &&
      /Stir test parameters/.test(strip.text) && /temporary/i.test(strip.text) && /^Test parameters of Stir \(temporary/.test(strip.title);
    // --- 5.08-exp: ЧИСЛО ГРУШ — чётное 4…8. Поле принимает 4, 6, 8; другое значение приводится к допустимому: целая часть, нечётное — вверх до чётного, затем пределы
    //     (5 → 6, 7 → 8, 6.9 → 6, 3 → 4, 9 → 8); стрелки поля шагают через 2; люк стенда — то же правило, не число — значение прежнее
    { const typed=[]; for(const [v, want] of [[4,4],[6,6],[8,8],[5,6],[7,8],[3,4],[9,8],[6.9,6],[7.99,8],[2,4],[11,8],[-3,4]]){ await setField('s2n', v); const r=await page.evaluate(()=>({cfg:window.__stirCfg().s2n, val:document.getElementById('s2n').value})); typed.push({typed:v, want, cfg:r.cfg, val:r.val}); }
      await setField('s2n', 4); await page.focus('#s2n'); const arrows=[];
      for(const k of ['ArrowUp','ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowDown']){ await page.press('#s2n', k); arrows.push(await page.evaluate(()=>window.__stirCfg().s2n+'/'+document.getElementById('s2n').value)); }
      await page.evaluate(()=>document.activeElement && document.activeElement.blur());
      const hook=await page.evaluate(()=>[window.__stirCfg({s2n:5}).s2n, window.__stirCfg({s2n:'7'}).s2n, window.__stirCfg({s2n:6.9}).s2n, window.__stirCfg({s2n:'x'}).s2n, window.__stirCfg({s2n:null}).s2n, window.__stirCfg({s2n:4}).s2n, document.getElementById('s2n').value]);
      out.steps.countField={typed, arrows, hook};
      C.countFieldEven=typed.every(q=>q.cfg===q.want && q.val===String(q.want)) && arrows.join(',')==='6/6,8/8,8/8,6/6,4/4,4/4' && hook.join(',')==='6,8,6,6,6,4,4'; }
    // --- трилистник → Physics → финал
    await setHid('msN', 2); await setMs(2); const built=await page.evaluate(()=>{ const b=document.querySelector('button.ex[data-knot="trefoil"]'); b.click(); return {crossings:crossings.length, det:knotDet, N, status:document.getElementById('status').textContent}; });   // пресеты в этой сборке скрыты стилем (display:none) — нажатие через DOM, как в прежних проверках
    out.steps.built=built; await sleep(300); const bBuilt=await btns(); await page.click('#play');
    // 5.24-exp: строка статуса во время счёта — одна строка постоянного вида: слова в поле постоянной ширины, шкала энергии, числа now и время в ячейках постоянной ширины;
    //   плашка не меняет размер, шкала и ячейки не двигаются, числа меняются; полный текст — по-прежнему в скрытом #status
    const stat={n:0, w:new Set(), x:new Set(), vals:new Set(), words:new Set(), full:''}; let bRun=null;
    for(let q=0;q<240;q++){ const v=await page.evaluate(()=>{ const nums=document.getElementById('stNums'), full=document.getElementById('status'), fr=full.getBoundingClientRect(), P=document.getElementById('statusPill').getBoundingClientRect();   // опрос каждые 15 мс: на быстрой машине вся попытка трилистника — доли секунды
        const L=s=>{ const e=nums.querySelector(s); return e? Math.round(e.getBoundingClientRect().left*10)/10 : null; };
        return {running, full:full.textContent, fullW:fr.width, text:document.getElementById('stText').textContent, hidden:nums.hidden, live:nums.classList.contains('live'), pill:Math.round(P.width)+'x'+Math.round(P.height), x:[L('.eb'), L('.now'), L('.tm')].join(','), vals:[...nums.querySelectorAll('.v')].map(e=>e.textContent).join(' ')}; });
      if(v.running && v.live){ if(!bRun) bRun=await btns(); stat.n++; stat.w.add(v.pill); stat.x.add(v.x); stat.vals.add(v.vals); stat.words.add(v.text); stat.full=v.full; stat.fullW=v.fullW; }
      if(!v.running && /^P done/.test(v.full)) break; await sleep(15); }
    out.steps.statusView={samples:stat.n, sizes:[...stat.w], positions:[...stat.x], distinct:stat.vals.size, words:[...stat.words].slice(0,6), full:stat.full.slice(0,120)};
    C.statusOneLine=stat.n>=3 && stat.w.size===1 && stat.x.size===1 && !/null/.test([...stat.x][0]) && stat.vals.size>=2 && [...stat.words].every(t=>/^Physics( · |$)/.test(t)) && stat.fullW<=2 && /^P \(Physics\)/.test(stat.full);   // размер плашки и места шкалы и чисел одни на весь счёт, числа менялись
    const p1=await waitStatus(/^P done/, 180000); const b1=await btns(); out.steps.physics={ms:p1.ms, status:p1.s.slice(0,120), buttons:b1};
    const endView=await page.evaluate(()=>({text:document.getElementById('stText').textContent, hidden:document.getElementById('stNums').hidden, full:document.getElementById('status').textContent}));
    C.statusAtRest=p1.ok && endView.hidden && /^(Physics finished|Untangled: circle)/.test(endView.text) && /^P done/.test(endView.full);   // 5.24-exp: после счёта — итог словами, полный текст в #status
    C.afterPhysicsAvailableUnlit=p1.ok && vis(b1)==='1' && lit(b1)==='0';
    C.buttonStaysPut=!!bRun && xs(bBuilt)===xs(b0) && xs(bRun)===xs(b0) && xs(b1)===xs(b0) && vis(bRun)==='1';   // 5.03-exp: кнопка Stir стоит на одном месте до счёта, во время P и после него; во время P одной нитью она доступна
    // --- 5.07-exp: ГРУШИ ПО ТРЕБОВАНИЮ (поле «on demand», s2j). Трилистник в покое, умолчания страницы (on demand 1, фон background 1). У трилистника в покое пряди касаются
    //     (пары на расстоянии одного зазора — ближе JAM.d = 1.5 зазора), поэтому первые сотни шагов множитель груш между 0 и 1; самоотталкивание
    //     разводит пряди, сглаженная доля близких пар падает ниже JAM.r1 — множитель W.jamG = 0, груши стоят, в статусе «· pears idle».
    //     0, набранный в поле посреди раунда, выключает правило (jam.g null, пометки нет, груши толкают в полную силу); 1 снова — первая же доля берётся
    //     как есть (пряди уже разошлись) — пометка и нулевой множитель возвращаются.
    //     Тонкость времени: при стоящих грушах трилистник под простым самоотталкиванием быстро замирает, и сторож раунда (stirStalled: раз в 400
    //     шагов, ни одна вершина не сдвинулась на 1 % радиуса) кончает раунд «stopped, knot stalled». Поэтому опрос — внутри страницы каждые 4 мс, и в тот же
    //     миг, когда груши встали, страница замедляет их ход до 0.01 (тем же путём, что поле speed, — иначе обход при 0.25 кончает раунд) и ставит фокус
    //     в поле «on demand»; тест сразу набирает 0 с клавиатуры (выделить всё, цифра, Tab — событие change). Конец — Stop внутри страницы в момент второго «idle», затем P до покоя.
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
      const jDef=await page.evaluate(()=>window.__stirCfg()); await setField('s2b', 1);   // 5.09-exp: «по требованию» действует только при фоне — фон полем (умолчание 0); долгий раунд на трилистнике ниже тоже идёт с фоном (пометка «on self-repulsion»)
      const jl=await page.evaluate(()=>{ const el=document.getElementById('s2j'), lb=el.closest('label'); return {label:lb? lb.textContent.trim() : null, title:el.title, cfg:window.__stirCfg(), jam:window.__jamCfg()}; });
      await page.click('#stir'); const jA=await jamPoll('idle1', -1, 30000);
      const t0=await typeJ(0, false); const jB=await jamPoll('off', t0.i, 20000);
      const t1=await typeJ(1, true); const jC=await jamPoll('idle2', t1.i, 20000);
      await page.waitForFunction(()=>!running && !_stir, null, {timeout:180000}).catch(()=>{});
      const jX=await status(); await setField('s2v', 0.25); let jP={ok:true, s:jX};
      if(!/^P done/.test(jX)){ await page.click('#play'); jP=await waitStatus(/^P done/, 180000); }   // после Stop — P до покоя (если раунд кончился сам, P уже прошла)
      const bJ=await btns();
      out.steps.pearsOnDemand={field:{label:jl.label, title:jl.title.slice(0,120)}, cfg0:{s2j:jl.cfg.s2j, s2b:jl.cfg.s2b, s2v:jl.cfg.s2v}, jam:jl.jam, idle:jA, typed0:t0, off:jB, typed1:t1, back:jC, afterStop:jX, rest:jP.s.slice(0,100)};
      C.pearsOnDemand=jl.label==='on demand' && /on demand/.test(jl.title) && /\(only with background = 1\)/.test(jl.title) && jDef.s2b===0 && jDef.s2j===1 && jl.cfg.s2j===1 && jl.cfg.s2b===1 && jl.cfg.s2v===0.25 &&
        jA.ok && jA.n>=2 && jA.idle>=1 && jA.idle<jA.n && jA.slowed===0.01 && jA.focus==='s2j' && /^Stir · round 1 · (lap \d+ of \d+ · )?pears idle$/.test(jA.words) && /^S \(Stir: 4 pears on self-repulsion\) · round 1 · pears idle · /.test(jA.full) &&   // первый шаг — в полную силу (idle < n), потом груши встали
        t0.cfg===0 && t0.val==='0' && t0.stir && jB.ok && jB.stir && t1.cfg===1 && t1.val==='1' && t1.stir && jC.ok && jC.stir && jC.idle>jB.idle && jC.n>jB.n &&
        /^S cancelled/.test(jC.stopped||'') && jC.stirAfter===false && /^S cancelled/.test(jX) && jP.ok && lit(bJ)==='0' && vis(bJ)==='1'; }
    // --- поле действует: груши медленнее (раунд дольше — успеть сменить поля, снять экран и сменить размер окна на занятой машине)
    // Сценарии ниже до «груш без фона» держат долгий раунд на трилистнике — им нужны ДЕЙСТВУЮЩИЕ груши: при on demand 1 они на трилистнике встают
    // (см. pearsOnDemand), узел под простым самоотталкиванием замирает, и сторож stirStalled кончает раунд через 1200 шагов. Поэтому on demand 0 — явно, полем; 1 возвращается перед грушами без фона
    // 5.09-exp (разбор нестабильности): долгий раунд на трилистнике обрывал сторож замирания раунда (stirStalled: за 400 шагов ни одна вершина не сдвинулась на 1 % радиуса) —
    //     у трилистника под медленными грушами это наступает на 3600–4000 шаге (и на странице 5.08 тоже: стенд, без смены полей), а сценарии ниже до «release» на быстрой
    //     машине длятся дольше; раунд кончался посреди них, и следующие проверки читали чужой раунд. Сторож к проверкам не относится — на это время он выключен обёрткой
    //     глобальной функции страницы (флаг __noStall), после «release» включён снова
    await page.evaluate(()=>{ window.__stallOrig=stirStalled; window.__noStall=true; stirStalled=function(W){ return window.__noStall? false : window.__stallOrig(W); }; });
    const lapsKnot0=await page.evaluate(()=>{ const v=window.__srepCfg().lapsKnot; window.__srepCfg({lapsKnot:2}); return v; });   // 5.09-exp: настоящему узлу раунд — пол-обхода (SREP.lapsKnot = 0.5), а этому сценарию нужен раунд, который переживёт все проверки «на ходу» и смены размера окна: на время долгого раунда — два обхода, после «release» значение страницы возвращается
    await setField('s2j', 0); await setField('s2v', 0.01); const cfgSlow=await page.evaluate(()=>window.__stirCfg()); C.fieldApplies=cfgSlow.s2v===0.01 && cfgSlow.s2n===4 && cfgSlow.s2j===0;   // самый медленный ход груш — обход трилистника (N≈260) в 26 тысяч шагов (раунд этого сценария — два обхода, см. выше)
    // раскладка груш (5.08-exp): K груш, груша k стартует в k·N/K, чётные идут вперёд (+1), нечётные назад (−1) с одной скоростью — значит, в любой момент
    // c_k − c_0 ≡ k·N/K у чётных и c_k + c_0 ≡ k·N/K у нечётных (по модулю N); fresh — сразу после раскладки: c_k = k·N/K точно
    // 5.09-exp: раскладка раунда r сдвинута на долю sh = frac(0.618·(r − 1)) промежутка: груша k стартует в (k + sh)·N/K, поэтому у нечётных c_k + c_0 ≡ (k + 2·sh)·N/K;
    //     сдвиг раунда страница отдаёт в sw.sh — он сверяется с номером раунда там, где номер известен (shOf)
    const shOf=r=>{ const x=0.6180339887*(r-1); return x-Math.floor(x); };
    const pearsLaid=(sw, n, K, fresh)=>{ if(!sw || !Array.isArray(sw.pears) || sw.pears.length!==K) return false; const c0=sw.pears[0].c, sh=sw.sh||0, md=x=>{ x=((x%n)+n)%n; return Math.min(x, n-x); };
      return sw.pears.every((q, k)=>q.dir===(k%2? -1 : 1) && (fresh? Math.abs(q.c-(sh? ((k+sh)*n/K)%n : k*n/K))<1e-9 : md((k%2? q.c+c0 : q.c-c0)-(k%2? k+2*sh : k)*n/K)<1e-6)); };
    // --- Stir: горит, статус называет Stir, шаги идут, груши разложены по правилу
    await page.click('#stir'); const s2=await waitStatus(/^S \(Stir: 4 pears on self-repulsion\) · round 1/, 20000); const b2=await btns();
    const st2a=await page.evaluate(()=>({step:stepCounter, i:_sw? _sw.i : -1, running, stir:!!_stir, n:N, sw:window.__stirDbg().sw, lit:window.__stirDbg().lit, ext:!!_rodExt, mul:!!_rodMul, kind:_rpKind, play:document.getElementById('play').textContent})); await sleep(700);
    const st2b=await page.evaluate(()=>({step:stepCounter, i:_sw? _sw.i : -1, E:_ePrev})); C.buttonStaysPutInRound=xs(b2)===xs(b0);
    out.steps.stir={status:s2.s, ms:s2.ms, buttons:b2, a:Object.assign({}, st2a, {sw:{i:st2a.sw && st2a.sw.i, pears:st2a.sw && st2a.sw.pears, lead:st2a.sw && st2a.sw.lead, on:st2a.sw && st2a.sw.on, set0:st2a.sw && st2a.sw.set0, vg:st2a.sw && st2a.sw.vg}}), b:st2b};
    C.stirLit=s2.ok && lit(b2)==='1' && vis(b2)==='1' && st2a.running && st2a.stir && st2a.ext && !st2a.mul && st2a.kind===3 && st2a.play==='Stop' && st2a.lit.join()==='1' &&
      !!st2a.sw && st2a.sw.lead===1 && st2a.sw.set0.join()==='1' && st2a.sw.on.length===1 && st2a.sw.vg===0.01 && st2a.sw.sh===0 && pearsLaid(st2a.sw, st2a.n, 4, false);   // первый раунд на узле (раунд груш по требованию отменён — не считается): сдвига нет
    C.stirStepsAdvance=st2b.i>st2a.i && st2a.i>=0;
    // --- 5.08-exp: ПОЛЕ, НАБРАННОЕ ПОСРЕДИ РАУНДА, ДЕЙСТВУЕТ СРАЗУ, раунд идёт дальше.
    //     strength: добавка груши A·p (массив _prAv) пересчитана в самом обработчике поля — её наибольшее значение ≈ A (p в центре груши ≈ 1)
    { const avMax=()=>page.evaluate(()=>{ let m=-1; if(_prAv) for(let i=0;i<_prAv.length;i++) if(_prAv[i]>m) m=_prAv[i]; return {A:window.__stirCfg().s2a, av:m, i:_sw? _sw.i : -1, stir:!!_stir, running, val:document.getElementById('s2a').value}; });
      const aA=await avMax(); await setField('s2a', 50); const aB=await avMax();
      const aD=await page.evaluate(()=>{ const el=document.getElementById('s2a'); el.value='25'; el.oninput(); let m=-1; for(let i=0;i<_prAv.length;i++) if(_prAv[i]>m) m=_prAv[i]; const i0=_sw.i; el.onchange(); return {A:window.__stirCfg().s2a, av:m, i:i0}; });   // в той же задаче, до следующего шага
      await sleep(500); const aC=await avMax(); await setField('s2a', 10); const aE=await avMax();
      out.steps.midStrength={before:aA, typed50:aB, same25:aD, later:aC, back10:aE};
      const near=(q, A)=>q.av>0.9*A && q.av<=A*(1+1e-12);
      C.strengthActsAtOnce=aA.A===10 && near(aA, 10) && aB.A===50 && aB.val==='50' && near(aB, 50) && aB.stir && aD.A===25 && near(aD, 25) && aC.stir && aC.running && aC.i>aB.i && aC.A===25 && near(aC, 25) && aE.A===10 && near(aE, 10) && aE.stir; }
    //     число груш: новое значение раскладывает груши заново по тому же правилу (k·N/K, соседи навстречу) и собирает список пар заново;
    //     набрано с клавиатуры — 8 груш; 6 в той же задаче — разложены точно в k·N/6; 5 с клавиатуры — 6 груш, в поле «6»; 4 — снова 4
    { const pq=()=>page.evaluate(()=>{ const d=window.__stirDbg(); return {n:N, cfg:window.__stirCfg().s2n, val:document.getElementById('s2n').value, sw:d.sw, builds:d.builds, stir:!!_stir, running, i:_sw? _sw.i : -1, status:document.getElementById('status').textContent.slice(0,80)}; });
      await setField('s2n', 8); const k8=await pq();
      const k6=await page.evaluate(()=>{ const el=document.getElementById('s2n'), b0=window.__stirDbg().builds; el.value='6'; el.oninput(); el.onchange(); const d=window.__stirDbg(); return {n:N, cfg:window.__stirCfg().s2n, sw:d.sw, b0, builds:d.builds, i:_sw.i, status:document.getElementById('status').textContent.slice(0,80)}; });
      await sleep(400); const k6b=await pq();
      await setField('s2n', 5); const k5=await pq(); await setField('s2n', 4); const k4=await pq();
      const brief=q=>({cfg:q.cfg, val:q.val, K:q.sw && q.sw.pears.length, pears:q.sw && q.sw.pears.map(p=>+p.c.toFixed(3)+(p.dir>0? '+' : '-')).join(' '), i:q.i, builds:q.builds, b0:q.b0, status:q.status});
      out.steps.midCount={k8:brief(k8), k6:brief(k6), k6later:brief(k6b), k5:brief(k5), k4:brief(k4), n:k6.n};
      C.countRelaysAtOnce=k8.cfg===8 && k8.val==='8' && k8.stir && pearsLaid(k8.sw, k8.n, 8, false) && /^S \(Stir: 8 pears on self-repulsion\)/.test(k8.status) &&
        k6.cfg===6 && pearsLaid(k6.sw, k6.n, 6, true) && k6.builds>k6.b0 && /^S \(Stir: 6 pears on self-repulsion\)/.test(k6.status) &&
        k6b.stir && k6b.running && k6b.i>k6.i && pearsLaid(k6b.sw, k6b.n, 6, false) && !pearsLaid(k6b.sw, k6b.n, 6, true) &&
        k5.cfg===6 && k5.val==='6' && pearsLaid(k5.sw, k5.n, 6, false) && k4.cfg===4 && k4.val==='4' && pearsLaid(k4.sw, k4.n, 4, false) && k4.stir; }
    //     скорость: длина раунда перепланируется сразу (вдвое быстрее — остаток вдвое короче), назад — снова длиннее
    { const ms=()=>page.evaluate(()=>({max:_sw? _sw.maxSteps : -1, i:_sw? _sw.i : -1, v:window.__stirCfg().s2v, stir:!!_stir}));
      const v0=await ms(); await setField('s2v', 0.02); const v1=await ms(); await setField('s2v', 0.01); const v2=await ms();
      out.steps.midSpeed={v0, v1, v2};
      C.speedReplansAtOnce=v1.v===0.02 && v1.stir && v1.max<v0.max && (v1.max-v1.i)<0.6*(v0.max-v0.i) && v2.v===0.01 && v2.stir && v2.max>v1.max; }
    // вёрстка: снимки с горящей кнопкой — панель 3D с полосой и всё окно; затем полоса с длинными подписями при окне 1280 и 1920 px — без наложений и горизонтальной прокрутки
    const rect=await page.evaluate(()=>{ const tb=document.querySelector('#right .topbar').getBoundingClientRect(), sd=document.getElementById('stirDbg').getBoundingClientRect(); return {x:Math.floor(tb.left)-6, y:Math.floor(tb.top)-6, width:Math.ceil(Math.max(tb.width, sd.width))+12, height:Math.ceil(sd.bottom-tb.top)+12}; });
    await page.screenshot({path:path.join(DIR, 'top_lit.png'), clip:rect}); await page.screenshot({path:path.join(DIR, 'full_lit.png')});
    const layoutFn=()=>{ const R=e=>e.getBoundingClientRect(), right=document.getElementById('right'), tb=right.querySelector('.topbar'), sd=document.getElementById('stirDbg'), st=sd.nextElementSibling;
      const kids=[...tb.children].filter(e=>{ const r=R(e); return r.width>0 && r.height>0; }), r=R(tb);
      const rowsOf=els=>{ const m=els.map(e=>{ const q=R(e); return q.top+q.height/2; }).sort((a,b)=>a-b); let n=m.length? 1 : 0; for(let i=1;i<m.length;i++) if(m[i]-m[i-1]>8) n++; return n; };   // строка — середины элементов в пределах 8 px (зажжённая кнопка утоплена на 1 px)
      const sr=R(sd), items=[...sd.querySelectorAll('.dbgTitle,.dbgTag,.chip label')], boxes=items.map(e=>{ const q=R(e); return {t:e.textContent.trim(), l:q.left, r:q.right, top:q.top, b:q.bottom}; });
      let overlaps=[]; for(let i=0;i<boxes.length;i++) for(let j=i+1;j<boxes.length;j++){ const a=boxes[i], b=boxes[j]; if(a.l<b.r-0.5 && b.l<a.r-0.5 && a.top<b.b-0.5 && b.top<a.b-0.5) overlaps.push(a.t+' / '+b.t); }
      const inputs=[...sd.querySelectorAll('input')].map(R), labels=[...sd.querySelectorAll('.chip label')];
      const inside=boxes.concat(inputs.map(q=>({l:q.left, r:q.right, top:q.top, b:q.bottom}))).every(q=>q.l>=sr.left-0.5 && q.r<=sr.right+0.5 && q.top>=sr.top-0.5 && q.b<=sr.bottom+0.5);
      const inLabel=labels.every(lb=>{ const a=R(lb), q=R(lb.querySelector('input')); return q.left>=a.left-0.5 && q.right<=a.right+0.5 && q.top>=a.top-1 && q.bottom<=a.bottom+1; });   // подпись и поле не разорваны переносом (white-space:nowrap)
      const pane=R(right), stg=st? R(st) : null;
      return {topbar:{h:Math.round(r.height), w:Math.round(r.width), rows:rowsOf(kids), kidsRight:Math.round(Math.max(...kids.map(e=>R(e).right))), right:Math.round(r.right), bottom:r.bottom},
        strip:{h:Math.round(sr.height), top:sr.top, bottom:sr.bottom, left:Math.round(sr.left), right:Math.round(sr.right), labelRows:rowsOf(labels), rows:rowsOf(items), overlaps, inside, inLabel},
        stageTop:stg? stg.top : null, pane:{left:Math.round(pane.left), right:Math.round(pane.right)}, docW:document.documentElement.scrollWidth, winW:innerWidth, docH:document.documentElement.scrollHeight, winH:innerHeight}; };
    const fits=(L, oneRowTop)=>(!oneRowTop || L.topbar.rows===1) && L.topbar.kidsRight<=L.topbar.right && L.strip.labelRows<=2 &&   /* поля — не больше чем в две строки (заголовок полосы — своя строка над ними) */ L.strip.overlaps.length===0 && L.strip.inside && L.strip.inLabel &&
      L.strip.top>=L.topbar.bottom-0.5 && (L.stageTop===null || L.strip.bottom<=L.stageTop+0.5) && L.strip.left>=L.pane.left && L.strip.right<=L.pane.right && L.docW<=L.winW;
    const layout=await page.evaluate(layoutFn); out.steps.layout=layout;
    { const sd=await page.evaluate(()=>{ const q=document.getElementById('stirDbg').getBoundingClientRect(); return {x:Math.floor(q.left)-4, y:Math.floor(q.top)-4, width:Math.ceil(q.width)+8, height:Math.ceil(q.height)+8}; }); await page.screenshot({path:path.join(DIR, 'strip_1500.png'), clip:sd}); }
    const layW={};
    for(const [w, h] of [[1280, 800], [1920, 1080]]){ await page.setViewportSize({width:w, height:h}); await sleep(700); const L=await page.evaluate(layoutFn); layW[w]=L;
      const tb=await page.evaluate(()=>{ const a=document.querySelector('#right .topbar').getBoundingClientRect(), q=document.getElementById('stirDbg').getBoundingClientRect(); return {x:Math.max(0, Math.floor(Math.min(a.left, q.left))-6), y:Math.max(0, Math.floor(a.top)-6), width:Math.ceil(Math.max(a.right, q.right)-Math.min(a.left, q.left))+12, height:Math.ceil(q.bottom-a.top)+12}; });
      await page.screenshot({path:path.join(DIR, 'strip_'+w+'.png'), clip:tb}); }
    await page.setViewportSize({width:1500, height:900}); await sleep(700); const layBack=await page.evaluate(()=>({stir:!!_stir, running}));
    out.steps.layoutWidths={1280:layW[1280], 1920:layW[1920], back:layBack};
    C.layoutFits=fits(layout, true) && layout.docH<=layout.winH && fits(layW[1280], false) && fits(layW[1920], true) && layW[1920].strip.labelRows===1 && layBack.stir;
    // --- нажатие во время раунда: груши отпущены, раунд кончается обычным путём («released»), P до «P done», кнопка не горит
    await page.click('#stir'); const afterRel=await page.evaluate(()=>({stir:!!_stir, sw:!!_sw, ext:!!_rodExt, mul:!!_rodMul, noAuto:_stirNoAuto, lit:window.__stirDbg().lit}));
    const pEnd=await waitStatus(/^P done \(round 1 after S\)/, 120000); const b4=await btns(); await page.evaluate((v)=>{ window.__noStall=false; stirStalled=window.__stallOrig; window.__srepCfg({lapsKnot:v}); }, lapsKnot0);
    out.steps.release={after:afterRel, status:pEnd.s, ms:pEnd.ms, buttons:b4};
    C.releaseEndsRound=!afterRel.stir && !afterRel.sw && !afterRel.ext && !afterRel.mul && afterRel.noAuto && afterRel.lit.length===0 && pEnd.ok && / · S: pears ×4 on self-repulsion \(Stir\) released \(\d+ steps\)/.test(pEnd.s) && lit(b4)==='0' && vis(b4)==='1';
    // --- раунд до собственного конца (быстрые груши: обход за N/2 шагов, у трилистника — пол-обхода), затем P. 5.09-exp: раунд ничего не изменил — это неудача, следующий раунд (с другой раскладкой груш) стартует сам; вторая неудача подряд — конец цепочки
    await setField('s2v', 2);
    // статус раунда и вид кнопки снимаются одним опросом внутри страницы (каждые 4 мс): на быстрой машине весь раунд — 131 шаг — короче, чем два обращения теста к странице подряд
    const capN=page.evaluate(()=>new Promise(res=>{ const t0=performance.now(); (function poll(){ const st=document.getElementById('status').textContent;
      if(/^S \(Stir: /.test(st)){ res({ok:true, s:st, lit:['stir'].map(id=>{ const b=document.getElementById(id); return (b.classList.contains('on') && b.getAttribute('aria-pressed')==='true')? 1 : 0; }).join('')}); return; }
      if(performance.now()-t0>20000){ res({ok:false, s:st, lit:''}); return; } setTimeout(poll, 4); })(); }));
    await page.click('#stir'); const sN=await capN; const bN=sN.lit; const pN=await waitStatus(/^P done \(round 4 after S\)/, 120000); const bN2=await btns(); const dN=await page.evaluate(()=>{ const d=window.__stirDbg(); return {run:d.run, fails:d.fails, lower:d.lower, noAuto:d.noAuto, round:d.round, lapsKnot:window.__srepCfg().lapsKnot}; });
    out.steps.natural={start:sN.s, lit:bN, end:pN.s, ms:pN.ms, buttons:bN2, dbg:dN}; C.naturalEnd=sN.ok && bN==='1' && pN.ok && /S: pears ×4 on self-repulsion \(Stir\) done \(\d+ steps\) · Stir changed nothing$/.test(pN.s) && lit(bN2)==='0' && vis(bN2)==='1' && dN.run===3 && dN.fails===3 && dN.lower===false && dN.noAuto && dN.round===4 && dN.lapsKnot===0.5;
    // --- Stop посреди раунда — отмена
    await setField('s2v', 0.01); await page.click('#stir'); const sC=await waitStatus(/^S \(Stir: 4 pears on self-repulsion\) · round 5/, 20000); const bC=await btns();
    await page.click('#play'); const sX=await status(); const bX=await btns(); const stX=await page.evaluate(()=>({stir:!!_stir, running, ext:!!_rodExt, mul:!!_rodMul, play:document.getElementById('play').textContent, round:_spRound}));
    out.steps.cancel={mid:sC.s, litMid:lit(bC), status:sX, buttons:bX, st:stX}; C.cancel=sC.ok && lit(bC)==='1' && sX==='S cancelled · Physics runs P from this shape' && lit(bX)==='0' && vis(bX)==='1' && !stX.stir && !stX.running && !stX.ext && !stX.mul && stX.play==='Physics' && stX.round===4;
    // --- первый кадр после нажатия (в браузере старт раунда отложен на кадр): (а) второе нажатие в той же задаче отпускает груши до первого шага — это отмена,
    //     раунд не считается; (б) одно нажатие — «S (Stir) · starting…», затем раунд с грушами, разложенными по правилу
    const ffA=await page.evaluate(()=>{ const r0=_spRound, on=()=>document.getElementById('stir').classList.contains('on')? 1 : 0; document.getElementById('stir').click();
      const a={mode:_stir? _stir.mode : null, sw:!!_sw, lit:window.__stirDbg().lit, status:document.getElementById('status').textContent, btn:on()}; document.getElementById('stir').click();
      return {r0, a, b:{stir:!!_stir, running, lit:window.__stirDbg().lit, status:document.getElementById('status').textContent, round:_spRound, btn:on()}}; });
    const ffB=await page.evaluate(()=>{ document.getElementById('stir').click(); return {mode:_stir? _stir.mode : null, sw:!!_sw, lit:window.__stirDbg().lit, status:document.getElementById('status').textContent}; });
    const sFF=await waitStatus(/^S \(Stir: 4 pears on self-repulsion\) · round 5/, 20000); const ffSet=await page.evaluate(()=>{ const d=window.__stirDbg(); return d.sw? {n:N, sw:d.sw, set0:d.sw.set0, lead:d.sw.lead, vg:d.sw.vg, on:d.sw.on} : null; });
    await page.click('#play'); const sFFc=await status(); out.steps.firstFrame={doubleClick:ffA, single:ffB, status:sFF.s, set:ffSet && {set0:ffSet.set0, lead:ffSet.lead, vg:ffSet.vg, on:ffSet.on, pears:ffSet.sw.pears}, cancelled:sFFc};
    C.firstFrame=ffA.a.mode==='remap?' && !ffA.a.sw && ffA.a.lit.join()==='1' && ffA.a.status==='S (Stir) · starting…' && ffA.a.btn===1 &&
      !ffA.b.stir && !ffA.b.running && ffA.b.lit.length===0 && ffA.b.status==='S cancelled · Physics runs P from this shape' && ffA.b.round===ffA.r0 && ffA.b.btn===0 &&
      ffB.mode==='remap?' && !ffB.sw && ffB.lit.join()==='1' && ffB.status==='S (Stir) · starting…' &&
      sFF.ok && !!ffSet && ffSet.set0.join()==='1' && ffSet.lead===1 && ffSet.vg===0.01 && ffSet.sw.sh===shOf(5) && pearsLaid(ffSet.sw, ffSet.n, 4, false) && /^S cancelled/.test(sFFc);   // пятый раунд на узле (5.26-exp: после трёх неудач цепочки) — раскладка сдвинута (5.09-exp)
    // --- 5.03-exp: во время P кнопка доступна, нажатие накладывает эффект на идущую физику (Stop не нужен); отпустили — физика идёт дальше до покоя
    const dP=await page.evaluate(()=>{ document.getElementById('play').click(); const b=()=>['stir'].map(id=>{ const q=document.getElementById(id); return (q.hidden || q.disabled)? 1 : 0; }).join(''); const r={running, off:b(), round0:_spRound};
      document.getElementById('stir').click(); r.afterClick={stir:!!_stir, lit:window.__stirDbg().lit, round:_spRound}; return r; });   // Physics и сразу нажатие Stir в той же задаче: P уже идёт — раунд стартует с её формы
    const sP=await waitStatus(/^S \(Stir: /, 20000); await sleep(400); const stP=await page.evaluate(()=>({running, stir:!!_stir, ext:!!_rodExt, i:_sw? _sw.i : -1})); const bP1=await btns();
    await page.click('#stir'); const relP=await page.evaluate(()=>({stir:!!_stir, running, ext:!!_rodExt}));
    const pP=await waitStatus(/^P done \(round \d+ after S\)/, 120000); const bP2=await btns(); out.steps.duringP={st:dP, round:sP.s.slice(0,80), mid:stP, released:relP, end:pP.s.slice(0,160), buttonsAfter:bP2};
    C.stirOverRunningPhysics=dP.running && dP.off==='0' && dP.afterClick.stir && dP.afterClick.lit.join()==='1' && dP.afterClick.round===dP.round0+1 && sP.ok && stP.running && stP.stir && stP.ext && stP.i>0 && lit(bP1)==='1' &&
      !relP.stir && !relP.ext && pP.ok && /\(Stir\) released \(\d+ steps\)/.test(pP.s) && vis(bP2)==='1' && lit(bP2)==='0';
    // --- груши без фонового самоотталкивания (background 0): статус без «on self-repulsion», сила груш включена (список пар — груш без фона, kind 2);
    //     без фона правило «груши по требованию» не действует (jam.g null, пометки «pears idle» нет). 5.08-exp: фон решает только поле background —
    //     1, набранная посреди раунда, сразу включает фон (kind 3, статус «on self-repulsion»; перед этим on demand 0 — иначе при фоне груши трилистника встают,
    //     и сторож stirStalled кончает раунд раньше Stop); Stop — отмена
    await setField('s2j', 1); await setField('s2b', 0); await page.click('#stir'); const sB=await waitStatus(/^S \(Stir: 4 pears\) · round \d+/, 20000);
    await sleep(300); const stB=await page.evaluate(()=>({ext:!!_rodExt, mul:!!_rodMul, kind:_rpKind, pears:_sw? _sw.pears.length : -1, jam:window.__stirDbg().sw && window.__stirDbg().sw.jam, s2j:window.__stirCfg().s2j, status:document.getElementById('status').textContent.slice(0,120)}));
    await setField('s2j', 0); await setField('s2b', 1); const stG=await page.evaluate(()=>({ext:!!_rodExt, mul:!!_rodMul, kind:_rpKind, pears:_sw? _sw.pears.length : -1, stir:!!_stir, s2b:window.__stirCfg().s2b, status:document.getElementById('status').textContent.slice(0,120)}));
    await page.click('#play'); const sBc=await status(); await setField('s2j', 1);
    out.steps.noBackground={status:sB.s, st:stB, backgroundTyped:stG, cancelled:sBc};
    C.pearsWithoutBackground=sB.ok && stB.ext && !stB.mul && stB.kind===2 && stB.pears===4 && stB.s2j===1 && !!stB.jam && stB.jam.g===null && stB.jam.rho===null && !/pears idle/.test(stB.status) && /^S cancelled/.test(sBc);
    C.backgroundActsAtOnce=stG.stir && stG.s2b===1 && stG.ext && !stG.mul && stG.kind===3 && stG.pears===4 && /^S \(Stir: 4 pears on self-repulsion\) · round \d+/.test(stG.status);
    // --- 5.02-exp (наблюдение владельца в 5.01-exp: «после Stir 3 по кругу тривиального узла бежит волна»): раунд на уже распутанном узле кончается сам — «тень» нити без самопересечений
    //     (у тривиального узла грушам положено 6 обходов — до 5.09-exp 40 — и, при фоне, пробы Physics, но раунд кончается сразу)
    const unk=await page.evaluate(()=>{ let s=4711; const rnd=()=>{ s=(Math.imul(s,1103515245)+12345)&0x7fffffff; return s/0x7fffffff; };
      const wig=(K)=>{ const A=[], B=[]; for(let k=1;k<=K;k++){ const w=0.8/Math.pow(k,0.55); A.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); B.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); }
        const M=900, pts=[]; for(let i=0;i<M;i++){ const t=2*Math.PI*i/M; let x=Math.cos(t), y=Math.sin(t); for(let k=1;k<=K;k++){ x+=A[k-1][0]*Math.cos(k*t+A[k-1][1]); y+=B[k-1][0]*Math.cos(k*t+B[k-1][1]); } pts.push({x,y}); } return pts; };
      document.getElementById('clear').onclick(); let best=null;
      for(let K=3;K<=12;K++){ s=4711; raw=fitToCanvas(wig(K), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, true); const nc=crossings.length; if(!best || Math.abs(nc-14)<Math.abs(best.nc-14)) best={K, nc}; }
      s=4711; raw=fitToCanvas(wig(best.K), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, false);
      for(const c of crossings){ c.over=(c.sA<c.sB)? 'A':'B'; c.pending=false; } updateCrossInfo(); updateKnotType(); return {nc:crossings.length, det:knotDet, isUnknot}; });   // нисходящая диаграмма — заведомо тривиальный узел (как в test/unknot.js)
    await sleep(300); await page.click('#play'); const pU=await waitStatus(/^P done/, 180000); const eU=await page.evaluate(()=>({E:normE(), free:shadowFree()}));
    await setField('s2v', 0.1); await page.click('#stir'); const sU=await waitStatus(/^P done \(round \d+ after S\)/, 60000); const mU=/\(Stir\) (untangled|loosened) the knot \((\d+) steps\)/.exec(sU.s);
    const stU=await page.evaluate(()=>({stir:!!_stir, running, mul:!!_rodMul, ext:!!_rodExt, E:normE()})); const bU=await btns();
    out.steps.stirOnUnknot={knot:unk, physics:pU.s.slice(0,90), before:eU, status:sU.s, ms:sU.ms, steps:mU? +mU[2] : null, st:stU, buttons:bU};
    C.stirEndsOnUntangledKnot=unk.isUnknot && pU.ok && eU.free===true && sU.ok && !!mU && +mU[2]<=200 && !stU.stir && !stU.running && !stU.mul && !stU.ext && stU.E<1.05 && lit(bU)==='0' && vis(bU)==='1';
    // --- 5.09-exp: РАУНД С УМОЛЧАНИЯМИ (без фона) идёт и кончается сам. Запутанный тривиальный узел: нисходящая диаграмма в 14 пересечений, P оборвана пределом
    //     40 шагов (узел не распутан, форма, на которой кончилась попытка, — «покой» для раунда). Правило «тени» выключено люком (SREP.shadow), чтобы раунд кончился
    //     именно по энергии: Ê под грушами упала до доли energy exit (0.6) от Ê старта — «loosened the knot», затем P до покоя. Опрос внутри страницы каждые 4 мс:
    //     Ê и доля на каждой проверке выхода (шаг кратен 20)
    const tangleP=async(seed)=>{ const k=await page.evaluate((sd)=>{ let s=4711+sd; const rnd=()=>{ s=(Math.imul(s,1103515245)+12345)&0x7fffffff; return s/0x7fffffff; };
        const wig=(K)=>{ const A=[], B=[]; for(let k=1;k<=K;k++){ const w=0.8/Math.pow(k,0.55); A.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); B.push([w*(2*rnd()-1), 2*Math.PI*rnd()]); }
          const M=900, pts=[]; for(let i=0;i<M;i++){ const t=2*Math.PI*i/M; let x=Math.cos(t), y=Math.sin(t); for(let k=1;k<=K;k++){ x+=A[k-1][0]*Math.cos(k*t+A[k-1][1]); y+=B[k-1][0]*Math.cos(k*t+B[k-1][1]); } pts.push({x,y}); } return pts; };
        document.getElementById('clear').onclick(); let best=null;
        for(let K=3;K<=12;K++){ s=4711+sd; raw=fitToCanvas(wig(K), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, true); const nc=crossings.length; if(!best || Math.abs(nc-14)<Math.abs(best.nc-14)) best={K, nc}; }
        s=4711+sd; raw=fitToCanvas(wig(best.K), 0.92, true); closedCurve=false; drawing=false; finishCurve(true, false);
        for(const c of crossings){ c.over=(c.sA<c.sB)? 'A':'B'; c.pending=false; } updateCrossInfo(); updateKnotType(); window.__capSave=[ROD_CAP_MIN, ROD_CAP_PER_N]; ROD_CAP_MIN=40; ROD_CAP_PER_N=0; return {nc:crossings.length, det:knotDet, isUnknot}; }, seed);
      await sleep(300); await page.click('#play'); const p=await waitStatus(/^P done/, 120000); await page.evaluate(()=>{ ROD_CAP_MIN=window.__capSave[0]; ROD_CAP_PER_N=window.__capSave[1]; });
      return {knot:k, p:p.s.slice(0,120), ok:p.ok, E:await page.evaluate(()=>normE())}; };
    // проверки выхода пишет обёртка шага раунда (swTick — глобальная функция страницы; насос делает по нескольку шагов за задачу, опрос их не застал бы); смена поля — тем же
    // обработчиком, что Enter в поле (onchange), сразу после шага change.at
    const exitPoll=(change)=>page.evaluate((change)=>new Promise(res=>{ const t0=performance.now(), checks=[], orig=swTick; let set=null, start=null;
      swTick=function(){ const W=_sw; if(W && !start){ const d=window.__stirDbg(); start={E0:d.sw.E0, fr:d.sw.exitFrac, kind:d.kind, status:document.getElementById('status').textContent.slice(0,80)}; }
        const fr=swExitFrac(), r=orig.apply(this, arguments); if(W && !W.pb && W.i%20===0) checks.push([W.i, _ePrev, fr]);
        if(change && !set && _sw && _sw.i===change.at){ const el=document.getElementById('s2e'); el.value=String(change.v); el.onchange(); set={i:_sw.i, cfg:window.__stirCfg().s2e, fr:window.__stirDbg().sw.exitFrac, field:el.value}; }
        return r; };
      (function poll(){ if(start && !_stir){ swTick=orig; const sw=_dbgStir && _dbgStir.sw; res({ok:true, start, checks, set, why:sw && sw.why, steps:sw && sw.steps, ms:Math.round(performance.now()-t0)}); return; }
        if(performance.now()-t0>60000){ swTick=orig; res({ok:false, start, checks, set}); return; } setTimeout(poll, 4); })(); }), change||null);
    { await setField('s2b', 0); await setField('s2v', 0.25); await setHid('msN', 1); await setMs(1); const cfgD=await page.evaluate(()=>{ window.__shadow0=SREP.shadow; SREP.shadow=false; return window.__stirCfg(); });
      const tA=await tangleP(0); const exA=exitPoll(null); await page.click('#stir'); const rA=await exA; const pA=await waitStatus(/^P done \(round \d+ after S\)/, 120000); const bA=await btns();
      out.steps.energyExitOwnEnd={cfg:{s2b:cfgD.s2b, s2e:cfgD.s2e, s2l:cfgD.s2l}, tangle:tA, start:rA.start, why:rA.why, steps:rA.steps, nChecks:rA.checks.length, last:rA.checks.slice(-2), status:pA.s.slice(0,200)};
      const firstA=rA.ok && rA.start? rA.checks.find(c=>c[1]>0 && c[1]<Math.max(2.5, 0.6*rA.start.E0)) : null;
      C.energyExitOwnEnd=cfgD.s2b===0 && cfgD.s2e===0.6 && tA.ok && tA.knot.isUnknot && /step limit/.test(tA.p) && tA.E>1.05 && rA.ok && rA.start.fr===0.6 && rA.start.kind===2 && Math.abs(rA.start.E0/tA.E-1)<1e-12 && /^S \(Stir: 4 pears\) · round \d+/.test(rA.start.status) &&
        rA.why==='energy' && !!firstA && rA.steps===firstA[0] && pA.ok && /S: pears ×4 \(Stir\) loosened the knot \(\d+ steps\)/.test(pA.s) && !/on self-repulsion/.test(pA.s) && lit(bA)==='0' && vis(bA)==='1';
      // --- 5.09-exp: поле energy exit, набранное посреди раунда, действует со следующей проверки: раунд стартует с долей 0.05 (не кончается), после 25-го шага поле — 0.95
      await setField('s2e', 0.05); const tB=await tangleP(0); const exB=exitPoll({at:25, v:0.95}); await page.click('#stir'); const rB=await exB; const pB=await waitStatus(/^P done \(round \d+ after S\)/, 120000);
      out.steps.energyExitLive={tangle:{E:tB.E, p:tB.p}, start:rB.start, set:rB.set, why:rB.why, steps:rB.steps, checks:rB.checks.slice(0,6), status:pB.s.slice(0,200)};
      const firstB=rB.ok && rB.set? rB.checks.find(c=>c[0]>rB.set.i && c[1]>0 && c[1]<Math.max(2.5, 0.95*rB.start.E0)) : null;
      C.energyExitLive=tB.ok && rB.ok && rB.start.fr===0.05 && !!rB.set && rB.set.i===25 && rB.set.cfg===0.95 && rB.set.fr===0.95 && rB.set.field==='0.95' && rB.checks.filter(c=>c[0]<=rB.set.i).every(c=>c[2]===0.05) && rB.checks.filter(c=>c[0]>rB.set.i).every(c=>c[2]===0.95) &&
        rB.why==='energy' && !!firstB && rB.steps===firstB[0] && firstB[1]>=Math.max(2.5, 0.05*rB.start.E0) && pB.ok && /loosened the knot/.test(pB.s);
      await page.evaluate(()=>{ SREP.shadow=window.__shadow0; }); await setField('s2e', 0.45); await setHid('msN', 2); await setMs(2); }   // 0.45 — изменённое значение: его проверяет перезагрузка ниже
    // --- 5.03-exp: запятая в дробном поле вводит точку (раньше браузер её отбрасывал: «0,07» становилось 7 и упиралось в предел); стрелка ↑ шагает на 0.01, а не на единицу,
    //     в поле зоны (zone) — на 0.5
    await page.fill('#s2w', ''); await page.type('#s2w', '0,07'); await page.press('#s2w', 'Enter'); const comma=await page.evaluate(()=>({cfg:window.__stirCfg().s2w, val:document.getElementById('s2w').value}));
    await page.focus('#s2w'); await page.press('#s2w', 'ArrowUp'); const arrow=await page.evaluate(()=>({cfg:window.__stirCfg().s2w, val:document.getElementById('s2w').value, step:document.getElementById('s2w').step}));
    await page.focus('#s2z'); await page.press('#s2z', 'ArrowUp'); const arrowM=await page.evaluate(()=>({cfg:window.__stirCfg().s2z, val:document.getElementById('s2z').value})); await page.evaluate(()=>document.activeElement && document.activeElement.blur()); await setField('s2z', 0); await setField('s2w', 0.02);
    // вставка из буфера «0,05» — тоже 0.05 (разбор 5.03: вставлялось «005»)
    await page.fill('#s2w', ''); await page.focus('#s2w'); const pasted=await page.evaluate(()=>{ const el=document.getElementById('s2w'), dt=new DataTransfer(); dt.setData('text/plain', '0,05'); const ev=new ClipboardEvent('paste', {clipboardData:dt, bubbles:true, cancelable:true}); const notPrevented=el.dispatchEvent(ev); return {prevented:!notPrevented, val:el.value}; });
    await page.press('#s2w', 'Enter'); const paste=await page.evaluate(()=>({cfg:window.__stirCfg().s2w, val:document.getElementById('s2w').value}));
    await setField('s2w', 0.02);
    out.steps.fieldKeys={comma, arrow, arrowM, pasted, paste}; C.commaAndArrows=comma.cfg===0.07 && comma.val==='0.07' && Math.abs(arrow.cfg-0.08)<1e-12 && arrow.step==='0.01' && arrowM.cfg===0.5 && arrowM.val==='0.5' && pasted.prevented && paste.cfg===0.05 && paste.val==='0.05';
    // --- изменённое значение переживает перезагрузку
    await setField('s2n', 6); await setField('s2a', 250); await setField('s2w', 7);   // 7 — вне пределов: поле и значение встают на 0.5
    const beforeReload=await page.evaluate(()=>({cfg:window.__stirCfg(), s2w:document.getElementById('s2w').value, ls:JSON.parse(localStorage.getItem('knotEditorSettings')||'{}')}));
    await page.reload(); await page.waitForFunction(()=>typeof window.__stirDbg==='function', null, {timeout:60000}); await sleep(600);
    const afterReload=await page.evaluate(F=>({cfg:window.__stirCfg(), vals:F.map(id=>document.getElementById(id).value), msN:document.getElementById('msN').value}), FIELDS);
    out.steps.reload={before:beforeReload, after:afterReload};
    C.settingsSurviveReload=beforeReload.cfg.s2n===6 && beforeReload.cfg.s2a===250 && beforeReload.cfg.s2w===0.5 && beforeReload.s2w==='0.5' && beforeReload.ls.s2n===6 && beforeReload.ls.s2a===250 && beforeReload.ls.s2z===undefined && beforeReload.ls.s2l===undefined && beforeReload.ls.s2p===undefined && beforeReload.ls.s2j===undefined &&
      beforeReload.ls.s2e===0.45 && beforeReload.ls.s2b===undefined && beforeReload.ls.s2v===undefined &&   /* 5.09-exp: energy exit сохраняется так же; фон 0 и скорость 0.25 — умолчания, их в настройках нет */
      GONE.every(id=>!(id in beforeReload.ls)) && afterReload.cfg.s2n===6 && afterReload.cfg.s2a===250 && afterReload.cfg.s2w===0.5 && afterReload.cfg.s2v===0.25 && afterReload.cfg.s2z===0 && afterReload.cfg.s2e===0.45 && afterReload.cfg.s2b===0 &&
      afterReload.vals.join(',')==='6,250,0,0.5,0.25,2,0.45,0,1,1' && afterReload.cfg.s2j===1 && afterReload.msN==='2';   // в настройках только изменённые поля (s2z, s2b, s2v вернули к умолчанию — их там нет)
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
    { await setHid('msN', 1); await setMs(1);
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
  out.ok=Object.values(C).length>=NCHECKS && Object.values(C).every(Boolean);
  await browser.close();
  console.log(JSON.stringify(out));
})().catch(e=>{ console.error('SMOKE ERROR', e && e.stack || e); process.exit(1); });
