#!/usr/bin/env node
// ZERO-THICKNESS LAB (stand only, not the page). The axis of the tube has no thickness: energy = discrete tangent-point
// energy (Yu–Schumacher–Crane, alpha=2, beta=4.5; blows up as two strands approach) at fixed edge lengths. Descent = a
// Sobolev-smoothed gradient (Fourier filter 1/lambda_k^sigma on the cyclic polyline) + Armijo backtracking + edge-length
// projection. NON-SELF-INTERSECTION IS CERTIFIED at every accepted step: if every vertex moves by at most delta and the
// minimum distance between non-adjacent segments (index gap >= 3) is dmin > 2*delta, no segment can pass through
// another during the straight-line motion (each point of a segment moves by at most delta). Pairs with gap 2 can only
// make a kink (Reidemeister I), which does not change the knot type.
// Success = the projection onto the principal plane has no crossings (then the curve is an unknot: certificate).
// 2026-12-08 results: monster (10 cr.) -> circle in 13 s; Haken (141 cr.) creeps: 493 -> ~120 shadow crossings in 20 min, no circle
// (5.24 page: circle in 253-280 s). Starts: HK_FILE=out/hard/<name>.json HK_LIFTDUMP0=out/zt/<name> node harness.js pdknot.js -> <name>_base.json
// Usage: node zthin.js <start.json {verts:[[x,y,z]...]}> ; env ZT_SEC (time budget, default 600), ZT_SIGMA (1.5),
//        ZT_BETA (4.5), ZT_OUT (save final verts), ZT_LOG (every k iters, default 50), ZT_SAFE (0.45)
'use strict';
const fs=require('fs');
const J=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const SEC=+(process.env.ZT_SEC||600), SIGMA=+(process.env.ZT_SIGMA||1.5), BETA=+(process.env.ZT_BETA||4.5), LOGK=+(process.env.ZT_LOG||50), SAFE=+(process.env.ZT_SAFE||0.45);
const N=J.verts.length; let X=new Float64Array(3*N);
for(let i=0;i<N;i++) for(let c=0;c<3;c++) X[3*i+c]=J.verts[i][c];
// scale so that the mean edge length is 1
{ let L=0; for(let i=0;i<N;i++){ const j=(i+1)%N; L+=Math.hypot(X[3*j]-X[3*i],X[3*j+1]-X[3*i+1],X[3*j+2]-X[3*i+2]); } const s=N/L; for(let k=0;k<3*N;k++) X[k]*=s; }
const L0=1, LE=new Float64Array(N); for(let i=0;i<N;i++){ const j=(i+1)%N; LE[i]=Math.hypot(X[3*j]-X[3*i],X[3*j+1]-X[3*i+1],X[3*j+2]-X[3*i+2]); }   // each edge keeps its own length
const cgap=(i,j)=>{ const d=Math.abs(i-j); return Math.min(d,N-d); };

