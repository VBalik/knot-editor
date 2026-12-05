// browser_recents.js — RECENTS («Recently uploaded») in real Chromium with real IndexedDB. NOT through harness.js: node test/browser_recents.js
//   BRC_PAGE=<file> — another page (default index.html), BRC_DIR — folder for the page copy and screenshots (test/out/browser_recents),
//   BRC_ONLY=<sections>: desktop,resize,phone,sizes,android. Run it alone (no other heavy run next to it: the emulator then delivers touches late).
// Checks:
//   firstUploadDirect   — computer, empty list: Upload opens the file chooser at once (no menu); the picture → «image: 3 crossings», one entry
//                         in IndexedDB ('indexedDB' storage, not the in-memory fallback);
//   menuDesktop         — with knots in the list Upload opens the menu «Picture | Recents N» (no chooser); Picture opens the chooser; Esc closes the menu;
//   persistsReload      — the list, its order and a name survive a reload (real IndexedDB);
//   panelDesktop        — Recents opens «Recently uploaded» over the 2D field: one column (every row at the same x, rows one under another),
//                         about 360 px wide, inside the left pane, not over the 3D view, the 3D view's rectangle untouched; header count, footer;
//   renameKeyboard      — click on the name → an input; typing + Enter renames; Esc cancels (the panel stays open); an empty name → the default
//                         date-and-time; the name survives a reload;
//   deleteTwoStep       — the first click turns × into «Delete?» (nothing deleted), the second deletes; the entry is gone after a reload too;
//   loadSameDiagram     — after Random, a click on a row loads the stored diagram: the same curve and crossings with over/under as right after
//                         the import, the same det; the panel closes; status «from Recents: …»; reopened — the row has the «in editor» tag;
//                         after Random the tag is gone; Esc and a click outside close the panel;
//   loadOtherFieldSize  — a knot saved in a 1280×800 window comes back identical in a 393×852 window (phone layout) and fits the field, and the
//                         other way round;
//   phoneMenuList       — iPhone 393×852 (touch, real taps): the first Upload opens the chooser at once; then Upload → «Picture | Recents N»
//                         inside the screen; Recents → a sheet over the 2D field, ending 4–12 px above the status line (inside the safe area); the 2D bar stays one row;
//                         the name input has a 16-px font; tap-delete in two steps; tap on a row → the same diagram;
//   sizesFit            — 320×568, 393×852 and 852×393 (touch) with 7 entries: the sheet covers the 2D field (upright: down to 4–12 px above the
//                         status line) and stays on the screen, one column,
//                         rows as wide as the list, the list scrolls (the last row reachable), the 2D bar keeps its height (one row from 360 px; on a
//                         320-px screen the bar of 5.17 already takes two rows — unchanged);
//   androidMenu         — Android 375×812: Upload with an empty list → «Photos | Files» (as before), then «Photos | Files | Recents N»;
//   noErrors            — no page errors, console errors or unexpected dialogs.
// Screenshots (deviceScaleFactor 2): desktop_list.png, phone_menu.png, phone_list.png, side_list.png. ~2–3 min.
const fs=require('fs'), path=require('path'), {chromium}=require('playwright');
const ROOT=path.resolve(__dirname, '..'), SRC=path.resolve(process.env.BRC_PAGE||path.join(ROOT, 'index.html')), DIR=path.resolve(process.env.BRC_DIR||path.join(ROOT, 'test/out/browser_recents'));
const ONLY=(process.env.BRC_ONLY||'desktop,resize,phone,sizes,android').split(',');
fs.mkdirSync(DIR, {recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r, ms));
const NM=fs.existsSync(path.join(ROOT, 'test/node_modules/three'))? path.join(ROOT, 'test/node_modules') : '/home/user/knot-editor/test/node_modules';
function localThree(html){ const n0=html.length;
  html=html.replace('<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>', '<script src="file://'+path.join(NM, 'three/build/three.min.js')+'"></script>')
           .replace('<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"></script>', '<script src="file://'+path.join(NM, 'three/examples/js/controls/OrbitControls.js')+'"></script>');
  if(html.length===n0) throw new Error('three.js script tags not found in the page'); return html; }
