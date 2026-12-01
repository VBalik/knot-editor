// Эксперимент 3 (плотная линейная алгебра, малые N): связанный неявный шаг вязкого потока изгиба
// с нерастяжимостью и жёсткими контактами без трения (активный набор внутри KKT), шаг по пределу смещения, набухание.
'use strict';
const PI=Math.PI;
function gauss(A,b,n){ for(let k=0;k<n;k++){ let p=k, mx=Math.abs(A[k*n+k]); for(let i=k+1;i<n;i++){ const v=Math.abs(A[i*n+k]); if(v>mx){mx=v;p=i;} } if(mx<1e-300) continue; if(p!==k){ for(let j=0;j<n;j++){ const t=A[k*n+j]; A[k*n+j]=A[p*n+j]; A[p*n+j]=t; } const t=b[k]; b[k]=b[p]; b[p]=t; }
    const d=A[k*n+k]; for(let i=k+1;i<n;i++){ const f=A[i*n+k]/d; if(f===0) continue; for(let j=k;j<n;j++) A[i*n+j]-=f*A[k*n+j]; b[i]-=f*b[k]; } }
  const x=new Float64Array(n); for(let i=n-1;i>=0;i--){ let s=b[i]; for(let j=i+1;j<n;j++) s-=A[i*n+j]*x[j]; x[i]=Math.abs(A[i*n+i])<1e-300? 0 : s/A[i*n+i]; } return x; }
function segseg(x,i,j,N){ const i1=(i+1)%N, j1=(j+1)%N; const px=x[3*i],py=x[3*i+1],pz=x[3*i+2], ux=x[3*i1]-px,uy=x[3*i1+1]-py,uz=x[3*i1+2]-pz; const qx=x[3*j],qy=x[3*j+1],qz=x[3*j+2], vx=x[3*j1]-qx,vy=x[3*j1+1]-qy,vz=x[3*j1+2]-qz;
  const wx=px-qx,wy=py-qy,wz=pz-qz; const a=ux*ux+uy*uy+uz*uz, b=ux*vx+uy*vy+uz*vz, c=vx*vx+vy*vy+vz*vz, d=ux*wx+uy*wy+uz*wz, e=vx*wx+vy*wy+vz*wz; const D=a*c-b*b; let s,t;
  if(D<1e-12*a*c){ s=0; t=e/c; } else { s=(b*e-c*d)/D; t=(a*e-b*d)/D; }
  s=Math.min(1,Math.max(0,s)); t=(b*s+e)/c; if(t<0){ t=0; s=Math.min(1,Math.max(0,-d/a)); } else if(t>1){ t=1; s=Math.min(1,Math.max(0,(b-d)/a)); }
  const dx=qx+t*vx-px-s*ux, dy=qy+t*vy-py-s*uy, dz=qz+t*vz-pz-s*uz; return {d:Math.hypot(dx,dy,dz), u:s, v:t, n:[dx,dy,dz]}; }
const sReq=(a,s)=>s*Math.sin(Math.min(a/s,PI/2));
function pairs(x,N,L0,s,slack){ const out=[]; // активные кандидаты: {w:[[idx,weight]...] (точка q − точка p), n, gap}
  for(let i=0;i<N;i++) for(let j=i+2;j<N;j++){ const cd=Math.min(j-i,N-(j-i)); if(cd<2) continue;
    const r=segseg(x,i,j,N); const D=Math.abs((j+r.v)-(i+r.u)); const a=L0*Math.min(D,N-D); const sr=sReq(a,s); const gap=r.d-sr;
    if(gap<slack && r.d>1e-12){ const n=r.n.map(v=>v/r.d); out.push({i,j,n,gap,d:r.d,a,w:[[i,-(1-r.u)],[(i+1)%N,-r.u],[j,1-r.v],[(j+1)%N,r.v]]}); }
    if(cd*L0<PI*s/2){ const dx=x[3*j]-x[3*i],dy=x[3*j+1]-x[3*i+1],dz=x[3*j+2]-x[3*i+2], d=Math.hypot(dx,dy,dz), sr2=sReq(cd*L0,s), g2=d-sr2; if(g2<slack) out.push({i,j,n:[dx/d,dy/d,dz/d],gap:g2,d,a:cd*L0,w:[[i,-1],[j,1]],vv:true}); } }
  return out; }
