// Эксперимент 2: точный связанный неявный шаг (KKT): (I/dt + K)Δ = f − Jᵀλ, JΔ = 0  → S λ = J A⁻¹ f, S = J A⁻¹ Jᵀ (плотно, только для исследования)
'use strict';
function gauss(A,b,n){ for(let k=0;k<n;k++){ let p=k, mx=Math.abs(A[k*n+k]); for(let i=k+1;i<n;i++){ const v=Math.abs(A[i*n+k]); if(v>mx){mx=v;p=i;} } if(p!==k){ for(let j=0;j<n;j++){ const t=A[k*n+j]; A[k*n+j]=A[p*n+j]; A[p*n+j]=t; } const t=b[k]; b[k]=b[p]; b[p]=t; }
    const d=A[k*n+k]; for(let i=k+1;i<n;i++){ const f=A[i*n+k]/d; if(f===0) continue; for(let j=k;j<n;j++) A[i*n+j]-=f*A[k*n+j]; b[i]-=f*b[k]; } }
  const x=new Float64Array(n); for(let i=n-1;i>=0;i--){ let s=b[i]; for(let j=i+1;j<n;j++) s-=A[i*n+j]*x[j]; x[i]=s/A[i*n+i]; } return x; }
function run(x, N, opt){ let L0=0; for(let i=0;i<N;i++){ const j=(i+1)%N; L0+=Math.hypot(x[3*j]-x[3*i],x[3*j+1]-x[3*i+1],x[3*j+2]-x[3*i+2]); } L0/=N;
  const capMax=opt.cap*L0; let dt=1e-2, delta=capMax; const log=[];
  const E=(x)=>{ let e=0; for(let i=0;i<N;i++){ const a=(i+N-1)%N,b=(i+1)%N; for(let c=0;c<3;c++){ const v=x[3*a+c]-2*x[3*i+c]+x[3*b+c]; e+=v*v; } } return 0.5*e/(L0*L0); };
  const force=(x)=>{ const d2=new Float64Array(3*N), f=new Float64Array(3*N); for(let i=0;i<N;i++){ const a=(i+N-1)%N,b=(i+1)%N; for(let c=0;c<3;c++) d2[3*i+c]=x[3*a+c]-2*x[3*i+c]+x[3*b+c]; }
    for(let i=0;i<N;i++){ const a=(i+N-1)%N,b=(i+1)%N; for(let c=0;c<3;c++) f[3*i+c]=-(d2[3*a+c]-2*d2[3*i+c]+d2[3*b+c])/(L0*L0); } return f; };
  const tang=(x)=>{ const t=new Float64Array(3*N); for(let i=0;i<N;i++){ const j=(i+1)%N; let dx=x[3*j]-x[3*i],dy=x[3*j+1]-x[3*i+1],dz=x[3*j+2]-x[3*i+2]; const l=Math.hypot(dx,dy,dz); t[3*i]=dx/l;t[3*i+1]=dy/l;t[3*i+2]=dz/l; } return t; };
  const retract=(x)=>{ for(let it=0;it<30;it++){ let mx=0; for(let i=0;i<N;i++){ const j=(i+1)%N; let dx=x[3*j]-x[3*i],dy=x[3*j+1]-x[3*i+1],dz=x[3*j+2]-x[3*i+2]; const l=Math.hypot(dx,dy,dz), c=0.5*(l-L0)/l; mx=Math.max(mx,Math.abs(l-L0)/L0); x[3*i]+=c*dx;x[3*i+1]+=c*dy;x[3*i+2]+=c*dz; x[3*j]-=c*dx;x[3*j+1]-=c*dy;x[3*j+2]-=c*dz; } if(mx<1e-11) break; } };
  const maxd=(D)=>{ let m=0; for(let i=0;i<N;i++){ const v=Math.hypot(D[3*i],D[3*i+1],D[3*i+2]); if(v>m) m=v; } return m; };
  const dirOf=(dt, f, t)=>{ // g_k — первая строка A⁻¹ (циркулянт), mode ext: A = z·I + (eta+dt)·K... здесь A = I/dt + K/L0² (+ внутреннее трение eta: A = I/dt + (1+eta/dt)K )
    const g=new Float64Array(N); const kk=(1+opt.eta/dt)/(L0*L0); for(let k=0;k<N;k++){ let s=0; for(let q=0;q<N;q++){ const lam=opt.zeta/dt+kk*Math.pow(2-2*Math.cos(2*Math.PI*q/N),2); s+=Math.cos(2*Math.PI*q*k/N)/(lam+ (q===0? 1e-9:0)); } g[k]=s/N; }
    const Ainv=(F)=>{ const o=new Float64Array(3*N); for(let i=0;i<N;i++) for(let j=0;j<N;j++){ const w=g[(i-j+N)%N]; o[3*i]+=w*F[3*j]; o[3*i+1]+=w*F[3*j+1]; o[3*i+2]+=w*F[3*j+2]; } return o; };
    // S_{ab} = Σ J_a A⁻¹ J_bᵀ ; J_a = t_a·(e_{a+1} − e_a)
    const S=new Float64Array(N*N); for(let a=0;a<N;a++) for(let b=0;b<N;b++){ const tt=t[3*a]*t[3*b]+t[3*a+1]*t[3*b+1]+t[3*a+2]*t[3*b+2]; const a1=(a+1)%N,b1=(b+1)%N; S[a*N+b]=tt*(g[(a1-b1+N)%N]-g[(a1-b+N)%N]-g[(a-b1+N)%N]+g[(a-b+N)%N]); }
    const Af=Ainv(f), rhs=new Float64Array(N); for(let a=0;a<N;a++){ const j=(a+1)%N; rhs[a]=t[3*a]*(Af[3*j]-Af[3*a])+t[3*a+1]*(Af[3*j+1]-Af[3*a+1])+t[3*a+2]*(Af[3*j+2]-Af[3*a+2]); }
    for(let a=0;a<N;a++) S[a*N+a]+=1e-12; const lam=gauss(S,rhs,N); const F2=f.slice(); for(let i=0;i<N;i++){ const j=(i+1)%N; for(let k=0;k<3;k++){ F2[3*j+k]-=lam[i]*t[3*i+k]; F2[3*i+k]+=lam[i]*t[3*i+k]; } }
    const D=Ainv(F2); let cx=0,cy=0,cz=0; for(let i=0;i<N;i++){cx+=D[3*i];cy+=D[3*i+1];cz+=D[3*i+2];} for(let i=0;i<N;i++){D[3*i]-=cx/N;D[3*i+1]-=cy/N;D[3*i+2]-=cz/N;} return D; };
  retract(x); let e=E(x), steps=0, rej=0, acc=0;
  for(; steps<opt.maxSteps; steps++){
    const t=tang(x), f=force(x); let D, m;
    for(let k=0;k<40;k++){ D=dirOf(dt,f,t); m=maxd(D); if(m>delta*1.1) dt*=Math.max(0.2, 0.95*delta/m); else if(m<delta*0.8 && dt<opt.dtMax) dt=Math.min(opt.dtMax, dt*Math.min(5, 0.95*delta/Math.max(m,1e-300))); else break; }
    const xn=x.slice(); for(let i=0;i<3*N;i++) xn[i]+=D[i]; retract(xn); const en=E(xn);
    if(en<e){ x.set(xn); acc++; if(acc%opt.every===0||acc<4) log.push({acc, steps, E:+(2*en*N/(4*Math.PI*Math.PI)).toFixed(5), dt:+dt.toExponential(2), m:+(m/L0).toFixed(4), delta:+(delta/L0).toFixed(3)}); e=en; delta=Math.min(capMax, delta*1.5); if(dt>=opt.dtMax && m<1e-7*L0) break; }
    else { delta*=0.5; rej++; if(delta<1e-9*L0) break; }
  }
  return {steps, acc, rej, Ehat:2*e*N/(4*Math.PI*Math.PI), dt, log}; }