// ---- tangent-point energy and gradient (unordered pair loop, both directions)
function energy(X, G){
  if(G) G.fill(0); let E=0; const b2=BETA/2;
  for(let I=0;I<N;I++){ const a=3*I, b=3*((I+1)%N);
    const ex=X[b]-X[a], ey=X[b+1]-X[a+1], ez=X[b+2]-X[a+2], lI=Math.hypot(ex,ey,ez);
    for(let Jj=I+2;Jj<N;Jj++){ if(I===0 && Jj===N-1) continue;
      const c=3*Jj, d=3*((Jj+1)%N);
      const fx=X[d]-X[c], fy=X[d+1]-X[c+1], fz=X[d+2]-X[c+2], lJ=Math.hypot(fx,fy,fz);
      // 4 endpoint combos p in {a,b}, q in {c,d}; both directions (T_I and T_J)
      for(let pp=0;pp<2;pp++){ const p=pp? b:a; for(let qq=0;qq<2;qq++){ const q=qq? d:c;
        const dx=X[p]-X[q], dy=X[p+1]-X[q+1], dz=X[p+2]-X[q+2], r2=dx*dx+dy*dy+dz*dz, rb=Math.pow(r2,-b2);
        // direction I: T_I = e/lI ; term = lJ/(4 lI) |e x d|^2 r^-beta
        const ed=ex*dx+ey*dy+ez*dz, ee=lI*lI, cI=ee*r2-ed*ed;
        const tI=0.25*lJ/lI*cI*rb;
        // direction J: kernel at q with T_J, displacement (q-p) = -d: |f x d|^2 same sign
        const fd=fx*dx+fy*dy+fz*dz, ff=lJ*lJ, cJ=ff*r2-fd*fd;
        const tJ=0.25*lI/lJ*cJ*rb;
        E+=tI+tJ;
        if(!G) continue;
        // d-derivatives
        const kI=0.25*lJ/lI*rb, kJ=0.25*lI/lJ*rb, br=-BETA/r2;
        let gx=kI*2*(ee*dx-ed*ex)+tI*br*dx + kJ*2*(ff*dx-fd*fx)+tJ*br*dx;
        let gy=kI*2*(ee*dy-ed*ey)+tI*br*dy + kJ*2*(ff*dy-fd*fy)+tJ*br*dy;
        let gz=kI*2*(ee*dz-ed*ez)+tI*br*dz + kJ*2*(ff*dz-fd*fz)+tJ*br*dz;
        G[p]+=gx; G[p+1]+=gy; G[p+2]+=gz; G[q]-=gx; G[q+1]-=gy; G[q+2]-=gz;
        // e-derivatives: tI depends on e via |e x d|^2 and 1/lI ; tJ via lI
        const sI=kI*2, aI=-tI/ee + tJ/ee;   // d(1/lI)/de = -e/lI^3 -> tI*(-e/ee); d(lI)/de = e/lI -> tJ*(e/ee)
        const hx=sI*(r2*ex-ed*dx)+aI*ex, hy=sI*(r2*ey-ed*dy)+aI*ey, hz=sI*(r2*ez-ed*dz)+aI*ez;
        G[b]+=hx; G[b+1]+=hy; G[b+2]+=hz; G[a]-=hx; G[a+1]-=hy; G[a+2]-=hz;
        const sJ=kJ*2, aJ=-tJ/ff + tI/ff;
        const ux=sJ*(r2*fx-fd*dx)+aJ*fx, uy=sJ*(r2*fy-fd*dy)+aJ*fy, uz=sJ*(r2*fz-fd*dz)+aJ*fz;
        G[d]+=ux; G[d+1]+=uy; G[d+2]+=uz; G[c]-=ux; G[c+1]-=uy; G[c+2]-=uz;
      } }
    } }
  return E;
}

// ---- exact segment-segment distance (Ericson), min over pairs with cyclic index gap >= 3
let SS=0,TT=0,PX=0,PY=0,PZ=0;
function segDist2(X,a,b,c,d){
  const d1x=X[b]-X[a], d1y=X[b+1]-X[a+1], d1z=X[b+2]-X[a+2], d2x=X[d]-X[c], d2y=X[d+1]-X[c+1], d2z=X[d+2]-X[c+2];
  const rx=X[a]-X[c], ry=X[a+1]-X[c+1], rz=X[a+2]-X[c+2];
  const A=d1x*d1x+d1y*d1y+d1z*d1z, E=d2x*d2x+d2y*d2y+d2z*d2z, F=d2x*rx+d2y*ry+d2z*rz, C=d1x*rx+d1y*ry+d1z*rz, B=d1x*d2x+d1y*d2y+d1z*d2z;
  const den=A*E-B*B; let s=den>1e-14? Math.min(1,Math.max(0,(B*F-C*E)/den)) : 0; let t=(B*s+F)/E;
  if(t<0){ t=0; s=Math.min(1,Math.max(0,-C/A)); } else if(t>1){ t=1; s=Math.min(1,Math.max(0,(B-C)/A)); }
  const px=rx+d1x*s-d2x*t, py=ry+d1y*s-d2y*t, pz=rz+d1z*s-d2z*t; SS=s; TT=t; PX=px; PY=py; PZ=pz; return px*px+py*py+pz*pz;
}
// dmin over gap>=3 (certificate) + IPC-style barrier b(d) = -KB (d-DH)^2 ln(d/DH) for d<DH, pairs with gap>=2
const DH=+(process.env.ZT_DH||0.2), KB=+(process.env.ZT_KB||10);
let DMIN=Infinity;
function barrier(X, G){ let m=Infinity, E=0;
  for(let I=0;I<N;I++){ const a=3*I, b=3*((I+1)%N);
    for(let Jj=I+2;Jj<N;Jj++){ const g=cgap(I,Jj); if(g<2) continue;
      const c=3*Jj, d=3*((Jj+1)%N);
      const mx=(X[a]+X[b]-X[c]-X[d])/2, my=(X[a+1]+X[b+1]-X[c+1]-X[d+1])/2, mz=(X[a+2]+X[b+2]-X[c+2]-X[d+2])/2;
      const lb=Math.hypot(mx,my,mz)-0.5*(LE[I]+LE[Jj]); if(lb>DH && (g<3 || lb*lb>=m)) continue;
      const s2=segDist2(X,a,b,c,d); if(g>=3 && s2<m) m=s2;
      if(s2<DH*DH){ const dd=Math.sqrt(s2), u=dd-DH, lg=Math.log(dd/DH); E+=-KB*u*u*lg;
        if(G){ const db=-KB*(2*u*lg+u*u/dd), nx=PX/dd, ny=PY/dd, nz=PZ/dd;
          const wa=db*(1-SS), wb=db*SS, wc=-db*(1-TT), wd=-db*TT;
          G[a]+=wa*nx; G[a+1]+=wa*ny; G[a+2]+=wa*nz; G[b]+=wb*nx; G[b+1]+=wb*ny; G[b+2]+=wb*nz;
          G[c]+=wc*nx; G[c+1]+=wc*ny; G[c+2]+=wc*nz; G[d]+=wd*nx; G[d+1]+=wd*ny; G[d+2]+=wd*nz; } } } }
  DMIN=Math.sqrt(m); return E; }
