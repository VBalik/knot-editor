#!/usr/bin/env node
// REPULSIVE CURVES (Yu–Schumacher–Crane 2021) on the stand — zero-thickness untangling, as close to the paper as practical:
// tangent-point energy (alpha, beta) = (3, 6) by default, edge-pair kernel = 2x2 endpoint average with T_I fixed, neighbouring edge
// pairs omitted; fractional Sobolev metric A = B + B0 (sigma = (beta-1)/alpha - 1, kernel 1/|.|^(2 sigma + 1)), dense, Cholesky per
// iteration; constraint: total length (Schur complement), back-projection by Newton on the constraint; line search on the
// normalized H^s gradient with Armijo, and a CERTIFICATE instead of CCD: a step is accepted only if no pair of segments with index gap
// >= 3 can meet during the straight-line motion (distance at start > sum of the two segments' largest endpoint displacements;
// gap 2 can only make a kink, which does not change the knot type). Success = principal-plane projection without crossings.
// 2026-12-08 results: monster (10 cr.) -> circle in 12 s; Haken (141 cr.): RC_KB=100 RC_DH=0.5 — 25 min, energy stalls at ~390
// (circle ~0.03), ~114 shadow crossings, no circle (5.24 page: circle in 253-280 s); without the barrier strands close in and the
// certified step shrinks to nothing (discrete tangent-point does not stop mid-edge approach).
// Usage: node zrc.js <start.json {verts}> ; env RC_SEC (600), RC_A (3), RC_B (6), RC_OUT, RC_LOG (25), RC_KB (0: optional barrier
// as in zthin.js), RC_DH (0.5), RC_GRADCHECK=1, RC_EDGE=1 (fix every edge length instead of the total; slower)
'use strict';
const fs=require('fs');
const J=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const SEC=+(process.env.RC_SEC||600), AL=+(process.env.RC_A||3), BE=+(process.env.RC_B||6), LOGK=+(process.env.RC_LOG||25);
const SIG=(BE-1)/AL-1, PW=2*SIG+1;
const N=J.verts.length; let X=new Float64Array(3*N);
for(let i=0;i<N;i++) for(let c=0;c<3;c++) X[3*i+c]=J.verts[i][c];
{ let L=0; for(let i=0;i<N;i++){ const j=(i+1)%N; L+=Math.hypot(X[3*j]-X[3*i],X[3*j+1]-X[3*i+1],X[3*j+2]-X[3*i+2]); } const s=N/L; for(let k=0;k<3*N;k++) X[k]*=s; }
const cgap=(i,j)=>{ const d=Math.abs(i-j); return Math.min(d,N-d); };
const LE=new Float64Array(N); for(let i=0;i<N;i++){ const j=(i+1)%N; LE[i]=Math.hypot(X[3*j]-X[3*i],X[3*j+1]-X[3*i+1],X[3*j+2]-X[3*i+2]); }
let LTOT=0; for(let i=0;i<N;i++) LTOT+=LE[i];
const totalLen=(Y)=>{ let L=0; for(let i=0;i<N;i++){ const j=(i+1)%N; L+=Math.hypot(Y[3*j]-Y[3*i],Y[3*j+1]-Y[3*i+1],Y[3*j+2]-Y[3*i+2]); } return L; };

