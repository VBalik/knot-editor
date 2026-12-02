// bigdet.js — the knot determinant is exact for any size (5.07-exp):   cd test && node harness.js bigdet.js
// Before 5.07 the determinant of the diagram was a floating-point elimination (wrong last digits from ~1e14) and the determinant
// of the 3D shape was exact only below 2.8e14, so large knots got a false '⚠ the 3D model realized a different knot'.
// Sections (BD_ONLY=sparse,small,big,huge,real,stir,fmt — choose; BD_CASES=150:101,200:101 — crossings:seed for `big`):
//   sparse — _detSparse against an independent dense Bareiss elimination (BigInt) on random matrices: coloring-like, sparse,
//            large entries (the switch to BigInt), growth, singular, no ±1 entries at all
//   small  — presets: a plain number, the known value, the 3D shape gives the same
//   big    — random knots of 150 and 200 crossings (the owner's cases) and one of 120: the diagram's determinant equals the
//            independent exact value, the 3D lift gives the same one from three projections, the lift passes its own check
//            at the first vertex count, Physics starts without a warning
//   huge   — a determinant above 2^53 (300 random crossings; 70 alternating crossings): a string of digits, still exact,
//            equal for the diagram and the lift, '> 0' and JSON work, no warning
//   real   — the warning still fires when the knot really differs: one crossing of a trefoil flipped after the lift is built;
//            the trefoil's 3D shape under a figure-eight diagram; one crossing of a 150-crossing diagram flipped
//   stir   — a Stir round on a knot with a determinant above 2^53 ends without 'knot type changed'
//   fmt    — detTxt: values up to 32 digits as they are, longer ones as head…tail (digits)
(async ()=>{ const H=global.__H; window.__noAutoSave=true;
  const only=process.env.BD_ONLY? new Set(process.env.BD_ONLY.split(',')) : null, want=(k)=>!only || only.has(k);
  const out={}, checks={};
  // ---- independent reference: dense fraction-free elimination in BigInt ----
  function bareissAbs(A){ const n=A.length; if(n===0) return 1n; let prev=1n;
    for(let k=0;k<n-1;k++){
      if(A[k][k]===0n){ let sw=-1; for(let r=k+1;r<n;r++) if(A[r][k]!==0n){ sw=r; break; } if(sw<0) return 0n; const t=A[k]; A[k]=A[sw]; A[sw]=t; }
      const pk=A[k][k], Ak=A[k];
      for(let i=k+1;i<n;i++){ const Ai=A[i], a=Ai[k]; for(let j=k+1;j<n;j++) Ai[j]=(Ai[j]*pk-a*Ak[j])/prev; }
      prev=pk; }
    const d=A[n-1][n-1]; return d<0n? -d : d; }
  function exactDiagramDet(){ const n=crossings.length; if(n===0) return 1n;   // the diagram's coloring matrix, built here from crossings[]
    const unders=[]; crossings.forEach((c,ci)=>unders.push({s:(c.over==='A'?c.sB:c.sA),ci})); unders.sort((a,b)=>a.s-b.s);
    const arcOf=(s)=>{ let k=-1; for(let i=0;i<n;i++) if(unders[i].s<=s) k=i; return k===-1?n-1:k; };
    const M=Array.from({length:n},()=>new Array(n).fill(0n));
    crossings.forEach((c,ci)=>{ const sO=(c.over==='A'?c.sA:c.sB); let ku=-1; for(let i=0;i<n;i++) if(unders[i].ci===ci){ ku=i; break; }
      M[ci][(ku-1+n)%n]+=1n; M[ci][ku]+=1n; M[ci][arcOf(sO)]-=2n; });
    const q=n-1; return bareissAbs(M.slice(0,q).map(r=>r.slice(0,q))); }
  const asVal=(b)=> b<=9007199254740991n ? Number(b) : b.toString();   // the page's representation of a determinant
  const seeded=(seed, fn)=>{ const R0=Math.random; let s=seed|0; Math.random=()=>{ s=(s*1103515245+12345)&0x7fffffff; return s/0x7fffffff; }; try{ return fn(); } finally{ Math.random=R0; } };
  const status=()=>H.dbg().status;
  const stop=()=>{ if(H.running()) H.play(); };
  const fresh=()=>{ stop(); H.el('clear').onclick(); H.set({ms:1}); };
  const alternate=()=>{ const ev=[]; crossings.forEach((c,ci)=>{ ev.push({s:c.sA, ci, w:'A'}); ev.push({s:c.sB, ci, w:'B'}); }); ev.sort((a,b)=>a.s-b.s);   // over, under, over… along the curve
    ev.forEach((e,k)=>{ if(k%2===0) crossings[e.ci].over=e.w; }); for(const c of crossings) c.pending=false; updateCrossInfo(); updateKnotType(); buildKnot3D(); };

  if(want('sparse')){
    let sd=12345; const rnd=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; }, ri=(a,b)=>a+Math.floor(rnd()*(b-a+1));
    const st={n:0, zero:0, bad:[]};
    const chk=(M, tag)=>{ const q=M.length, rows=M.map(r=>{ const m=new Map(); r.forEach((v,c)=>{ if(v!==0) m.set(c,v); }); return m; });
      const a=_detSparse(q, rows), b=bareissAbs(M.map(r=>r.map(v=>BigInt(v)))); st.n++; if(b===0n) st.zero++;
      if(a!==b && st.bad.length<5) st.bad.push({tag, q, sparse:String(a), dense:String(b)}); };
    for(let t=0;t<1500;t++){ const n=ri(1,60), M=Array.from({length:n},()=>new Array(n).fill(0)), perm=[...Array(n).keys()];
      for(let i=n-1;i>0;i--){ const j=ri(0,i), x=perm[i]; perm[i]=perm[j]; perm[j]=x; }
      for(let k=0;k<n;k++){ const r=perm[k]; M[r][(k-1+n)%n]+=1; M[r][k]+=1; M[r][ri(0,n-1)]-=2; }
      const q=n-1; chk(M.slice(0,q).map(r=>r.slice(0,q)), 'coloring'); }
    for(let t=0;t<4000;t++){ const q=ri(1,14), dens=0.1+0.8*rnd(), mag=ri(1,4); chk(Array.from({length:q},()=>Array.from({length:q},()=>rnd()<dens? ri(-mag,mag) : 0)), 'sparse'); }
    for(let t=0;t<1500;t++){ const q=ri(1,10), big=rnd()<0.5; chk(Array.from({length:q},()=>Array.from({length:q},()=>{ const x=rnd(); return x<0.3? 0 : x<0.6? (rnd()<0.5? 1 : -1) : (big? ri(-(2**30), 2**30)*ri(1,1000) : ri(-50000,50000)); })), 'bigvals'); }
    for(let t=0;t<1500;t++){ const q=ri(2,12); chk(Array.from({length:q},()=>Array.from({length:q},()=>{ const x=rnd(); return x<0.35? 0 : x<0.6? (rnd()<0.5? 1 : -1) : ri(-9000,9000); })), 'growth'); }
    for(let t=0;t<800;t++){ const q=ri(1,9); chk(Array.from({length:q},()=>Array.from({length:q},()=>2*ri(-3,3))), 'even'); }
    { const q=40, M=Array.from({length:q},()=>new Array(q).fill(0)); for(let b=0;b<q;b+=2){ M[b][b]=2; M[b][b+1]=-1; M[b+1][b]=-1; M[b+1][b+1]=2; } chk(M, 'blocks'); }   // 3^20: twenty summands
    { const I=Array.from({length:6},(_, r)=>Array.from({length:6},(_, c)=>r===c? 1 : 0)); chk(I, 'identity'); const Z=I.map(r=>r.slice()); Z[2]=new Array(6).fill(0); chk(Z, 'zero row'); const C=I.map(r=>r.slice()); for(const r of C) r[3]=0; chk(C, 'zero column'); }
    const empty=_detSparse(0, []);
    out.sparse={cases:st.n, singular:st.zero, bad:st.bad, empty:String(empty)};
    checks.sparse=st.bad.length===0 && st.n>9000 && st.zero>500 && empty===1n;
  }

  if(want('small')){ const exp={trefoil:3, figure8:5, cinquefoil:5, septafoil:7}; const S={};
    for(const k in exp){ fresh(); H.clickPreset(k); S[k]={det:knotDet, type:typeof knotDet, exact:String(exactDiagramDet()), lift:_detRobust(3)}; }
    fresh(); S.empty={det:computeDeterminant()};
    out.small=S;
    checks.small=Object.keys(exp).every(k=>S[k].det===exp[k] && S[k].type==='number' && S[k].exact===String(exp[k]) && S[k].lift===exp[k]) && S.empty.det===1;
  }

  // one large random knot: the diagram against the reference, the lift, the start of Physics
  const bigCase=(n, seed, alt)=>{ fresh(); return seeded(seed, ()=>{ const t0=Date.now(); randomKnot(n); if(alt) alternate(); const genMs=Date.now()-t0;
    const ex=exactDiagramDet(), t1=Date.now(), d2=computeDeterminant(), ms2=Date.now()-t1, t2=Date.now(), d3=_detRobust(3), ms3=Date.now()-t2;
    const lc=_liftCheck? {mult:_liftCheck.mult, ok:_liftCheck.ok} : null;
    H.play(); H.step(3); const st=status(), runDet=_runDet, json=(()=>{ try{ return JSON.parse(JSON.stringify(H.dbg())).knotDet; }catch(e){ return 'JSON: '+e.message; } })(); stop();
    return {n, seed, alt:!!alt, nc:crossings.length, N, exact:ex.toString(), knotDet, type:typeof knotDet, d2, d3, runDet, lift:lc, positive:knotDet>0, json, warn:/⚠/.test(st), status:st.slice(0,110), ms:{gen:genMs, diagram:ms2, lift3:ms3}}; }); };
  const bigOk=(r)=>String(r.knotDet)===r.exact && r.knotDet===asVal(BigInt(r.exact)) && r.d2===r.knotDet && r.d3===r.knotDet && r.runDet===r.knotDet && r.lift && r.lift.ok && r.lift.mult===1 && r.positive && r.json===r.knotDet && !r.warn;

  if(want('big')){ const cases=(process.env.BD_CASES||'120:101,150:101,150:102,200:101').split(',').map(s=>s.split(':').map(Number));
    out.big=cases.map(([n,seed])=>bigCase(n, seed, false));
    checks.big=out.big.every(r=>bigOk(r) && r.type==='number') &&
      (process.env.BD_CASES? true : out.big[1].exact==='145513255549859' && out.big[2].exact==='126595463901487' && out.big[3].exact==='5497518528557507');   // the owner's two cases and the 200-crossing one
  }

  if(want('huge')){
    out.huge=[bigCase(300, 101, false), bigCase(70, 7, true)];
    checks.huge=out.huge.every(r=>bigOk(r) && r.type==='string' && /^[1-9]\d{15,}$/.test(r.knotDet) && BigInt(r.exact)>9007199254740991n);
  }

  if(want('real')){ const R={};
    // (a) one crossing of the trefoil flipped after the lift is built: the diagram is an unknot, the 3D shape is still a trefoil
    // (_liftFromDiagram=false: Physics takes the shape that is on the screen instead of lifting the changed diagram again)
    fresh(); H.clickPreset('trefoil'); crossings[0].over=(crossings[0].over==='A'? 'B' : 'A'); updateKnotType(); _liftFromDiagram=false;
    R.flip={det:knotDet, unknot:isUnknot, lift:_detRobust(3)}; H.play(); H.step(2); R.flip.status=status().slice(0,90); R.flip.runDet=_runDet; stop();
    // (b) the trefoil's 3D shape under the figure-eight diagram
    fresh(); H.clickPreset('trefoil'); const tv=H.verts().map(p=>p.slice()); fresh(); H.clickPreset('figure8'); window.__knotSetVerts(tv);
    R.swap={det:knotDet, lift:_detRobust(3)}; H.play(); H.step(2); R.swap.status=status().slice(0,90); R.swap.runDet=_runDet; stop();
    // (c) one crossing of a 150-crossing diagram flipped after the lift is built: both determinants are ~1e14 and really differ
    fresh(); R.big=seeded(101, ()=>{ randomKnot(150); const d0=knotDet; let k=-1, d1=d0;
      for(let i=0;i<crossings.length && k<0;i++){ const c=crossings[i]; c.over=(c.over==='A'? 'B' : 'A'); const d=computeDeterminant(); if(d!==d0 && d!==1){ k=i; d1=d; } else c.over=(c.over==='A'? 'B' : 'A'); }
      updateKnotType(); _liftFromDiagram=false; const ex=exactDiagramDet().toString(); H.play(); H.step(2); const st=status(); stop();
      return {d0, d1, flipped:k, exact:ex, knotDet, runDet:_runDet, status:st.slice(0,120)}; });
    out.real=R;
    checks.real=R.flip.det===1 && R.flip.unknot && R.flip.lift===3 && R.flip.runDet===3 && R.flip.status.indexOf('⚠ the 3D lift realized a knot (det 3) · ')===0 &&
      R.swap.det===5 && R.swap.lift===3 && R.swap.runDet===3 && R.swap.status.indexOf('⚠ the 3D model realized a different knot (det 3 instead of 5) · ')===0 &&
      R.big.flipped>=0 && R.big.d0===145513255549859 && R.big.d1!==R.big.d0 && String(R.big.d1)===R.big.exact && R.big.knotDet===R.big.d1 && R.big.runDet===R.big.d0 &&
      R.big.status.indexOf('⚠ the 3D model realized a different knot (det '+R.big.d0+' instead of '+R.big.d1+') · ')===0;
  }

  if(want('stir')){   // an alternating diagram: a determinant above 2^53 at a moderate number of vertices
    fresh(); out.stir=seeded(7, ()=>{ randomKnot(70); alternate(); const d0=knotDet; H.play(); H.step(40); stop();
      const r={det:d0, type:typeof d0, N, runDet:_runDet};
      H.el('stir2').onclick(); r.started=!!_stir; r.stirDet=_stir? _stir.det : null; let c=0; while(_stir && c<400){ window.__knotStir(50); c+=50; }
      r.midStir=!!_stir; if(_stir) H.el('stir2').onclick();   // release the only lit method: the round ends in the ordinary way (stirFinish)
      let g=0; while(_stir && g++<50) window.__knotStir(50);
      r.ended=!_stir; r.det01=_dbgStir? [_dbgStir.det0, _dbgStir.det1] : null; r.warn=_stirWarn; H.step(3); r.status=status().slice(0,120); r.detEnd=_detRobust(3); stop(); return r; });
    const r=out.stir;
    checks.stir=r.type==='string' && r.runDet===r.det && r.started && r.stirDet===r.det && r.ended && r.det01 && r.det01[0]===r.det && r.det01[1]===r.det && r.warn==='' && r.detEnd===r.det && !/⚠/.test(r.status);
  }

  if(want('fmt')){ const long='1234567890123456789012345678901234567890';
    out.fmt={n:detTxt(5), big:detTxt(145513255549859), s19:detTxt('5497518528557507123'), s32:detTxt(long.slice(0,32)), s33:detTxt(long.slice(0,33)), s40:detTxt(long)};
    checks.fmt=out.fmt.n==='5' && out.fmt.big==='145513255549859' && out.fmt.s19==='5497518528557507123' && out.fmt.s32===long.slice(0,32) && out.fmt.s33==='12345678…67890123 (33 digits)' && out.fmt.s40==='12345678…34567890 (40 digits)';
  }

  out.checks=checks; out.ok=Object.keys(checks).length>0 && Object.values(checks).every(Boolean);
  return out; })()