function dmin(X){ barrier(X,null); return DMIN; }
// local certificate (ZT_LOCAL=1, default): segments I, J (gap>=3) cannot pass through each other during the straight motion X->Y
// if their distance at X exceeds dI + dJ, dK = max displacement of the endpoints of segment K
const LOCAL=(process.env.ZT_LOCAL||'1')==='1';
function certify(X,Y){ const dv=new Float64Array(N); for(let i=0;i<N;i++) dv[i]=Math.hypot(Y[3*i]-X[3*i],Y[3*i+1]-X[3*i+1],Y[3*i+2]-X[3*i+2]);
  const de=new Float64Array(N); for(let i=0;i<N;i++) de[i]=Math.max(dv[i],dv[(i+1)%N]);
  for(let I=0;I<N;I++){ const a=3*I, b=3*((I+1)%N);
    for(let Jj=I+3;Jj<N;Jj++){ if(cgap(I,Jj)<3) continue; const need=de[I]+de[Jj];
      const c=3*Jj, d=3*((Jj+1)%N);
      const mx=(X[a]+X[b]-X[c]-X[d])/2, my=(X[a+1]+X[b+1]-X[c+1]-X[d+1])/2, mz=(X[a+2]+X[b+2]-X[c+2]-X[d+2])/2;
      const lb=Math.hypot(mx,my,mz)-0.5*(LE[I]+LE[Jj]); if(lb>need) continue;
      if(segDist2(X,a,b,c,d)<=need*need) return false; } }
  return true; }
function total(X,G){ const e=energy(X,G); return e+barrier(X,G); }

// ---- Sobolev filter: cyclic DFT, divide mode k by (eps + lambda_k^sigma)
const cosT=new Float64Array(N), sinT=new Float64Array(N); for(let k=0;k<N;k++){ cosT[k]=Math.cos(2*Math.PI*k/N); sinT[k]=Math.sin(2*Math.PI*k/N); }
const KC=+(process.env.ZT_KC||20), LC=2-2*Math.cos(2*Math.PI*KC/N);
const filt=new Float64Array(N); for(let k=0;k<N;k++){ const lam=2-2*Math.cos(2*Math.PI*k/N); filt[k]=Math.pow((4+LC)/(lam+LC),SIGMA); }   // 1 at the highest mode, bounded gain at low modes
function sobolev(G){ const out=new Float64Array(3*N), re=new Float64Array(N), im=new Float64Array(N);
  for(let c=0;c<3;c++){ for(let k=0;k<N;k++){ let sr=0, si=0; for(let j=0;j<N;j++){ const t=(k*j)%N; sr+=G[3*j+c]*cosT[t]; si-=G[3*j+c]*sinT[t]; } re[k]=sr*filt[k]; im[k]=si*filt[k]; }
    for(let j=0;j<N;j++){ let s=0; for(let k=0;k<N;k++){ const t=(k*j)%N; s+=re[k]*cosT[t]-im[k]*sinT[t]; } out[3*j+c]=s/N; } }
  return out; }