// ---- tangent-point energy, general alpha: term(I->J, p, q) = lJ/4 * lI^(1-a) * |e x d|^a * r^-b
function energy(X, G){
  if(G) G.fill(0); let E=0; const h=AL/2, b2=BE/2;
  for(let I=0;I<N;I++){ const a=3*I, b=3*((I+1)%N);
    const ex=X[b]-X[a], ey=X[b+1]-X[a+1], ez=X[b+2]-X[a+2], ee=ex*ex+ey*ey+ez*ez, lI=Math.sqrt(ee), pI=Math.pow(lI,1-AL);
    for(let Jj=I+2;Jj<N;Jj++){ if(I===0 && Jj===N-1) continue;
      const c=3*Jj, d=3*((Jj+1)%N);
      const fx=X[d]-X[c], fy=X[d+1]-X[c+1], fz=X[d+2]-X[c+2], ff=fx*fx+fy*fy+fz*fz, lJ=Math.sqrt(ff), pJ=Math.pow(lJ,1-AL);
      for(let pp=0;pp<2;pp++){ const p=pp? b:a; for(let qq=0;qq<2;qq++){ const q=qq? d:c;
        const dx=X[p]-X[q], dy=X[p+1]-X[q+1], dz=X[p+2]-X[q+2], r2=dx*dx+dy*dy+dz*dz, rb=Math.pow(r2,-b2);
        const ed=ex*dx+ey*dy+ez*dz, cI=Math.max(0,ee*r2-ed*ed), fd=fx*dx+fy*dy+fz*dz, cJ=Math.max(0,ff*r2-fd*fd);
        const cIh=Math.pow(cI,h), cJh=Math.pow(cJ,h);
        const tI=0.25*lJ*pI*cIh*rb, tJ=0.25*lI*pJ*cJh*rb;
        E+=tI+tJ;
        if(!G) continue;
        const kI=cI>0? 0.25*lJ*pI*h*cIh/cI*rb*2 : 0, kJ=cJ>0? 0.25*lI*pJ*h*cJh/cJ*rb*2 : 0, br=-BE/r2;   // d(cI^h)/dcI * 2 factor
        const gx=kI*(ee*dx-ed*ex)+tI*br*dx + kJ*(ff*dx-fd*fx)+tJ*br*dx;
        const gy=kI*(ee*dy-ed*ey)+tI*br*dy + kJ*(ff*dy-fd*fy)+tJ*br*dy;
        const gz=kI*(ee*dz-ed*ez)+tI*br*dz + kJ*(ff*dz-fd*fz)+tJ*br*dz;
        G[p]+=gx; G[p+1]+=gy; G[p+2]+=gz; G[q]-=gx; G[q+1]-=gy; G[q+2]-=gz;
        // e: tI via lI^(1-a) and cI ; tJ via lI (linear)
        const aI=tI*(1-AL)/ee + tJ/ee;
        const hx=kI*(r2*ex-ed*dx)+aI*ex, hy=kI*(r2*ey-ed*dy)+aI*ey, hz=kI*(r2*ez-ed*dz)+aI*ez;
        G[b]+=hx; G[b+1]+=hy; G[b+2]+=hz; G[a]-=hx; G[a+1]-=hy; G[a+2]-=hz;
        const aJ=tJ*(1-AL)/ff + tI/ff;
        const ux=kJ*(r2*fx-fd*dx)+aJ*fx, uy=kJ*(r2*fy-fd*dy)+aJ*fy, uz=kJ*(r2*fz-fd*dz)+aJ*fz;
        G[d]+=ux; G[d+1]+=uy; G[d+2]+=uz; G[c]-=ux; G[c+1]-=uy; G[c+2]-=uz;
      } }
    } }
  return E;
}

