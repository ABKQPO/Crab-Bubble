import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { build, transform } from 'esbuild';

const pkg = JSON.parse(fs.readFileSync('./package.json', 'utf8'));
const styleSrc = fs.readFileSync('./src/style.css', 'utf8');
const { code: minCss } = await transform(styleSrc, { loader: 'css', minify: true });

const distDir = path.resolve('./dist');
fs.mkdirSync(distDir, { recursive: true });

const compactLanguages = {
  name: 'compact-languages',
  setup(b) {
    const read = file => JSON.parse(fs.readFileSync(path.join('src/lang', file + '.json'), 'utf8'));
    const tables = { zh_CN: read('zh_CN'), zh_TW: read('zh_TW'), zh_HK: read('zh_HK'), en_US: read('en_US') };
    const keys = Object.keys(tables.zh_CN);
    const pack = values => {
      const sep = ['|', '\t', '\0'].find(c => values.every(v => !v.includes(c)));
      return sep ? JSON.stringify(values.join(sep)) + '.split(' + JSON.stringify(sep) + ')' : JSON.stringify(values);
    };
    b.onLoad({ filter: /[\\/]lang[\\/]\w+\.json$/ }, ({ path: file }) => {
      const name = path.basename(file, '.json'), dict = tables[name];
      if (!dict) return;
      if (Object.keys(dict).length !== keys.length || keys.some(k => typeof dict[k] !== 'string' || !dict[k])) {
        throw new Error('Mismatched locale keys in ' + name);
      }
      const parent = name === 'zh_CN' ? null : name === 'zh_HK' ? 'zh_TW' : 'zh_CN';
      const base = tables[parent];
      const values = pack(keys.map(k => dict[k] === base?.[k] ? '' : dict[k]));
      let contents;
      if (!base) {
        // Consecutive sections share a namespace, especially the advisor reasons.
        const names = pack(keys.map(k => k.replace(/^reason\./, '.')));
        contents = `const out = {}, keys = ${names}, values = ${values};
          for (let i = 0; i < keys.length; i++) {
            const k = keys[i];
            out[k[0] === '.' ? 'reason' + k : k] = values[i];
          }`;
      } else {
        contents = `import base from './${parent}.json' with { type: 'json' };
          const out = {}, values = ${values};
          let i = 0;
          for (const key of Object.keys(base)) out[key] = values[i++] || base[key];`;
      }
      return { loader: 'js', contents: contents + '\nexport default out;' };
    });
  },
};

const compactTemplatePlugin = {
  name: 'compact-template',
  setup(b) {
    b.onLoad({ filter: /[\\/]ui[\\/]template\.js$/ }, async args => {
      const src = await fs.promises.readFile(args.path, 'utf8');
      const compacted = src.replace(
        /(return\s*`)([\s\S]*?)(`;)/,
        (_, head, html, tail) => head + html.replace(/>\s+</g, '><').replace(/\s*\r?\n\s*/g, '') + tail
      );
      return { contents: compacted, loader: 'js' };
    });
  },
};

const readableBanner = `/*
 * CrabHook Adventure v${pkg.version} - Multilingual trainer for Fishing Crab Adventure (https://cubk.cn/rust-adventure/)
 * Desktop: press INS to toggle menu (macOS: Right Shift) | Mobile: tap the crab button
 */
(function __CHA_ENTRY__() {`;

// 1. Readable single-file bundle: dist/CrabHook-Adventure.js
const readableRes = await build({
  entryPoints: ['./src/main.js'],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: false,
  charset: 'utf8',
  write: false,
  banner: { js: readableBanner },
  footer: { js: '})();' },
  define: {
    __STYLE_CSS__: JSON.stringify(styleSrc.trim()),
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
});
const readableBundle = readableRes.outputFiles[0].text;
fs.writeFileSync(path.join(distDir, 'CrabHook-Adventure.js'), readableBundle, 'utf8');

// 2. Minified bundle: dist/CrabHook-Adventure.min.js
const minRes = await build({
  entryPoints: ['./src/main.js'],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: true,
  write: false,
  plugins: [compactTemplatePlugin, compactLanguages],
  charset: 'utf8',
  banner: { js: '(function __CHA_ENTRY__(){' },
  footer: { js: '})();' },
  define: {
    __STYLE_CSS__: JSON.stringify(minCss.trim()),
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
});
const minBundle = minRes.outputFiles[0].text.trim();
fs.writeFileSync(path.join(distDir, 'CrabHook-Adventure.min.js'), minBundle + '\n', 'utf8');

// 3. Userscript (Tampermonkey / Violentmonkey / ScriptCat / Safari Userscripts / Via)
// Uses `@run-at document-start` so CrabHook hooks cleanly during the initial loading screen
// with zero restart and zero overlapping background music.
const userscriptHeader = `// ==UserScript==
// @name         CrabHook Adventure
// @name:zh-CN   钓蟹大冒险 · 冒险助手
// @namespace    https://github.com/Loyisa/CrabHook-Adventure
// @version      ${pkg.version}
// @description  Multilingual trainer for Fishing Crab Adventure (https://cubk.cn/rust-adventure/)
// @homepageURL  https://github.com/Loyisa/CrabHook-Adventure
// @downloadURL  https://github.com/Loyisa/CrabHook-Adventure/releases/latest/download/CrabHook-Adventure.user.js
// @updateURL    https://github.com/Loyisa/CrabHook-Adventure/releases/latest/download/CrabHook-Adventure.user.js
// @match        https://cubk.cn/rust-adventure/*
// @run-at       document-start
// @grant        none
// ==/UserScript==
`;
fs.writeFileSync(
  path.join(distDir, 'CrabHook-Adventure.user.js'),
  userscriptHeader + '\n' + minBundle + '\n',
  'utf8'
);

// 4. Bookmarklet (gzip + Base64 self-extracting via native DecompressionStream)
const gzB64 = zlib.gzipSync(Buffer.from(minBundle, 'utf8'), { level: 9 }).toString('base64');
const bookmarkletJs = `void(new Response(new Blob([Uint8Array.from(atob('${gzB64}'),c=>c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).text().then(s=>Function(s)()))`;
const bookmarkletUrl = 'javascript:' + encodeURI(bookmarkletJs);
if (decodeURIComponent(bookmarkletUrl.slice('javascript:'.length)) !== bookmarkletJs) {
  throw new Error('Bookmarklet URL roundtrip decode mismatch');
}
fs.writeFileSync(path.join(distDir, 'CrabHook-Adventure.bookmarklet.txt'), bookmarkletUrl + '\n', 'utf8');

const files = [
  'CrabHook-Adventure.js',
  'CrabHook-Adventure.min.js',
  'CrabHook-Adventure.user.js',
  'CrabHook-Adventure.bookmarklet.txt',
];
console.log('Build complete:');
for (const name of files) {
  const bytes = fs.statSync(path.join(distDir, name)).size;
  console.log(`  dist/${name.padEnd(36)} ${(bytes / 1024).toFixed(2)} KB (${bytes} B)`);
}
