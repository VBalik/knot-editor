// browser_phone.js — ТЕЛЕФОННАЯ ВЁРСТКА в настоящем Chromium (5.15-exp). НЕ через harness.js:  node test/browser_phone.js
//   BPH_PAGE=<файл> — другая страница (по умолчанию index.html), BPH_DIR — папка для копии страницы и снимков (test/out/browser_phone),
//   BPH_ONLY=<разделы через запятую> — выборочно: layout,controls,run,wins,split,tap,drag,zoom,draw,robust,rotate,desktop,side,upload.
// Слова владельца: «Сделай телефонную вёрстку». До 5.15 панели 2D и 3D на телефоне стояли рядом с минимальными ширинами 240 + 340 px: на экране
// 375 px панель 3D обрезалась, от кнопки ▶ Physics было видно 17 px, кнопка Stir была за краем. С 5.15 в окне до 600 px панели стоят друг под другом.
// Экраны эмулируются контекстом Chromium с касаниями (isMobile, hasTouch); касания — настоящие, через Input.dispatchTouchEvent (у событий указателя
// pointerType 'touch'). Проверки:
//   stackedLayout      — семь экранов телефонов (320×568 … 430×932): панель 2D над панелью 3D, обе во всю ширину; каждый орган управления целиком на
//                        экране; ничего не выходит за правый край; оба холста не уже экрана минус 12 px и не ниже 150 / 180 px, размер растра равен
//                        размеру на экране × DPR; строка статуса внутри поля 3D;
//   fingerControls     — кнопки и чипы не ниже 36 px, шрифт числовых полей 16 px (iOS не увеличивает страницу при вводе), ползунки не короче 55 px;
//   randomPhysicsStir  — Random 60 → 60 пересечений, касание ▶ Physics → «P done», кнопка Stir доступна, касание Stir запускает раунд, Stop его кончает;
//   tryWindowsRow      — серия из 5 попыток: пять окон в один ряд, каждое целиком в поле 3D; касание окна выбирает попытку; двойное касание заголовка
//                        раскрывает окно, крестик сворачивает;
//   splitterDrag       — разделитель тянется пальцем: высота панели 2D меняется, холсты перестраиваются, доля запоминается ('knot.topH') и переживает
//                        перезагрузку, ширина настольного вида ('knot.leftW') не создаётся; двойное касание возвращает долю по умолчанию;
//   tapFlipsCrossing   — касание в 10 px от центра пересечения переключает именно его (и только его), на отпускании; касание пустого места ничего не меняет;
//   touchDoesNotStop   — касание поля 2D во время счёта Physics (без протяжки) счёт не останавливает;
//   dragMovesRope      — протяжка пальцем от верёвочки двигает её: кривая изменилась, статус «edited», число пересечений и тип узла целы при малой протяжке;
//   dragStaysUnderFinger — диаграмма на 150 пересечений показана уменьшенной: протяжка верёвочки на (30, 20) px — масштаб вида во время протяжки не меняется,
//                        точка верёвочки остаётся под пальцем (до 5.15 вид подгонялся на каждом движении: верёвочка уходила на 40 px от пальца, масштаб
//                        падал вдвое); на отпускании вид подгоняется — плавно, не рывком (при растянутом до 2 с переходе масштаб через 0.3 и 0.9 с лежит
//                        между прежним и подогнанным), число пересечений цело; палец, ушедший далеко за край поля, верёвочку за край не уводит;
//   pinchZoom          — два пальца разводятся на поле 2D: вид крупнее в 2 раза и больше, диаграмма не меняется; при увеличении касание в 6 px от центра
//                        пересечения переключает именно его (10 из 10; без увеличения соседние стоят в 9–12 px); два пальца сдвигают вид; сведение
//                        пальцев и двойное касание пустого места возвращают подогнанный вид; новая диаграмма показана подогнанной;
//   touchStateSurvives — состояние касания не «залипает»: Clear, пока палец лежит на верёвочке, а потом движение пальца — без ошибок страницы, поле 2D
//                        дальше отвечает (новая диаграмма подогнана, касание переключает пересечение); «щипок» продолжается, если один палец убрать и
//                        вернуть; палец, лежащий на виде 3D, не мешает другому пальцу править диаграмму;
//   splitExtremes      — экран 320×568: разделитель, утянутый до упора вниз и вверх, оставляет обеим панелям их кнопки и поле (вид 3D не ниже 100 px,
//                        поле 2D не ниже 80 px), строка статуса на экране;
//   mouseDragEases     — компьютер, мышь: после протяжки верёвочки вид 2D не прыгает — на отпускании он прежний и переходит к подогнанному плавно;
//   tapNearMiss        — касание в 19 px от пересечения (мимо кольца мыши, но ближе TOUCH.cross) переключает его и только его;
//   tapPicksNearest    — уменьшенная диаграмма на 60 пересечений: касание точно в пересечение, рядом с которым (ближе 20 px) есть пересечения с меньшим
//                        номером, переключает именно его — ближайшее, а не первое по списку;
//   canvasFollowsField — поле 2D изменило размер без события окна (панель кнопок стала выше) — растр холста идёт за ним (ResizeObserver);
//   pageNotZoomed      — два пальца, разведённые на панели кнопок, на строке статуса и на заголовке окна, страницу не увеличивают (visualViewport.scale
//                        остаётся 1; до правки — до 5 раз), страница не прокручивается;
//   fingerDraws        — палец рисует замкнутую кривую с самопересечением: диаграмма построена; второй палец посреди штриха штрих не сбрасывает;
//   rotation           — поворот экрана 375×812 → 812×375 → обратно: вид в два столбца и снова столбцом, холсты по размеру, диаграмма цела;
//   desktopUntouched   — окна 1280×800 и 1920×1080 без касаний: панели рядом, панель кнопок 52 px со скруглением 999 px, кнопки и чипы 32 px, шрифт
//                        числового поля 12 px, окно 601 px — тоже в два столбца;
//   leftWidthKept      — ширина левой панели, выбранная разделителем на компьютере (600 px в окне 1000 px), переживает сужение окна до 560 px (панели
//                        столбцом) и обратно: панель снова 600 px, запись 'knot.leftW' прежняя;
//   sideTouch          — телефон на боку (812×375 и маленький 568×320, касания): панели рядом, органы управления под палец, всё на экране;
//   uploadAndroid      — загрузка картинки с телефона, Android (контекст с User-Agent Android): кнопка Upload открывает меню «Photos / Files», оба пункта под
//                        палец и на экране, касание мимо закрывает меню; «Photos» открывает выбор с accept="image/*" (системный выбор фото), «Files» — поле,
//                        в списке типов которого есть не-картинка (обычный выбор файлов); рисунок трилистника (PNG) → «image: 3 crossings», det 3; тот же
//                        рисунок как фото JPEG, повёрнутое на бок с пометкой EXIF, читается в правильном положении; файл не-картинка и HEIC, который браузер
//                        не открыл, дают понятное сообщение; из загруженной диаграммы Physics доходит до покоя;
//   uploadIphone       — iPhone (User-Agent iPhone): меню нет, Upload сразу открывает системный выбор (там «Photo Library / Take Photo / Choose File») с
//                        accept="image/*"; фото 12 Мп (4032×3024) уменьшается до 1600 px и распознаётся;
//   uploadDesktop      — компьютер: Upload сразу открывает выбор файла, как прежде, картинка распознаётся;
//   noErrors           — ошибок страницы и консоли нет.
// На странице 5.14 падают все проверки, кроме desktopUntouched и noErrors (на ней касание идёт путём мыши, панели стоят рядом).
'use strict';
const fs=require('fs'), path=require('path'), {chromium}=require('playwright');
const ROOT=path.resolve(__dirname, '..'), SRC=path.resolve(process.env.BPH_PAGE||path.join(ROOT, 'index.html')), DIR=path.resolve(process.env.BPH_DIR||path.join(ROOT, 'test/out/browser_phone'));
const ONLY=(process.env.BPH_ONLY||'layout,controls,run,wins,split,tap,drag,zoom,draw,robust,rotate,desktop,side,upload').split(',');
fs.mkdirSync(DIR, {recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r, ms));
// модули three.js берутся из пакетов стенда: CDN из облака недоступен
const NM=fs.existsSync(path.join(ROOT, 'test/node_modules/three'))? path.join(ROOT, 'test/node_modules') : '/home/user/knot-editor/test/node_modules';
function localThree(html){ const n0=html.length;
  html=html.replace('<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>', '<script src="file://'+path.join(NM, 'three/build/three.min.js')+'"></script>')
           .replace('<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"></script>', '<script src="file://'+path.join(NM, 'three/examples/js/controls/OrbitControls.js')+'"></script>');
  if(html.length===n0) throw new Error('three.js script tags not found in the page'); return html; }
