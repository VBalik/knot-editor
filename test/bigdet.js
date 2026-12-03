// bigdet.js — у очень большой диаграммы нет ложного предупреждения о типе узла (5.10-exp).   cd test && node harness.js bigdet.js
// Определитель диаграммы считается в плавающей точке и выше 2^53 не точен (Random от ~200 пересечений: 1e+23 … 1e+48), а det лифта —
// точным счётом по модулю; сравнивать их нечем. До 5.10 статус такого узла начинался с «⚠ the 3D model realized a different knot
// (det 213284296102812 instead of 9.244054460256046e+23)» — ложно. Теперь предупреждение пишется только когда оба числа точны.
// Контроль: у трилистника с подменённым det диаграммы (5 вместо 3) предупреждение по-прежнему есть. BD_N — число пересечений (260).
(async ()=>{
  const H=__H, out={tag:window.__buildTag};
  window.__noAutoSave=true; window.__noWorkers=true; window.__noAutoThick=true;
  let sd=5; Math.random=()=>{ sd=(Math.imul(sd,1103515245)+12345)&0x7fffffff; return sd/0x7fffffff; };
  const N=+(process.env.BD_N||260);
  randomKnot(N); out.big={cross:crossings.length, det:knotDet, safe:Number.isSafeInteger(knotDet)};
  H.set({ms:1}); H.play(); H.step(3); out.big.warn=_liftWarn; out.big.runDet=_runDet; out.big.status=H.dbg().status.slice(0,160); if(H.running()) H.play();
  // контроль: трилистник, det диаграммы подменён (5 вместо 3) — расхождение точное, предупреждение обязано быть
  H.el('clear').onclick(); H.clickPreset('trefoil'); const d0=knotDet; knotDet=5; isUnknot=false;
  H.play(); H.step(3); out.small={det0:d0, warn:_liftWarn, status:H.dbg().status.slice(0,120)}; if(H.running()) H.play();
  out.ok=!out.big.safe && out.big.warn==='' && !/different knot/.test(out.big.status) && /different knot \(det 3 instead of 5\)/.test(out.small.warn);
  return out;
})()
