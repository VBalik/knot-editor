#!/usr/bin/env node
// inline.js — пересадка ядра ROD в страницу приложения.
//   node test/rodlab/inline.js <engine.js> <page.html> [--warn-only] [--check]
// Заменяет (в первый раз — вставляет перед баннером «ЧАСТЬ C — ФИЗИКА РЕЛАКСАЦИИ») блок между метками
// /*ROD-ENGINE-BEGIN*/ и /*ROD-ENGINE-END*/ на
//   const makeRod=(function(){ "use strict"; const module={exports:{}}; <исходник ядра как есть> ; return module.exports.makeRod; })();
// Исходник ядра не меняется ни на байт (проверяется обратным чтением), поэтому победителя турнира можно
// пересадить одной командой. Отказ: в исходнике есть require( , process. , </script , сами метки; обёртка или
// страница после вставки не разбираются (в строгом режиме — как в главном потоке и на стенде, и в нестрогом —
// как внутри воркера, где "use strict" страницы уже не директива); ядро не отдаёт makeRod.
// Запреты INTEGRATION.md п. 2 (ядро детерминировано и работает в воркере без DOM): вне комментариев и строк не должно быть
// Math.random, performance, Date, document, window, THREE — отказ с номерами строк. Ключ --warn-only заменяет этот отказ
// предупреждением (тоже с номерами строк); --check только проверяет исходник и страницу, ничего не записывая.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BEGIN = '/*ROD-ENGINE-BEGIN*/', END = '/*ROD-ENGINE-END*/';
const BANNER = 'ЧАСТЬ C — ФИЗИКА РЕЛАКСАЦИИ';
const HEAD = 'const makeRod=(function(){ "use strict"; const module={exports:{}};\n';
const TAIL = '\n; return module.exports.makeRod; })();\n';

function fail(msg) { console.error('inline.js: ' + msg); process.exit(1); }

// Исходник без комментариев и без содержимого строк (длина и переводы строк сохранены — номера строк те же).
// Регулярные выражения распознаются по предыдущему значащему символу; шаблонные строки гасятся целиком вместе с ${…}.
function maskSource(src) {
  const out = src.split(''); const n = src.length; let i = 0, prev = '';
  const blank = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== '\n') out[k] = ' '; };
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { let j = src.indexOf('\n', i); if (j < 0) j = n; blank(i, j); i = j; continue; }
    if (c === '/' && d === '*') { let j = src.indexOf('*/', i + 2); j = j < 0 ? n : j + 2; blank(i, j); i = j; continue; }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1; while (j < n && src[j] !== c) { if (src[j] === '\\') j++; else if (c !== '`' && src[j] === '\n') break; j++; }
      blank(i + 1, Math.min(j, n)); i = Math.min(j + 1, n); prev = c; continue;
    }
    if (c === '/' && (prev === '' || '(,=:[!&|?{};+-*%<>~^'.indexOf(prev) >= 0 || /\b(return|typeof|case|in|of|do|else)$/.test(src.slice(Math.max(0, i - 10), i).trimEnd()))) {   // литерал регулярного выражения
      let j = i + 1, cls = false; while (j < n && src[j] !== '\n') { const e = src[j]; if (e === '\\') j++; else if (e === '[') cls = true; else if (e === ']') cls = false; else if (e === '/' && !cls) break; j++; }
      blank(i + 1, Math.min(j, n)); i = Math.min(j + 1, n); prev = '/'; continue;
    }
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return out.join('');
}
const FORBIDDEN = [['Math.random', /\bMath\s*\.\s*random\b/g], ['performance', /\bperformance\b/g], ['Date', /\bDate\b/g], ['document', /\bdocument\b/g], ['window', /\bwindow\b/g], ['THREE', /\bTHREE\b/g]];
function forbiddenUse(src) {   // [{name, line, text}] — обращения к запрещённым именам вне комментариев и строк
  const code = maskSource(src), lines = src.split('\n'), found = [];
  for (const [name, re] of FORBIDDEN) { re.lastIndex = 0; let m; while ((m = re.exec(code))) { if (code[m.index - 1] === '.') continue;   // свойство объекта (x.window, o.Date) — не глобальное имя
    const line = code.slice(0, m.index).split('\n').length; found.push({ name, line, text: lines[line - 1].trim().slice(0, 100) }); } }
  return found.sort((a, b) => a.line - b.line);
}

function main() {
  const flags = process.argv.slice(2).filter(a => a.startsWith('--')), [engFile, pageFile] = process.argv.slice(2).filter(a => !a.startsWith('--'));
  const warnOnly = flags.includes('--warn-only'), checkOnly = flags.includes('--check');
  if (!engFile || !pageFile) fail('usage: node test/rodlab/inline.js <engine.js> <page.html> [--warn-only] [--check]');
  const src = fs.readFileSync(engFile, 'utf8');
  let page = fs.readFileSync(pageFile, 'utf8');

  // --- запреты на исходник ядра ---
  const bad = [];
  if (src.indexOf('require(') >= 0) bad.push('require(');
  if (src.indexOf('process.') >= 0) bad.push('process.');
  if (/<\/script/i.test(src)) bad.push('</script');
  if (src.indexOf(BEGIN) >= 0 || src.indexOf(END) >= 0) bad.push('ROD-ENGINE marker');
  if (bad.length) fail('engine source refused, it contains: ' + bad.join(', '));
  const forb = forbiddenUse(src);   // Math.random / performance / Date / document / window / THREE вне комментариев и строк
  if (forb.length) {
    const list = forb.map(f => '  ' + path.basename(engFile) + ':' + f.line + '  ' + f.name + '   | ' + f.text).join('\n');
    if (!warnOnly) fail('engine source refused: forbidden globals outside comments (INTEGRATION.md, п. 2; --warn-only to override):\n' + list);
    console.error('inline.js: WARNING — forbidden globals outside comments (INTEGRATION.md, п. 2):\n' + list);
  }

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

  if (!checkOnly) fs.writeFileSync(pageFile, page);
  console.log(JSON.stringify({ ok: true, mode: checkOnly ? 'check (' + mode + ', not written)' : mode, forbidden: forb.length, engine: exp.name || null, bytes: Buffer.byteLength(src), lines: src.split('\n').length,
    sha256_16: sha, page: path.basename(pageFile), pageBytes: Buffer.byteLength(page), scriptParses: true, byteIdentical: true }));
}
main();