// ---- segment distance, optional barrier, certificate
let SS=0,TT=0,PX=0,PY=0,PZ=0;
function segDist2(X,a,b,c,d){
  const d1x=X[b]-X[a], d1y=X[b+1]-X[a+1], d1z=X[b+2]-X[a+2], d2x=X[d]-X[c], d2y=X[d+1]-X[c+1], d2z=X[d+2]-X[c+2];
  const rx=X[a]-X[c], ry=X[a+1]-X[c+1], rz=X[a+2]-X[c+2];
  const A=d1x*d1x+d1y*d1y+d1z*d1z, E=d2x*d2x+d2y*d2y+d2z*d2z, F=d2x*rx+d2y*ry+d2z*rz, C=d1x*rx+d1y*ry+d1z*rz, B=d1x*d2x+d1y*d2y+d1z*d2z;
  const den=A*E-B*B; let s=den>1e-14? Math.min(1,Math.max(0,(B*F-C*E)/den)) : 0; let t=(B*s+F)/E;
  if(t<0){ t=0; s=Math.min(1,Math.max(0,-C/A)); } else if(t>1){ t=1; s=Math.min(1,Math.max(0,(B-C)/A)); }
  const px=rx+d1x*s-d2x*t, py=ry+d1y*s-d2y*t, pz=rz+d1z*s-d2z*t; SS=s; TT=t; PX=px; PY=py; PZ=pz; return px*px+py*py+pz*pz;
}
const elen=(X,I)=>{ const a=3*I, b=3*((I+1)%N); return Math.hypot(X[b]-X[a],X[b+1]-X[a+1],X[b+2]-X[a+2]); };
const DH=+(process.env.RC_DH||0.5), KB=+(process.env.RC_KB||0);
let DMIN=Infinity;
function barrier(X, G){ let m=Infinity, E=0; const el=new Float64Array(N); for(let i=0;i<N;i++) el[i]=elen(X,i);
  for(let I=0;I<N;I++){ const a=3*I, b=3*((I+1)%N);
    for(let Jj=I+2;Jj<N;Jj++){ const g=cgap(I,Jj); if(g<2) continue;
      const c=3*Jj, d=3*((Jj+1)%N);
      const mx=(X[a]+X[b]-X[c]-X[d])/2, my=(X[a+1]+X[b+1]-X[c+1]-X[d+1])/2, mz=(X[a+2]+X[b+2]-X[c+2]-X[d+2])/2;
      const lb=Math.hypot(mx,my,mz)-0.5*(el[I]+el[Jj]); if((KB===0 || lb>DH) && (g<3 || (lb>0 && lb*lb>=m))) continue;
      const s2=segDist2(X,a,b,c,d); if(g>=3 && s2<m) m=s2;
      if(KB>0 && s2<DH*DH){ const dd=Math.sqrt(s2), u=dd-DH, lg=Math.log(dd/DH); E+=-KB*u*u*lg;
        if(G){ const db=-KB*(2*u*lg+u*u/dd), nx=PX/dd, ny=PY/dd, nz=PZ/dd;
          const wa=db*(1-SS), wb=db*SS, wc=-db*(1-TT), wd=-db*TT;
          G[a]+=wa*nx; G[a+1]+=wa*ny; G[a+2]+=wa*nz; G[b]+=wb*nx; G[b+1]+=wb*ny; G[b+2]+=wb*nz;
          G[c]+=wc*nx; G[c+1]+=wc*ny; G[c+2]+=wc*nz; G[d]+=wd*nx; G[d+1]+=wd*ny; G[d+2]+=wd*nz; } } } }
  DMIN=Math.sqrt(m); return E; }
function total(X,G){ const e=energy(X,G); return e+barrier(X,G); }
function certify(X,Y){ const dv=new Float64Array(N); for(let i=0;i<N;i++) dv[i]=Math.hypot(Y[3*i]-X[3*i],Y[3*i+1]-X[3*i+1],Y[3*i+2]-X[3*i+2]);
  const de=new Float64Array(N), el=new Float64Array(N); for(let i=0;i<N;i++){ de[i]=Math.max(dv[i],dv[(i+1)%N]); el[i]=elen(X,i); }
  for(let I=0;I<N;I++){ const a=3*I, b=3*((I+1)%N);
    for(let Jj=I+3;Jj<N;Jj++){ if(cgap(I,Jj)<3) continue; const need=de[I]+de[Jj];
      const c=3*Jj, d=3*((Jj+1)%N);
      const mx=(X[a]+X[b]-X[c]-X[d])/2, my=(X[a+1]+X[b+1]-X[c+1]-X[d+1])/2, mz=(X[a+2]+X[b+2]-X[c+2]-X[d+2])/2;
      const lb=Math.hypot(mx,my,mz)-0.5*(el[I]+el[Jj]); if(lb>need) continue;
      if(segDist2(X,a,b,c,d)<=need*need) return false; } }
  return true; }

