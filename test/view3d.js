// view3d.js — ВИД 3D ЗА РАЗМЕРОМ УЗЛА (5.04-exp; жалоба владельца: «После Stir узел плохо визуализируется, масштабирование скачет в процессе.
// Возможно, изменяется длина узла»). Через стенд:  cd test && node harness.js view3d.js   (V3_ONLY=<разделы через запятую> — выборочно)
//  clip   — кольцо любого размера (2.5 … 1000 единиц; у распутанного узла Хакена 66) целиком между плоскостями отсечения, пол и тень — в масштабе узла;
//  zoom   — подгонка кадра с сохранением ракурса сохраняет и зум пользователя; новый узел — вид по умолчанию;
//  follow — слежение камеры: рост узла в 12 раз за 5 с — без рывков (шаг камеры за кадр ≤ 2.5 %), узел всё время в кадре; дрожание размера ±6 % — камера стоит;
//           спад — лениво; в покое — точно по узлу; зум пользователя посреди слежения цел; после паузы в кадрах (скрытая вкладка) — без прыжка;
//  fat    — наименьшая толщина показа: равна полному перебору пар (сетка не теряет ближних прядей), не тоньше настоящей, не толще четверти просвета
//           и половины радиуса изгиба; толстая нить и VIEW.minR = 0 — без изменений; случайные ломаные;
//  floor  — пол ниже узла на толщину показа и зазор в масштабе вида; сетка — из отрезков длиной в клетку;
//  win    — окна попыток: плоскости отсечения по расстоянию камеры, зум пользователя цел, нить не тоньше настоящей;
//  length — длина нити постоянна на всём пути P → Stir → P (рёбра нерастяжимы); между попытками она разная (у каждого лифта своя) — это печатается, в ok не входит.
(async ()=>{ const H=global.__H; window.__noAutoSave=true; window.__noWorkers=true; const out={checks:{}}, C=out.checks;
  const ONLY=(process.env.V3_ONLY||'').split(',').filter(Boolean), want=n=>!ONLY.length || ONLY.includes(n);
  const ring=(R, n, tilt)=>{ const a=[]; for(let i=0;i<n;i++){ const t=2*Math.PI*i/n; a.push([R*Math.cos(t), R*Math.sin(t)*Math.sin(tilt||0.5), R*Math.sin(t)*Math.cos(tilt||0.5)]); } return a; };
  const setRing=(R)=>{ for(let i=0;i<N;i++){ const t=2*Math.PI*i/N; verts[i].set(R*Math.cos(t), R*Math.sin(t)*Math.sin(0.5), R*Math.sin(t)*Math.cos(0.5)); } };
  const camD=()=>camera.position.length(), V=()=>window.__viewCfg();
  function seeded(seed, fn){ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ return fn(); } finally{ Math.random=orig; } }
  const runEnd=(bud)=>{ let st=0; while(H.running() && st<(bud||400000)){ H.step(50); st+=50; } return st; };
  const fresh=(thick)=>{ H.el('clear').onclick(); if(H.running()) H.play(); H.setSlider('thick', thick||5); };

  if(want('clip')){ fresh(1); const rows=[]; let ok=true;
    for(const R of [2.5, 5, 15.3, 66.2, 200, 1000]){ window.__knotSetVerts(ring(R, 906)); const v=V(), d=camD(), k=v.k, sc=keyLight.shadow.camera;
      const row={R, camD:+d.toFixed(2), near:+v.near.toFixed(4), far:+v.far.toFixed(1), k:+k.toFixed(3), floor:+floor.scale.x.toFixed(3), grid:+grid.scale.x.toFixed(3), shadow:+sc.right.toFixed(2), shFar:+sc.far.toFixed(1), light:+keyLight.position.length().toFixed(2)};
      row.ok=v.far>=d+R*1.02 && v.near<=d-R && v.near>0 && v.far>=d+85*k && Math.abs(k-R/5)<1e-6*R && Math.abs(floor.scale.x-k)<1e-9 && Math.abs(floor.scale.y-k)<1e-9 && Math.abs(grid.scale.x-k)<1e-9 && Math.abs(grid.scale.z-k)<1e-9
        && sc.right>=1.9*R && sc.left<=-1.9*R && sc.top>=1.9*R && sc.far>=keyLight.position.length()+2*R && sc.near<keyLight.position.length()-1.2*R && v.far/v.near<5000;
      if(!row.ok) ok=false; rows.push(row); }
    // зум колесом: расстояние камеры меняет пользователь — плоскости отсечения за ним (camClip зовётся каждый кадр)
    window.__knotSetVerts(ring(66.2, 906)); const z=[]; for(const q of [0.05, 0.3, 3, 40]){ camera.position.setLength(V().fitD*q); camClip(); const d=camD(); z.push({q, near:+camera.near.toFixed(4), far:+camera.far.toFixed(1), ok:camera.far>=d+66.2*1.02 && camera.near<=Math.max(0.011*d, 1e-3) && camera.near>0}); }
    C.clip=ok && z.every(r=>r.ok); out.clip={rows, zoom:z}; }

  if(want('zoom')){ fresh(5); window.__knotSetVerts(ring(10, 300)); const d0=camD(), f0=V().fitD; const res={fit0:+(d0/f0).toFixed(6)};
    camera.position.multiplyScalar(0.4); const dir0=camera.position.clone().normalize(); fitCamera(true); res.keep=+(camD()/V().fitD).toFixed(6); res.dirKept=+dir0.dot(camera.position.clone().normalize()).toFixed(9);
    setRing(30); fitCamera(true); res.keepBigger=+(camD()/V().fitD).toFixed(6); res.fitDGrew=+(V().fitD/f0).toFixed(4);
    camera.aspect=camera.aspect*0.5; camera.updateProjectionMatrix(); fitCamera(true); res.keepAspect=+(camD()/V().fitD).toFixed(6);   // смена пропорций окна (onResize): зум тот же
    camera.position.set(1,2,3).normalize().multiplyScalar(camD()); const dir1=camera.position.clone().normalize(); fitCamera(true); res.dir2=+dir1.dot(camera.position.clone().normalize()).toFixed(9);
    window.__knotSetVerts(ring(7, 300)); res.fresh=+(camD()/V().fitD).toFixed(6); res.freshDir=+camera.position.clone().normalize().dot(new THREE.Vector3(0.32,0.30,1).normalize()).toFixed(9);
    C.zoom=res.fit0===1 && Math.abs(res.keep-0.4)<1e-6 && res.dirKept>1-1e-9 && Math.abs(res.keepBigger-0.4)<1e-6 && Math.abs(res.fitDGrew-3)<1e-3 && Math.abs(res.keepAspect-0.4)<1e-6 && res.dir2>1-1e-9 && res.fresh===1 && res.freshDir>1-1e-9; out.zoom=res; }

  if(want('follow')){ fresh(5); const res={}; const DT=1000/60; let ts=1000;
    const drive=(sec, Rf, live, hook)=>{ const n=Math.round(sec*60); let maxStep=0, maxFill=0, minFill=9, moved=0; const d00=camD();
      for(let i=0;i<n;i++){ const R=Rf(i/60); setRing(R); running=live; ts+=DT; camFollow(ts); controls.update(); camClip(); if(hook) hook(i);
        const d=camD(), q=Math.abs(d-(drive.prev||d))/(drive.prev||d); if(q>maxStep) maxStep=q; if(q>1e-9) moved++; drive.prev=d; const fill=R/(d/(V().fitD/V().viewR)); if(fill>maxFill) maxFill=fill; if(fill<minFill) minFill=fill; }
      running=false; return {maxStep:+maxStep.toFixed(5), maxFill:+maxFill.toFixed(4), minFill:+minFill.toFixed(4), moved, d0:+d00.toFixed(3), d1:+camD().toFixed(3)}; };
    window.__knotSetVerts(ring(5, 400)); drive.prev=camD();
    res.grow=drive(5, t=>5*Math.pow(12, t/5), true);                      // рост в 12 раз за 5 с (распутывание в кольцо)
    res.rest1=drive(3, t=>60, false); res.rest1.exact=+(camD()/fitDist(60)).toFixed(6);
    res.flap=drive(5, t=>60*(1-0.03+0.03*Math.cos(9*t)), true);          // размер дрожит на 6 % ниже кадра — камера стоит
    res.shrink=drive(4, t=>60*Math.pow(0.5, Math.min(1, t/2)), true);     // спад вдвое за 2 с — камера идёт лениво, без рывков
    res.rest2=drive(8, t=>30, false); res.rest2.exact=+(camD()/fitDist(30)).toFixed(6);
    let zq=null; res.zoomMid=drive(3, t=>30*Math.pow(2, t/3), true, i=>{ if(i===40){ camera.position.multiplyScalar(0.5); drive.prev=camD(); } if(i===179) zq=camD()/V().fitD; }); res.zoomMid.ratio=+zq.toFixed(6);
    fitCamera(false); drive.prev=camD();
    { setRing(60); running=true; ts+=60000; camFollow(ts); const q1=camD()/drive.prev; running=false; res.gap={firstStep:+q1.toFixed(4), viewR:+V().viewR.toFixed(3), viewT:+V().viewT.toFixed(3)}; fitCamera(false); }   // минута без кадров (скрытая вкладка), узел вырос вдвое: шаг как у одного кадра в 0.1 с, не прыжок
    // новая попытка: форма сменилась скачком (другой лифт) — камера доезжает плавно, шаг за кадр ограничен
    window.__knotSetVerts(ring(10, 400)); drive.prev=camD(); res.jumpUp=drive(2, t=>18, true); res.jumpDown=drive(6, t=>9, true); res.jumpDownRest=drive(3, t=>9, false); res.jumpDownRest.exact=+(camD()/fitDist(9)).toFixed(6);
    C.follow=res.grow.maxStep<0.025 && res.grow.maxFill<1.3 && res.grow.d1>10*res.grow.d0 && Math.abs(res.rest1.exact-1)<1e-4 && res.flap.moved===0 && res.shrink.maxStep<0.012 && res.shrink.maxFill<=1.0001 && Math.abs(res.rest2.exact-1)<1e-4
      && Math.abs(res.zoomMid.ratio-0.5)<1e-6 && res.gap.firstStep<1.5 && res.gap.viewT===60 && res.jumpUp.maxStep<0.07 && res.jumpDown.maxStep<0.012 && Math.abs(res.jumpDownRest.exact-1)<1e-4; out.follow=res; }

  // полный перебор пар по тому же правилу, что в комментарии к fatRadius: предел по изгибу, затем просвет между отрезками, разнесёнными не меньше чем на m рёбер
  function segD(a,b,c,d){ let best=Infinity; const K=64;   // независимо от segSegD2 страницы: частая выборка одного отрезка + точное расстояние точка–отрезок
    const pt=(p,q,r)=>{ const vx=r.x-q.x, vy=r.y-q.y, vz=r.z-q.z, wx=p.x-q.x, wy=p.y-q.y, wz=p.z-q.z, vv=vx*vx+vy*vy+vz*vz; let t=vv>0? (wx*vx+wy*vy+wz*vz)/vv : 0; t=Math.max(0, Math.min(1, t)); return Math.hypot(wx-t*vx, wy-t*vy, wz-t*vz); };
    for(let k=0;k<=K;k++){ const t=k/K, p={x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t, z:a.z+(b.z-a.z)*t}; const q=pt(p,c,d); if(q<best) best=q; const p2={x:c.x+(d.x-c.x)*t, y:c.y+(d.y-c.y)*t, z:c.z+(d.z-c.z)*t}; const q2=pt(p2,a,b); if(q2<best) best=q2; } return best; }
  function fatBrute(vs, rad, Rv, share){ const v=V(), wantR=share*Rv, n=vs.length; if(!(wantR>rad) || !(rad>0) || n<8) return {r:rad, why:'thick'};
    let lsum=0, amin=Infinity; for(let i=0;i<n;i++){ const p=vs[(i+n-1)%n], q=vs[i], r=vs[(i+1)%n], e=new THREE.Vector3().subVectors(q,p), f=new THREE.Vector3().subVectors(r,q), th=e.angleTo(f); if(th>1e-9) amin=Math.min(amin, 0.5*(e.length()+f.length())/th); lsum+=f.length(); }
    const lim=Math.min(wantR, v.capK*amin); if(!(lim>rad)) return {r:rad, why:'bend', amin};
    const reach=lim/v.cap, l=lsum/n, m=1+Math.ceil(1.1*reach/l); if(2*m>n) return {r:lim, why:'short', amin};
    let c=reach; for(let i=0;i<n;i++) for(let j=i+1;j<n;j++){ const sep=j-i; if(sep<m || n-sep<m) continue; const q=segD(vs[i], vs[(i+1)%n], vs[j], vs[(j+1)%n]); if(q<c) c=q; }
    return {r:Math.max(rad, Math.min(lim, v.cap*c)), why:c<reach? 'clear' : 'free', amin, clear:c, m}; }
  if(want('fat')){ const res={cases:[]}; let ok=true; const v0=V();
    const one=(name, thick, prep, expect)=>{ fresh(thick); prep(); const Rv=viewRadius(), phys=tubeRadius*swellShown((!_rod || _rodFor!==verts)? 1 : _inflate, _thickFit), got=fatRadius(verts, phys, Rv, v0.minR), br=fatBrute(verts, phys, Rv, v0.minR);
      rebuildTube(true); const built=tubeMesh.geometry.parameters.radius;
      const row={name, N, Rv:+Rv.toFixed(3), phys, want:v0.minR*Rv, got, brute:br.r, why:br.why, x:+(got/phys).toFixed(3), built};
      row.ok=Math.abs(got-br.r)<=2e-3*br.r+1e-12 && got>=phys-1e-15 && got<=Math.max(phys, v0.minR*Rv)+1e-12 && Math.abs(built-got)<1e-9 && (br.clear===undefined || got<=Math.max(phys, v0.cap*br.clear)*1.002) && (!expect || expect(row, br));
      if(!row.ok) ok=false; for(const k of ['phys','want','got','brute','built']) row[k]=+row[k].toPrecision(5); res.cases.push(row); return row; };
    one('ring66_thick1', 1, ()=>window.__knotSetVerts(ring(66.2, 906)), (r)=>r.why==='free' && Math.abs(r.got-r.want)<1e-9 && r.x>2);
    one('ring66_thick5', 5, ()=>window.__knotSetVerts(ring(66.2, 906)), (r)=>r.why==='thick' && r.got===r.phys);
    one('ring3_thick1', 1, ()=>window.__knotSetVerts(ring(3, 262)), (r)=>r.why==='free' && r.x>3 && Math.abs(r.got-r.want)<1e-9);
    one('trefoil_rest_thick1', 1, ()=>{ H.clickPreset('trefoil'); H.set({ms:1}); seeded(5, ()=>{ H.play(); runEnd(); }); }, (r, b)=>r.why==='clear' && r.x>1.05 && r.x<1.75 && r.got<=0.2501*b.clear);
    one('trefoil_rest_thick5', 5, ()=>{ H.clickPreset('trefoil'); H.set({ms:1}); seeded(5, ()=>{ H.play(); runEnd(); }); }, (r)=>r.got===r.phys);
    one('rand30_lift_thick1', 1, ()=>{ seeded(4343, ()=>{ let t=0; do{ randomKnot(30); }while(isUnknot && t++<30); }); });
    one('rand30_rest_thick1', 1, ()=>{ seeded(4343, ()=>{ let t=0; do{ randomKnot(30); }while(isUnknot && t++<30); }); H.set({ms:1}); seeded(6, ()=>{ H.play(); runEnd(); }); }, (r, b)=>r.got<=Math.max(r.phys, 0.2501*(b.clear||Infinity)));
    one('rand30_swelling_thick1', 1, ()=>{ seeded(4343, ()=>{ let t=0; do{ randomKnot(30); }while(isUnknot && t++<30); }); H.set({ms:1}); seeded(6, ()=>{ H.play(); H.step(6); }); if(H.running()) H.play(); });
    // сетка против полного перебора на случайных ломаных (узлы Фурье разной плотности, толщины и радиуса вида)
    let fz=0, fzBad=[], sd=77; const rnd=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; const whys={};
    for(let q=0;q<60;q++){ const n=12+Math.floor(rnd()*500), K=1+Math.floor(rnd()*6), A=[]; for(let k=0;k<K;k++) A.push([rnd()-0.5, rnd()-0.5, rnd()-0.5, rnd()*6.28, rnd()*6.28, rnd()*6.28, 1+Math.floor(rnd()*5)]);
      const sc=Math.pow(10, -1+3*rnd()), vs=[]; for(let i=0;i<n;i++){ const t=2*Math.PI*i/n; let x=Math.cos(t), y=Math.sin(t), z=0; for(const a of A){ x+=a[0]*Math.cos(a[6]*t+a[3]); y+=a[1]*Math.cos(a[6]*t+a[4]); z+=a[2]*Math.cos(a[6]*t+a[5]); } vs.push(new THREE.Vector3(x*sc, y*sc, z*sc)); }
      const Rv=viewRadius(vs)*(0.6+rnd()), share=0.002+0.02*rnd(), rad=share*Rv*Math.pow(10, -2.2*rnd()), g=fatRadius(vs, rad, Rv, share), b=fatBrute(vs, rad, Rv, share); fz++; whys[b.why]=(whys[b.why]||0)+1;
      if(!(Math.abs(g-b.r)<=2e-3*b.r) || g<rad) fzBad.push({q, n, g, b:b.r, why:b.why}); }
    res.fuzz={n:fz, bad:fzBad.slice(0,5), whys};
    // выключатель и окно попытки
    fresh(1); window.__knotSetVerts(ring(66.2, 906)); window.__viewCfg({minR:0}); rebuildTube(true); res.off=+tubeMesh.geometry.parameters.radius.toFixed(6); res.phys=+tubeRadius.toFixed(6); window.__viewCfg({minR:v0.minR}); rebuildTube(true); res.on=+tubeMesh.geometry.parameters.radius.toFixed(6);
    C.fat=ok && fz===60 && fzBad.length===0 && (whys.clear||0)>=5 && (whys.free||0)>=5 && res.off===res.phys && res.on>2*res.phys; out.fat=res; }

  if(want('floor')){ fresh(1); const res={}; window.__knotSetVerts(ring(66.2, 906)); rebuildTube(true); let minY=Infinity; for(const v of verts) if(v.y<minY) minY=v.y; const v=V();
    res.big={minY:+minY.toFixed(3), floorY:+floor.position.y.toFixed(3), gridY:+grid.position.y.toFixed(4), shown:+v.shown.toFixed(4), k:+v.k.toFixed(3)};
    const okBig=Math.abs(floor.position.y-(minY-v.shown-0.35*v.k))<1e-9 && grid.position.y>floor.position.y && grid.position.y-floor.position.y<0.01*v.k;
    const g=grid.geometry.attributes.position; res.grid={type:grid.type, verts:g.count, segs:g.count/2}; let maxSeg=0; for(let i=0;i<g.count;i+=2){ const d=Math.hypot(g.getX(i)-g.getX(i+1), g.getZ(i)-g.getZ(i+1)); if(d>maxSeg) maxSeg=d; } res.grid.maxSeg=maxSeg;
    let ext=0; for(let i=0;i<g.count;i++) ext=Math.max(ext, Math.abs(g.getX(i)), Math.abs(g.getZ(i))); res.grid.ext=ext;
    C.floor=okBig && grid.type==='LineSegments' && g.count===2*2*121*120 && Math.abs(maxSeg-1)<1e-6 && ext===60 && floor.material.polygonOffset===true; out.floor=res; }

  if(want('win')){ fresh(1); const res={};
    { // DOM-мок побогаче, как в uiwins.js: msResultAdd создаёт окно только при querySelector/querySelectorAll у элементов
      const mkCls=()=>{ const s=new Set(); return {add:(...a)=>a.forEach(x=>s.add(x)), remove:(...a)=>a.forEach(x=>s.delete(x)), toggle:(x,f)=>{ if(f===undefined) f=!s.has(x); if(f) s.add(x); else s.delete(x); return f; }, contains:x=>s.has(x), list:()=>[...s]}; };
      const mkEl=(tag)=>{ const L={}; const el={tag, classList:mkCls(), dataset:{}, style:{}, children:[], parentNode:null, textContent:'', q:{},
        set className(v){ el.classList.add(v); }, get className(){ return el.classList.list().join(' '); }, set innerHTML(v){ el._html=v; el.textContent=v.replace(/<[^>]+>/g,''); }, get innerHTML(){ return el._html||''; },
        querySelector:(sel)=>{ if(!el.q[sel]) el.q[sel]=mkEl('sub'); return el.q[sel]; }, querySelectorAll:()=>[], getBoundingClientRect:()=>({left:0,top:0,width:172,height:172,right:172,bottom:172}),
        addEventListener:(t,f)=>{ (L[t]=L[t]||[]).push(f); }, removeEventListener:()=>{}, appendChild:(c)=>{ el.children.push(c); c.parentNode=el; }, removeChild:(c)=>{ el.children=el.children.filter(x=>x!==c); c.parentNode=null; }, insertBefore:(c)=>{ el.children.push(c); c.parentNode=el; } }; return el; };
      document.createElement=(tag)=>mkEl(tag); const dock=H.el('msDock'); dock.querySelectorAll=()=>[]; dock.appendChild=(c)=>{ (dock.children=dock.children||[]).push(c); c.parentNode=dock; }; dock.removeChild=(c)=>{ dock.children=(dock.children||[]).filter(x=>x!==c); c.parentNode=null; }; dock.insertBefore=dock.appendChild; } seeded(4343, ()=>{ let t=0; do{ randomKnot(30); }while(isUnknot && t++<30); }); H.set({ms:2}); seeded(9, ()=>{ H.play(); runEnd(); });
    res.wins=_msWins.length; const rows=[]; let ok=_msWins.length>=2;
    for(const w of _msWins){ if(!w.camera || !w.verts) continue; const tgt=w.controls? w.controls.target : new THREE.Vector3(), d=w.camera.position.distanceTo(tgt), R=w.fitR, phys=0.5*thickCoef*unitLen()*w.thick*swellShown(1, w.thick), built=w.mesh.geometry.parameters.radius;
      const fitD0=w.fitD; const r0={d:+d.toFixed(2), R:+R.toFixed(2), near:+w.camera.near.toFixed(4), far:+w.camera.far.toFixed(2), fitD:+(w.fitD||0).toFixed(2), phys:+phys.toFixed(5), built:+built.toFixed(5)};
      w.camera.position.sub(tgt).multiplyScalar(0.5).add(tgt); msWinFit(w, true); const d2=w.camera.position.distanceTo(tgt); r0.zoomKept=+(d2/w.fitD).toFixed(6);
      const big=ring(80, w.verts.length).map(p=>new THREE.Vector3(p[0],p[1],p[2])); const keep=w.verts; w.verts=big; msWinFit(w, false); const d3=w.camera.position.distanceTo(w.controls? w.controls.target : new THREE.Vector3()); r0.big={d:+d3.toFixed(1), far:+w.camera.far.toFixed(1), near:+w.camera.near.toFixed(3), zoom:+(d3/w.fitD).toFixed(6)};
      w.verts=keep; msWinFit(w, true);
      r0.ok=r0.far>=d+R && r0.near<=Math.max(d-R, 0.011*d) && w.camera.near>0 && Math.abs(fitD0-d)<1e-6*d && Math.abs(r0.zoomKept-0.5)<1e-6 && r0.big.far>=d3+80 && Math.abs(r0.big.zoom-0.5)<1e-6 && built>=phys-1e-12 && built<=Math.max(phys, V().winR*viewRadius(w.verts))+1e-12; if(!r0.ok) ok=false; rows.push(r0); }
    C.win=ok && rows.length>=2; res.rows=rows; out.win=res; }

  if(want('length')){ const res={}; const len=()=>{ let L=0, mn=Infinity, mx=0; for(let i=0;i<N;i++){ const a=verts[i], b=verts[(i+1)%N], e=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z); L+=e; if(e<mn) mn=e; if(e>mx) mx=e; } return {L, mn, mx}; };
    fresh(2); seeded(4343, ()=>{ let t=0; do{ randomKnot(30); }while(isUnknot && t++<30); }); H.set({ms:1}); res.diagram=+len().L.toFixed(4);
    let lo=Infinity, hi=0, emn=Infinity, emx=0, nS=0, nP=0, e0=null; const note=()=>{ const q=len(); lo=Math.min(lo,q.L); hi=Math.max(hi,q.L); if(!e0) e0=[+q.mn.toFixed(6), +q.mx.toFixed(6)]; if(_inflate>=1){ emn=Math.min(emn,q.mn); emx=Math.max(emx,q.mx); } };   // рёбра лифта чуть разной длины: ядро выравнивает их за первые шаги набухания (сумма та же) — постоянство рёбер меряем после набухания
    seeded(11, ()=>{ H.play(); H.step(1); note(); let st=0; while(H.running() && st<400000){ H.step(20); st+=20; nP++; note(); } }); res.afterP=+len().L.toFixed(4);
    seeded(12, ()=>{ H.el('stir1').onclick(); let st=0; while(H.running() && st<400000){ H.step(10); st+=10; if(_stir || _sw) nS++; note(); } });
    res.afterS=+len().L.toFixed(4); res.edgesAtStart=e0; res.span={L:[+lo.toFixed(6), +hi.toFixed(6)], edge:[+emn.toFixed(7), +emx.toFixed(7)], samplesP:nP, samplesS:nS}; res.status=H.dbg().status.slice(0,120);
    // у каждой попытки серии — свой лифт диаграммы и своя длина (печатается; в ok не входит)
    fresh(5); H.clickPreset('trefoil'); H.set({ms:3}); const tries=[]; let lastN=-1, lastStart=-1; seeded(21, ()=>{ H.play(); let st=0; while(H.running() && st<200000){ H.step(5); st+=5; if(_rodStarts!==lastStart){ lastStart=_rodStarts; tries.push(+len().L.toFixed(3)); } } }); res.triesL=tries;
    C.length=nS>50 && nP>5 && (hi-lo)<=1e-9*hi && (emx-emn)<=1e-9*emx && res.afterS===res.afterP; out.length=res; }

  out.ok=Object.keys(C).length>0 && Object.values(C).every(Boolean); return out; })()
