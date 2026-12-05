#!/bin/bash
# вторая цепочка регрессии 5.14: остальные тесты стенда на странице PAGE (пусто — index.html)
cd /home/user/knot-editor/test
A=${OUT:-out/v517/regB}; mkdir -p $A; : > $A/summaryB.txt
run(){ name=$1; shift; t0=$(date +%s); if [ -n "$PAGE" ]; then export KNOT_PAGE=$PAGE; fi; env "$@" > $A/$name.json 2> $A/$name.err; code=$?; echo "$name exit $code $(( $(date +%s)-t0 ))s" >> $A/summaryB.txt; }
run randsmall timeout 600 node harness.js randsmall.js
run liftdense timeout 900 node harness.js liftdense.js
run bigdet    timeout 600 node harness.js bigdet.js
run detexact  timeout 900 node harness.js detexact.js
run zone      timeout 1200 node harness.js zone.js
run calm      timeout 1500 node harness.js calm.js
run view3d    timeout 1500 node harness.js view3d.js
run parpause  timeout 1200 node harness.js parpause.js
run par_resume timeout 900 node harness.js rodlab/par_resume.js
run old_uisel PHYS=old timeout 900 node harness.js uisel.js
run old_uiwins PHYS=old timeout 900 node harness.js uiwins.js
run strict_randsmall STRICT_DOM=1 timeout 600 node harness.js randsmall.js
if [ -z "$SKIP_S3" ]; then run stir3_modes timeout 2400 node harness.js stir3_modes.js; fi
echo ALLDONE >> $A/summaryB.txt