// ---- metric A = B + B0 (N x N, scalar; the same for x, y, z), Cholesky
function buildA(X){ const A=new Float64Array(N*N), M=new Float64Array(N), T=new Float64Array(3*N);
  for(let I=0;I<N;I++){ const a=3*I, b=3*((I+1)%N); const l=elen(X,I); M[I]=l; T[a]=(X[b]-X[a])/l; T[a+1]=(X[b+1]-X[a+1])/l; T[a+2]=(X[b+2]-X[a+2])/l; }
  const add=(i,j,v)=>{ A[i*N+j]+=v; };
  for(let I=0;I<N;I++){ const i1=I, i2=(I+1)%N, lI=M[I];
    for(let Jj=0;Jj<N;Jj++){ if(Jj===I || cgap(I,Jj)<2) continue; const j1=Jj, j2=(Jj+1)%N, lJ=M[Jj];
      let w=0, w0=0;
      for(const p of [i1,i2]) for(const q of [j1,j2]){ const dx=X[3*p]-X[3*q], dy=X[3*p+1]-X[3*q+1], dz=X[3*p+2]-X[3*q+2], r2=dx*dx+dy*dy+dz*dz;
        const rp=Math.pow(r2,-PW/2); w+=rp; const td=T[3*I]*dx+T[3*I+1]*dy+T[3*I+2]*dz, cr=Math.max(0,r2-td*td); w0+=cr/(r2*r2)*rp; }
      w*=0.25*lI*lJ; w0*=0.25*lI*lJ;
      const tt=T[3*I]*T[3*Jj]+T[3*I+1]*T[3*Jj+1]+T[3*I+2]*T[3*Jj+2];
      const iv=[i1,i2], jv=[j1,j2];
      for(let x=0;x<2;x++) for(let y=0;y<2;y++){ const sg=((x+y)&1)? -1:1;
        add(iv[x],iv[y], sg*w/(lI*lI)); add(jv[x],jv[y], sg*w/(lJ*lJ));
        add(iv[x],jv[y], -sg*w*tt/(lI*lJ)); add(jv[x],iv[y], -sg*w*tt/(lI*lJ));
        add(iv[x],iv[y], 0.25*w0); add(jv[x],jv[y], 0.25*w0); add(iv[x],jv[y], -0.25*w0); add(jv[x],iv[y], -0.25*w0); } } }
  let tr=0; for(let i=0;i<N;i++) tr+=A[i*N+i]; const eps=1e-10*tr/N; for(let i=0;i<N;i++) A[i*N+i]+=eps;   // translations: tiny mass
  // Cholesky in place (lower)
  for(let j=0;j<N;j++){ let s=A[j*N+j]; const rj=j*N; for(let k=0;k<j;k++) s-=A[rj+k]*A[rj+k]; if(!(s>0)) throw new Error('A not SPD at '+j); const d=Math.sqrt(s); A[rj+j]=d;
    for(let i=j+1;i<N;i++){ const ri=i*N; let t=A[ri+j]; for(let k=0;k<j;k++) t-=A[ri+k]*A[rj+k]; A[ri+j]=t/d; } }
  return A; }
function cholSolve(L, rhs){ const y=new Float64Array(N); for(let i=0;i<N;i++){ let s=rhs[i]; const ri=i*N; for(let k=0;k<i;k++) s-=L[ri+k]*y[k]; y[i]=s/L[ri+i]; }
  for(let i=N-1;i>=0;i--){ let s=y[i]; for(let k=i+1;k<N;k++) s-=L[k*N+i]*y[k]; y[i]=s/L[i*N+i]; } return y; }
function solve3(L, g){ const out=new Float64Array(3*N), r=new Float64Array(N); for(let c=0;c<3;c++){ for(let i=0;i<N;i++) r[i]=g[3*i+c]; const y=cholSolve(L,r); for(let i=0;i<N;i++) out[3*i+c]=y[i]; } return out; }
// total-length constraint row C = d(sum l)/dx
function lenGrad(X){ const C=new Float64Array(3*N); for(let I=0;I<N;I++){ const a=3*I, b=3*((I+1)%N), l=elen(X,I); for(let k=0;k<3;k++){ const t=(X[b+k]-X[a+k])/l; C[b+k]+=t; C[a+k]-=t; } } return C; }
const dot=(u,v)=>{ let s=0; for(let k=0;k<u.length;k++) s+=u[k]*v[k]; return s; };

// ---- principal-plane crossings
function jacobi3(M){ const A=M.map(r=>r.slice()), V=[[1,0,0],[0,1,0],[0,0,1]];
  for(let it=0;it<50;it++){ let p=0,q=1; if(Math.abs(A[0][2])>Math.abs(A[p][q])){p=0;q=2;} if(Math.abs(A[1][2])>Math.abs(A[p][q])){p=1;q=2;} if(Math.abs(A[p][q])<1e-14) break;
    const th=(A[q][q]-A[p][p])/(2*A[p][q]), t=Math.sign(th||1)/(Math.abs(th)+Math.sqrt(th*th+1)), c=1/Math.sqrt(t*t+1), s=t*c;
    for(let k=0;k<3;k++){ const akp=A[k][p], akq=A[k][q]; A[k][p]=c*akp-s*akq; A[k][q]=s*akp+c*akq; }
    for(let k=0;k<3;k++){ const apk=A[p][k], aqk=A[q][k]; A[p][k]=c*apk-s*aqk; A[q][k]=s*apk+c*aqk; }
    for(let k=0;k<3;k++){ const vkp=V[k][p], vkq=V[k][q]; V[k][p]=c*vkp-s*vkq; V[k][q]=s*vkp+c*vkq; } }
  return {vals:[A[0][0],A[1][1],A[2][2]], vec:(i)=>[V[0][i],V[1][i],V[2][i]]}; }