// ---- geometric Sobolev preconditioner (ZT_PRE=geo): fractional H^s Gram, s=(beta-1)/alpha, sigma=s-1,
// <u,v> = sum_{I!=J} l_I l_J (Du_I-Du_J).(Dv_I-Dv_J) / |m_I-m_J|^(2 sigma+1) + EPS*|u|^2 ; solve A D = g by CG
const PRE=process.env.ZT_PRE||'geo', SIG2=2*((BETA-1)/2-1)+1, EPSM=+(process.env.ZT_EPS||1e-3), CGIT=+(process.env.ZT_CG||60);
function geoSolve(X, g){ const W=new Float64Array(N*N), rs=new Float64Array(N), M=new Float64Array(3*N), lE=new Float64Array(N);
  for(let I=0;I<N;I++){ const a=3*I, b=3*((I+1)%N); M[3*I]=(X[a]+X[b])/2; M[3*I+1]=(X[a+1]+X[b+1])/2; M[3*I+2]=(X[a+2]+X[b+2])/2; lE[I]=Math.hypot(X[b]-X[a],X[b+1]-X[a+1],X[b+2]-X[a+2]); }
  let wmax=0;
  for(let I=0;I<N;I++) for(let J=I+1;J<N;J++){ const dx=M[3*I]-M[3*J], dy=M[3*I+1]-M[3*J+1], dz=M[3*I+2]-M[3*J+2]; const w=lE[I]*lE[J]*Math.pow(dx*dx+dy*dy+dz*dz,-SIG2/2); W[I*N+J]=w; W[J*N+I]=w; rs[I]+=w; rs[J]+=w; }
  for(let I=0;I<N;I++) if(rs[I]>wmax) wmax=rs[I];
  const eps=EPSM*wmax;
  const Du=new Float64Array(3*N), Y=new Float64Array(3*N);
  const mul=(u,o)=>{ for(let I=0;I<N;I++){ const a=3*I, b=3*((I+1)%N); Du[a]=(u[b]-u[a])/lE[I]; Du[a+1]=(u[b+1]-u[a+1])/lE[I]; Du[a+2]=(u[b+2]-u[a+2])/lE[I]; }
    for(let I=0;I<N;I++){ let sx=0,sy=0,sz=0; const row=I*N; for(let J=0;J<N;J++){ const w=W[row+J]; if(!w) continue; sx+=w*Du[3*J]; sy+=w*Du[3*J+1]; sz+=w*Du[3*J+2]; }
      Y[3*I]=2*(rs[I]*Du[3*I]-sx); Y[3*I+1]=2*(rs[I]*Du[3*I+1]-sy); Y[3*I+2]=2*(rs[I]*Du[3*I+2]-sz); }
    for(let k=0;k<3*N;k++) o[k]=eps*u[k];
    for(let I=0;I<N;I++){ const a=3*I, b=3*((I+1)%N), il=1/lE[I]; for(let c=0;c<3;c++){ o[b+c]+=Y[a+c]*il; o[a+c]-=Y[a+c]*il; } } };
  const x=new Float64Array(3*N), r=Float64Array.from(g), p=Float64Array.from(g), Ap=new Float64Array(3*N); let rr=0; for(let k=0;k<3*N;k++) rr+=r[k]*r[k]; const r0=rr;
  for(let it=0; it<CGIT && rr>1e-12*r0; it++){ mul(p,Ap); let pAp=0; for(let k=0;k<3*N;k++) pAp+=p[k]*Ap[k]; const al=rr/pAp; let rn=0;
    for(let k=0;k<3*N;k++){ x[k]+=al*p[k]; r[k]-=al*Ap[k]; rn+=r[k]*r[k]; } const be=rn/rr; rr=rn; for(let k=0;k<3*N;k++) p[k]=r[k]+be*p[k]; }
  return x; }

