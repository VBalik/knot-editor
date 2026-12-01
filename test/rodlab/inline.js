#!/usr/bin/env node
// inline.js — пересадка ядра ROD в страницу приложения.
//   node test/rodlab/inline.js <engine.js> <page.html>
// Заменяет (в первый раз — вставляет перед баннером «ЧАСТЬ C — ФИЗИКА РЕЛАКСАЦИИ») блок между метками
// /*ROD-ENGINE-BEGIN*/ и /*ROD-ENGINE-END*/ на
//   const makeRod=(function(){ "use strict"; const module={exports:{}}; <исходник ядра как есть> ; return module.exports.makeRod; })();
// Исходник ядра не меняется ни на байт (проверяется обратным чтением), поэтому победителя турнира можно
// пересадить одной командой. Отказ: в исходнике есть require( , process. , </script , сами метки; обёртка или
// страница после вставки не разбираются (в строгом режиме — как в главном потоке и на стенде, и в нестрогом —
// как внутри воркера, где "use strict" страницы уже не директива); ядро не отдаёт makeRod.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BEGIN = '/*ROD-ENGINE-BEGIN*/', END = '/*ROD-ENGINE-END*/';
const BANNER = 'ЧАСТЬ C — ФИЗИКА РЕЛАКСАЦИИ';
const HEAD = 'const makeRod=(function(){ "use strict"; const module={exports:{}};\n';
const TAIL = '\n; return module.exports.makeRod; })();\n';

function fail(msg) { console.error('inline.js: ' + msg); process.exit(1); }

function main() {
  const [engFile, pageFile] = process.argv.slice(2);
  if (!engFile || !pageFile) fail('usage: node test/rodlab/inline.js <engine.js> <page.html>');
  const src = fs.readFileSync(engFile, 'utf8');
  let page = fs.readFileSync(pageFile, 'utf8');

  // --- запреты на исходник ядра ---
  const bad = [];
  if (src.indexOf('require(') >= 0) bad.push('require(');
  if (src.indexOf('process.') >= 0) bad.push('process.');
  if (/<\/script/i.test(src)) bad.push('</script');
  if (src.indexOf(BEGIN) >= 0 || src.indexOf(END) >= 0) bad.push('ROD-ENGINE marker');
  if (bad.length) fail('engine source refused, it contains: ' + bad.join(', '));

  // --- обёртка разбирается и отдаёт makeRod (заодно ловит конфликт собственного 'use strict' ядра с обёрткой) ---
  let exp;
  try { exp = new Function('"use strict"; const module={exports:{}};\n' + src + '\n; return module.exports;')(); }
  catch (e) { fail('engine source does not parse/evaluate inside the strict wrapper: ' + (e && e.message || e)); }
  if (!exp || typeof exp.makeRod !== 'function') fail('engine does not export makeRod via module.exports');
  try { new Function(HEAD + src + TAIL + '; return makeRod;'); }
  catch (e) { fail('wrapped block does not parse in sloppy mode: ' + (e && e.message || e)); }

  const sha = crypto.createHash('sha256').update(src).digest('hex').slice(0, 16);
  const note = '// ядро ROD «' + (exp.name || '?') + '»: ' + Buffer.byteLength(src) + ' байт, sha256 ' + sha +
    ' — вставлено test/rodlab/inline.js из ' + path.basename(engFile) + '; руками не править (менять исходник и пересаживать)\n';
  const block = BEGIN + '\n' + note + HEAD + src + TAIL + END;

  // --- вставка или замена ---
  const b0 = page.indexOf(BEGIN), e0 = page.indexOf(END);
  let mode;
  if (b0 >= 0 || e0 >= 0) {
    if (b0 < 0 || e0 < 0 || e0 < b0) fail('page has unbalanced ROD-ENGINE markers');
    if (page.indexOf(BEGIN, b0 + 1) >= 0 || page.indexOf(END, e0 + 1) >= 0) fail('page has more than one ROD-ENGINE block');
    page = page.slice(0, b0) + block + page.slice(e0 + END.length);
    mode = 'replaced';
  } else {
    const k = page.indexOf(BANNER);
    if (k < 0) fail('banner "' + BANNER + '" not found in the page');
    const c = page.lastIndexOf('/*', k);
    if (c < 0 || page.slice(c, k).indexOf('*/') >= 0) fail('start of the banner comment not found');
    page = page.slice(0, c) + block + '\n\n' + page.slice(c);
    mode = 'inserted';
  }

  // --- страница после вставки: один встроенный скрипт, разбирается в обоих режимах, ядро на месте байт в байт ---
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  if (scripts.length !== 1) fail('page must have exactly one inline <script>, found ' + scripts.length);
  const code = scripts[0];
  try { new Function(code); } catch (e) { fail('page script does not parse (strict, main thread): ' + (e && e.message || e)); }
  try { new Function(';' + code); } catch (e) { fail('page script does not parse (sloppy, worker): ' + (e && e.message || e)); }
  const hb = code.indexOf(HEAD), tb = code.indexOf(TAIL + END);
  if (hb < 0 || tb < 0 || code.slice(hb + HEAD.length, tb) !== src) fail('engine source inside the page is not byte-identical to the file');

  fs.writeFileSync(pageFile, page);
  console.log(JSON.stringify({ ok: true, mode, engine: exp.name || null, bytes: Buffer.byteLength(src), lines: src.split('\n').length,
    sha256_16: sha, page: path.basename(pageFile), pageBytes: Buffer.byteLength(page), scriptParses: true, byteIdentical: true }));
}
main();