// a knot picture: a torus knot T(2,q) (q = 3 — trefoil, 5 — cinquefoil) drawn dark on white, a gap in the lower strand at every crossing
function knotPicture(W, H, q){ q=q||3; const hw=Math.max(2.5, Math.min(W, H)/150), R=0.30*Math.min(W, H), cx=W/2, cy=H/2, f=(t)=>{ const r=R*(0.62+0.38*Math.cos(q*t)); return [cx+r*Math.cos(2*t), cy+r*Math.sin(2*t)]; };
  const M=1400, P=[]; for(let i=0;i<M;i++) P.push(f(Math.PI*2*i/M)); const ev=[];
  for(let i=0;i<M;i++) for(let j=i+3;j<M;j++){ if(i===0 && j>=M-3) continue; const a=P[i], b=P[(i+1)%M], c=P[j], d=P[(j+1)%M], r=[b[0]-a[0], b[1]-a[1]], s=[d[0]-c[0], d[1]-c[1]], den=r[0]*s[1]-r[1]*s[0]; if(Math.abs(den)<1e-12) continue;
    const u=((c[0]-a[0])*s[1]-(c[1]-a[1])*s[0])/den, v=((c[0]-a[0])*r[1]-(c[1]-a[1])*r[0])/den; if(u>=0 && u<1 && v>=0 && v<1){ const x=a[0]+u*r[0], y=a[1]+u*r[1]; ev.push({t:(i+u)/M, x, y}, {t:(j+v)/M, x, y}); } }
  ev.sort((p, s)=>p.t-s.t); const under=ev.filter((e, k)=>k%2===1);
  const img=Buffer.alloc(W*H*4, 250); for(let i=3;i<img.length;i+=4) img[i]=255; const N=6000, gap=3.4*hw, r2=hw*hw, h=Math.ceil(hw);
  for(let k=0;k<N;k++){ const t=k/N, [x, y]=f(2*Math.PI*t); let skip=false; for(const e of under){ let dt=Math.abs(t-e.t); dt=Math.min(dt, 1-dt); if(dt<0.05 && Math.hypot(x-e.x, y-e.y)<gap){ skip=true; break; } } if(skip) continue;
    const x0=Math.round(x), y0=Math.round(y); for(let yy=y0-h;yy<=y0+h;yy++){ if(yy<0 || yy>=H) continue; for(let xx=x0-h;xx<=x0+h;xx++){ if(xx<0 || xx>=W) continue; if((xx-x)*(xx-x)+(yy-y)*(yy-y)<=r2){ const o=(yy*W+xx)*4; img[o]=28; img[o+1]=30; img[o+2]=44; } } } }
  return {width:W, height:H, data:img, crossings:ev.length/2}; }