function clearance(x,N,L0,s){ let m=Infinity, far=Infinity; for(let i=0;i<N;i++) for(let j=i+2;j<N;j++){ const cd=Math.min(j-i,N-(j-i)); if(cd<2) continue; const r=segseg(x,i,j,N); const D=Math.abs((j+r.v)-(i+r.u)); const a=L0*Math.min(D,N-D); const c=r.d/sReq(a,s); if(c<m) m=c; if(a>=PI*s/2 && r.d<far) far=r.d;
    const d=Math.hypot(x[3*j]-x[3*i],x[3*j+1]-x[3*i+1],x[3*j+2]-x[3*i+2]); const c2=d/sReq(cd*L0,s); if(c2<m) m=c2; } return {clear:m, far}; }
function thickness(x,N,L0){ let lo=1e-6, hi=1e3; for(let it=0;it<60;it++){ const mid=Math.sqrt(lo*hi); if(clearance(x,N,L0,mid).clear>=1) lo=mid; else hi=mid; } return lo; }
function run(x0, N, opt){ const x=x0.slice(); let L0=0; for(let i=0;i<N;i++){ const j=(i+1)%N; L0+=Math.hypot(x[3*j]-x[3*i],x[3*j+1]-x[3*i+1],x[3*j+2]-x[3*i+2]); } L0/=N;
  const sT=opt.s; let sEff=Math.min(sT, 0.98*thickness(x,N,L0)); let dt=1e-2, delta=0.4*Math.min(L0,sEff); const log=[];
  const E=(x)=>{ let e=0; for(let i=0;i<N;i++){ const a=(i+N-1)%N,b=(i+1)%N; for(let c=0;c<3;c++){ const v=x[3*a+c]-2*x[3*i+c]+x[3*b+c]; e+=v*v; } } return 0.5*e/(L0*L0); };
  const th2=(x)=>{ let e=0; for(let i=0;i<N;i++){ const a=(i+N-1)%N,b=(i+1)%N; const ax=x[3*i]-x[3*a],ay=x[3*i+1]-x[3*a+1],az=x[3*i+2]-x[3*a+2], bx=x[3*b]-x[3*i],by=x[3*b+1]-x[3*i+1],bz=x[3*b+2]-x[3*i+2]; const cx=ay*bz-az*by,cy=az*bx-ax*bz,cz=ax*by-ay*bx; const th=Math.atan2(Math.hypot(cx,cy,cz),ax*bx+ay*by+az*bz); e+=th*th; } return N*e/(4*PI*PI); };
  const force=(x)=>{ const d2=new Float64Array(3*N), f=new Float64Array(3*N); for(let i=0;i<N;i++){ const a=(i+N-1)%N,b=(i+1)%N; for(let c=0;c<3;c++) d2[3*i+c]=x[3*a+c]-2*x[3*i+c]+x[3*b+c]; }
    for(let i=0;i<N;i++){ const a=(i+N-1)%N,b=(i+1)%N; for(let c=0;c<3;c++) f[3*i+c]=-(d2[3*a+c]-2*d2[3*i+c]+d2[3*b+c])/(L0*L0); } return f; };
  const retract=(x,P,s)=>{ for(let it=0;it<60;it++){ let mx=0; for(let i=0;i<N;i++){ const j=(i+1)%N; let dx=x[3*j]-x[3*i],dy=x[3*j+1]-x[3*i+1],dz=x[3*j+2]-x[3*i+2]; const l=Math.hypot(dx,dy,dz), c=0.5*(l-L0)/l; mx=Math.max(mx,Math.abs(l-L0)/L0); x[3*i]+=c*dx;x[3*i+1]+=c*dy;x[3*i+2]+=c*dz; x[3*j]-=c*dx;x[3*j+1]-=c*dy;x[3*j+2]-=c*dz; }
      let viol=0; if(it<40){ const Q=pairs(x,N,L0,s,0); for(const p of Q){ let ww=0; for(const [k,w] of p.w) ww+=w*w; const c=-p.gap/ww; viol=Math.max(viol,-p.gap/s); for(const [k,w] of p.w){ x[3*k]+=c*w*p.n[0]; x[3*k+1]+=c*w*p.n[1]; x[3*k+2]+=c*w*p.n[2]; } } }
      if(mx<1e-9 && viol<1e-6) break; } };
  const maxd=(D)=>{ let m=0; for(let i=0;i<N;i++){ const v=Math.hypot(D[3*i],D[3*i+1],D[3*i+2]); if(v>m) m=v; } return m; };
  const lamq=new Float64Array(N); for(let q=0;q<N;q++) lamq[q]=Math.pow(2-2*Math.cos(2*PI*q/N),2)/(L0*L0);
  const cosT=new Float64Array(N*N); for(let q=0;q<N;q++) for(let k=0;k<N;k++) cosT[q*N+k]=Math.cos(2*PI*q*k/N);
  const dirOf=(dt, f, t, cand)=>{ const g=new Float64Array(N); for(let k=0;k<N;k++){ let s=0; for(let q=0;q<N;q++) s+=cosT[q*N+k]/(1/dt+lamq[q]); g[k]=s/N; }
    const Ainv=(F)=>{ const o=new Float64Array(3*N); for(let i=0;i<N;i++) for(let j=0;j<N;j++){ const w=g[(i-j+N)%N]; o[3*i]+=w*F[3*j]; o[3*i+1]+=w*F[3*j+1]; o[3*i+2]+=w*F[3*j+2]; } return o; };
    // строки связей: длины (всегда), контакты (активный набор)
    const rowsL=[]; for(let a=0;a<N;a++) rowsL.push({w:[[a,-1],[(a+1)%N,1]], n:[t[3*a],t[3*a+1],t[3*a+2]], h:0});
    const Af=Ainv(f); const rowDot=(r,V)=>{ let s=0; for(const [k,w] of r.w) s+=w*(r.n[0]*V[3*k]+r.n[1]*V[3*k+1]+r.n[2]*V[3*k+2]); return s; };
    let act=cand.map(()=>false), D=null, mu=null;
    for(let pass=0;pass<12;pass++){ const rows=rowsL.concat(cand.filter((c,k)=>act[k]).map(c=>({w:c.w,n:c.n,h:-c.gap}))); const m=rows.length; const S=new Float64Array(m*m), rhs=new Float64Array(m);
      for(let a=0;a<m;a++){ rhs[a]=rows[a].h-rowDot(rows[a],Af); for(let b=a;b<m;b++){ let s=0; const ra=rows[a], rb=rows[b]; const nn=ra.n[0]*rb.n[0]+ra.n[1]*rb.n[1]+ra.n[2]*rb.n[2]; for(const [k,w] of ra.w) for(const [l,v] of rb.w) s+=w*v*g[(k-l+N)%N]; S[a*m+b]=S[b*m+a]=s*nn; } S[a*m+a]+=1e-10*(1+S[a*m+a]); }
      const y=gauss(S,rhs,m); const F2=f.slice(); for(let a=0;a<m;a++) for(const [k,w] of rows[a].w){ F2[3*k]+=y[a]*w*rows[a].n[0]; F2[3*k+1]+=y[a]*w*rows[a].n[1]; F2[3*k+2]+=y[a]*w*rows[a].n[2]; }
      D=Ainv(F2); let changed=false, ai=N; for(let k=0;k<cand.length;k++){ if(act[k]){ if(y[ai]<-1e-12){ act[k]=false; changed=true; } ai++; } else if(rowDot(cand[k],D)< -cand[k].gap-1e-9*L0){ act[k]=true; changed=true; } }
      mu=act.filter(a=>a).length; if(!changed) break; }
    let cx=0,cy=0,cz=0; for(let i=0;i<N;i++){cx+=D[3*i];cy+=D[3*i+1];cz+=D[3*i+2];} for(let i=0;i<N;i++){D[3*i]-=cx/N;D[3*i+1]-=cy/N;D[3*i+2]-=cz/N;} return {D, nAct:mu}; };
  retract(x,null,sEff); let e=E(x), acc=0, rej=0, steps=0, swell=true; const t0=Date.now();
  for(; steps<opt.maxSteps; steps++){
    const capMax=0.4*Math.min(L0, clearance(x,N,L0,sEff).far*0.9); if(delta>capMax) delta=capMax;
    const t=new Float64Array(3*N); for(let i=0;i<N;i++){ const j=(i+1)%N; let dx=x[3*j]-x[3*i],dy=x[3*j+1]-x[3*i+1],dz=x[3*j+2]-x[3*i+2]; const l=Math.hypot(dx,dy,dz); t[3*i]=dx/l;t[3*i+1]=dy/l;t[3*i+2]=dz/l; }
    const f=force(x), cand=pairs(x,N,L0,sEff,2.5*delta); let R, m;
    for(let k=0;k<25;k++){ R=dirOf(dt,f,t,cand); m=maxd(R.D); if(m>delta*1.15) dt*=Math.max(0.2, 0.95*delta/m); else if(m<delta*0.75 && dt<opt.dtMax) dt=Math.min(opt.dtMax, dt*Math.min(5, 0.95*delta/Math.max(m,1e-300))); else break; }
    const xn=x.slice(); for(let i=0;i<3*N;i++) xn[i]+=R.D[i]; retract(xn,null,sEff); const en=E(xn), cl=clearance(xn,N,L0,sEff);
    const ok=(cl.clear>0.995) && (swell || en<e+1e-12*e);
    if(ok){ x.set(xn); acc++; e=en; if(acc%opt.every===0||acc<3) log.push({acc, Ehat:+th2(x).toFixed(4), dt:+dt.toExponential(1), m:+(m/L0).toFixed(3), nAct:R.nAct, cand:cand.length, sEff:+(sEff/sT).toFixed(3), clear:+cl.clear.toFixed(4)});
      delta=Math.min(capMax, delta*1.5);
      if(sEff<sT){ sEff=Math.min(sT, sEff*1.06); swell=true; } else if(swell){ swell=false; }
      if(!swell && dt>=opt.dtMax && m<1e-6*L0) break; }
    else { delta*=0.5; rej++; if(delta<1e-10*L0){ log.push({stuck:true, clear:cl.clear, en, e}); break; } }
  }
  return {x, steps, acc, rej, Ehat:th2(x), sEff:sEff/sT, clear:clearance(x,N,L0,sEff).clear, sec:(Date.now()-t0)/1000, log, L0}; }
