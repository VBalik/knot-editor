#!/bin/bash
# регрессия стенда на странице с исправлениями разбора (по умолчанию копия; PAGE= пусто — index.html)
cd /home/user/knot-editor/test
A=${OUT:-out/rel442/reg}; mkdir -p $A; : > $A/summaryA.txt
run(){ name=$1; shift; t0=$(date +%s); if [ -n "$PAGE" ]; then export KNOT_PAGE=$PAGE; fi; env "$@" > $A/$name.json 2> $A/$name.err; code=$?; echo "$name exit $code $(( $(date +%s)-t0 ))s" >> $A/summaryA.txt; }
run wsyntax   timeout 300 node harness.js wsyntax.js
run bench     timeout 900 node harness.js bench.js
run pending   timeout 600 node harness.js pending.js
run battery   timeout 900 node harness.js battery.js
run uisel     timeout 900 node harness.js uisel.js
run uiwins    timeout 900 node harness.js uiwins.js
run besttie   timeout 900 node harness.js besttie.js
run stir8     timeout 1500 node harness.js stir8.js
run app_smoke timeout 1500 node harness.js rodlab/app_smoke.js
run app_glue  timeout 1500 node harness.js rodlab/app_glue.js
run worker_exec timeout 900 node harness.js rodlab/worker_exec.js
run par_exec  timeout 900 node harness.js rodlab/par_exec.js
run app_thickdown timeout 1500 node harness.js rodlab/app_thickdown.js
run strict_glue STRICT_DOM=1 timeout 1500 node harness.js rodlab/app_glue.js
run strict_battery STRICT_DOM=1 timeout 900 node harness.js battery.js
run dropzone  timeout 600 node harness.js dropzone.js
run drag2d    timeout 600 node harness.js drag2d.js
run imgknot   IK_STYLES=clean,graph IK_N=5,12,26 IK_SEEDS=1 timeout 900 node harness.js imgknot.js
run old_bench PHYS=old timeout 900 node harness.js bench.js
run old_battery PHYS=old timeout 900 node harness.js battery.js
run unknot100 UK_N=6 UK_C=100 UK_STIR=1 UK_VERBOSE=0 timeout 2400 node harness.js unknot.js
echo ALLDONE >> $A/summaryA.txt