const AND='Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36', IPH='Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
(async ()=>{
  const out={page:path.basename(SRC), steps:{}, checks:{}}; const C=out.checks, S=out.steps;
  const PAGE=path.join(DIR, 'page.html'); fs.writeFileSync(PAGE, localThree(fs.readFileSync(SRC, 'utf8')));
  const PNG=require(path.join(NM, 'pngjs')).PNG, FILES={};
  for(const [k, q, W, H] of [['tre', 3, 900, 600], ['cinq', 5, 800, 800]]){ const p=knotPicture(W, H, q), png=new PNG({width:W, height:H}); p.data.copy(png.data); FILES[k]=path.join(DIR, k+'.png'); fs.writeFileSync(FILES[k], PNG.sync.write(png)); }
  const browser=await chromium.launch({headless:true, args:['--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl']});
  const log={console:[], pageErrors:[]}, dialogs=[];
  const open=async(w, h, touch, ua)=>{ const o=touch? {viewport:{width:w, height:h}, deviceScaleFactor:2, isMobile:true, hasTouch:true} : {viewport:{width:w, height:h}, deviceScaleFactor:2}; if(ua) o.userAgent=ua;
    const ctx=await browser.newContext(o), page=await ctx.newPage();
    page.on('console', m=>{ const t=m.type(), x=m.text(); if(t==='error' && !/Failed to load resource/.test(x)) log.console.push({type:t, text:x.slice(0,300)}); });
    page.on('pageerror', e=>log.pageErrors.push(String(e).slice(0,300)));
    page.on('dialog', d=>{ dialogs.push(d.message()); d.dismiss().catch(()=>{}); });
    const P={ctx, page,
      load:async()=>{ await page.goto('file://'+PAGE); await page.waitForFunction(()=>typeof randomKnot==='function' && typeof window.__recents==='function' && !!document.getElementById('gl'), null, {timeout:60000}); await page.evaluate(()=>_rc.ready); await sleep(300); },
      R:()=>page.evaluate(()=>window.__recents()),
      status:()=>page.evaluate(()=>document.getElementById('status').textContent),
      waitImport:async(n)=>{ const t=Date.now(); while(Date.now()-t<60000){ const r=await page.evaluate(()=>({n:window.__recents().n, st:document.getElementById('status').textContent})); if(r.n>=n && /^image: \d+ crossing/.test(r.st)){ await page.evaluate(()=>_rc.items[0]._p); return r.st; } await sleep(150); } return 'timeout: '+(await P.status()); },
      snap:()=>page.evaluate(()=>JSON.stringify({sm:smooth.map(p=>[p.x, p.y]), cr:crossings.map(c=>[c.x, c.y, c.sA, c.sB, c.over, !!c.pending]), det:String(knotDet), res:knotDetRes.slice()})),
      menu:()=>page.evaluate(()=>{ const m=document.getElementById('imgMenu'), vis=!m.hidden && getComputedStyle(m).display!=='none';
        return {vis, items:[...m.querySelectorAll('button')].filter(b=>getComputedStyle(b).display!=='none').map(b=>{ const r=b.getBoundingClientRect(); return {t:b.childNodes[0].textContent, cnt:(b.querySelector('.cnt')||{}).textContent, x:r.left, y:r.top, r:r.right, b:r.bottom, h:r.height}; }), vw:innerWidth, vh:innerHeight}; }),
      geo:()=>page.evaluate(()=>{ const q=(el)=>{ if(!el) return null; const r=el.getBoundingClientRect(); return {x:r.left, y:r.top, r:r.right, b:r.bottom, w:r.width, h:r.height}; };
        const p=document.getElementById('rcPanel'), L=document.getElementById('rcList'), rows=[...L.querySelectorAll('.rcRow')];
        return {open:!p.hidden, panel:q(p), list:q(L), listScroll:[L.scrollHeight, L.clientHeight], rows:rows.map(q), stage:q(document.getElementById('stage2d')), left:q(document.getElementById('left')), right:q(document.getElementById('right')), gl:q(document.getElementById('gl')),
          bar:q(document.querySelector('#left .topbar')), pill:q(document.getElementById('statusPill')), vw:innerWidth, vh:innerHeight, count:document.getElementById('rcCount').textContent, foot:document.getElementById('rcFoot').textContent,
          names:rows.map(r=>r.querySelector('.nm')? r.querySelector('.nm').textContent : null), subs:rows.map(r=>r.querySelector('.sub').textContent.replace(/\u00a0/g, ' ')), tags:rows.map(r=>!!r.querySelector('.tag')), cur:rows.map(r=>r.classList.contains('cur')),
          thumbs:rows.map(r=>{ const i=r.querySelector('img'); return !!i && i.naturalWidth>0; }), dels:rows.map(r=>r.querySelector('.del').textContent),
          safe:['--sat', '--sab', '--sal', '--sar'].map(k=>getComputedStyle(document.documentElement).getPropertyValue(k))}; }),
      rowSel:(i, part)=>'#rcList .rcRow:nth-child('+(i+1)+')'+(part? ' '+part : '')};
    await P.load(); return P; };
  const chooser=async(P, act, file)=>{ const [fc]=await Promise.all([P.page.waitForEvent('filechooser', {timeout:15000}), act()]); const id=await fc.element().getAttribute('id'); await fc.setFiles(file); return id; };
  const noChooser=async(P, act)=>{ let got=false; const h=()=>{ got=true; }; P.page.on('filechooser', h); await act(); await sleep(400); P.page.off('filechooser', h); return !got; };
  const inside=(a, b, tol)=>{ tol=tol||0.5; return !!a && !!b && a.x>=b.x-tol && a.y>=b.y-tol && a.r<=b.r+tol && a.b<=b.b+tol; };
  const overlap=(a, b)=>Math.max(0, Math.min(a.r, b.r)-Math.max(a.x, b.x))*Math.max(0, Math.min(a.b, b.b)-Math.max(a.y, b.y));
  const oneColumn=(rows, list)=>rows.length>0 && rows.every(r=>Math.abs(r.x-rows[0].x)<0.5 && Math.abs(r.w-rows[0].w)<0.5) && rows.every((r, i)=>i===0 || r.y>=rows[i-1].b-0.5) && rows[0].w>=list.w-2*12-20;
  try{
    // ---------------- computer ----------------
    if(ONLY.includes('desktop')){ const D=await open(1280, 800, false); const T={};
      T.r0=(await D.R()); const rRight0=(await D.geo()).right;
      T.firstId=await chooser(D, ()=>D.page.click('#imgLoad'), FILES.tre); T.st1=await D.waitImport(1); T.r1=await D.R(); T.snapTre=await D.snap(); T.menuAfterFirst=(await D.menu()).vis;
      C.firstUploadDirect=T.r0.n===0 && T.firstId==='imgFile' && /^image: 3 crossings/.test(T.st1) && T.r1.n===1 && T.r1.kind==='indexedDB' && !T.r1.mem && !T.menuAfterFirst && T.r1.items[0].thumb>500;
      T.noChooser=await noChooser(D, ()=>D.page.click('#imgLoad')); const m1=await D.menu(); T.menu={vis:m1.vis, items:m1.items.map(i=>i.t+(i.cnt? ' '+i.cnt : '')), inside:m1.items.every(i=>i.x>=0 && i.r<=m1.vw && i.y>=0 && i.b<=m1.vh)};
      await D.page.screenshot({path:path.join(DIR, 'desktop_menu.png')});
      T.pictureId=await chooser(D, ()=>D.page.click('#imgFromPicture'), FILES.cinq); T.st2=await D.waitImport(2); T.snapCinq=await D.snap(); T.menuAfterPicture=(await D.menu()).vis;
      await D.page.click('#imgLoad'); await sleep(200); T.escOpen=(await D.menu()).vis; await D.page.keyboard.press('Escape'); await sleep(150); T.escClosed=!(await D.menu()).vis;
      C.menuDesktop=T.noChooser && T.menu.vis && T.menu.items.join()==='Picture,Recents 1' && T.menu.inside && T.pictureId==='imgFile' && /^image: 5 crossings/.test(T.st2) && !T.menuAfterPicture && T.escOpen && T.escClosed;
      // reload: the list is still there
      const order=(await D.R()).items.map(m=>m.id); await D.load(); T.rReload=await D.R();
      // the panel
      await D.page.click('#imgLoad'); await sleep(200); await D.page.click('#imgFromRecents'); await sleep(400); const g=await D.geo(); T.panel=g;
      await D.page.screenshot({path:path.join(DIR, 'desktop_list.png')});
      C.panelDesktop=g.open && g.rows.length===2 && oneColumn(g.rows, g.list) && g.panel.w>=340 && g.panel.w<=362 && inside(g.panel, g.stage) && inside(g.panel, g.left) && overlap(g.panel, g.right)===0
        && JSON.stringify(g.right)===JSON.stringify(rRight0) && g.count==='2' && g.foot==='Stored in this browser only' && g.thumbs.every(Boolean) && g.subs[0]==='5 crossings · det 5' && g.subs[1]==='3 crossings · det 3'
        && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(g.names[0]);
      // rename with the keyboard
      await D.page.click(D.rowSel(1, '.nm')); await sleep(150); T.inputFocused=await D.page.evaluate(()=>document.activeElement && document.activeElement.tagName==='INPUT' && document.activeElement.closest('.rcRow')!==null);
      await D.page.keyboard.press('Control+A'); await D.page.keyboard.type('Trefoil sketch'); await D.page.keyboard.press('Enter'); await sleep(250); const gR=await D.geo();
      await D.page.click(D.rowSel(0, '.nm')); await sleep(150); await D.page.keyboard.type('zzz'); await D.page.keyboard.press('Escape'); await sleep(200); const gE=await D.geo();
      await D.page.click(D.rowSel(1, '.nm')); await sleep(150); await D.page.keyboard.press('Control+A'); await D.page.keyboard.press('Backspace'); await D.page.keyboard.press('Enter'); await sleep(200); const gD=await D.geo();
      await D.page.click(D.rowSel(1, '.nm')); await sleep(150); await D.page.keyboard.press('Control+A'); await D.page.keyboard.type('Trefoil sketch'); await D.page.keyboard.press('Enter'); await sleep(300);
      T.rename={named:gR.names[1], sub:gR.subs[1], escName:gE.names[0], escOpen:gE.open, emptyName:gD.names[1], emptySub:gD.subs[1]};
      await D.page.keyboard.press('Escape'); await sleep(150); T.escPanel=!(await D.geo()).open;
      C.persistsReload=T.rReload.n===2 && T.rReload.items.map(m=>m.id).join()===order.join() && T.rReload.kind==='indexedDB';
      // load: Random first, then the row of the trefoil
      await D.page.evaluate(()=>randomKnot(14)); await sleep(300); const snapRand=await D.snap();
      await D.page.click('#imgLoad'); await sleep(200); await D.page.click('#imgFromRecents'); await sleep(300);
      await D.page.click(D.rowSel(1, '.th')); await sleep(600); T.load={open:(await D.geo()).open, st:await D.status(), same:(await D.snap())===T.snapTre, differs:snapRand!==T.snapTre};
      await D.page.click('#imgLoad'); await sleep(200); await D.page.click('#imgFromRecents'); await sleep(300); const gC=await D.geo(); T.load.tags=gC.tags; T.load.cur=gC.cur;
      await D.page.screenshot({path:path.join(DIR, 'desktop_list_cur.png')});
      await D.page.mouse.click(gC.right.x+200, gC.right.y+300); await sleep(250); T.outsideClosed=!(await D.geo()).open;
      await D.page.evaluate(()=>randomKnot(10)); await D.page.click('#imgLoad'); await sleep(200); await D.page.click('#imgFromRecents'); await sleep(300); T.load.tagsAfterRandom=(await D.geo()).tags;
      // the knot loaded after Physics started: Physics stops
      await D.page.evaluate(()=>{ document.getElementById('play').click(); }); await sleep(800); const wasRun=await D.page.evaluate(()=>running);
      await D.page.click(D.rowSel(0, '.sub')); await sleep(600); T.load.stops=wasRun && !(await D.page.evaluate(()=>running)) && (await D.snap())===T.snapCinq && /^from Recents: /.test(await D.status());
      C.loadSameDiagram=!T.load.open && /^from Recents: Trefoil sketch · 3 crossings · det 3 · press ▶ Physics$/.test(T.load.st) && T.load.same && T.load.differs && T.load.tags.join()==='false,true' && T.load.cur.join()==='false,true'
        && T.load.tagsAfterRandom.every(t=>!t) && T.outsideClosed && T.escPanel && T.load.stops;
      // two-step delete
      await D.page.click('#imgLoad'); await sleep(200); await D.page.click('#imgFromRecents'); await sleep(300);
      await D.page.click(D.rowSel(0, '.del')); await sleep(200); const gA=await D.geo(); await D.page.click(D.rowSel(0, '.del')); await sleep(400); const gB=await D.geo(); T.delete={armed:gA.dels[0], nA:gA.rows.length, nB:gB.rows.length, left:gB.names};
      await D.load(); T.delete.afterReload=(await D.R()).items.map(m=>m.shown); const rr=await D.R();
      T.rename.afterReload=rr.items[0] && rr.items[0].shown;
      C.renameKeyboard=T.inputFocused && T.rename.named==='Trefoil sketch' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2} · 3 crossings · det 3$/.test(T.rename.sub) && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(T.rename.escName) && T.rename.escOpen
        && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(T.rename.emptyName) && T.rename.emptySub==='3 crossings · det 3' && T.rename.afterReload==='Trefoil sketch';
      C.deleteTwoStep=T.delete.armed==='Delete?' && T.delete.nA===2 && T.delete.nB===1 && T.delete.left.join()==='Trefoil sketch' && T.delete.afterReload.join()==='Trefoil sketch';
      S.desktop=Object.assign({}, T, {snapTre:undefined, snapCinq:undefined, panel:{panel:g.panel, stage:g.stage, right:g.right, rows:g.rows.length}}); await D.ctx.close(); }

    // ---------------- another size of the 2D field: saved in a wide window, opened in a phone-sized one, and back ----------------
    if(ONLY.includes('resize')){ const D=await open(1280, 800, false); const T={};
      const viaPanel=async(i)=>{ await D.page.click('#imgLoad'); await sleep(250); await D.page.click('#imgFromRecents'); await sleep(350); await D.page.click(D.rowSel(i, '.th')); await sleep(600); };
      await D.page.setInputFiles('#imgFile', FILES.cinq); await D.waitImport(1); const wide=await D.snap(); T.wideField=await D.page.evaluate(()=>[drawCv.clientWidth, drawCv.clientHeight]);
      await D.page.setViewportSize({width:393, height:852}); await sleep(700); T.paged=await D.page.evaluate(()=>window.__paged()); T.phoneField=await D.page.evaluate(()=>[drawCv.clientWidth, drawCv.clientHeight]);
      await D.page.evaluate(()=>randomKnot(12)); await sleep(300); await viaPanel(0); T.wideOnPhone=(await D.snap())===wide; T.st1=await D.status();
      T.fits=await D.page.evaluate(()=>{ let a=1e9, b=1e9, c=-1e9, d=-1e9; for(const q of smooth){ const x=q.x*_v2.s+_v2.tx, y=q.y*_v2.s+_v2.ty; a=Math.min(a, x); b=Math.min(b, y); c=Math.max(c, x); d=Math.max(d, y); } return a>=0 && b>=0 && c<=drawCv.clientWidth && d<=drawCv.clientHeight; });
      await D.page.setInputFiles('#imgFile', FILES.tre); await D.waitImport(2); const narrow=await D.snap();
      await D.page.setViewportSize({width:1280, height:800}); await sleep(700); await D.page.evaluate(()=>randomKnot(12)); await sleep(300); await viaPanel(0); T.phoneOnWide=(await D.snap())===narrow;
      C.loadOtherFieldSize=T.paged && T.wideOnPhone && T.phoneOnWide && T.fits && /^from Recents: /.test(T.st1) && T.wideField[0]>T.phoneField[0];
      S.resize=T; await D.ctx.close(); }

    // ---------------- iPhone ----------------
    if(ONLY.includes('phone')){ const I=await open(393, 852, true, IPH); const T={};
      T.firstId=await chooser(I, ()=>I.page.tap('#imgLoad'), FILES.tre); T.st1=await I.waitImport(1); const snapTre=await I.snap();
      for(let k=0;k<2;k++){ await I.page.setInputFiles('#imgFile', k? FILES.tre : FILES.cinq); await I.waitImport(2+k); }
      await I.page.evaluate(()=>randomKnot(35)); await sleep(400);
      const bar0=(await I.geo()).bar;
      T.noChooser=await noChooser(I, ()=>I.page.tap('#imgLoad')); const m=await I.menu(); T.menu={vis:m.vis, items:m.items.map(i=>i.t+(i.cnt? ' '+i.cnt : '')), inside:m.items.every(i=>i.x>=0 && i.r<=m.vw && i.y>=0 && i.b<=m.vh), h:Math.min(...m.items.map(i=>i.h))};
      await I.page.screenshot({path:path.join(DIR, 'phone_menu.png')});
      await I.page.tap('#imgFromRecents'); await sleep(400); const g=await I.geo(); T.g={panel:g.panel, stage:g.stage, pill:g.pill, bar:g.bar, rows:g.rows.length};
      await I.page.tap(I.rowSel(2, '.nm')); await sleep(200); T.inputFont=await I.page.evaluate(()=>getComputedStyle(document.activeElement).fontSize); await I.page.keyboard.press('Control+A'); await I.page.keyboard.type('Figure-eight scan'); await sleep(100);
      await I.page.screenshot({path:path.join(DIR, 'phone_list_edit.png')});
      await I.page.keyboard.press('Enter'); await sleep(300); const gN=await I.geo(); T.renamed=gN.names[2];
      await I.page.screenshot({path:path.join(DIR, 'phone_list.png')});
      await I.page.tap(I.rowSel(1, '.del')); await sleep(250); const gA=await I.geo(); await I.page.tap(I.rowSel(1, '.del')); await sleep(400); const gB=await I.geo();
      T.del={armed:gA.dels[1], nA:gA.rows.length, nB:gB.rows.length};
      await I.page.tap(I.rowSel(1, '.th')); await sleep(700); T.load={open:(await I.geo()).open, same:(await I.snap())===snapTre, st:await I.status()};
      const bar1=(await I.geo()).bar;
      C.phoneMenuList=T.firstId==='imgFile' && /^image: 3 crossings/.test(T.st1) && T.noChooser && T.menu.vis && T.menu.items.join()==='Picture,Recents 3' && T.menu.inside && T.menu.h>=40
        && g.open && g.rows.length===3 && oneColumn(g.rows, g.list) && Math.abs(g.panel.x-g.stage.x)<1 && Math.abs(g.panel.r-g.stage.r)<1 && Math.abs(g.panel.y-g.stage.y)<1 && g.pill.y-g.panel.b>=4 && g.pill.y-g.panel.b<=12 && inside(g.panel, {x:0, y:0, r:g.vw, b:g.vh})
        && g.bar.h<=50 && Math.abs(g.bar.h-bar0.h)<0.5 && T.inputFont==='16px' && T.renamed==='Figure-eight scan' && T.del.armed==='Delete?' && T.del.nA===3 && T.del.nB===2 && !T.load.open && T.load.same && /^from Recents: /.test(T.load.st) && Math.abs(bar1.h-bar0.h)<0.5;
      S.phone=T; await I.ctx.close(); }

    // ---------------- sizes ----------------
    if(ONLY.includes('sizes')){ const T={};
      for(const [w, h] of [[320, 568], [393, 852], [852, 393]]){ const P=await open(w, h, true, IPH);
        for(let k=0;k<7;k++){ await P.page.setInputFiles('#imgFile', k%2? FILES.cinq : FILES.tre); await P.waitImport(k+1); }
        const bar0=(await P.geo()).bar.h; await P.page.tap('#imgLoad'); await sleep(250); await P.page.tap('#imgFromRecents'); await sleep(400); const g=await P.geo();
        await P.page.screenshot({path:path.join(DIR, 'list_'+w+'x'+h+'.png')});
        const last=await P.page.evaluate(()=>{ const L=document.getElementById('rcList'); L.scrollTop=L.scrollHeight; const rows=L.querySelectorAll('.rcRow'), r=rows[rows.length-1].getBoundingClientRect(), l=L.getBoundingClientRect(); return {inView:r.top>=l.top-0.5 && r.bottom<=l.bottom+0.5}; });
        const up=h>w, gap=g.pill.y-g.panel.b; const t={panel:g.panel, stage:g.stage, pill:g.pill, gap, bar:g.bar.h, bar0, rows:g.rows.length, scroll:g.listScroll, last};
        t.ok=g.open && g.rows.length===7 && oneColumn(g.rows, g.list) && Math.abs(g.panel.x-g.stage.x)<1 && Math.abs(g.panel.r-g.stage.r)<1 && Math.abs(g.panel.y-g.stage.y)<1 && (up? gap>=4 && gap<=12 : Math.abs(g.panel.b-g.stage.b)<1)
          && inside(g.panel, {x:0, y:0, r:g.vw, b:g.vh}) && Math.abs(g.bar.h-bar0)<0.5 && (w<360 || g.bar.h<=50) && g.listScroll[0]>g.listScroll[1] && last.inView && g.rows.every(r=>r.x>=g.list.x && r.r<=g.list.r+0.5);
        if(w===852) await P.page.screenshot({path:path.join(DIR, 'side_list.png')});
        T[w+'x'+h]=t; await P.ctx.close(); }
      S.sizes=T; C.sizesFit=Object.values(T).every(t=>t.ok); }

    // ---------------- Android ----------------
    if(ONLY.includes('android')){ const A=await open(375, 812, true, AND); const T={};
      await A.page.tap('#imgLoad'); await sleep(300); const m0=await A.menu(); T.m0=m0.items.map(i=>i.t);
      T.id=await chooser(A, ()=>A.page.tap('#imgFromPhotos'), FILES.tre); T.st=await A.waitImport(1);
      await A.page.tap('#imgLoad'); await sleep(300); const m1=await A.menu(); T.m1=m1.items.map(i=>i.t+(i.cnt? ' '+i.cnt : '')); T.inside=m1.items.every(i=>i.x>=0 && i.r<=m1.vw && i.y>=0 && i.b<=m1.vh);
      await A.page.tap('#imgFromRecents'); await sleep(300); T.panel=(await A.geo()).rows.length;
      C.androidMenu=m0.vis && T.m0.join()==='Photos,Files' && T.id==='imgFile' && /^image: 3 crossings/.test(T.st) && m1.vis && T.m1.join()==='Photos,Files,Recents 1' && T.inside && T.panel===1;
      S.android=T; await A.ctx.close(); }
  }catch(e){ out.error=String(e && e.stack || e).slice(0,800); }
  C.noErrors=log.pageErrors.length===0 && log.console.length===0 && dialogs.length===0;
  out.errors=log; out.dialogs=dialogs.slice(0,5); out.nChecks=Object.keys(C).length; out.failed=Object.keys(C).filter(k=>C[k]!==true);
  out.ok=!out.error && Object.keys(C).length>=(process.env.BRC_ONLY? 2 : 12) && !out.failed.length;
  await browser.close(); console.log(JSON.stringify(out, null, 1));
})();
