import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { build, transform } from 'esbuild';
import { catalogs, tags } from './src/lang/index.js';

const pkg = JSON.parse(fs.readFileSync('./package.json', 'utf8'));
const { displayName, homepage } = pkg;
const styleSrc = fs.readFileSync('./src/style.css', 'utf8');
const { code: minCss } = await transform(styleSrc, { loader: 'css', minify: true });

const distDir = path.resolve('./dist');
fs.mkdirSync(distDir, { recursive: true });

const files = [];
function writeArtifact(suffix, contents) {
  const name = displayName + '.' + suffix;
  fs.writeFileSync(path.join(distDir, name), contents, 'utf8');
  files.push(name);
}

const compactLanguages = {
  name: 'compact-languages',
  setup(b) {
    const tables = catalogs;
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
 * ${displayName} v${pkg.version} - ${pkg.description}
 * Desktop: press INS to toggle menu (macOS: Right Shift) | Mobile: tap the crab button
 */
(function __CRAB_BUBBLE_ENTRY__() {`;

// 1. Readable single-file bundle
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
writeArtifact('js', readableBundle);

// 2. Minified bundle
const minRes = await build({
  entryPoints: ['./src/main.js'],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: true,
  write: false,
  plugins: [compactTemplatePlugin, compactLanguages],
  charset: 'utf8',
  banner: { js: '(function __CRAB_BUBBLE_ENTRY__(){' },
  footer: { js: '})();' },
  define: {
    __STYLE_CSS__: JSON.stringify(minCss.trim()),
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
});
const minBundle = minRes.outputFiles[0].text.trim();
writeArtifact('min.js', minBundle + '\n');

// 3. Userscript (Tampermonkey / Violentmonkey / ScriptCat / Safari Userscripts / Via)
const download = `${homepage}/releases/latest/download/${displayName}.user.js`;
const nameLocales = { ...tags, zh: 'zh_CN', 'zh-Hans': 'zh_CN', 'zh-Hant': 'zh_TW' };
const localizedNames = Object.entries(nameLocales)
  .map(([lang, locale]) => `// ${('@name:' + lang).padEnd(14)}${catalogs[locale]['ui.app_name']}`)
  .join('\n');
const userscriptHeader = `// ==UserScript==
// @name         ${displayName}
${localizedNames}
// @namespace    ${homepage}
// @version      ${pkg.version}
// @description  ${pkg.description}
// @description:zh     《钓蟹大冒险》多语言游戏修改器
// @description:zh-CN  《钓蟹大冒险》多语言游戏修改器
// @description:zh-TW  《釣蟹大冒險》多語言遊戲修改器
// @description:zh-HK  《釣蟹大冒險》多語言遊戲修改器
// @homepageURL  ${homepage}
// @downloadURL  ${download}
// @updateURL    ${download}
// @match        https://cubk.cn/rust-adventure
// @match        https://cubk.cn/rust-adventure/*
// @run-at       document-start
// @grant        none
// ==/UserScript==
`;
writeArtifact('user.js', userscriptHeader + '\n' + minBundle + '\n');

// 4. Bookmarklet (gzip + Base64 self-extracting via native DecompressionStream)
const gzB64 = zlib.gzipSync(Buffer.from(minBundle, 'utf8'), { level: 9 }).toString('base64');
const bookmarkletJs = `void(new Response(new Blob([Uint8Array.from(atob('${gzB64}'),c=>c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).text().then(s=>Function(s)()))`;
const bookmarkletUrl = 'javascript:' + encodeURI(bookmarkletJs);
if (decodeURIComponent(bookmarkletUrl.slice('javascript:'.length)) !== bookmarkletJs) {
  throw new Error('Bookmarklet URL roundtrip decode mismatch');
}
writeArtifact('bookmarklet.txt', bookmarkletUrl + '\n');

console.log('Build complete:');
for (const name of files) {
  const bytes = fs.statSync(path.join(distDir, name)).size;
  console.log(`  dist/${name.padEnd(36)} ${(bytes / 1024).toFixed(2)} KB (${bytes} B)`);
}
