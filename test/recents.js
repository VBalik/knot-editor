// Recents («Recently uploaded»): every knot loaded from a picture is kept with its upload time, name, crossings, det and a small picture;
// Upload → «Picture | Recents N» (Android: «Photos | Files | Recents N»). The stand has no IndexedDB: the logic runs on the in-memory twin of
// the storage (rcMemBack — the same interface as IndexedDB) and on a storage that refuses to write. The import goes the real way of the
// Upload button — ikLoadFile (image decoding is stubbed: Image, and ikRecognize returns a prepared recognition result).
// Checks: entry added on import, default name, rename and empty-name reset, two-step delete, order and count, load restores the same
// diagram (curve, crossings, over/under, white circles, det), «in editor» tracking, Upload menu per platform, storage failure does not
// break the import. Verdict — out.ok. Run: node harness.js recents.js (~5 s). RC_ONLY=<sections> — selectively.
(async ()=>{ const H=global.__H, path=__require('path'); window.__noAutoSave=true; window.__noWorkers=true;
  const RS=__require(path.join(process.cwd(), 'ikraster.js')), out={}, C={}, sleep=(ms)=>new Promise(r=>setTimeout(r, ms));
  const ONLY=(process.env.RC_ONLY||'').split(',').filter(Boolean), on=(k)=>!ONLY.length || ONLY.includes(k);
  const st=()=>document.getElementById('status').textContent, R=()=>window.__recents();
  // --- recognition results of three pictures (made once, the real recogniser) ---
  const picOf=(key, gapped, seed)=>{ H.el('clear').onclick(); H.clickPreset(key);
    const sm=smooth.map(p=>({x:p.x, y:p.y})); let a=1e9, b=-1e9, c=1e9, d=-1e9; for(const p of sm){ a=Math.min(a, p.x); b=Math.max(b, p.x); c=Math.min(c, p.y); d=Math.max(d, p.y); }
    const k=Math.min(900*0.84/(b-a), 700*0.84/(d-c)), ox=450-k*(a+b)/2, oy=350-k*(c+d)/2;
    const pts=sm.map(p=>({x:p.x*k+ox, y:p.y*k+oy})), gaps=gapped? crossings.map(q=>{ const su=(q.over==='A'? q.sB : q.sA)*k; return {s0:su-11, s1:su+11}; }) : [];
    return ikRecognize(RS.raster({W:900, H:700, pts, gaps, w:5, seed})); };
  const RES={tre:picOf('trefoil', true, 5), fig:picOf('figure8', true, 6), open:picOf('trefoil', false, 4)};
  H.el('clear').onclick();
  // --- the Upload way: ikLoadFile with a stubbed decoder ---
  global.Image=class{ set src(v){ this.naturalWidth=900; this.naturalHeight=700; setTimeout(()=>this.onload && this.onload(), 1); } };
  const recog=ikRecognize; let next=null; ikRecognize=()=>next;
  const upload=async(res)=>{ next=res; await ikLoadFile({name:'knot.png', type:'image/png'}); await sleep(5); };
  const snap=()=>({sm:smooth.map(p=>[p.x, p.y]), raw:raw.length, cr:crossings.map(c=>[c.x, c.y, c.sA, c.sB, c.over, !!c.pending, c.dirA.x, c.dirA.y, c.dirB.x, c.dirB.y]),
    det:knotDet, res:knotDetRes.slice(), unk:isUnknot, L:totalLen2D, cum:cumLen.slice(), closed:closedCurve, cap:_smoothCap, thin:(typeof _smoothThin!=='undefined'? _smoothThin : null)});
  const same=(p, q)=>JSON.stringify(p)===JSON.stringify(q);
  const mem=rcMemBack(); await window.__rcInit(mem);   // a working storage (the in-memory twin)
  out.start=R(); C.startsEmpty=out.start.n===0 && out.start.kind==='memory' && !out.start.mem;

  // (1) import → entry; default name; order; count; sub line
  const S={};
  await upload(RES.tre); S.tre=snap(); const st1=st(); const r1=R(); const idT=r1.items[0] && r1.items[0].id;
  await upload(RES.open); S.open=snap(); const r2=R(); const idO=r2.items[0].id;
  await upload(RES.fig); S.fig=snap(); const r3=R(); const idF=r3.items[0].id;
  out.add={st1, items:r3.items.map(m=>({shown:m.shown, sub:m.sub, nc:m.nc, det:m.det, pend:m.pend}))};
  const m0=r1.items[0], dt=new Date(m0.t), p2=(x)=>String(x).padStart(2, '0');
  C.addedOnImport=r1.n===1 && /^image: 3 crossings/.test(st1) && m0.nc===3 && m0.det==='3' && m0.pend===0 && r2.n===2 && r3.n===3;
  C.defaultName=/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(m0.shown) && m0.shown===dt.getFullYear()+'-'+p2(dt.getMonth()+1)+'-'+p2(dt.getDate())+' '+p2(dt.getHours())+':'+p2(dt.getMinutes()) && m0.name==='';
  C.newestFirst=r3.items.map(m=>m.id).join()===[idF, idO, idT].join() && r3.items[0].t>=r3.items[1].t && r3.items[1].t>=r3.items[2].t;
  C.count=H.el('rcMenuCnt').textContent==='3' && H.el('rcCount').textContent==='3';
  C.subLine=r3.items[2].sub==='3 crossings · det 3' && r3.items[1].sub==='3 crossings · 3 over/under to choose' && r3.items[0].sub==='4 crossings · det 5';
  C.storedInBackend=(await mem.list()).length===3 && !!(await mem.getDiag(idT));
  C.notFromOtherWays=(()=>{ const n=R().n; ikApply(RES.tre); H.clickPreset('trefoil'); randomKnot(8); return R().n===n; })();   // only a picture import adds (Random, presets, the recogniser called directly — no)

  // (2) rename
  if(on('rename')){ const a=recentsRename(idT, '  Trefoil   sketch '), ma=R().items.find(m=>m.id===idT);
    const b=recentsRename(idT, ''), mb=R().items.find(m=>m.id===idT);
    recentsRename(idT, 'x'); const c=recentsRename(idT, '   '), mc=R().items.find(m=>m.id===idT);
    recentsRename(idT, 'y'); const d=recentsRename(idT, rcFmtTime(ma.t)), md=R().items.find(m=>m.id===idT);
    recentsRename(idO, 'Open <b>&</b> "picture"'); await sleep(5); const kept=(await mem.list()).find(m=>m.id===idO);
    out.rename={a, subA:ma.sub, b, c, d};
    C.rename=a==='Trefoil sketch' && ma.name==='Trefoil sketch' && ma.sub===rcFmtTime(ma.t)+' · 3 crossings · det 3';
    C.emptyNameDefault=b===rcFmtTime(mb.t) && mb.name==='' && mb.sub==='3 crossings · det 3' && c===rcFmtTime(mc.t) && mc.name==='' && md.name==='';
    C.renameStored=!!kept && kept.name==='Open <b>&</b> "picture"' && !('_p' in kept); }

  // (3) load: the same diagram, bit for bit; later edits in the editor do not change the entry
  if(on('load')){ H.el('clear').onclick(); randomKnot(12);
    const okT=await recentsLoad(idT), aT=snap(), stT=st();
    // edit the loaded diagram (flip every crossing), then load it again — the stored one comes back
    for(const c of crossings.slice()) tryToggleCrossing({x:c.x, y:c.y}); const edited=snap();
    await recentsLoad(idT); const bT=snap();
    await recentsLoad(idO); const aO=snap(), stO=st(); const playDis=!!H.el('play').disabled;
    await recentsLoad(idF); const aF=snap();
    out.load={stT, stO, lens:[aT.sm.length, S.tre.sm.length]};
    C.loadSameDiagram=okT && same(aT, S.tre) && same(bT, S.tre) && !same(edited.cr, S.tre.cr) && same(aF, S.fig) && aF.det===5;
    C.loadKeepsWhiteCircles=same(aO, S.open) && aO.cr.every(c=>c[5]===true) && playDis;
    C.loadStatus=/^from Recents: Trefoil sketch|^from Recents: \d{4}-/.test(stT) && /· 3 crossings · det 3 · press ▶ Physics$/.test(stT) && /3 without a visible gap/.test(stO);
    // load stops a running Physics
    await recentsLoad(idT); H.play(); const wasRun=H.running(); H.step(5); await recentsLoad(idF); C.loadStopsPhysics=wasRun && !H.running() && same(snap(), S.fig) && /^from Recents:/.test(st());
    // another size of the 2D field between the import and the load (a desktop entry opened on a phone and back): the diagram is the same
    { const cv=H.el('draw'), w0=cv.clientWidth, h0=cv.clientHeight, size=(w, h)=>{ cv.clientWidth=w; cv.clientHeight=h; };
      size(1200, 900); await upload(RES.fig); const big=snap(), idBig=R().items[0].id; size(360, 700); H.el('clear').onclick(); await recentsLoad(idBig); const onPhone=snap();
      await upload(RES.fig); const small=snap(), idSmall=R().items[0].id; size(1200, 900); randomKnot(9); await recentsLoad(idSmall); const onDesk=snap();
      size(w0, h0); out.load.sizes={bigN:big.sm.length, smallN:small.sm.length, sameDet:big.det===small.det};
      C.loadOtherFieldSize=same(onPhone, big) && same(onDesk, small) && big.det===5 && small.det===5 && big.cr.length===small.cr.length;
      recentsDelete(idBig); recentsDelete(idBig); recentsDelete(idSmall); recentsDelete(idSmall); await sleep(5); }
    // from the storage itself (the session cache dropped: as after a reload)
    await window.__rcInit(mem); const rr=R(); await recentsLoad(idT); out.load.rr=rr.items.map(m=>m.shown+"/"+m.nc); C.loadAfterReload=rr.n===3 && rr.items.map(m=>m.id).join()===[idF, idO, idT].join() && same(snap(), S.tre) && R().items.find(m=>m.id===idO).name==='Open <b>&</b> "picture"'; }

  // (4) «in editor»
  if(on('cur')){ const cur=()=>R().cur; const t={};
    await upload(RES.tre); const idN=R().items[0].id; t.afterImport=cur()===idN;
    tryToggleCrossing({x:crossings[0].x, y:crossings[0].y}); t.afterFlip=cur();
    await recentsLoad(idF); t.afterLoad=cur()===idF;
    H.el('clear').onclick(); t.afterClear=cur();
    await recentsLoad(idF); randomKnot(10); t.afterRandom=cur();
    await recentsLoad(idF); H.clickPreset('figure8'); t.afterPreset=cur();
    await recentsLoad(idF); upload(RES.open); await sleep(60); t.afterImportOther=cur()!==idF && cur()===R().items[0].id;
    await recentsLoad(idF); { const c=crossings[0], o=c.over; tryToggleCrossing({x:c.x, y:c.y}); t.afterToggleOnly=cur(); }
    await recentsLoad(idF); { const i=Math.floor(smooth.length/3), q=smooth[i], g=_v2; H.pointer('pointerdown', q.x*g.s+g.tx, q.y*g.s+g.ty); H.pointer('pointermove', q.x*g.s+g.tx+30, q.y*g.s+g.ty+20); H.pointer('pointerup', q.x*g.s+g.tx+30, q.y*g.s+g.ty+20); t.afterDrag=cur(); }
    await recentsLoad(idF); t.again=cur()===idF;
    // the stored entry was not changed by the edits
    await recentsLoad(idF); t.storedSame=same(snap(), S.fig);
    out.cur=t; C.inEditor=t.afterImport && t.afterFlip===null && t.afterLoad && t.afterClear===null && t.afterRandom===null && t.afterPreset===null && t.afterImportOther
      && t.afterToggleOnly===null && t.afterDrag===null && t.again && t.storedSame; }

  // (5) delete in two steps
  if(on('del')){ const n0=R().n, id=R().items[1].id;
    const a=recentsDelete(id), n1=R().n, armed=R().arm===id;
    const b=recentsDelete(id), n2=R().n, gone=!R().items.some(m=>m.id===id); await sleep(5); const inBack=(await mem.list()).some(m=>m.id===id);
    const id2=R().items[0].id, a0=RC.armMs; RC.armMs=60; const c=recentsDelete(id2); await sleep(120); const disarmed=R().arm===null; const d=recentsDelete(id2); RC.armMs=a0; rcDisarm(); const n3=R().n;
    const id3=R().items[1].id; recentsDelete(id2); const e=recentsDelete(id3); const n4=R().n, has2=R().items.some(m=>m.id===id2); rcDisarm();   // pressing × of another row arms that row, it does not delete the first
    const curId=(await recentsLoad(id2), R().cur); const f1=recentsDelete(id2), f2=recentsDelete(id2); const afterCur=R().cur;
    out.del={a, b, c, d, e, n:[n0, n1, n2, n3, n4]};
    C.twoStepDelete=a==='armed' && armed && n1===n0 && b==='deleted' && n2===n0-1 && gone && !inBack && H.el('rcMenuCnt').textContent===String(R().n);
    C.deleteArmExpires=c==='armed' && disarmed && d==='armed' && n3===n2 && e==='armed' && n4===n3 && has2;
    C.deleteCurrent=curId===id2 && f1==='armed' && f2==='deleted' && afterCur===null && same(snap().cr.length>0, true); }

  // (6) the Upload menu per platform
  if(on('menu')){ const m=H.el('imgMenu'), LB={imgFromPicture:'Picture', imgFromPhotos:'Photos', imgFromFiles:'Files', imgFromRecents:'Recents'}, vis=()=>Object.keys(LB).filter(k=>!H.el(k).hidden).map(k=>LB[k]);   // the stand does not parse the markup: labels by id
    const f=H.el('imgFile'); let picks=0; f.click=()=>{ picks++; };
    const T={}; T.items=[rcMenuItems(false, 0), rcMenuItems(false, 4), rcMenuItems(true, 0), rcMenuItems(true, 4)].map(x=>x.join(','));
    m.hidden=true; window.__rcAndroid(false); await window.__rcInit(rcMemBack());
    H.el('imgLoad').onclick(); T.emptyDesk={picks, menu:!m.hidden};
    await upload(RES.tre); await upload(RES.fig); picks=0;
    H.el('imgLoad').onclick(); T.desk={picks, menu:!m.hidden, items:vis(), cnt:H.el('rcMenuCnt').textContent};
    H.el('imgFromPicture').onclick(); T.picture={picks, menu:!m.hidden};
    H.el('imgLoad').onclick(); H.el('imgFromRecents').onclick(); T.recents={menu:!m.hidden, panel:!H.el('rcPanel').hidden}; recentsClose(); T.closed=H.el('rcPanel').hidden;
    window.__rcAndroid(true); H.el('imgLoad').onclick(); T.android={items:vis(), menu:!m.hidden}; H.el('imgLoad').onclick(); T.toggled=m.hidden;
    await window.__rcInit(rcMemBack()); H.el('imgLoad').onclick(); T.androidEmpty={items:vis(), menu:!m.hidden}; rcMenuShow(false); window.__rcAndroid();
    picks=0; H.el('imgLoad').onclick(); T.emptyAgain={picks, menu:!m.hidden};
    out.menu=T;
    C.menuItems=T.items.join('|')==='Picture|Picture,Recents|Photos,Files|Photos,Files,Recents';
    C.uploadFirstOpensChooser=T.emptyDesk.picks===1 && !T.emptyDesk.menu && T.emptyAgain.picks===1 && !T.emptyAgain.menu;
    C.uploadMenu=T.desk.picks===0 && T.desk.menu && T.desk.items.join()==='Picture,Recents' && T.desk.cnt==='2' && T.picture.picks===1 && !T.picture.menu && !T.recents.menu && T.recents.panel && T.closed
      && T.android.items.join()==='Photos,Files,Recents' && T.android.menu && T.toggled && T.androidEmpty.items.join()==='Photos,Files' && T.androidEmpty.menu; }

  // (7) storage failures do not break the import
  if(on('fail')){ const bad={kind:'indexedDB', list:async()=>[], put:async()=>{ const e=new Error('quota'); e.name='QuotaExceededError'; throw e; }, putMeta:async()=>{ throw new Error('no'); }, getDiag:async()=>undefined, del:async()=>{ throw new Error('no'); }};
    await window.__rcInit(bad); await upload(RES.tre); await sleep(10); const a=R(), sta=st(), sa=snap();
    recentsRename(a.items[0].id, 'kept'); await sleep(5); H.el('clear').onclick(); const okL=await recentsLoad(a.items[0].id); const lb=snap();
    const broken={kind:'indexedDB', list:async()=>{ throw new Error('SecurityError'); }, put:async()=>{ throw new Error('x'); }, putMeta:async()=>{}, getDiag:async()=>undefined, del:async()=>{}};
    await window.__rcInit(broken); await sleep(5); const b0=R(); await upload(RES.fig); await sleep(10); const b=R(), stb=st();
    // no IndexedDB at all (as in a private window of some browsers): the list lives in memory, the import says so
    await window.__rcInit(); await sleep(5); const c0=R(); await upload(RES.open); await sleep(10); const c=R(), stc=st();
    out.fail={sta, stb, stc, mem:[a.mem, b0.mem, c0.mem], foot:H.el('rcFoot').textContent};
    C.failKeepsImport=a.n===1 && a.mem && /^image: 3 crossings/.test(sta) && /could not save the knot in this browser \(QuotaExceededError\)/.test(sta) && okL && same(lb, sa) && R().n>=1
      && b0.mem && b.n===1 && /^image: 4 crossings/.test(stb) && /could not save/.test(stb) && c0.mem && c0.kind==='memory' && c.n===1 && /could not save/.test(stc) && /this session only/.test(H.el('rcFoot').textContent); }

  ikRecognize=recog;
  out.checks=C; out.failed=Object.keys(C).filter(k=>C[k]!==true); out.ok=Object.keys(C).length>=(ONLY.length? 1 : 25) && !out.failed.length;
  return out; })()
