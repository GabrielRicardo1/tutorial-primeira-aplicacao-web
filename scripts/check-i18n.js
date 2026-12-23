// Confere os dicionários de idioma e procura texto visível que ficou fora deles.
// Uso: node scripts/check-i18n.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const publicDir = path.join(__dirname, '..', 'public');
const problems = [];

function loadDicts() {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  for (const file of ['pt-BR.js', 'en.js']) {
    vm.runInContext(fs.readFileSync(path.join(publicDir, 'i18n', file), 'utf8'), sandbox);
  }
  return sandbox.window.I18N_DICTS;
}

function placeholders(text) {
  return (text.match(/\{\w+\}/g) || []).sort().join(',');
}

function listFiles(dir, ext) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'i18n' ? [] : listFiles(full, ext);
    return entry.name.endsWith(ext) ? [full] : [];
  });
}

const dicts = loadDicts();
const pt = dicts['pt-BR'];
const en = dicts.en;

// 1. paridade de chaves, valores vazios e placeholders
for (const key of Object.keys(pt)) {
  if (!(key in en)) problems.push(`en: falta a chave ${key}`);
}
for (const key of Object.keys(en)) {
  if (!(key in pt)) problems.push(`en: chave a mais ${key}`);
}
for (const [name, dict] of Object.entries(dicts)) {
  for (const [key, value] of Object.entries(dict)) {
    if (typeof value !== 'string' || !value.trim()) problems.push(`${name}: valor vazio em ${key}`);
  }
}
for (const key of Object.keys(pt)) {
  if (key in en && placeholders(pt[key]) !== placeholders(en[key])) {
    problems.push(`placeholders diferentes em ${key}`);
  }
}

// textos que podem aparecer fora do dicionário (nomes dos idiomas no seletor e símbolos)
const allowedText = new Set(['PT-BR', 'EN', '|', 'Português (Brasil)', 'English']);
const hasLetters = text => /[A-Za-zÀ-ÿ]/.test(text);
const usedKeys = new Set();

// 2. HTML: texto e atributos visíveis sem data-i18n
const VOID = new Set(['meta', 'link', 'input', 'br', 'img', 'hr', 'source']);
const TEXT_ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];

for (const file of listFiles(publicDir, '.html')) {
  const name = path.relative(publicDir, file);
  const html = fs.readFileSync(file, 'utf8');
  if (!/<html[\s>]/i.test(html)) {
    console.log(`aviso: ${name} não é um documento HTML, ignorado`);
    continue;
  }
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
  const markup = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!doctype[^>]*>/i, '')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '<$1></$1>');

  const stack = [];
  const token = /<(\/?)([a-zA-Z][\w-]*)([^>]*)>|([^<]+)/g;
  let m;
  while ((m = token.exec(markup))) {
    const [, closing, tag, attrs, text] = m;
    if (text !== undefined) {
      const clean = text.trim();
      const parent = stack[stack.length - 1];
      if (clean && hasLetters(clean) && !allowedText.has(clean) && !(parent && parent.translated)) {
        problems.push(`${name}: texto fora do dicionário "${clean.slice(0, 60)}"`);
      }
      continue;
    }
    const lower = tag.toLowerCase();
    if (closing) {
      const idx = stack.map(s => s.tag).lastIndexOf(lower);
      if (idx >= 0) stack.length = idx;
      continue;
    }
    for (const k of attrs.matchAll(/data-i18n(?:-[\w-]+)?="([^"]+)"/g)) usedKeys.add(k[1]);
    for (const attr of TEXT_ATTRS) {
      const value = new RegExp(`\\s${attr}="([^"]*)"`).exec(attrs);
      if (value && hasLetters(value[1]) && !allowedText.has(value[1]) && !attrs.includes(`data-i18n-${attr}=`)) {
        problems.push(`${name}: atributo ${attr} fora do dicionário "${value[1]}"`);
      }
    }
    if (lower === 'meta' && /name="description"/.test(attrs) && !attrs.includes('data-i18n-content=')) {
      problems.push(`${name}: meta description fora do dicionário`);
    }
    if (!VOID.has(lower) && !attrs.trim().endsWith('/')) {
      stack.push({ tag: lower, translated: /\sdata-i18n="/.test(attrs) });
    }
  }
  if (!/<title\b[^>]*data-i18n="/.test(markup)) problems.push(`${name}: <title> fora do dicionário`);
  if (!/data-lang-toggle/.test(markup)) problems.push(`${name}: página sem o seletor de idioma`);
  scripts.forEach(code => checkScript(name, code));
}

// 3. JS: mensagens literais em alert/prompt/confirm e chaves usadas em I18n.t
function checkScript(name, code) {
  for (const k of code.matchAll(/I18n\.t\(\s*'([^']+)'/g)) usedKeys.add(k[1]);
  for (const k of code.matchAll(/data-i18n="([^"]+)"/g)) usedKeys.add(k[1]);
  for (const call of code.matchAll(/\b(alert|prompt|confirm)\(\s*(['"`])([^'"`]*)/g)) {
    if (hasLetters(call[3])) problems.push(`${name}: ${call[1]} com texto fixo "${call[3]}"`);
  }
  for (const set of code.matchAll(/\.(textContent|innerText|innerHTML)\s*=\s*(['"`])([^'"`$<]*)/g)) {
    if (hasLetters(set[3])) problems.push(`${name}: ${set[1]} com texto fixo "${set[3]}"`);
  }
}

for (const file of listFiles(publicDir, '.js')) {
  if (path.basename(file) === 'i18n.js') continue;
  checkScript(path.relative(publicDir, file), fs.readFileSync(file, 'utf8'));
}

for (const key of usedKeys) {
  if (!(key in pt)) problems.push(`chave usada e não definida: ${key}`);
}

if (problems.length) {
  problems.forEach(p => console.log(`ERRO ${p}`));
  console.log(`\n${problems.length} problema(s) encontrado(s)`);
  process.exit(1);
}
console.log(`ok: ${Object.keys(pt).length} chaves em pt-BR e en, nenhum texto fora do dicionário`);