function projCross(X){ let cx=0,cy=0,cz=0; for(let i=0;i<N;i++){ cx+=X[3*i]; cy+=X[3*i+1]; cz+=X[3*i+2]; } cx/=N; cy/=N; cz/=N;
  const M=[[0,0,0],[0,0,0],[0,0,0]]; for(let i=0;i<N;i++){ const v=[X[3*i]-cx,X[3*i+1]-cy,X[3*i+2]-cz]; for(let p=0;p<3;p++) for(let q=0;q<3;q++) M[p][q]+=v[p]*v[q]; }
  const e=jacobi3(M), ord=[0,1,2].sort((i,j)=>e.vals[j]-e.vals[i]), e1=e.vec(ord[0]), e2=e.vec(ord[1]);
  const P=new Float64Array(N), Q=new Float64Array(N); for(let i=0;i<N;i++){ P[i]=X[3*i]*e1[0]+X[3*i+1]*e1[1]+X[3*i+2]*e1[2]; Q[i]=X[3*i]*e2[0]+X[3*i+1]*e2[1]+X[3*i+2]*e2[2]; }
  let k=0; for(let i=0;i<N;i++){ const i2=(i+1)%N, ax=P[i], ay=Q[i], bx=P[i2]-ax, by=Q[i2]-ay;
    for(let j=i+2;j<N;j++){ if(i===0&&j===N-1) continue; const j2=(j+1)%N, ccx=P[j], ccy=Q[j], dx=P[j2]-ccx, dy=Q[j2]-ccy, den=bx*dy-by*dx; if(Math.abs(den)<1e-14) continue;
      const s=((ccx-ax)*dy-(ccy-ay)*dx)/den, u=((ccx-ax)*by-(ccy-ay)*bx)/den; if(s>0&&s<1&&u>0&&u<1) k++; } }
  return k; }

if(process.env.RC_GRADCHECK){ const G=new Float64Array(3*N); total(X,G); let worst=0;
  for(const k of [0,1,5,100,301,3*N-1]){ const h=1e-6, s=X[k]; X[k]=s+h; const Ep=total(X); X[k]=s-h; const Em=total(X); X[k]=s; const fd=(Ep-Em)/(2*h); worst=Math.max(worst,Math.abs(fd-G[k])/(Math.abs(fd)+1e-9)); }
  console.log(JSON.stringify({gradcheck:worst})); process.exit(0); }