// ---- edge-length projection (Gauss-Seidel sweeps)
function project(Y){   // Newton projection onto the edge-length constraints: (J J^T) lambda = l - LE, Y -= J^T lambda (CG), a few rounds
  for(let round=0; round<8; round++){ const U=new Float64Array(3*N), c=new Float64Array(N); let worst=0;
    for(let i=0;i<N;i++){ const a=3*i, b=3*((i+1)%N); const dx=Y[b]-Y[a], dy=Y[b+1]-Y[a+1], dz=Y[b+2]-Y[a+2], l=Math.hypot(dx,dy,dz); U[a]=dx/l; U[a+1]=dy/l; U[a+2]=dz/l; c[i]=l-LE[i]; worst=Math.max(worst,Math.abs(c[i])); }
    if(worst<1e-12) return;
    const off=new Float64Array(N); for(let i=0;i<N;i++){ const j=(i+1)%N; off[i]=-(U[3*i]*U[3*j]+U[3*i+1]*U[3*j+1]+U[3*i+2]*U[3*j+2]); }
    const mul=(v,o)=>{ for(let i=0;i<N;i++) o[i]=2*v[i]+off[i]*v[(i+1)%N]+off[(i-1+N)%N]*v[(i-1+N)%N]; };
    const lam=new Float64Array(N), r=Float64Array.from(c), p=Float64Array.from(c), Ap=new Float64Array(N); let rr=0; for(let i=0;i<N;i++) rr+=r[i]*r[i]; const r0=rr;
    for(let it=0; it<600 && rr>1e-28*r0; it++){ mul(p,Ap); let pAp=0; for(let i=0;i<N;i++) pAp+=p[i]*Ap[i]; const al=rr/pAp; let rn=0;
      for(let i=0;i<N;i++){ lam[i]+=al*p[i]; r[i]-=al*Ap[i]; rn+=r[i]*r[i]; } const be=rn/rr; rr=rn; for(let i=0;i<N;i++) p[i]=r[i]+be*p[i]; }
    for(let i=0;i<N;i++){ const a=3*i, b=3*((i+1)%N), l=lam[i]; for(let k=0;k<3;k++){ Y[b+k]-=l*U[a+k]; Y[a+k]+=l*U[a+k]; } } } }

// projection of a direction onto the tangent space of the edge-length constraints: D - J^T lambda, (J J^T) lambda = J D (CG)
function tangent(X, D){ const U=new Float64Array(3*N);
  for(let i=0;i<N;i++){ const a=3*i, b=3*((i+1)%N); const dx=X[b]-X[a], dy=X[b+1]-X[a+1], dz=X[b+2]-X[a+2], l=Math.hypot(dx,dy,dz); U[a]=dx/l; U[a+1]=dy/l; U[a+2]=dz/l; }
  const off=new Float64Array(N); for(let i=0;i<N;i++){ const j=(i+1)%N; off[i]=-(U[3*i]*U[3*j]+U[3*i+1]*U[3*j+1]+U[3*i+2]*U[3*j+2]); }   // (JJ^T)_{i,i+1}
  const mul=(v,o)=>{ for(let i=0;i<N;i++) o[i]=2*v[i]+off[i]*v[(i+1)%N]+off[(i-1+N)%N]*v[(i-1+N)%N]; };
  const rhs=new Float64Array(N); for(let i=0;i<N;i++){ const a=3*i, b=3*((i+1)%N); rhs[i]=U[a]*(D[b]-D[a])+U[a+1]*(D[b+1]-D[a+1])+U[a+2]*(D[b+2]-D[a+2]); }
  const lam=new Float64Array(N), r=Float64Array.from(rhs), p=Float64Array.from(rhs), Ap=new Float64Array(N); let rr=0; for(let i=0;i<N;i++) rr+=r[i]*r[i]; const r0=rr;
  for(let it=0; it<400 && rr>1e-24*r0; it++){ mul(p,Ap); let pAp=0; for(let i=0;i<N;i++) pAp+=p[i]*Ap[i]; const al=rr/pAp; let rn=0;
    for(let i=0;i<N;i++){ lam[i]+=al*p[i]; r[i]-=al*Ap[i]; rn+=r[i]*r[i]; } const be=rn/rr; rr=rn; for(let i=0;i<N;i++) p[i]=r[i]+be*p[i]; }
  const out=Float64Array.from(D); for(let i=0;i<N;i++){ const a=3*i, b=3*((i+1)%N), l=lam[i];
    out[b]-=l*U[a]; out[b+1]-=l*U[a+1]; out[b+2]-=l*U[a+2]; out[a]+=l*U[a]; out[a+1]+=l*U[a+1]; out[a+2]+=l*U[a+2]; }
  return out; }