function resample(P, N){ let x; for(let it=0;it<1;it++){ const M=P.length; const cum=[0]; for(let i=0;i<M;i++){ const a=P[i], b=P[(i+1)%M]; cum.push(cum[i]+Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])); } const L=cum[M]; x=new Float64Array(3*N); let k=0; for(let i=0;i<N;i++){ const s=L*i/N; while(cum[k+1]<s) k++; const u=(s-cum[k])/(cum[k+1]-cum[k]); const a=P[k], b=P[(k+1)%M]; for(let c=0;c<3;c++) x[3*i+c]=a[c]+u*(b[c]-a[c]); } } return x; }
const N=+(process.env.N||96), ratio=+(process.env.RATIO||60);
const C=(fn)=>{ const P=[]; for(let i=0;i<6000;i++) P.push(fn(i/6000)); return P; };
const cases={ lemn:()=>C(u=>{ const t=2*PI*u; return [4*Math.sin(t),2*Math.sin(2*t),0.35*Math.cos(t)]; }),
  dring:()=>C(u=>{ const ph=4*PI*u; const r=2+0.3*Math.cos(ph/2); return [r*Math.cos(ph),r*Math.sin(ph),0.3*Math.sin(ph/2)]; }),
  trefoil:()=>C(u=>{ const t=2*PI*u; const r=2+0.8*Math.cos(3*t); return [r*Math.cos(2*t),r*Math.sin(2*t),0.8*Math.sin(3*t)]; }),
  fig8:()=>C(u=>{ const t=2*PI*u; return [(2+Math.cos(2*t))*Math.cos(3*t),(2+Math.cos(2*t))*Math.sin(3*t),Math.sin(4*t)]; }) };
for(const name of (process.env.CASES||'lemn,dring,trefoil').split(',')){ const x=resample(cases[name](),N); let L=0; for(let i=0;i<N;i++){ const j=(i+1)%N; L+=Math.hypot(x[3*j]-x[3*i],x[3*j+1]-x[3*i+1],x[3*j+2]-x[3*i+2]); }
  const r=run(x,N,{s:L/ratio, maxSteps:+(process.env.MAX||1500), dtMax:1e12, every:+(process.env.EVERY||25)});
  console.log(name,'N',N,'L/s',ratio,'s/L0',(L/ratio/r.L0).toFixed(2),'steps',r.steps,'acc',r.acc,'rej',r.rej,'Ehat',r.Ehat.toFixed(4),'sEff',r.sEff.toFixed(3),'clear',r.clear.toFixed(4),'sec',r.sec.toFixed(1)); if(process.env.LOG) for(const l of r.log) console.log('  ',JSON.stringify(l)); }
