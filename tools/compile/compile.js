#!/usr/bin/env node
// Panel precompilado (wave 3). index.html sigue siendo la fuente: este script toma el JSX de
// <script type="text/x-cacusa-jsx" id="app-src">, lo compila con @babel/preset-react (clásico,
// React.createElement) y lo minifica con terser en app.compiled.js. La 1.ª línea es
//   /*cacusa-hash:<sha256 del JSX>*/
// El arranque de index.html baja el archivo como texto, calcula el mismo hash del JSX que tiene
// adentro y SOLO lo ejecuta si coincide (como script clásico, mismo alcance global que con Babel);
// si no (compilado viejo, falta, falla), compila en el navegador con Babel Standalone como antes.
// Así un app.compiled.js atrasado nunca corre código viejo.
//
// También mantiene al día los hashes 'sha256-…' del CSP para los <script> en línea de index.html
// (el CSP ya no permite 'unsafe-inline' en scripts). Si cambias uno de esos scripts chicos, corre:
//   cd tools/compile && npm ci && node compile.js
// (lo corre solo el workflow .github/workflows/compile.yml en cada push a main que toque index.html).
//
// Uso: node compile.js [--check]   (--check: no escribe; sale con 1 si algo está desactualizado)
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const babel = require('@babel/core');
const { minify } = require('terser');

const ROOT = path.resolve(__dirname, '..', '..');
const HTML = path.join(ROOT, 'index.html');
const OUT = path.join(ROOT, 'app.compiled.js');
const CHECK = process.argv.includes('--check');

const sha256hex = s => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const sha256b64 = s => crypto.createHash('sha256').update(s, 'utf8').digest('base64');

function jsxSource(html) {
  const m = html.match(/<script type="text\/x-cacusa-jsx" id="app-src">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('No encontré <script type="text/x-cacusa-jsx" id="app-src"> en index.html');
  return m[1].replace(/\r\n?/g, '\n'); // el parser HTML normaliza los saltos igual
}
// Hashes CSP de los <script> en línea ejecutables (sin src y sin type, o type JS).
function inlineScriptHashes(html) {
  const out = [];
  const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(html))) {
    const attrs = m[1] || '';
    if (/\ssrc\s*=/.test(attrs)) continue;
    const t = (attrs.match(/\stype\s*=\s*"([^"]*)"/) || [])[1];
    if (t && !/^(text|application)\/(java|ecma)script$|^module$/i.test(t)) continue;
    out.push("'sha256-" + sha256b64(m[2].replace(/\r\n?/g, '\n')) + "'");
  }
  return out;
}
function fixCsp(html) {
  const hashes = inlineScriptHashes(html);
  return html.replace(/(<meta http-equiv="Content-Security-Policy" content="[^"]*script-src )([^;"]*)/, (all, pre, list) => {
    const kept = list.split(/\s+/).filter(x => x && !/^'sha256-/.test(x) && x !== "'unsafe-inline'");
    // 'self' primero, después los hashes, después el resto (blob:, wasm, CDNs)
    const self = kept.filter(x => x === "'self'"), rest = kept.filter(x => x !== "'self'");
    return pre + [...self, ...hashes, ...rest].join(' ');
  });
}

(async () => {
  const html = fs.readFileSync(HTML, 'utf8');
  const src = jsxSource(html);
  const hash = sha256hex(src);
  const t0 = Date.now();
  const out = babel.transformSync(src, {
    babelrc: false, configFile: false, sourceType: 'script', comments: false, compact: false,
    presets: [['@babel/preset-react', { runtime: 'classic' }]],
    filename: 'index.jsx',
  });
  // toplevel:false (default): los nombres globales (funciones y const de arriba) no se renombran.
  const min = await minify(out.code, { ecma: 2020, compress: { passes: 1 }, mangle: true, format: { comments: false } });
  if (!min.code) throw new Error('terser no devolvió código');
  const compiled = '/*cacusa-hash:' + hash + '*/\n/* Generado por tools/compile/compile.js desde index.html — no editar a mano. */\n' + min.code + '\n';
  const htmlFixed = fixCsp(html);
  const prev = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  const prevHash = (prev.match(/^\/\*cacusa-hash:([0-9a-f]{64})\*\//) || [])[1];
  const stale = prevHash !== hash, cspStale = htmlFixed !== html;
  console.log(`JSX ${(src.length / 1024).toFixed(0)} KB → app.compiled.js ${(compiled.length / 1024).toFixed(0)} KB (${Date.now() - t0} ms), hash ${hash.slice(0, 12)}…`);
  if (CHECK) {
    if (stale) console.log('app.compiled.js desactualizado');
    if (cspStale) console.log('CSP de index.html desactualizado (hashes de scripts en línea)');
    process.exit(stale || cspStale ? 1 : 0);
  }
  if (stale) fs.writeFileSync(OUT, compiled);
  if (cspStale) fs.writeFileSync(HTML, htmlFixed);
  console.log(stale ? 'app.compiled.js actualizado' : 'app.compiled.js ya estaba al día', cspStale ? '· CSP actualizado' : '· CSP al día');
})().catch(e => { console.error(e && e.stack || e); process.exit(1); });