function resample(P, N){ const M=P.length; const cum=[0]; for(let i=0;i<M;i++){ const a=P[i], b=P[(i+1)%M]; cum.push(cum[i]+Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])); } const L=cum[M], x=new Float64Array(3*N); let k=0; for(let i=0;i<N;i++){ const s=L*i/N; while(cum[k+1]<s) k++; const u=(s-cum[k])/(cum[k+1]-cum[k]); const a=P[k], b=P[(k+1)%M]; for(let c=0;c<3;c++) x[3*i+c]=a[c]+u*(b[c]-a[c]); } return x; }
const N=+(process.env.N||96);
const cases={ ellipse:()=>{ const P=[]; for(let i=0;i<4000;i++){ const t=2*Math.PI*i/4000; P.push([4*Math.cos(t),2*Math.sin(t),0]); } return P; },
  lemn:()=>{ const P=[]; for(let i=0;i<4000;i++){ const t=2*Math.PI*i/4000; P.push([4*Math.sin(t),2*Math.sin(2*t),0.15*Math.cos(t)]); } return P; },
  dring:()=>{ const P=[]; for(let i=0;i<4000;i++){ const ph=4*Math.PI*i/4000; const r=2+0.15*Math.cos(ph/2); P.push([r*Math.cos(ph),r*Math.sin(ph),0.15*Math.sin(ph/2)]); } return P; } };
for(const name of (process.env.CASES||'ellipse,lemn,dring').split(',')){ const x=resample(cases[name](),N); const t0=Date.now(); const r=run(x,N,{cap:+(process.env.CAP||0.4), maxSteps:+(process.env.MAX||3000), dtMax:+(process.env.DTMAX||1e12), every:+(process.env.EVERY||50), zeta:+(process.env.ZETA||1), eta:+(process.env.ETA||0)});
  console.log(name, 'N',N,'steps',r.steps,'acc',r.acc,'rej',r.rej,'Ehat',r.Ehat.toFixed(5),'dt',r.dt.toExponential(2),'sec',((Date.now()-t0)/1000).toFixed(1)); if(process.env.LOG) for(const l of r.log) console.log('  ',JSON.stringify(l)); }