// ---- descent
const t0=Date.now(); let G=new Float64Array(3*N), E=total(X,G), dm=DMIN, it=0, tau=1, cross=projCross(X), minCross=cross, nc=0, na=0, np=0;
const lbar=LTOT/N, REMESH=+(process.env.RC_REMESH||2); let nrm=0;
const log=(extra)=>console.error(JSON.stringify(Object.assign({it, sec:+((Date.now()-t0)/1000).toFixed(1), E:+E.toPrecision(6), dmin:+dm.toFixed(4), cross, tau:+tau.toPrecision(3), Lerr:+(totalLen(X)/LTOT-1).toExponential(1)},extra||{})));
log({N, sigma:SIG});
let ok=cross===0, tA=0, tS=0;
while(!ok && (Date.now()-t0)/1000<SEC){
  const t1=Date.now(); const L=buildA(X); tA+=Date.now()-t1;
  const C=lenGrad(X), AiG=solve3(L,G), AiC=solve3(L,C), lam=dot(C,AiG)/dot(C,AiC);
  const gt=new Float64Array(3*N); for(let k=0;k<3*N;k++) gt[k]=AiG[k]-lam*AiC[k];       // H^s gradient tangent to the length constraint
  let rms=0; for(let i=0;i<N;i++) rms+=gt[3*i]**2+gt[3*i+1]**2+gt[3*i+2]**2; rms=Math.sqrt(rms/N);
  const D=new Float64Array(3*N); for(let k=0;k<3*N;k++) D[k]=gt[k]*lbar/rms;           // normalized: rms vertex motion = one mean edge per unit tau
  const slope=dot(G,D);
  let accepted=false; tau=Math.min(1, tau*2);
  for(let tries=0; tries<40; tries++){
    const Y=new Float64Array(X); for(let k=0;k<3*N;k++) Y[k]-=tau*D[k];
    // back-projection onto total length (Newton with the same metric)
    let okp=false; for(let r=0;r<6;r++){ const Phi=totalLen(Y)-LTOT; if(Math.abs(Phi)<1e-10*LTOT){ okp=true; break; } const Cy=lenGrad(Y), AiCy=solve3(L,Cy), mu=Phi/dot(Cy,AiCy); for(let k=0;k<3*N;k++) Y[k]-=mu*AiCy[k]; }
    if(!okp){ tau*=0.5; np++; continue; }
    if(!certify(X,Y)){ tau*=0.5; nc++; continue; }
    const G2=new Float64Array(3*N), E2=total(Y,G2), dm2=DMIN;
    if(E2<=E-1e-4*tau*slope){ X=Y; G=G2; E=E2; dm=dm2; accepted=true; break; }
    tau*=0.5; na++;
  }
  if(accepted && REMESH>0){   // tangential redistribution: slide vertices along the curve toward equal edges (certified like a step)
    for(let r=0;r<REMESH;r++){ const Y=new Float64Array(X);
      for(let i=0;i<N;i++){ const ip=(i+1)%N, im=(i-1+N)%N; let tx=X[3*ip]-X[3*im], ty=X[3*ip+1]-X[3*im+1], tz=X[3*ip+2]-X[3*im+2]; const tl=Math.hypot(tx,ty,tz); tx/=tl; ty/=tl; tz/=tl;
        const mx=(X[3*ip]+X[3*im])/2-X[3*i], my=(X[3*ip+1]+X[3*im+1])/2-X[3*i+1], mz=(X[3*ip+2]+X[3*im+2])/2-X[3*i+2], m=0.5*(mx*tx+my*ty+mz*tz);
        Y[3*i]+=m*tx; Y[3*i+1]+=m*ty; Y[3*i+2]+=m*tz; }
      const s=LTOT/totalLen(Y); let cx=0,cy=0,cz=0; for(let i=0;i<N;i++){ cx+=Y[3*i]; cy+=Y[3*i+1]; cz+=Y[3*i+2]; } cx/=N; cy/=N; cz/=N;
      for(let i=0;i<N;i++){ Y[3*i]=cx+(Y[3*i]-cx)*s; Y[3*i+1]=cy+(Y[3*i+1]-cy)*s; Y[3*i+2]=cz+(Y[3*i+2]-cz)*s; }
      if(!certify(X,Y)) { nrm++; break; } X=Y; }
    G=new Float64Array(3*N); E=total(X,G); dm=DMIN; }
  it++;
  if(!accepted){ log({stuck:true}); break; }
  if(it%5===0){ cross=projCross(X); minCross=Math.min(minCross,cross); if(cross===0) ok=true; }
  if(it%LOGK===0) log({msA:Math.round(tA/it)});
}
cross=projCross(X); ok=cross===0; log({final:true});
let elmin=Infinity, elmax=0; for(let i=0;i<N;i++){ const l=elen(X,i); elmin=Math.min(elmin,l); elmax=Math.max(elmax,l); }
if(process.env.RC_OUT){ const V=[]; for(let i=0;i<N;i++) V.push([X[3*i],X[3*i+1],X[3*i+2]]); fs.writeFileSync(process.env.RC_OUT, JSON.stringify({verts:V})); }
console.log(JSON.stringify({ok, sec:+((Date.now()-t0)/1000).toFixed(1), it, E:+E.toPrecision(6), dmin:+dm.toFixed(4), cross, minCross, N, rejCert:nc, rejArmijo:na, rejProj:np, edgeRatio:+(elmax/elmin).toFixed(2), msA:Math.round(tA/Math.max(1,it))}));