// ---------- картинка узла для проверки загрузки: трилистник тёмной линией по белому, у нижней пряди на каждом пересечении разрыв ----------
function knotPicture(W, H){ const hw=Math.max(2.5, Math.min(W, H)/150), R=0.36*Math.min(W, H)/3, cx=W/2, cy=H/2, f=(t)=>[cx+R*(Math.sin(t)+2*Math.sin(2*t)), cy+R*(Math.cos(t)-2*Math.cos(2*t))];
  const M=900, P=[]; for(let i=0;i<M;i++) P.push(f(2*Math.PI*i/M)); const ev=[];   // самопересечения ломаной
  for(let i=0;i<M;i++) for(let j=i+3;j<M;j++){ if(i===0 && j>=M-3) continue; const a=P[i], b=P[(i+1)%M], c=P[j], d=P[(j+1)%M], r=[b[0]-a[0], b[1]-a[1]], q=[d[0]-c[0], d[1]-c[1]], den=r[0]*q[1]-r[1]*q[0]; if(Math.abs(den)<1e-12) continue;
    const u=((c[0]-a[0])*q[1]-(c[1]-a[1])*q[0])/den, v=((c[0]-a[0])*r[1]-(c[1]-a[1])*r[0])/den; if(u>=0 && u<1 && v>=0 && v<1){ const x=a[0]+u*r[0], y=a[1]+u*r[1]; ev.push({t:(i+u)/M, x, y}, {t:(j+v)/M, x, y}); } }
  ev.sort((p, q)=>p.t-q.t); const under=ev.filter((e, k)=>k%2===1);   // чередование: каждый второй проход — снизу
  const img=Buffer.alloc(W*H*4, 250); for(let i=3;i<img.length;i+=4) img[i]=255; const len=2*Math.PI*R*4.5, N=Math.ceil(len/0.5), gap=3.4*hw, r2=hw*hw, h=Math.ceil(hw);
  for(let k=0;k<N;k++){ const t=k/N, [x, y]=f(2*Math.PI*t); let skip=false; for(const e of under){ let dt=Math.abs(t-e.t); dt=Math.min(dt, 1-dt); if(dt<0.05 && Math.hypot(x-e.x, y-e.y)<gap){ skip=true; break; } } if(skip) continue;
    const x0=Math.round(x), y0=Math.round(y); for(let yy=y0-h;yy<=y0+h;yy++){ if(yy<0 || yy>=H) continue; for(let xx=x0-h;xx<=x0+h;xx++){ if(xx<0 || xx>=W) continue; if((xx-x)*(xx-x)+(yy-y)*(yy-y)<=r2){ const o=(yy*W+xx)*4; img[o]=28; img[o+1]=30; img[o+2]=44; } } } }
  return {width:W, height:H, data:img, crossings:ev.length/2}; }
function rotateCCW(im){ const W=im.width, H=im.height, out=Buffer.alloc(W*H*4); for(let y=0;y<H;y++) for(let x=0;x<W;x++){ const o=(y*W+x)*4, o2=((W-1-x)*H+y)*4; out[o2]=im.data[o]; out[o2+1]=im.data[o+1]; out[o2+2]=im.data[o+2]; out[o2+3]=255; } return {width:H, height:W, data:out}; }   // пиксели хранятся повёрнутыми; пометка EXIF 6 возвращает их на место
function withExif(jpeg, orient){ const tiff=Buffer.from([0x49,0x49,0x2A,0x00, 8,0,0,0, 1,0, 0x12,0x01, 3,0, 1,0,0,0, orient,0,0,0, 0,0,0,0]), body=Buffer.concat([Buffer.from('Exif\0\0', 'binary'), tiff]), n=body.length+2;
  return Buffer.concat([jpeg.slice(0, 2), Buffer.from([0xFF, 0xE1, (n>>8)&255, n&255]), body, jpeg.slice(2)]); }
