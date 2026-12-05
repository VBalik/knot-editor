// imgcomplex.js — ИМПОРТ СЛОЖНЫХ РИСУНКОВ УЗЛОВ С ФОТО ТЕЛЕФОНА (5.18-exp).   cd test && node harness.js imgcomplex.js
// Жалоба владельца: «Этот узел (Двойной Хакена) импортируется неверно. Проверил на телефонной версии» — фото рисунка тонким пером в 282 пересечения
// (два плотных клубка, соединённых перешейком) читалось как «3 separate curves, 99 crossings». Тест строит случайные плотные рисунки с известным
// эталоном в той же манере и проверяет импорт тем же путём, что кнопка Upload (картинка ≤ 1600 px → ikRecognize → ikApply), на двух полях 2D.
//
// Рисунок: плоская кривая — диаграмма Random этой же страницы (сетка: пряди не сливаются, пересечения почти прямые, точное число пересечений), повёрнутая
// на 15–43° и искривлённая «рукой»: плавные поля смещений двух масштабов (wobble) и дрожание вдоль штриха (shake), как у sketchgen.js. Половина
// рисунков — составные: два клубка один над другим, соединённые перешейком (связная сумма, как у двойного узла Хакена; перешеек ничего не пересекает).
// Пересечения 100–300. Толщина линии — от плотности: медиана расстояния до ближайшего пересечения ≈ 7 толщин (у рисунка владельца так же).
// Рисунок должен быть читаем для человека: угол каждого пересечения не меньше 20°, пересечения не ближе 2 толщин линии друг к другу, пряди не
// сближаются без пересечения ближе 2 толщин, — иначе берётся следующее зерно (попытки — поле tries).
// Проходы: случайные (определитель — до сотен знаков, сравнивается точно по остаткам, как detMatch) или нисходящие (тривиальный узел, det 1, как у
// владельца). Разрыв нижней пряди — по обе стороны от верхней: полуширина линии / sin угла + 1.7…2.5 толщины; короткий кусок между близкими
// разрывами становится точкой, как на рисунке владельца.
// Фото: лист 1100×1500 (линия 2.4–4.2 px) или 3000×4000 (втрое толще; Upload уменьшает до 1200×1600 усреднением по площади, как imgphoto.js),
// белая бумага с волокнами, неровный свет и виньетка, тёмная полоса стола у одного края (2–6 % стороны, мягкий край), поворот всего рисунка на листе до ±4°,
// размытие, шум, JPEG 72–90 (картинка распознаётся после кодирования и декодирования).
// Эталон: число пересечений и определитель — с той же ломаной, по которой рисовали (пересечения отрезков; определитель — diagramDet страницы на
// эталонных пересечениях). Импорт сравнивается: одна кривая (без «separate curves»), то же число пересечений, нет белых кружков (pending),
// определитель равен (точное число или остатки по двум простым модулям с точностью до знака); для разбора — проходы каждого пересечения по месту.
// Поля 2D: «компьютер» 1000×760 и «телефон» 365×663 (страница 2D телефона в 5.17, вертикально).
// Окружение: IC_N (рисунков, 24), IC_SEED0 (500), IC_ONLY=<номера через запятую>, IC_SAVE=1 — картинки в out/imgcomplex/, IC_VERBOSE=1.
// Итог (24 рисунка, IC_SEED0=500): страница 5.17 — 8/24 на обоих полях, 5.18-exp — 18/24 на обоих полях; поле ok = все рисунки, поэтому
// пока false. Оставшиеся сбои — одинокие концы, чья пара — длинный мост под несколькими прядями с загнутыми концами (честное «⚠ N separate
// curves»), и один рисунок с двумя белыми кружками. Порог в тесте не снижать: он меряет, сколько ещё не читается.
(async ()=>{ const fs=__require('fs'), path=__require('path'), mod=(n)=>__require(path.join(process.cwd(),'node_modules',n)); window.__noAutoSave=true;
  const H0=global.__H, RS=__require(path.join(process.cwd(),'ikraster.js')), PP=__require(path.join(process.cwd(),'ikpaper.js')), env=process.env;
  const NK=+(env.IC_N||24), SEED0=+(env.IC_SEED0||500), ONLY=env.IC_ONLY? env.IC_ONLY.split(',').map(Number) : null, VERB=env.IC_VERBOSE==='1';
  const outDir=path.join(process.cwd(),'out','imgcomplex'); if(env.IC_SAVE) fs.mkdirSync(outDir,{recursive:true});
  const FIELDS=[['desktop',1000,760],['phone',365,663]];
  const cv=H0.el('draw'); const field=(w,h)=>{ cv.width=w; cv.height=h; cv.clientWidth=w; cv.clientHeight=h; if(cv.parentElement){ cv.parentElement.clientWidth=w; cv.parentElement.clientHeight=h; } };

  // ---- кривая: диаграмма Random страницы (сетка — пряди не сливаются, пересечения почти прямые), сведённая в заданный эллипс и искривлённая «рукой»:
  // плавное поле смещений (wobble) и дрожание вдоль штриха (shake) — как у sketchgen.js ----
  function hermite(a, ta, b, tb, step){ const L=Math.hypot(b.x-a.x,b.y-a.y), k=Math.max(2,Math.ceil(1.3*L/step)), out=[];
    for(let s=1;s<k;s++){ const t=s/k, t2=t*t, t3=t2*t, h00=2*t3-3*t2+1, h10=t3-2*t2+t, h01=-2*t3+3*t2, h11=t3-t2;
      out.push({x:h00*a.x+h10*ta.x*L+h01*b.x+h11*tb.x*L, y:h00*a.y+h10*ta.y*L+h01*b.y+h11*tb.y*L}); } return out; }
  const tan=(P,i,d)=>{ const n=P.length, a=P[(i-d+n*4)%n], b=P[(i+d)%n], L=Math.hypot(b.x-a.x,b.y-a.y)||1; return {x:(b.x-a.x)/L, y:(b.y-a.y)/L}; };
  function resample(P, step){ const cum=RS.arcTable(P), n=P.length, T=cum[n], m=Math.max(8,Math.round(T/step)), out=[]; let k=0;
    for(let i=0;i<m;i++){ const s=i*T/m; while(cum[k+1]<s) k++; const f=(s-cum[k])/((cum[k+1]-cum[k])||1), p=P[k], q=P[(k+1)%n]; out.push({x:p.x+(q.x-p.x)*f, y:p.y+(q.y-p.y)*f}); } return out; }
  function smoothC(P, it){ let Q=P; for(let r=0;r<it;r++){ const n=Q.length; Q=Q.map((p,i)=>{ const a=Q[(i-1+n)%n], b=Q[(i+1)%n]; return {x:0.25*a.x+0.5*p.x+0.25*b.x, y:0.25*a.y+0.5*p.y+0.25*b.y}; }); } return Q; }

  // пересечения замкнутой ломаной (сетка): i<j — отрезки, t,u — доли, sA/sB — длина дуги, sin угла
  function crossingsOf(P){ const n=P.length, cum=RS.arcTable(P), cs=8, G=new Map(), key=(x,y)=>Math.floor(x/cs)*65537+Math.floor(y/cs), out=[];
    for(let i=0;i<n;i++){ const a=P[i], b=P[(i+1)%n]; const x0=Math.floor(Math.min(a.x,b.x)/cs), x1=Math.floor(Math.max(a.x,b.x)/cs), y0=Math.floor(Math.min(a.y,b.y)/cs), y1=Math.floor(Math.max(a.y,b.y)/cs);
      for(let gx=x0;gx<=x1;gx++) for(let gy=y0;gy<=y1;gy++){ const k=gx*65537+gy; if(!G.has(k)) G.set(k,[]); G.get(k).push(i); } }
    const seen=new Set();
    for(const lst of G.values()) for(let p=0;p<lst.length;p++) for(let q=p+1;q<lst.length;q++){ let i=lst[p], j=lst[q]; if(i>j){ const t=i; i=j; j=t; } if(j-i<2 || (i===0 && j===n-1)) continue;
      const kk=i*n+j; if(seen.has(kk)) continue; seen.add(kk);
      const p1=P[i], p2=P[(i+1)%n], p3=P[j], p4=P[(j+1)%n], d1x=p2.x-p1.x, d1y=p2.y-p1.y, d2x=p4.x-p3.x, d2y=p4.y-p3.y, den=d1x*d2y-d1y*d2x; if(Math.abs(den)<1e-12) continue;
      const t=((p3.x-p1.x)*d2y-(p3.y-p1.y)*d2x)/den, u=((p3.x-p1.x)*d1y-(p3.y-p1.y)*d1x)/den; if(t<0||t>=1||u<0||u>=1) continue;
      const l1=Math.hypot(d1x,d1y), l2=Math.hypot(d2x,d2y);
      out.push({i, j, x:p1.x+t*d1x, y:p1.y+t*d1y, sA:cum[i]+t*l1, sB:cum[j]+u*l2, sin:Math.abs(den)/(l1*l2), dA:{x:d1x/l1,y:d1y/l1}, dB:{x:d2x/l2,y:d2y/l2}}); }
    return {list:out, cum, T:cum[n]}; }
  // читаемость: углы, расстояния между пересечениями, сближения прядей без пересечения
  function legible(P, X, w){ const L=X.list, T=X.T, ad=(a,b)=>{ const d=Math.abs(a-b); return Math.min(d, T-d); };
    for(const c of L) if(c.sin<0.34) return 'angle';
    for(let a=0;a<L.length;a++) for(let b=a+1;b<L.length;b++) if(Math.hypot(L[a].x-L[b].x, L[a].y-L[b].y)<2.0*w) return 'close crossings';
    const S=resample(P, 0.5*w), cumS=RS.arcTable(S), cs=2.0*w, G=new Map(); S.forEach((p,i)=>{ const k=Math.floor(p.x/cs)*65537+Math.floor(p.y/cs); if(!G.has(k)) G.set(k,[]); G.get(k).push(i); });
    const sc=T/cumS[S.length];
    for(let i=0;i<S.length;i++){ const p=S[i], gx=Math.floor(p.x/cs), gy=Math.floor(p.y/cs);
      for(let u=-1;u<=1;u++) for(let v=-1;v<=1;v++){ const l=G.get((gx+u)*65537+gy+v); if(!l) continue;
        for(const j of l){ if(j<=i) continue; const q=S[j]; if(Math.hypot(q.x-p.x,q.y-p.y)>=2.0*w) continue; const si=cumS[i]*sc, sj=cumS[j]*sc; if(ad(si,sj)<9*w) continue;
          let ok=false; for(const c of L){ const r=(0.5*w)/c.sin+3.5*w; if((ad(si,c.sA)<r && ad(sj,c.sB)<r) || (ad(si,c.sB)<r && ad(sj,c.sA)<r)){ ok=true; break; } }
          if(!ok) return 'near miss'; } } }
    return ''; }
  const seeded=(seed, fn)=>{ const orig=Math.random; let sd=seed; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }; try{ return fn(); } finally{ Math.random=orig; } };
  function gridBlob(R, target, cx, cy, rx, ry, w, seed){   // ~target пересечений в рамке 2rx×2ry, длина шага кривой 1.5 px
    field(800, 600); H0.el('clear').onclick(); seeded(seed, ()=>randomKnot(Math.max(8, Math.round(target))));
    const st=document.getElementById('status').textContent; if(/wavy curve/.test(st) || !closedCurve || smooth.length<8) return null;
    const rot=(R()<0.5? -1 : 1)*(0.25+0.5*R()), cr=Math.cos(rot), sr=Math.sin(rot);   // сетка Random под углом 15–43°: пряди не по осям листа
    let P=smooth.map(p=>({x:cr*p.x-sr*p.y, y:sr*p.x+cr*p.y})); let x0=1e9, x1=-1e9, y0=1e9, y1=-1e9; for(const p of P){ if(p.x<x0)x0=p.x; if(p.x>x1)x1=p.x; if(p.y<y0)y0=p.y; if(p.y>y1)y1=p.y; }
    const k=Math.min(2*rx/(x1-x0), 2*ry/(y1-y0)); P=P.map(p=>({x:cx+(p.x-(x0+x1)/2)*k, y:cy+(p.y-(y0+y1)/2)*k}));
    P=resample(P, 1.5); const step=Math.sqrt(4*rx*ry/Math.max(1,target));   // средний шаг между пересечениями
    P=RS.wobble(P, (0.2+0.15*R())*step, seed+7).pts; P=RS.wobble(P.map(p=>({x:p.x*2.5, y:p.y*2.5})), 0.12*step*2.5, seed+9).pts.map(p=>({x:p.x/2.5, y:p.y/2.5}));   // два масштаба поля смещений P=PP.shake(P, {amp:(0.06+0.08*R())*step, modes:6, wl0:1.2*step, wl1:8*step}, seed+11);
    return resample(smoothC(P,2), 1.5); }
  function neckSum(A, B){   // связная сумма: нижняя точка клубка A и верхняя точка клубка B, перешеек — две пряди
    let ia=0, ib=0; A.forEach((p,i)=>{ if(p.y>A[ia].y) ia=i; }); B.forEach((p,i)=>{ if(p.y<B[ib].y) ib=i; });
    const cut=(P, i, h)=>{ const n=P.length, out=[]; for(let k=h; k<=n-h; k++) out.push(P[(i+k)%n]); return out; };   // открытая дуга без окрестности точки
    const h=Math.round(28/1.5), a=cut(A, ia, h), b0=cut(B, ib, h);
    for(const b of [b0, b0.slice().reverse()]){ const a0=a[0], a1=a[a.length-1], bs=b[0], be=b[b.length-1];
      // путь: a (от a0 до a1) → перешеек a1→bs → b → перешеек be→a0
      const n1=hermite(a1, tan(a,a.length-3,2), bs, tan(b,2,2), 1.5), n2=hermite(be, tan(b,b.length-3,2), a0, tan(a,2,2), 1.5), C=a.concat(n1, b, n2);
      const X=crossingsOf(resample(C,1.5)), nA=crossingsOf(resample(A,1.5)).list.length, nB=crossingsOf(resample(B,1.5)).list.length;
      if(X.list.length===nA+nB) return resample(smoothC(C,2),1.5); }   // перешеек ничего не пересекает и сам себя тоже
    return null; }
  function mkRng(seed){ let s=(seed>>>0)||1; const f=()=>{ s=(Math.imul(s,1664525)+1013904223)>>>0; return s/4294967296; }; f.state=()=>s; f.restore=(v)=>{ s=v; }; return f; }

  // ---- одна картинка ----
  function make(idx){
    const big=idx%2===1, comp=(idx%4)>=2, desc=(idx%3===0), target=100+Math.round(200*((idx*37)%24)/23);
    const PW=1100, PH=1500; let w=3.5;
    let tries=0, why={}, P=null, X=null, seed=SEED0+idx*1009;
    for(;; seed+=7919){ tries++; if(tries>60) return {idx, fail:'no legible curve', why};
      const R=mkRng(seed);
      if(comp){ const A=gridBlob(R, target/2, PW/2, PH*0.29, PW*0.36, PH*0.2, w, seed), B=gridBlob(R, target/2, PW/2, PH*0.72, PW*0.38, PH*0.2, w, seed+1); P=A && B && neckSum(A,B); if(!P){ why.neck=(why.neck||0)+1; continue; } }
      else { P=gridBlob(R, target, PW/2, PH/2, PW*0.4, PH*0.36, w, seed); if(!P){ why.wavy=(why.wavy||0)+1; continue; } }
      X=crossingsOf(P); { const L=X.list, nn=L.map((c,a)=>{ let m=1e9; for(let b=0;b<L.length;b++) if(b!==a){ const d=Math.hypot(L[b].x-c.x, L[b].y-c.y); if(d<m) m=d; } return m; }).sort((p,q)=>p-q);
        w=Math.min(4.2, nn[nn.length>>1]/7); if(w<2.4){ why.dense=(why.dense||0)+1; continue; } }   // толщина линии — от плотности: медиана расстояния до ближайшего пересечения ≈ 7 толщин (как у рисунка владельца)
      const bad=legible(P, X, w); if(bad){ why[bad]=(why[bad]||0)+1; continue; } break; }
    const R=mkRng(seed+5), list=X.list;
    // проходы: нисходящие (тривиальный узел) или случайные
    for(const c of list) c.over=desc? 'A' : (R()<0.5? 'A' : 'B');
    const sv=crossings; crossings=list.map(c=>({sA:c.sA, sB:c.sB, over:c.over})); const gt=diagramDet(); crossings=sv;
    // фото: размер, поворот, полоса стола, свет
    const W=big? 3000 : PW, Hh=big? 4000 : PH, sc=W/PW, ang=(R()*2-1)*4*Math.PI/180, ca=Math.cos(ang), sa=Math.sin(ang);
    const tr=(p)=>({x:(PW/2+ca*(p.x-PW/2)-sa*(p.y-PH/2))*sc+(R()*0), y:(PH/2+sa*(p.x-PW/2)+ca*(p.y-PH/2))*sc});
    const ipts=P.map(tr), wpx=w*sc, gaps=[];
    for(const c of list){ const su=(c.over==='A'? c.sB : c.sA)*sc, g=(0.5*wpx)/c.sin+wpx*(1.7+0.8*R()); gaps.push({s0:su-g, s1:su+g}); }
    const style={paper:[250,249,245], fiber:5, ink:[38,30,28], alpha:0.97, w:wpx, wVar:0.12, light:0.3+0.2*R(), vignette:0.25+0.2*R(), shadow:0.12*R(), noise:5+5*R(), blur:big? 2 : 1};
    const img=PP.sketch({W, H:Hh, pts:ipts, gaps, style, seed:seed+3}), D=img.data;
    { const side=Math.floor(R()*4), sw=Math.round((0.02+0.04*R())*(side%2? Hh : W)), col=[70+20*R(), 52+15*R(), 40+10*R()], soft=Math.max(2, Math.round(0.004*W));   // тёмная полоса стола у края
      for(let y=0;y<Hh;y++) for(let x=0;x<W;x++){ const d=side===0? x : side===1? y : side===2? W-1-x : Hh-1-y, a=d<sw? 1 : d<sw+soft? 1-(d-sw)/soft : 0; if(a<=0) continue;
        const i=4*(y*W+x); for(let k=0;k<3;k++) D[i+k]=D[i+k]*(1-a)+col[k]*(0.8+0.2*Math.sin(y*0.013+x*0.007))*a; } }
    const q=72+Math.floor(18*R()), jp=mod('jpeg-js').encode({data:Buffer.from(D.buffer), width:W, height:Hh}, q).data;
    if(env.IC_SAVE) fs.writeFileSync(path.join(outDir, 'ic'+idx+'.jpg'), jp);
    const dec=mod('jpeg-js').decode(jp, {useTArray:true, formatAsRGBA:true, maxMemoryUsageInMB:2048});
    const tx=list.map(c=>{ const p=tr(c); const dO=c.over==='A'? c.dA : c.dB; return {x:p.x, y:p.y, ox:ca*dO.x-sa*dO.y, oy:sa*dO.x+ca*dO.y}; });
    return {idx, big, comp, desc, target, nc:list.length, w:+w.toFixed(2), wpx:+wpx.toFixed(1), q, tries, why, det:gt, img:{width:dec.width, height:dec.height, data:dec.data}, tx};
  }
  function toUpload(img){   // как ikLoadFile: длинная сторона ≤ 1600 (усреднение по площади, как imgphoto.js)
    const w0=img.width, h0=img.height, s=Math.min(1, 1600/Math.max(w0,h0)), W=Math.max(8,Math.round(w0*s)), H=Math.max(8,Math.round(h0*s)); if(W===w0 && H===h0) return {img, s:1};
    const d=new Uint8ClampedArray(W*H*4), fx=w0/W, fy=h0/H;
    for(let y=0;y<H;y++){ const ya=y*fy, yb=(y+1)*fy, y0=Math.floor(ya), y1=Math.min(h0,Math.ceil(yb));
      for(let x=0;x<W;x++){ const xa=x*fx, xb=(x+1)*fx, x0=Math.floor(xa), x1=Math.min(w0,Math.ceil(xb)); let r=0,g=0,b=0,sw=0;
        for(let yy=y0;yy<y1;yy++){ const wy=Math.min(yy+1,yb)-Math.max(yy,ya); if(wy<=0) continue;
          for(let xx=x0;xx<x1;xx++){ const wx=Math.min(xx+1,xb)-Math.max(xx,xa); if(wx<=0) continue; const ww=wx*wy, k=4*(yy*w0+xx); r+=img.data[k]*ww; g+=img.data[k+1]*ww; b+=img.data[k+2]*ww; sw+=ww; } }
        const o=4*(y*W+x); d[o]=r/sw; d[o+1]=g/sw; d[o+2]=b/sw; d[o+3]=255; } }
    return {img:{width:W, height:H, data:d}, s:W/w0}; }
  const detEq=(gt)=>{ if(gt.exact && knotDetExact) return knotDet===gt.det; const r=knotDetRes, P1=_DET_P1, P2=_DET_P2; if(!r) return false;
    return (r[0]===gt.res[0] && r[1]===gt.res[1]) || (r[0]===(P1-gt.res[0])%P1 && r[1]===(P2-gt.res[1])%P2); };

  const rows=[], t00=Date.now();
  for(let idx=0; idx<NK; idx++){ if(ONLY && !ONLY.includes(idx)) continue; const t0=Date.now(), m=make(idx);
    if(m.fail){ rows.push({idx, fail:m.fail, why:m.why}); continue; }
    const up=toUpload(m.img), res=ikRecognize(up.img), row={idx, big:m.big, comp:m.comp, desc:m.desc, nc:m.nc, wpx:m.wpx, jpeg:m.q, tries:m.tries, det:m.det.exact? String(m.det.det) : '≈'+m.det.det.toExponential(2)};
    row.notes=res.ok? {comps:res.notes.comps, open:res.notes.open, lone:res.notes.lone} : {err:res.msg};
    for(const [name, fw, fh] of FIELDS){ field(fw, fh); const ap=ikApply(res), r={};
      if(!ap || !ap.ok){ row[name]={ok:false, err:res.msg||'apply'}; continue; }
      r.nc=crossings.length; r.pending=crossings.filter(c=>c.pending).length; r.det=detEq(m.det); r.curves=res.notes.comps;
      // проходы по месту: импортированное пересечение → координаты картинки; верхняя прядь — та, что идёт вдоль верхней прядь эталона
      const f=(res.f||1)/up.s; let wrong=0, unmatched=0; const used=new Set();
      for(const c of crossings){ const x=(c.x-ap.ox)/ap.k*f, y=(c.y-ap.oy)/ap.k*f; let bi=-1, bd=4*m.wpx; m.tx.forEach((t,i)=>{ const d=Math.hypot(t.x-x,t.y-y); if(d<bd){ bd=d; bi=i; } });
        if(bi<0 || used.has(bi)){ unmatched++; continue; } used.add(bi); const t=m.tx[bi], dO=c.over==='A'? c.dirA : c.dirB, dU=c.over==='A'? c.dirB : c.dirA;
        if(Math.abs(dO.x*t.ox+dO.y*t.oy)<Math.abs(dU.x*t.ox+dU.y*t.oy)) wrong++; }
      r.wrongOver=wrong; r.unmatched=unmatched;
      r.ok=r.curves===1 && r.nc===m.nc && r.pending===0 && r.det; row[name]=r; }
    row.sec=+((Date.now()-t0)/1000).toFixed(1); rows.push(row); if(VERB) console.error(JSON.stringify(row)); }
  const done=rows.filter(r=>!r.fail), rate=(k)=>done.filter(r=>r[k] && r[k].ok).length+'/'+done.length;
  const out={n:done.length, genFail:rows.filter(r=>r.fail).length, desktop:rate('desktop'), phone:rate('phone'), crossings:[Math.min(...done.map(r=>r.nc)), Math.max(...done.map(r=>r.nc))],
    composite:done.filter(r=>r.comp).length, big:done.filter(r=>r.big).length, unknots:done.filter(r=>r.desc).length, sec:Math.round((Date.now()-t00)/1000),
    failed:done.filter(r=>!(r.desktop&&r.desktop.ok) || !(r.phone&&r.phone.ok)).map(r=>({idx:r.idx, nc:r.nc, big:r.big, comp:r.comp, notes:r.notes, desktop:r.desktop, phone:r.phone}))};
  out.ok=out.genFail===0 && done.length>0 && done.every(r=>r.desktop.ok && r.phone.ok);
  if(env.IC_ROWS) out.rows=rows;
  return out; })()