// ---- principal-plane projection crossings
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

// ---- gradient check (ZT_GRADCHECK=1)
if(process.env.ZT_GRADCHECK){ const G=new Float64Array(3*N); total(X,G); let worst=0;
  for(const k of [0,1,5,100,301,602,3*N-1]){ const h=1e-6, s=X[k]; X[k]=s+h; const Ep=total(X); X[k]=s-h; const Em=total(X); X[k]=s; const fd=(Ep-Em)/(2*h); worst=Math.max(worst,Math.abs(fd-G[k])/(Math.abs(fd)+1e-9)); console.log(k,fd,G[k]); }
  console.log(JSON.stringify({gradcheck:worst})); process.exit(0); }

// ---- descent
project(X);
const t0=Date.now(); let G=new Float64Array(3*N); let E=total(X,G), dm=DMIN, it=0, step=1e-2, cross=projCross(X), minCross=cross, nreject=0, ncap=0, ncert=0, narm=0;
const log=(extra)=>console.error(JSON.stringify(Object.assign({it, sec:+((Date.now()-t0)/1000).toFixed(1), E:+E.toPrecision(6), dmin:+dm.toFixed(4), cross, step:+step.toPrecision(3)},extra||{})));
log({N});
let ok=cross===0;
while(!ok && (Date.now()-t0)/1000<SEC){
  const PG=tangent(X, G), D=tangent(X, PRE==='geo'? geoSolve(X, PG) : sobolev(PG)); let gd=0; for(let k=0;k<3*N;k++) gd+=G[k]*D[k];
  let maxD=0; for(let i=0;i<N;i++) maxD=Math.max(maxD,Math.hypot(D[3*i],D[3*i+1],D[3*i+2]));
  let accepted=false;
  for(let tries=0; tries<30; tries++){
    if(!LOCAL && step*maxD>SAFE*dm){ step=SAFE*dm/maxD; ncap++; }
    const Y=new Float64Array(X); for(let k=0;k<3*N;k++) Y[k]-=step*D[k]; project(Y);
    let disp=0; for(let i=0;i<N;i++) disp=Math.max(disp,Math.hypot(Y[3*i]-X[3*i],Y[3*i+1]-X[3*i+1],Y[3*i+2]-X[3*i+2]));
    if(LOCAL? !certify(X,Y) : disp>SAFE*dm){ step*=0.5; nreject++; ncert++; continue; }   // certificate: every vertex moves < dmin/2
    const G2=new Float64Array(3*N), E2=total(Y,G2), dm2=DMIN;
    if(E2<=E-1e-4*step*gd){ X=Y; G=G2; E=E2; dm=dm2; accepted=true; step*=1.5; break; }
    step*=0.5; nreject++; narm++;
  }
  it++;
  if(!accepted){ log({stuck:true}); break; }
  if(it%10===0){ cross=projCross(X); minCross=Math.min(minCross,cross); if(cross===0) ok=true; }
  if(it%LOGK===0) log();
}
cross=projCross(X); ok=cross===0; log({final:true});
if(process.env.ZT_OUT){ const V=[]; for(let i=0;i<N;i++) V.push([X[3*i],X[3*i+1],X[3*i+2]]); fs.writeFileSync(process.env.ZT_OUT, JSON.stringify({verts:V})); }
{ const et=energy(X,null), eb=barrier(X,null); let act=0; /* active barrier pairs */ const G0=new Float64Array(3*N); total(X,G0); const PG=tangent(X,G0); let gn=0; for(let k=0;k<3*N;k++) gn+=PG[k]*PG[k]; console.error(JSON.stringify({Etp:+et.toPrecision(6), Ebar:+eb.toPrecision(6), gradNorm:+Math.sqrt(gn/N).toPrecision(3), ncert, narm})); }
console.log(JSON.stringify({ok, sec:+((Date.now()-t0)/1000).toFixed(1), it, E:+E.toPrecision(6), dmin:+dm.toFixed(4), cross, minCross, N, ncap, nreject}));