const PHONES=[[320,568],[360,640],[375,667],[375,812],[390,844],[412,915],[430,932]];
(async ()=>{
  const out={page:path.basename(SRC), steps:{}, checks:{}}; const C=out.checks, S=out.steps;
  const PAGE=path.join(DIR, 'page.html'); fs.writeFileSync(PAGE, localThree(fs.readFileSync(SRC, 'utf8')));
  const browser=await chromium.launch({headless:true, args:['--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl']});
  const log={console:[], pageErrors:[]};
  const dialogs=[];
  const open=async(w, h, touch, ua)=>{ const o=touch? {viewport:{width:w, height:h}, deviceScaleFactor:2, isMobile:true, hasTouch:true} : {viewport:{width:w, height:h}, deviceScaleFactor:1}; if(ua) o.userAgent=ua; const ctx=await browser.newContext(o);
    const page=await ctx.newPage(); page.on('console', m=>{ const t=m.type(), x=m.text(); if(t==='error' && !/Failed to load resource/.test(x)) log.console.push({type:t, text:x.slice(0,300)}); });   // страница с диска стучится к локальному серверу разработки (телеметрия) — его здесь нет
    page.on('pageerror', e=>log.pageErrors.push(String(e).slice(0,300)));
    page.on('dialog', d=>{ dialogs.push(d.message()); d.dismiss().catch(()=>{}); });   // окна сообщений страницы (ошибка загрузки картинки, ошибка программы) — запомнить и закрыть
    await page.addInitScript(()=>{ window.__dblTapMs=2500; });   // программная отрисовка доставляет касания медленно: между двумя касаниями проходит до секунды (люк страницы; переживает перезагрузку)
    await page.goto('file://'+PAGE); await page.waitForFunction(()=>typeof randomKnot==='function' && !!document.getElementById('gl') && typeof window.__stirDbg==='function', null, {timeout:60000}); await sleep(500);

    const cdp=touch? await ctx.newCDPSession(page) : null;
    const T={ctx, page, cdp,
      start:(x, y, id)=>cdp.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x, y, id:id||0}]}),
      move:(x, y, id)=>cdp.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x, y, id:id||0}]}),
      end:()=>cdp.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]}),
      tap:async(x, y)=>{ await T.start(x, y); await sleep(40); await T.end(); await sleep(60); },
      two:(type, a, b)=>cdp.send('Input.dispatchTouchEvent', {type, touchPoints:[{x:a[0], y:a[1], id:0}, {x:b[0], y:b[1], id:1}]}),
      // щипок: два пальца от расстояния d0 до d1 вокруг точки (cx, cy), затем сдвиг обоих на (px, py)
      pinch:async(cx, cy, d0, d1, px, py)=>{ px=px||0; py=py||0; await T.start(cx-d0/2, cy, 0); await sleep(30); await T.two('touchStart', [cx-d0/2, cy], [cx+d0/2, cy]); await sleep(30);
        for(let i=1;i<=8;i++){ const d=d0+(d1-d0)*i/8; await T.two('touchMove', [cx-d/2, cy], [cx+d/2, cy]); await sleep(16); }
        if(px || py) for(let i=1;i<=6;i++){ await T.two('touchMove', [cx-d1/2+px*i/6, cy+py*i/6], [cx+d1/2+px*i/6, cy+py*i/6]); await sleep(16); }
        await T.end(); await sleep(120); },
      drag:async(x0, y0, x1, y1, n)=>{ n=n||10; await T.start(x0, y0); await sleep(30); for(let i=1;i<=n;i++){ await T.move(x0+(x1-x0)*i/n, y0+(y1-y0)*i/n); await sleep(16); } await T.end(); await sleep(80); },
      setN:(id, v)=>page.evaluate(([id, v])=>{ const f=document.getElementById(id); f.value=String(v); f.dispatchEvent(new Event('input', {bubbles:true})); f.dispatchEvent(new Event('change', {bubbles:true})); }, [id, v]),
      seed:(sd)=>page.evaluate((sd)=>{ let s=sd; Math.random=()=>{ s=(Math.imul(s,1103515245)+12345)&0x7fffffff; return s/0x7fffffff; }; }, sd),
      rect:(id)=>page.evaluate((id)=>{ const b=document.getElementById(id).getBoundingClientRect(); return {x:b.left, y:b.top, w:b.width, h:b.height}; }, id),
      status:()=>page.evaluate(()=>document.getElementById('status').textContent),
      waitDone:async(ms)=>{ const t=Date.now(); while(Date.now()-t<ms){ if(await page.evaluate(()=>!running && !_stir && /^P done/.test(document.getElementById('status').textContent))) return true; await sleep(250); } return false; } };
    return T; };
  // состояние раскладки одной командой
  const layoutOf=(page)=>page.evaluate(()=>{ const R=(e)=>{ const b=e.getBoundingClientRect(); return {x:b.left, y:b.top, w:b.width, h:b.height, r:b.right, b:b.bottom}; }, g=(id)=>document.getElementById(id), vw=innerWidth, vh=innerHeight, o={vw, vh};
    for(const id of ['left','right','splitter','draw','gl','statusPill','clear','randKnot','randN','imgLoad','play','stir','msN','thick','zone']) o[id]=R(g(id));
    o.dir=getComputedStyle(g('app')).flexDirection; o.scrollW=document.documentElement.scrollWidth; o.scrollH=document.documentElement.scrollHeight;
    let over=[]; for(const e of document.querySelectorAll('#app *')){ if(getComputedStyle(e).display==='none') continue; const b=e.getBoundingClientRect(); if(b.width>0 && b.height>0 && (b.right>vw+0.5 || b.left<-0.5 || b.bottom>vh+0.5)) over.push(e.id||e.className||e.tagName); } o.over=over.slice(0,6);
    const dpr=(typeof DPR!=='undefined')? DPR : 1, d=g('draw'), c=g('gl'); o.bitmap={dw:d.width, dh:d.height, gw:c.width, gh:c.height, dpr, pr:(typeof renderer!=='undefined')? renderer.getPixelRatio() : 1};
    o.heights=[...document.querySelectorAll('.topbar button, .topbar .chip')].filter(e=>e.offsetWidth>0 && !e.closest('.chip button') && !(e.tagName==='BUTTON' && e.closest('.chip'))).map(e=>Math.round(e.getBoundingClientRect().height));
    o.fonts=[...document.querySelectorAll('.topbar input[type=number]')].filter(e=>e.offsetWidth>0).map(e=>parseFloat(getComputedStyle(e).fontSize)); o.sliders=[...document.querySelectorAll('.topbar input[type=range]')].filter(e=>e.offsetWidth>0).map(e=>Math.round(e.getBoundingClientRect().width));
    const tb=document.querySelector('#left .topbar'), cs=getComputedStyle(tb); o.bar={h:Math.round(tb.getBoundingClientRect().height), radius:cs.borderRadius, minH:cs.minHeight}; o.chipH=Math.round(document.querySelector('#left .chip').getBoundingClientRect().height); o.numFont=getComputedStyle(g('randN')).fontSize;
    o.stacked=window.__stacked? window.__stacked() : null; return o; });
  const bitmapOk=(L)=>Math.abs(L.bitmap.dw-Math.floor(L.draw.w*L.bitmap.dpr))<=1 && Math.abs(L.bitmap.dh-Math.floor(L.draw.h*L.bitmap.dpr))<=1 && Math.abs(L.bitmap.gw-L.gl.w*L.bitmap.pr)<=2 && Math.abs(L.bitmap.gh-L.gl.h*L.bitmap.pr)<=2;
  const inside=(r, L)=>r.x>=-0.5 && r.y>=-0.5 && r.r<=L.vw+0.5 && r.b<=L.vh+0.5 && r.w>0 && r.h>0;
  try{
    // ---------- (1) раскладка на семи экранах ----------
    if(ONLY.includes('layout') || ONLY.includes('controls')){ const rows=[];
      for(const [w, h] of PHONES){ const T=await open(w, h, true); await T.seed(5); await T.setN('randN', 12); await T.page.tap('#randKnot'); await sleep(500); const L=await layoutOf(T.page);
        rows.push({vp:w+'x'+h, dir:L.dir, left:[L.left.x, L.left.y, L.left.w, L.left.h].map(Math.round), right:[L.right.x, L.right.y, L.right.w, L.right.h].map(Math.round), draw:[L.draw.w, L.draw.h].map(Math.round), gl:[L.gl.w, L.gl.h].map(Math.round), over:L.over, scrollW:L.scrollW,
          stacked:L.dir==='column' && L.left.b<=L.right.y+0.5 && Math.abs(L.left.w-w)<1 && Math.abs(L.right.w-w)<1,
          controls:['clear','randKnot','randN','imgLoad','play','stir','msN','thick','zone'].filter(id=>!inside(L[id], L)),
          canvases:L.draw.w>=w-12 && L.draw.h>=150 && L.gl.w>=w-12 && L.gl.h>=180 && bitmapOk(L), pillIn:L.statusPill.x>=L.gl.x-0.5 && L.statusPill.r<=L.gl.r+0.5 && L.statusPill.b<=L.gl.b+0.5 && L.statusPill.y>=L.gl.y,
          heights:[Math.min(...L.heights), Math.max(...L.heights)], fonts:L.fonts, sliders:L.sliders, barRadius:L.bar.radius});
        if(w===375 && h===812) await T.page.screenshot({path:path.join(DIR, 'phone_375x812.png')}); if(w===320) await T.page.screenshot({path:path.join(DIR, 'phone_320x568.png')});
        await T.ctx.close(); }
      S.layout=rows;
      if(ONLY.includes('layout')) C.stackedLayout=rows.length===PHONES.length && rows.every(r=>r.stacked && r.controls.length===0 && r.over.length===0 && r.scrollW<=+r.vp.split('x')[0] && r.canvases && r.pillIn);
      if(ONLY.includes('controls')) C.fingerControls=rows.every(r=>r.heights[0]>=36 && r.fonts.length===2 && r.fonts.every(f=>f>=16) && r.sliders.length===2 && r.sliders.every(v=>v>=55)); }

    // ---------- (2) основной сценарий на 375×812 ----------
    const T=await open(375, 812, true), page=T.page;
    if(ONLY.includes('run')){ await T.seed(11); await T.setN('randN', 60); await page.tap('#randKnot'); await sleep(900); const n=await page.evaluate(()=>crossings.length), st0=await T.status();
      await T.setN('msN', 1); await page.tap('#play'); const started=await page.evaluate(()=>running || /^P/.test(document.getElementById('status').textContent)); const done=await T.waitDone(240000); const st1=await T.status();
      const stirOn=await page.evaluate(()=>!document.getElementById('stir').disabled); const pill=await page.evaluate(()=>{ const p=document.getElementById('statusPill').getBoundingClientRect(), t=document.getElementById('stText'); return {text:t.textContent.slice(0,60), b:p.bottom, vh:innerHeight, h:p.height}; });
      await page.tap('#stir'); await sleep(1200); const inStir=await page.evaluate(()=>!!_stir), stS=await T.status(); await page.tap('#play'); await sleep(600); const afterStop=await page.evaluate(()=>({stir:!!_stir, running, label:document.getElementById('play').textContent}));
      S.run={n, st0:st0.slice(0,120), started, done, st1:st1.slice(0,100), stirOn, pill, inStir, stS:stS.slice(0,80), afterStop};
      C.randomPhysicsStir=n===60 && /drawn at \d+% scale/.test(st0) && done && /^P done/.test(st1) && stirOn && pill.text.length>0 && pill.b<=pill.vh && inStir && /^S/.test(stS) && !afterStop.stir && !afterStop.running; }

    if(ONLY.includes('wins')){ await page.tap('#clear'); await T.seed(3); await T.setN('randN', 10); await page.tap('#randKnot'); await sleep(500); await T.setN('msN', 5); await page.tap('#play'); const done=await T.waitDone(240000); await sleep(600);
      const W=()=>page.evaluate(()=>{ const g=document.getElementById('gl').getBoundingClientRect(); return {gl:[g.left, g.top, g.right, g.bottom], wins:[...document.querySelectorAll('.msWin')].map(w=>{ const b=w.getBoundingClientRect(), h=w.querySelector('.msHead').getBoundingClientRect(); return {k:+w.dataset.k, x:b.left, y:b.top, r:b.right, b:b.bottom, w:b.width, h:b.height, hx:h.left+h.width/2, hy:h.top+h.height/2, cls:w.className, vis:getComputedStyle(w).visibility}; })}; });
      const w0=await W(); const row=w0.wins.length===5 && w0.wins.every(w=>Math.abs(w.y-w0.wins[0].y)<1 && w.x>=w0.gl[0] && w.r<=w0.gl[2]+0.5 && w.y>=w0.gl[1] && w.b<=w0.gl[3] && w.w>=50 && w.h>=60);
      const t2=w0.wins.find(w=>w.k===2) || w0.wins[1]; await T.tap(t2.x+t2.w/2, t2.b-18); await sleep(400); const w1=await W(); const selected=!!(w1.wins.find(w=>w.k===t2.k)||{cls:''}).cls.match(/\bshown\b/);
      await T.tap(t2.hx, t2.hy); await sleep(120); await T.tap(t2.hx, t2.hy); await sleep(900); const w2=await W(); const mx=w2.wins.find(w=>/\bmax\b/.test(w.cls)); const expanded=!!mx && mx.k===t2.k && mx.w>w0.gl[2]-w0.gl[0]-20;
      await page.screenshot({path:path.join(DIR, 'phone_window_max.png')});
      if(mx){ const cb=await page.evaluate(()=>{ const b=document.querySelector('.msWin.max .msClose').getBoundingClientRect(); return [b.left+b.width/2, b.top+b.height/2, b.width, b.height]; }); await T.tap(cb[0], cb[1]); await sleep(900); }
      const w3=await W(); const collapsed=!w3.wins.some(w=>/\bmax\b/.test(w.cls)) && w3.wins.length===5 && w3.wins.every(w=>w.vis!=='hidden');
      S.wins={done, n:w0.wins.length, row, tile:[Math.round(w0.wins[0].w), Math.round(w0.wins[0].h)], selected, expanded, collapsed};
      C.tryWindowsRow=done && row && selected && expanded && collapsed; await page.screenshot({path:path.join(DIR, 'phone_series.png')}); }

    if(ONLY.includes('split')){ const L0=await layoutOf(page); const sp=L0.splitter, x=sp.x+sp.w/2, y=sp.y+sp.h/2; await T.drag(x, y, x, y-90, 9); await sleep(400); const L1=await layoutOf(page);
      const ls=await page.evaluate(()=>({topH:localStorage.getItem('knot.topH'), leftW:localStorage.getItem('knot.leftW'), css:document.getElementById('app').style.getPropertyValue('--topH')}));
      await page.reload(); await page.waitForFunction(()=>typeof randomKnot==='function' && !!document.getElementById('gl'), null, {timeout:60000}); await sleep(600); const L2=await layoutOf(page);
      const sp2=L2.splitter; await T.tap(sp2.x+sp2.w/2, sp2.y+sp2.h/2); await sleep(120); await T.tap(sp2.x+sp2.w/2, sp2.y+sp2.h/2); await sleep(500); const L3=await layoutOf(page); const ls3=await page.evaluate(()=>localStorage.getItem('knot.topH'));
      S.split={h0:Math.round(L0.left.h), h1:Math.round(L1.left.h), h2:Math.round(L2.left.h), h3:Math.round(L3.left.h), ls, ls3, bitmap1:bitmapOk(L1), bitmap3:bitmapOk(L3), draw1:[L1.draw.w, L1.draw.h].map(Math.round)};
      C.splitterDrag=Math.abs((L0.left.h-L1.left.h)-90)<=6 && bitmapOk(L1) && L1.over.length===0 && +ls.topH>0.2 && +ls.topH<0.75 && ls.leftW===null && Math.abs(L2.left.h-L1.left.h)<=3 && Math.abs(L3.left.h-L0.left.h)<=2 && ls3===null && bitmapOk(L3); }

    if(ONLY.includes('tap')){ await page.tap('#clear'); await T.seed(21); await T.setN('randN', 8); await page.tap('#randKnot'); await sleep(600);
      const X=()=>page.evaluate(()=>{ const r=document.getElementById('draw').getBoundingClientRect(); return {s:_v2.s, list:crossings.map(c=>({x:r.left+c.x*_v2.s+_v2.tx, y:r.top+c.y*_v2.s+_v2.ty, over:c.over})), det:String(knotDet), status:document.getElementById('status').textContent.slice(0,80), r:[r.left, r.top, r.right, r.bottom]}; });
      const a=await X(); const res=[]; for(const i of [0, 3, 6]){ const c=a.list[i], b0=await X(); await T.tap(c.x+8, c.y+6); await sleep(250); const b1=await X(); res.push({i, flipped:b0.list[i].over!==b1.list[i].over, others:b1.list.filter((q, j)=>j!==i && q.over!==b0.list[j].over).length}); }
      const st=(await X()).status; const b2=await X(); await T.tap(a.r[0]+6, a.r[1]+6); await sleep(250); const b3=await X(); const empty=b3.list.every((q, j)=>q.over===b2.list[j].over);   // угол поля — пусто
      // «на отпускании»: после touchStart проход ещё прежний
      const c5=a.list[5], d0=await X(); await T.start(c5.x, c5.y); await sleep(120); const d1=await X(); await T.end(); await sleep(250); const d2=await X();
      S.tap={n:a.list.length, s:a.s, res, st, empty, onRelease:[d0.list[5].over, d1.list[5].over, d2.list[5].over]};
      C.tapFlipsCrossing=a.list.length===8 && res.every(r=>r.flipped && r.others===0) && /crossing flipped|unknot|det/.test(st) && empty && d1.list[5].over===d0.list[5].over && d2.list[5].over!==d0.list[5].over;
      // рядом, но мимо кольца мыши: 19 px от пересечения в сторону от соседей — палец попадает (TOUCH.cross = 22 px на экране)
      const nm=await page.evaluate(()=>{ const r=document.getElementById('draw').getBoundingClientRect(), s=_v2.s, L=crossings.map(c=>({x:r.left+c.x*s+_v2.tx, y:r.top+c.y*s+_v2.ty})); let best=null;
        for(let i=0;i<L.length;i++) for(let k=0;k<24;k++){ const a=k*Math.PI/12, x=L[i].x+19*Math.cos(a), y=L[i].y+19*Math.sin(a); if(x<r.left+5 || x>r.right-5 || y<r.top+5 || y>r.bottom-5) continue;
          let m=Infinity; for(let j=0;j<L.length;j++) if(j!==i) m=Math.min(m, Math.hypot(L[j].x-x, L[j].y-y)); if(!best || m>best.m) best={i, x, y, m:+m.toFixed(1), hit:+(crossHitR(i)*s).toFixed(1)}; } return best; });
      const n0=await X(); await T.tap(nm.x, nm.y); await sleep(250); const n1=await X();
      S.nearMiss={at:nm, flipped:n0.list[nm.i].over!==n1.list[nm.i].over, others:n1.list.filter((q, j)=>j!==nm.i && q.over!==n0.list[j].over).length};
      C.tapNearMiss=nm.hit<18.5 && nm.m>24 && S.nearMiss.flipped && S.nearMiss.others===0;
      // ближайшее, а не первое по списку: уменьшенная диаграмма, пересечения на экране в ~10 px друг от друга
      await T.seed(5); await T.setN('randN', 60); await page.tap('#randKnot'); await sleep(900);
      const nn=await page.evaluate(()=>{ const r=document.getElementById('draw').getBoundingClientRect(), s=_v2.s, L=crossings.map(c=>({x:r.left+c.x*s+_v2.tx, y:r.top+c.y*s+_v2.ty})), out=[];
        for(let i=L.length-1;i>=0 && out.length<5;i--){ if(L[i].x<r.left+6 || L[i].x>r.right-6 || L[i].y<r.top+6 || L[i].y>r.bottom-6) continue; let lower=0; for(let j=0;j<i;j++) if(Math.hypot(L[j].x-L[i].x, L[j].y-L[i].y)<20) lower++; if(lower>0) out.push({i, x:L[i].x, y:L[i].y, lower}); }
        return {n:crossings.length, s:+s.toFixed(3), list:out}; });
      const nr=[]; for(const t of nn.list){ const b0=await X(); await T.tap(t.x, t.y); await sleep(250); const b1=await X(); nr.push({i:t.i, lower:t.lower, flipped:b0.list[t.i].over!==b1.list[t.i].over, others:b1.list.filter((q, j)=>j!==t.i && q.over!==b0.list[j].over).length}); }
      S.nearest={n:nn.n, s:nn.s, res:nr}; C.tapPicksNearest=nn.n===60 && nn.s<0.8 && nr.length>=3 && nr.every(r=>r.flipped && r.others===0);
      // касание без протяжки не останавливает Physics: касаемся верёвочки вдали от пересечений (рядом с пересечением касание переключило бы проход — это правка, она счёт останавливает)
      await T.seed(9); await T.setN('randN', 40); await page.tap('#randKnot'); await sleep(900); await T.setN('msN', 1);
      const q=await page.evaluate(()=>{ const r=document.getElementById('draw').getBoundingClientRect(); let bi=0, bd=-1; for(let i=0;i<smooth.length;i+=2){ let m=Infinity; for(const c of crossings) m=Math.min(m, Math.hypot(c.x-smooth[i].x, c.y-smooth[i].y)); if(m>bd){ bd=m; bi=i; } } return {x:r.left+smooth[bi].x*_v2.s+_v2.tx, y:r.top+smooth[bi].y*_v2.s+_v2.ty, far:bd*_v2.s}; });
      await page.tap('#play'); await sleep(500); const run0=await page.evaluate(()=>running); await T.tap(q.x, q.y); await sleep(300); const run1=await page.evaluate(()=>running), stR=await T.status();
      await page.tap('#play'); await sleep(500); S.tapRun={run0, run1, far:Math.round(q.far), stR:stR.slice(0,60)}; C.touchDoesNotStop=q.far>24 && run0===true && run1===true; }

    if(ONLY.includes('drag')){ await page.tap('#clear'); await T.seed(21); await T.setN('randN', 8); await page.tap('#randKnot'); await sleep(600);
      const pick=await page.evaluate(()=>{ const r=document.getElementById('draw').getBoundingClientRect(); let bi=0, bd=-1; for(let i=0;i<smooth.length;i+=3){ let m=Infinity; for(const c of crossings) m=Math.min(m, Math.hypot(c.x-smooth[i].x, c.y-smooth[i].y)); if(m>bd){ bd=m; bi=i; } }
        return {i:bi, far:bd*_v2.s, x:r.left+smooth[bi].x*_v2.s+_v2.tx, y:r.top+smooth[bi].y*_v2.s+_v2.ty, cx:r.left+r.width/2, cy:r.top+r.height/2, n:crossings.length, det:String(knotDet), sum:smooth.reduce((a, q)=>a+q.x+q.y, 0)}; });
      const dx=(pick.cx-pick.x), dy=(pick.cy-pick.y), d=Math.hypot(dx, dy)||1, k=14/d; await T.drag(pick.x, pick.y, pick.x+dx*k, pick.y+dy*k, 8); await sleep(400);
      const after=await page.evaluate(()=>({n:crossings.length, det:String(knotDet), sum:smooth.reduce((a, q)=>a+q.x+q.y, 0), status:document.getElementById('status').textContent.slice(0,60), closed:!!closedCurve, kd:!!_kd}));
      S.drag={pick:{far:Math.round(pick.far), n:pick.n, det:pick.det}, after};
      C.dragMovesRope=pick.far>TOUCHROPE() && Math.abs(after.sum-pick.sum)>1 && /^edited/.test(after.status) && after.closed && !after.kd && after.n===pick.n && after.det===pick.det; }

    if(ONLY.includes('drag')){ await page.tap('#clear'); await T.seed(13); await T.setN('randN', 150); await page.tap('#randKnot'); await sleep(2500);
      const pick=await page.evaluate(()=>{ const r=document.getElementById('draw').getBoundingClientRect(); let bi=0, bd=-1; for(let i=0;i<smooth.length;i+=2){ let m=Infinity; for(const c of crossings) m=Math.min(m, Math.hypot(c.x-smooth[i].x, c.y-smooth[i].y)); if(m>bd){ bd=m; bi=i; } }
        window.__dragI=bi; return {far:bd*_v2.s, x:r.left+smooth[bi].x*_v2.s+_v2.tx, y:r.top+smooth[bi].y*_v2.s+_v2.ty, s:_v2.s, n:crossings.length, det:String(knotDet), cx:r.left+r.width/2, cy:r.top+r.height/2}; });
      const sx=(pick.x<pick.cx)? -1 : 1, sy=(pick.y<pick.cy)? -1 : 1, ex=pick.x+30*sx, ey=pick.y+20*sy;   // наружу от центра: раньше именно так вид начинал сжиматься
      await T.start(pick.x, pick.y); await sleep(30); const ss=[]; for(let i=1;i<=10;i++){ await T.move(pick.x+(ex-pick.x)*i/10, pick.y+(ey-pick.y)*i/10); await sleep(20); ss.push(await page.evaluate(()=>+_v2.s.toFixed(4))); }
      const held=await page.evaluate(()=>{ const r=document.getElementById('draw').getBoundingClientRect(), q=smooth[window.__dragI]; return {x:r.left+q.x*_v2.s+_v2.tx, y:r.top+q.y*_v2.s+_v2.ty, kd:!!_kd}; });
      await T.end(); await sleep(300); await page.waitForFunction(()=>!_vTw && !_kd, null, {timeout:20000}); await sleep(200); const after=await page.evaluate(()=>({s:+_v2.s.toFixed(4), n:crossings.length, det:String(knotDet), status:document.getElementById('status').textContent.slice(0,40), whole:(()=>{ const w=document.getElementById('draw').clientWidth, h=document.getElementById('draw').clientHeight; for(const q of smooth){ const x=q.x*_v2.s+_v2.tx, y=q.y*_v2.s+_v2.ty; if(x<0 || y<0 || x>w || y>h) return false; } return true; })()}));
      // плавная подгонка: переход растянут до 2 с — масштаб через 0.3 и 0.9 с лежит между «замороженным» и подогнанным
      await page.evaluate(()=>{ ZOOM2D.tween=2000; }); const p2=await page.evaluate(()=>{ const r=document.getElementById('draw').getBoundingClientRect(), q=smooth[window.__dragI]; return {x:r.left+q.x*_v2.s+_v2.tx, y:r.top+q.y*_v2.s+_v2.ty, s:_v2.s, r:[r.left, r.top, r.right, r.bottom]}; });
      await page.evaluate(()=>{ window.__rec=[]; const t0=performance.now(), id=setInterval(()=>{ window.__rec.push([Math.round(performance.now()-t0), _v2.s, !!_kd]); if(performance.now()-t0>9000) clearInterval(id); }, 40); });   // запись масштаба внутри страницы: замер «снаружи» на занятой машине опаздывает
      await T.start(p2.x, p2.y); await sleep(30); for(let i=1;i<=6;i++){ await T.move(p2.x+sx*4*i, p2.y+sy*3*i); await sleep(16); } await sleep(400); await T.end(); await sleep(600); await page.waitForFunction(()=>!_vTw && !_kd, null, {timeout:30000}); await sleep(900);
      const rec=await page.evaluate(()=>window.__rec); await page.evaluate(()=>{ ZOOM2D.tween=180; });
      let iUp=-1; for(let i=1;i<rec.length;i++) if(rec[i-1][2] && !rec[i][2]){ iUp=i; break; } const sHold=iUp>0? rec[iUp-1][1] : NaN, tUp=iUp>0? rec[iUp][0] : 0, sEnd=rec.length? rec[rec.length-1][1] : NaN;
      const tEnd=rec.length? rec[rec.length-1][0] : 0, moving=rec.filter((q, i)=>i>=iUp && Math.abs(q[1]-sHold)>1e-6 && Math.abs(q[1]-sEnd)>1e-6).map(q=>q[1]), mid=moving, late=rec.filter(q=>q[0]>tEnd-600).map(q=>q[1]);   // moving — кадры перехода: масштаб уже не прежний и ещё не подогнанный
      // палец далеко за краем поля: верёвочка остаётся в поле
      await page.waitForFunction(()=>!_vTw && !_kd, null, {timeout:20000});
      const p3=await page.evaluate(()=>{ const r=document.getElementById('draw').getBoundingClientRect(), q=smooth[window.__dragI]; return {x:r.left+q.x*_v2.s+_v2.tx, y:r.top+q.y*_v2.s+_v2.ty}; });
      await T.start(p3.x, p3.y); await sleep(30); for(let i=1;i<=8;i++){ await T.move(p3.x+sx*60*i, p3.y); await sleep(16); }
      const out3=await page.evaluate(()=>{ const r=document.getElementById('draw').getBoundingClientRect(); let lo=1e9, hi=-1e9; for(const q of smooth){ const x=q.x*_v2.s+_v2.tx; if(x<lo) lo=x; if(x>hi) hi=x; } return {lo, hi, w:r.width}; }); await T.end(); await sleep(500);
      S.dragBig={s0:+pick.s.toFixed(4), ss, off:+Math.hypot(held.x-ex, held.y-ey).toFixed(1), kd:held.kd, after, far:Math.round(pick.far), tween:{hold:+sHold.toFixed(4), end:+sEnd.toFixed(4), mid:[mid.length, +Math.min(...mid).toFixed(4), +Math.max(...mid).toFixed(4)], late:late.length}, edge:[Math.round(out3.lo), Math.round(out3.hi), Math.round(out3.w)]};
      const lo=Math.min(sHold, sEnd), hi=Math.max(sHold, sEnd), smoothOk=iUp>0 && Math.abs(sHold-sEnd)>2e-3 && mid.length>=2 && mid.every(v=>v>lo && v<hi) && mid.every((v, i)=>i===0 || Math.abs(v-sEnd)<=Math.abs(mid[i-1]-sEnd)+1e-9) && late.length>=3 && late.every(v=>Math.abs(v-sEnd)<1e-9);   // между отпусканием и концом перехода масштаб — строго между прежним и подогнанным, в конце — подогнанный
      C.dragStaysUnderFinger=pick.n===150 && pick.s<0.6 && held.kd && ss.every(v=>Math.abs(v-pick.s)<1e-3) && S.dragBig.off<=8 && /^edited/.test(after.status) && after.whole && after.n>=pick.n-4 && after.n<=pick.n+4 && smoothOk && out3.lo>=0 && out3.hi<=out3.w; }

    if(ONLY.includes('zoom')){ await page.tap('#clear'); await T.seed(11); await T.setN('randN', 60); await page.tap('#randKnot'); await sleep(900); const r=await T.rect('draw'), cx=r.x+r.w/2, cy=r.y+r.h/2;
      const V=()=>page.evaluate(()=>({s:_v2.s, tx:_v2.tx, ty:_v2.ty, k:_uz.k, n:crossings.length, det:String(knotDet), sig:crossings.map(c=>c.over).join(''), sum:smooth.reduce((a, q)=>a+q.x+q.y, 0)}));
      const X=()=>page.evaluate(()=>{ const r=document.getElementById('draw').getBoundingClientRect(); return crossings.map(c=>({x:r.left+c.x*_v2.s+_v2.tx, y:r.top+c.y*_v2.s+_v2.ty, over:c.over, in:(c.x*_v2.s+_v2.tx>24 && c.y*_v2.s+_v2.ty>24 && c.x*_v2.s+_v2.tx<r.width-24 && c.y*_v2.s+_v2.ty<r.height-24)})); });
      const v0=await V(); await T.pinch(cx, cy, 60, 190); const v1=await V();
      // касания в 6 px от центра при увеличении: именно это пересечение
      const xs=await X(); const idx=xs.map((c, i)=>i).filter(i=>xs[i].in).slice(0, 10); let hit=0, wrong=0;
      for(const i of idx){ const b0=await X(); await T.tap(b0[i].x+6, b0[i].y); await sleep(200); const b1=await X(); if(b1[i].over!==b0[i].over) hit++; wrong+=b1.filter((q, j)=>j!==i && q.over!==b0[j].over).length; }
      const v1b=await V(); await T.pinch(cx, cy, 120, 120, 40, 25); const v2=await V();       // два пальца сдвигают вид
      await T.pinch(cx, cy, 200, 40); const v3=await V();                                   // сведение — обратно к подогнанному
      await T.pinch(cx, cy, 60, 100); const v4=await V();   // небольшое увеличение; затем двойное касание ПУСТОГО места (дальше 30 px от верёвочки) возвращает подогнанный вид
      const e=await page.evaluate(()=>{ const r=document.getElementById('draw').getBoundingClientRect(); let best={d:-1}; for(let y=8;y<r.height-8;y+=10) for(let x=8;x<r.width-8;x+=10){ let m=Infinity; for(let i=0;i<smooth.length;i+=2){ const d=Math.hypot(smooth[i].x*_v2.s+_v2.tx-x, smooth[i].y*_v2.s+_v2.ty-y); if(d<m) m=d; } if(m>best.d) best={d:m, x:r.left+x, y:r.top+y}; } return best; });
      await T.tap(e.x, e.y); await sleep(150); await T.tap(e.x, e.y); await sleep(300); const v5=await V();
      await T.pinch(cx, cy, 60, 170); const v6=await V(); await T.seed(12); await page.tap('#randKnot'); await sleep(900); const v7=await V();   // новая диаграмма — подогнана
      S.zoom={s0:+v0.s.toFixed(3), s1:+v1.s.toFixed(3), k1:+v1.k.toFixed(2), taps:idx.length, hit, wrong, emptyClear:Math.round(e.d), pan:[+(v2.tx-v1b.tx).toFixed(1), +(v2.ty-v1b.ty).toFixed(1)], s3:+v3.s.toFixed(3), k3:v3.k, s4:+v4.s.toFixed(3), s5:+v5.s.toFixed(3), k5:v5.k, s6:+v6.s.toFixed(3), k7:v7.k, same:v1.sum===v0.sum && v1.sig===v0.sig && v1.n===v0.n};
      C.pinchZoom=v0.k===1 && v1.s>=1.9*v0.s && S.zoom.same && idx.length>=8 && hit===idx.length && wrong===0 && Math.abs(v2.s-v1b.s)<0.02*v1b.s && S.zoom.pan[0]>20 && S.zoom.pan[1]>10 && v3.k===1 && Math.abs(v3.s-v0.s)<1e-6 && v4.k>1.3 && e.d>=30 && v5.k===1 && Math.abs(v5.s-v0.s)<1e-6 && v6.k>1.5 && v7.k===1; await page.screenshot({path:path.join(DIR, 'phone_zoomed.png')}); }

    if(ONLY.includes('draw')){ await page.tap('#clear'); await sleep(200); const r=await T.rect('draw'); const cx=r.x+r.w/2, cy=r.y+r.h/2, A=Math.min(r.w, r.h)*0.32;
      const pt=(t)=>[cx+A*Math.sin(t), cy+A*0.8*Math.sin(2*t)];   // восьмёрка: одно самопересечение
      const N=64, T0=0.3; let p=pt(T0); await T.start(p[0], p[1], 0); await sleep(30); let midLen=0, afterSecond=0;   // старт не в точке самопересечения: иначе кривая замкнулась бы на полпути
      for(let i=1;i<=N;i++){ p=pt(T0+2*Math.PI*i/N); await T.move(p[0], p[1], 0); await sleep(12);
        if(i===24){ midLen=await page.evaluate(()=>raw.length);   // второй палец посреди штриха
          await T.cdp.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:p[0], y:p[1], id:0}, {x:r.x+20, y:r.y+20, id:1}]}); await sleep(40);
          await T.cdp.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:p[0], y:p[1], id:0}, {x:r.x+40, y:r.y+30, id:1}]}); await sleep(40);
          await T.cdp.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:p[0], y:p[1], id:0}]}); await sleep(40); afterSecond=await page.evaluate(()=>raw.length); } }   // второй палец убран (точка исчезла из списка)
      await T.end(); await sleep(500);
      const res=await page.evaluate(()=>({closed:!!closedCurve, n:crossings.length, drawing:!!drawing, status:document.getElementById('status').textContent.slice(0,60), verts:(typeof verts!=='undefined')? verts.length : 0}));
      S.draw={midLen, afterSecond, res}; C.fingerDraws=midLen>10 && afterSecond>=midLen && res.closed && !res.drawing && res.n===1 && res.verts>0; await page.screenshot({path:path.join(DIR, 'phone_drawn.png')}); }

    if(ONLY.includes('robust')){ const R={}; const errs0=log.pageErrors.length;
      // (а) Clear, пока палец лежит на верёвочке
      await page.tap('#clear'); await T.seed(21); await T.setN('randN', 8); await page.tap('#randKnot'); await sleep(600);
      const q=await page.evaluate(()=>{ const r=document.getElementById('draw').getBoundingClientRect(); let bi=0, bd=-1; for(let i=0;i<smooth.length;i+=3){ let m=Infinity; for(const c of crossings) m=Math.min(m, Math.hypot(c.x-smooth[i].x, c.y-smooth[i].y)); if(m>bd){ bd=m; bi=i; } } return {x:r.left+smooth[bi].x*_v2.s+_v2.tx, y:r.top+smooth[bi].y*_v2.s+_v2.ty}; });
      await T.start(q.x, q.y); await sleep(60); await page.evaluate(()=>document.getElementById('clear').onclick()); await sleep(100); for(let i=1;i<=6;i++){ await T.move(q.x+6*i, q.y+4*i); await sleep(16); } await T.end(); await sleep(300);
      R.afterClear=await page.evaluate(()=>({kd:!!_kd, tp:!!_tp, pinch:!!_pinch, drawing:!!drawing, closed:!!closedCurve}));
      await T.seed(22); await T.setN('randN', 30); await page.tap('#randKnot'); await sleep(900); const x1=await page.evaluate(()=>{ const r=document.getElementById('draw').getBoundingClientRect(), c=crossings[2]; return {x:r.left+c.x*_v2.s+_v2.tx, y:r.top+c.y*_v2.s+_v2.ty, over:c.over, s:_v2.s, n:crossings.length}; });
      await T.tap(x1.x, x1.y); await sleep(250); R.alive={n:x1.n, s:+x1.s.toFixed(3), flipped:await page.evaluate((o)=>crossings[2].over!==o, x1.over)};
      // (б) щипок продолжается, если один палец убрать и вернуть
      const r=await T.rect('draw'), cx=r.x+r.w/2, cy=r.y+r.h/2; await T.start(cx-30, cy, 0); await sleep(30); await T.two('touchStart', [cx-30, cy], [cx+30, cy]); await sleep(30); for(let i=1;i<=5;i++){ await T.two('touchMove', [cx-30-6*i, cy], [cx+30+6*i, cy]); await sleep(16); }
      const k1=await page.evaluate(()=>_uz.k); await T.move(cx-60, cy, 0); await sleep(60);   // второй палец убран
      await T.two('touchStart', [cx-60, cy], [cx+60, cy]); await sleep(30); for(let i=1;i<=5;i++){ await T.two('touchMove', [cx-60-6*i, cy], [cx+60+6*i, cy]); await sleep(16); } const k2=await page.evaluate(()=>_uz.k); await T.end(); await sleep(150);
      R.pinchAgain={k1:+k1.toFixed(2), k2:+k2.toFixed(2)}; await T.pinch(cx, cy, 200, 30); await sleep(100); R.fitBack=await page.evaluate(()=>_uz.k);
      // (в) палец на виде 3D не мешает другому пальцу в поле 2D
      const g=await T.rect('gl'), x2=await page.evaluate(()=>{ const r=document.getElementById('draw').getBoundingClientRect(), c=crossings[4]; return {x:r.left+c.x*_v2.s+_v2.tx, y:r.top+c.y*_v2.s+_v2.ty, over:c.over}; });
      await T.cdp.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:g.x+g.w/2, y:g.y+g.h/2, id:0}]}); await sleep(60);
      await T.cdp.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:g.x+g.w/2, y:g.y+g.h/2, id:0}, {x:x2.x, y:x2.y, id:1}]}); await sleep(60);
      await T.cdp.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:g.x+g.w/2, y:g.y+g.h/2, id:0}]}); await sleep(120); await T.end(); await sleep(250);
      R.restingFinger=await page.evaluate((o)=>crossings[4].over!==o, x2.over); R.errors=log.pageErrors.slice(errs0);
      S.robust=R; C.touchStateSurvives=!R.afterClear.kd && !R.afterClear.tp && !R.afterClear.pinch && !R.afterClear.drawing && R.alive.n===30 && R.alive.flipped && R.pinchAgain.k1>1.3 && R.pinchAgain.k2>R.pinchAgain.k1*1.2 && R.fitBack===1 && R.restingFinger && R.errors.length===0; }

    if(ONLY.includes('robust')){   // поле 2D меняет размер без события окна: панель кнопок стала выше
      const bm=()=>page.evaluate(()=>{ const c=document.getElementById('draw'), r=c.getBoundingClientRect(), d=window.devicePixelRatio||1; return {w:c.width, h:c.height, cw:Math.floor(r.width*d), ch:Math.floor(r.height*d), rh:Math.round(r.height)}; });
      const f0=await bm(); await page.evaluate(()=>{ document.querySelector('#left .topbar').style.paddingBottom='46px'; }); await sleep(500); const f1=await bm();
      await page.evaluate(()=>{ document.querySelector('#left .topbar').style.paddingBottom=''; }); await sleep(500); const f2=await bm();
      S.fieldResize={f0, f1, f2}; const eq=f=>Math.abs(f.w-f.cw)<=1 && Math.abs(f.h-f.ch)<=1;
      C.canvasFollowsField=eq(f0) && f1.rh<=f0.rh-30 && eq(f1) && f2.rh===f0.rh && eq(f2); }

    if(ONLY.includes('robust')){ const Z={}; const vv=()=>page.evaluate(()=>({s:+(window.visualViewport? visualViewport.scale : 1).toFixed(3), x:Math.round(window.visualViewport? visualViewport.offsetLeft : 0), y:Math.round(window.visualViewport? visualViewport.offsetTop : 0), st:document.scrollingElement.scrollTop, sl:document.scrollingElement.scrollLeft}));
      const spots={leftBar:await T.rect('editorTitle'), rightBar:await T.rect('thickChip'), pill:await T.rect('statusPill')};
      for(const k of Object.keys(spots)){ const r=spots[k], cx=r.x+r.w/2, cy=r.y+r.h/2; await T.pinch(cx, cy, 30, 150); await sleep(250); Z[k]=await vv(); await T.pinch(cx, cy, 150, 30); await sleep(150); }
      S.pageZoom=Z; C.pageNotZoomed=Object.keys(Z).every(k=>Z[k].s===1 && Z[k].x===0 && Z[k].y===0 && Z[k].st===0 && Z[k].sl===0); }

    if(ONLY.includes('rotate')){ await page.tap('#clear'); await T.seed(4); await T.setN('randN', 30); await page.tap('#randKnot'); await sleep(700); const n0=await page.evaluate(()=>crossings.length), L0=await layoutOf(page);
      await page.setViewportSize({width:812, height:375}); await sleep(700); const L1=await layoutOf(page), n1=await page.evaluate(()=>crossings.length); await page.screenshot({path:path.join(DIR, 'phone_side.png')});
      await page.setViewportSize({width:375, height:812}); await sleep(700); const L2=await layoutOf(page), n2=await page.evaluate(()=>crossings.length);
      const whole=await page.evaluate(()=>{ fitView(); const w=document.getElementById('draw').clientWidth, h=document.getElementById('draw').clientHeight; let ok=true; for(const q of smooth){ const x=q.x*_v2.s+_v2.tx, y=q.y*_v2.s+_v2.ty; if(x<0 || y<0 || x>w || y>h) ok=false; } return ok; });
      S.rotate={n:[n0, n1, n2], dirs:[L0.dir, L1.dir, L2.dir], side:{left:[L1.left.w, L1.left.h].map(Math.round), right:[L1.right.x, L1.right.w].map(Math.round), over:L1.over}, bitmaps:[bitmapOk(L0), bitmapOk(L1), bitmapOk(L2)], whole};
      C.rotation=n0===30 && n1===30 && n2===30 && L0.dir==='column' && L1.dir==='row' && L2.dir==='column' && L1.left.b>L1.right.y && L1.right.x>L1.left.x+100 && L1.over.length===0 && bitmapOk(L1) && bitmapOk(L2) && L2.over.length===0 && whole && Math.abs(L2.left.h-L0.left.h)<=2; }
    await T.ctx.close();

    // ---------- (3) настольный вид не тронут ----------
    if(ONLY.includes('desktop')){ const rows=[]; for(const [w, h] of [[1280,800],[1920,1080],[601,900]]){ const D=await open(w, h, false); const L=await layoutOf(D.page);
        rows.push({vp:w+'x'+h, dir:L.dir, leftW:Math.round(L.left.w), rightX:Math.round(L.right.x), bar:L.bar, chipH:L.chipH, playH:Math.round(L.play.h), numFont:L.numFont, splitW:Math.round(L.splitter.w), over:L.over.length, bitmap:bitmapOk(L)}); if(w===1280) await D.page.screenshot({path:path.join(DIR, 'desktop_1280.png')}); await D.ctx.close(); }
      S.desktop=rows;
      C.desktopUntouched=rows.every(r=>r.dir==='row' && r.bar.radius==='999px' && r.bar.minH==='52px' && r.chipH===32 && r.playH===32 && r.numFont==='12px' && r.splitW===7 && r.bitmap) && Math.abs(rows[0].leftW-Math.round(0.46*1280))<=1 && Math.abs(rows[1].leftW-Math.round(0.46*1920))<=1 && rows[2].leftW>=240 && rows[0].over===0 && rows[1].over===0; }

    if(ONLY.includes('desktop')){ const D=await open(1000, 800, false); const w0=await D.page.evaluate(()=>window.__setLeftW(600)); const a0=await D.page.evaluate(()=>({left:Math.round(document.getElementById('left').getBoundingClientRect().width), ls:localStorage.getItem('knot.leftW')}));
      const seq=[]; for(const w of [640, 601, 560, 601, 640, 1000]){ await D.page.setViewportSize({width:w, height:800}); await sleep(350); seq.push(await D.page.evaluate(()=>({w:innerWidth, dir:getComputedStyle(document.getElementById('app')).flexDirection, left:Math.round(document.getElementById('left').getBoundingClientRect().width), ls:localStorage.getItem('knot.leftW')}))); }
      await D.page.reload(); await D.page.waitForFunction(()=>typeof randomKnot==='function' && !!document.getElementById('gl'), null, {timeout:60000}); await sleep(400); const a1=await D.page.evaluate(()=>({left:Math.round(document.getElementById('left').getBoundingClientRect().width), ls:localStorage.getItem('knot.leftW')}));
      S.leftW={w0, a0, seq, a1}; await D.page.evaluate(()=>{ try{ localStorage.removeItem('knot.leftW'); }catch(e){} }); await D.ctx.close();
      C.leftWidthKept=w0===600 && a0.left===600 && a0.ls==='600' && seq[2].dir==='column' && seq.every(q=>q.ls==='600') && seq[5].dir==='row' && seq[5].left===600 && a1.left===600 && a1.ls==='600'; }

    if(ONLY.includes('split')){ const E=await open(320, 568, true); await E.seed(5); await E.setN('randN', 12); await E.page.tap('#randKnot'); await sleep(500); const m=async()=>{ const L=await layoutOf(E.page); return {left:Math.round(L.left.h), draw:Math.round(L.draw.h), gl:Math.round(L.gl.h), pillB:Math.round(L.statusPill.b), vh:L.vh, over:L.over, play:inside(L.play, L), clear:inside(L.clear, L), bitmap:bitmapOk(L)}; };
      const sp=await E.rect('splitter'); await E.drag(sp.x+sp.w/2, sp.y+sp.h/2, sp.x+sp.w/2, 560, 10); await sleep(400); const lo=await m(); const sp2=await E.rect('splitter'); await E.drag(sp2.x+sp2.w/2, sp2.y+sp2.h/2, sp2.x+sp2.w/2, 4, 10); await sleep(400); const hi=await m();
      await E.page.evaluate(()=>{ try{ localStorage.removeItem('knot.topH'); }catch(e){} }); await E.ctx.close(); S.splitExtremes={down:lo, up:hi};
      C.splitExtremes=[lo, hi].every(q=>q.gl>=100 && q.draw>=80 && q.pillB<=q.vh && q.over.length===0 && q.play && q.clear && q.bitmap) && lo.left>hi.left+100; }

    if(ONLY.includes('desktop')){ const D=await open(1280, 800, false); await D.seed(7); await D.setN('randN', 30); await D.page.click('#randKnot'); await sleep(700);
      const g=await D.page.evaluate(()=>{ const r=document.getElementById('draw').getBoundingClientRect(); let bi=0; for(let i=0;i<smooth.length;i++) if(smooth[i].x>smooth[bi].x) bi=i; window.__dragI=bi; ZOOM2D.tween=2000;
        window.__rec=[]; const t0=performance.now(), id=setInterval(()=>{ window.__rec.push([Math.round(performance.now()-t0), _v2.tx, !!_kd]); if(performance.now()-t0>12000) clearInterval(id); }, 40); return {x:r.left+smooth[bi].x*_v2.s+_v2.tx, y:r.top+smooth[bi].y*_v2.s+_v2.ty, s:_v2.s}; });
      await D.page.mouse.move(g.x, g.y); await D.page.mouse.down(); for(let i=1;i<=10;i++){ await D.page.mouse.move(g.x+9*i, g.y+2*i); await sleep(16); } const under=await D.page.evaluate(()=>{ const r=document.getElementById('draw').getBoundingClientRect(), q=smooth[window.__dragI]; return [r.left+q.x*_v2.s+_v2.tx, r.top+q.y*_v2.s+_v2.ty, r.right-6]; });
      await sleep(300); await D.page.mouse.up(); await sleep(600); await D.page.waitForFunction(()=>!_vTw && !_kd, null, {timeout:30000}); await sleep(600); const rec=await D.page.evaluate(()=>window.__rec);
      let iUp=-1; for(let i=1;i<rec.length;i++) if(rec[i-1][2] && !rec[i][2]){ iUp=i; break; } const hold=iUp>0? rec[iUp-1][1] : NaN, end=rec.length? rec[rec.length-1][1] : NaN, after=iUp>0? rec.slice(iUp).map(q=>q[1]) : [], between=after.filter(v=>Math.abs(v-hold)>0.5 && Math.abs(v-end)>0.5);
      S.mouseDrag={hold:+hold.toFixed(1), end:+end.toFixed(1), first:after.length? +after[0].toFixed(1) : null, between:between.length, off:+Math.hypot(under[0]-Math.min(g.x+90, under[2]), under[1]-(g.y+20)).toFixed(1), status:(await D.status()).slice(0,30)}; await D.ctx.close();   // указатель, ушедший за край поля, считается стоящим у края
      C.mouseDragEases=iUp>0 && Math.abs(hold-end)>10 && Math.abs(after[0]-hold)<Math.abs(hold-end)*0.35 && between.length>=2 && S.mouseDrag.off<=3 && /^edited/.test(S.mouseDrag.status); }

    // ---------- (4) телефон на боку ----------
    if(ONLY.includes('side')){ const D=await open(812, 375, true); await D.seed(5); await D.setN('randN', 12); await D.page.tap('#randKnot'); await sleep(500); const L=await layoutOf(D.page);
      S.side={dir:L.dir, left:[L.left.w, L.left.h].map(Math.round), right:[L.right.x, L.right.w].map(Math.round), heights:[Math.min(...L.heights), Math.max(...L.heights)], fonts:L.fonts, over:L.over, controls:['clear','randKnot','randN','imgLoad','play','stir','msN','thick','zone'].filter(id=>!inside(L[id], L)), bitmap:bitmapOk(L), gl:[L.gl.w, L.gl.h].map(Math.round)};
      await D.ctx.close(); const D2=await open(568, 320, true); await D2.seed(5); await D2.setN('randN', 12); await D2.page.tap('#randKnot'); await sleep(500); const L2=await layoutOf(D2.page); await D2.page.screenshot({path:path.join(DIR, 'phone_side_small.png')}); await D2.ctx.close();
      S.sideSmall={dir:L2.dir, left:[L2.left.w, L2.left.h].map(Math.round), right:[L2.right.x, L2.right.w].map(Math.round), draw:[L2.draw.w, L2.draw.h].map(Math.round), gl:[L2.gl.w, L2.gl.h].map(Math.round), over:L2.over, controls:['clear','randKnot','randN','imgLoad','play','stir','msN','thick','zone'].filter(id=>!inside(L2[id], L2))};
      C.sideTouch=L.dir==='row' && L.right.x>L.left.x+200 && S.side.heights[0]>=36 && L.fonts.every(f=>f>=16) && S.side.controls.length===0 && L.over.length===0 && bitmapOk(L) && L.gl.h>=180 && L2.dir==='row' && S.sideSmall.controls.length===0 && L2.over.length===0 && L2.gl.h>=110 && L2.draw.h>=150 && bitmapOk(L2); }

    // ---------- (5) загрузка картинки с телефона ----------
    if(ONLY.includes('upload')){ const PNG=require(path.join(NM, 'pngjs')).PNG, jpeg=require(path.join(NM, 'jpeg-js'));
      const pic=knotPicture(900, 600), fPng=path.join(DIR, 'knot.png'), fSide=path.join(DIR, 'photo_side.jpg'), fBig=path.join(DIR, 'photo_12mp.jpg'), fPdf=path.join(DIR, 'notes.pdf'), fHeic=path.join(DIR, 'IMG_0001.HEIC');
      { const png=new PNG({width:pic.width, height:pic.height}); pic.data.copy(png.data); fs.writeFileSync(fPng, PNG.sync.write(png)); }
      fs.writeFileSync(fSide, withExif(jpeg.encode(rotateCCW(pic), 90).data, 6)); { const big=knotPicture(4032, 3024); fs.writeFileSync(fBig, jpeg.encode(big, 85).data); }
      fs.writeFileSync(fPdf, Buffer.from('%PDF-1.4\n% not a picture\n')); fs.writeFileSync(fHeic, Buffer.from('\0\0\0\x18ftypheic\0\0\0\0 not decodable here', 'binary'));
      const AND='Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36', IPH='Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
      const loaded=async(P, ms)=>{ const t=Date.now(); while(Date.now()-t<(ms||60000)){ const st=await P.status(); if(/^image: \d+ crossing/.test(st)) return st; if(/^Could not load/.test(st)) return st; await sleep(200); } return await P.status(); };
      const choose=async(P, sel, file)=>{ const [fc]=await Promise.all([P.page.waitForEvent('filechooser', {timeout:15000}), P.page.tap(sel)]); const acc=await fc.element().getAttribute('accept'), id=await fc.element().getAttribute('id'); await P.page.evaluate(()=>{ document.getElementById('status').textContent=''; }); await fc.setFiles(file); return {acc, id}; };
      const diagram=(P)=>P.page.evaluate(()=>({n:crossings.length, det:String(knotDet), closed:!!closedCurve, pending:crossings.filter(c=>c.pending).length, last:window.__ikLast && {W:window.__ikLast.W, H:window.__ikLast.H, ok:window.__ikLast.ok}}));
      // Android
      { const A=await open(375, 812, true, AND); const U={}; const M=()=>A.page.evaluate(()=>{ const m=document.getElementById('imgMenu'), vis=!m.hidden && getComputedStyle(m).display!=='none'; return {vis, items:[...m.querySelectorAll('button')].map(b=>{ const r=b.getBoundingClientRect(); return {t:b.textContent, x:r.left, y:r.top, r:r.right, b:r.bottom, h:r.height}; }), vw:innerWidth, vh:innerHeight}; });
        U.m0=(await M()).vis; await A.page.tap('#imgLoad'); await sleep(300); const m1=await M(); U.menu={vis:m1.vis, items:m1.items.map(i=>i.t), inside:m1.items.every(i=>i.x>=0 && i.r<=m1.vw && i.y>=0 && i.b<=m1.vh), h:Math.min(...m1.items.map(i=>i.h))}; await A.page.screenshot({path:path.join(DIR, 'phone_upload_menu.png')});
        const d=await A.rect('draw'); await A.tap(d.x+d.w/2, d.y+d.h/2); await sleep(300); U.closedByTapOutside=!(await M()).vis;
        await A.page.tap('#imgLoad'); await sleep(250); const c1=await choose(A, '#imgFromPhotos', fPng); U.photos={acc:c1.acc, id:c1.id, st:(await loaded(A)).slice(0,60), d:await diagram(A), menuAfter:(await M()).vis};
        await A.setN('msN', 1); await A.page.tap('#play'); U.physics=await A.waitDone(120000); U.stP=(await A.status()).slice(0,40); U.detP=await A.page.evaluate(()=>_detRobust(3));
        await A.page.tap('#imgLoad'); await sleep(250); const c2=await choose(A, '#imgFromFiles', fSide); U.files={acc:c2.acc, id:c2.id, st:(await loaded(A)).slice(0,60), d:await diagram(A)};
        dialogs.length=0; await A.page.tap('#imgLoad'); await sleep(250); await choose(A, '#imgFromFiles', fPdf); await sleep(700); U.pdf=dialogs.join(' | ').slice(0,120);
        dialogs.length=0; await A.page.tap('#imgLoad'); await sleep(250); await choose(A, '#imgFromFiles', fHeic); await sleep(1200); U.heic=dialogs.join(' | ').slice(0,160); U.after=await diagram(A);
        S.uploadAndroid=U; await A.ctx.close();
        C.uploadAndroid=U.m0===false && U.menu.vis && U.menu.items.join(',')==='Photos,Files' && U.menu.inside && U.menu.h>=40 && U.closedByTapOutside && U.photos.acc==='image/*' && U.photos.id==='imgFile' && /^image: 3 crossings/.test(U.photos.st) && U.photos.d.n===3 && U.photos.d.det==='3' && U.photos.d.closed && U.photos.d.pending===0 && !U.photos.menuAfter &&
          U.physics && /^P done/.test(U.stP) && U.detP===3 && U.files.id==='imgFileAny' && /application\/octet-stream/.test(U.files.acc) && /image\/\*/.test(U.files.acc) && /^image: 3 crossings/.test(U.files.st) && U.files.d.det==='3' && U.files.d.last.W>U.files.d.last.H &&
          /not an image/.test(U.pdf) && /HEIC/.test(U.heic) && U.after.n===3; }
      // iPhone
      { const I=await open(390, 844, true, IPH); const U={}; const c=await choose(I, '#imgLoad', fBig); U.acc=c.acc; U.id=c.id; U.menu=await I.page.evaluate(()=>!document.getElementById('imgMenu').hidden); U.st=(await loaded(I, 120000)).slice(0,60); U.d=await diagram(I); S.uploadIphone=U; await I.page.screenshot({path:path.join(DIR, 'phone_uploaded.png')}); await I.ctx.close();
        C.uploadIphone=U.acc==='image/*' && U.id==='imgFile' && U.menu===false && /^image: 3 crossings/.test(U.st) && U.d.n===3 && U.d.det==='3' && U.d.last.W<=1600 && U.d.last.W>U.d.last.H; }   // распознаватель работает с уменьшенной картинкой (не больше 1600 px; толстую линию он уменьшает ещё)
      // компьютер
      { const D=await open(1280, 800, false); const [fc]=await Promise.all([D.page.waitForEvent('filechooser', {timeout:15000}), D.page.click('#imgLoad')]); const U={acc:await fc.element().getAttribute('accept'), id:await fc.element().getAttribute('id'), menu:await D.page.evaluate(()=>!document.getElementById('imgMenu').hidden)}; await fc.setFiles(fPng); U.st=(await loaded(D)).slice(0,60); U.d=await diagram(D); S.uploadDesktop=U; await D.ctx.close();
        C.uploadDesktop=U.acc==='image/*' && U.id==='imgFile' && U.menu===false && /^image: 3 crossings/.test(U.st) && U.d.n===3 && U.d.det==='3'; }
      dialogs.length=0; }
  }catch(e){ out.error=String(e && e.stack || e).slice(0,600); }
  C.noErrors=log.pageErrors.length===0 && log.console.length===0 && dialogs.length===0;   // и ни одного окна сообщений, которого сценарий не ждал («Program error: …»)
  out.dialogs=dialogs.slice(0,5);
  out.errors=log; out.nChecks=Object.keys(C).length; out.ok=!out.error && Object.keys(C).length>=(process.env.BPH_ONLY? 2 : 26) && Object.keys(C).every(k=>C[k]===true); out.failed=Object.keys(C).filter(k=>C[k]!==true);
  await browser.close(); console.log(JSON.stringify(out, null, 1));
  function TOUCHROPE(){ return 22; }   // протяжка начинается дальше зоны пересечений (TOUCH.cross страницы)
})();
