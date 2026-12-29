import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';

import { bossGroups } from '../src/ui/language.js';
import art from '../src/ui/pick-art.json' with { type: 'json' };
import { renderOverlayHtml } from '../src/ui/template.js';

const distDir = path.resolve('./dist');

function testSyntax(name, code) {
  new vm.Script(code, { filename: name });
  console.log(`  [PASS] syntax valid: ${name} (${code.length} chars)`);
}

async function testMobileIframeForwarding(name, code) {
  let forwarded = null;
  const location = new URL('https://cubk.cn/rust-adventure/');
  const child = {
    src: new URL('?in', location).href,
    isConnected: true,
    contentDocument: {
      location: new URL('?in', location),
      documentElement: {},
      getElementById: () => null,
    },
    contentWindow: { Function: src => () => { forwarded = src; } },
    addEventListener() {},
  };
  const win = {};
  const ctx = {
    window: win,
    top: win,
    console: { log() {}, warn() {}, error() {} },
    matchMedia: () => ({ matches: true }),
    location,
    URL,
    URLSearchParams,
    setTimeout,
    document: {
      readyState: 'complete',
      querySelectorAll: sel => sel === 'iframe[src]' ? [child] : [],
      getElementById: () => null,
    },
  };
  await vm.runInNewContext(code, ctx);
  for (let i = 0; i < 20 && !forwarded; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(typeof forwarded === 'string' && forwarded.length > 1000, `${name} forwards full entry into ?in iframe`);
  assert.ok(forwarded.startsWith('(function __CRAB_BUBBLE_ENTRY__'), `${name} forwarded payload keeps __CRAB_BUBBLE_ENTRY__ wrapper`);
  new vm.Script(forwarded, { filename: `${name}-forwarded` });
  console.log(`  [PASS] mobile ?in iframe forwarding verified: ${name} (${forwarded.length} chars)`);
}


export async function run() {
// 1. Validate all 4 build artifacts
console.log('=== 1. Build Artifacts & Syntax Verification ===');
const pkg = JSON.parse(fs.readFileSync('./package.json', 'utf8'));
const readable = fs.readFileSync(path.join(distDir, 'Crab-Bubble.js'), 'utf8');
const minified = fs.readFileSync(path.join(distDir, 'Crab-Bubble.min.js'), 'utf8');
const userscript = fs.readFileSync(path.join(distDir, 'Crab-Bubble.user.js'), 'utf8');
const bookmarklet = fs.readFileSync(path.join(distDir, 'Crab-Bubble.bookmarklet.txt'), 'utf8').trim();

testSyntax('Crab-Bubble.js', readable);
testSyntax('Crab-Bubble.min.js', minified);
testSyntax('Crab-Bubble.user.js', userscript);
await testMobileIframeForwarding('Crab-Bubble.js', readable);
await testMobileIframeForwarding('Crab-Bubble.min.js', minified);

assert.equal(pkg.displayName, 'Crab-Bubble');
assert.equal(pkg.name, pkg.displayName.toLowerCase());
assert.equal(pkg.homepage, 'https://github.com/ABKQPO/Crab-Bubble');
const metadata = new Map(Array.from(userscript.matchAll(/^\/\/ @(\S+) +(.+)$/gm), m => [m[1], m[2]]));
for (const field of ['name', 'name:en']) {
  assert.equal(metadata.get(field), pkg.displayName, 'userscript @' + field);
}
for (const tag of ['zh', 'zh-CN', 'zh-TW', 'zh-HK', 'zh-Hans', 'zh-Hant']) {
  assert.equal(metadata.get('name:' + tag), '蟹泡', 'userscript @name:' + tag);
}
for (const field of ['namespace', 'homepageURL']) assert.equal(metadata.get(field), pkg.homepage);
for (const field of ['downloadURL', 'updateURL']) {
  assert.equal(metadata.get(field), `${pkg.homepage}/releases/latest/download/${pkg.displayName}.user.js`);
}
assert.deepEqual([...userscript.matchAll(/^\/\/ @match +(.+)$/gm)].map(m => m[1]), [
  'https://cubk.cn/rust-adventure', 'https://cubk.cn/rust-adventure/*',
]);
assert.ok(userscript.includes('@run-at       document-start'), 'userscript @run-at document-start');
assert.ok(userscript.includes(`@version      ${pkg.version}`), 'userscript @version matches package.json');
assert.ok(readable.includes(`version: "${pkg.version}"`), 'readable bundle injects package.json version');
assert.ok(minified.includes(`version:"${pkg.version}"`), 'minified bundle injects package.json version');
const overlayHtml = renderOverlayHtml('', pkg.version);
assert.ok(
  overlayHtml.includes(`id="tt">蟹泡 v${pkg.version}</span>`),
  'overlay template header displays version'
);
assert.ok(overlayHtml.includes('id="boss-sel"'), 'overlay contains the live boss picker');
const bosses = bossGroups({
  chapters: { ops: { line: 'Native Ops' } },
  enemyName: id => 'Native ' + id,
  purge: 'Native purge title',
});
assert.equal(new Set(bosses.flatMap(group => group.options.map(o => o.id))).size, 28);
const fourth = bosses.find(g => g.label === 'four').options;
assert.deepEqual(fourth.map(o => o.id), ['gradle', 'conductor', 'reviewer', 'frontend', 'leader', 'ceo', 'mech']);
const icons = fourth.map(o => art['boss-sel'][o.id]);
assert.equal(new Set(icons).size, fourth.length, 'each chapter four encounter has its own icon');
assert.ok(!icons.includes(art['boss-sel'].alameda), 'Alameda has a separate portrait');
const relicIcons = Object.values(art['relic-sel']);
assert.equal(new Set(relicIcons).size, 59, 'all relics including chapter four have distinct icons');
for (const icon of [...icons, art['boss-sel'].alameda, ...relicIcons]) {
  assert.match(icon, /^data:image\/webp;base64,UklGR/);
  const data = Buffer.from(icon.split(',')[1], 'base64');
  assert.equal(data.toString('ascii', 8, 12), 'WEBP');
  assert.equal(data.readUInt32LE(4) + 8, data.length);
  assert.ok(userscript.includes(icon), 'icon is included in the userscript');
}
assert.deepEqual(bosses.find(g => g.label === 'Native Ops').options, [
  { id: 'faith', name: 'Native faith' },
  { id: 'captain', name: 'Native captain' },
  { id: 'lawyer', name: 'Native lawyer' },
  { id: 'purge', name: 'Native purge title' },
]);
assert.ok(
  readable.includes('if (document.hidden) return;') && /document\.addEventListener\(["']visibilitychange["']/.test(readable),
  'overlay skips background-tab refresh ticks and refreshes on visibilitychange'
);
assert.ok(
  overlayHtml.includes(`id="wm" title="蟹泡 v${pkg.version}"`),
  'watermark renders version tag from package.json'
);
assert.ok(bookmarklet.startsWith('javascript:void('), 'bookmarklet prefix');
const decodedBm = decodeURIComponent(bookmarklet.slice('javascript:'.length));
const b64Match = decodedBm.match(/atob\('([^']+)'\)/);
assert.ok(b64Match, 'bookmarklet base64 payload');
const inflated = zlib.gunzipSync(Buffer.from(b64Match[1], 'base64')).toString('utf8');
assert.equal(inflated.trim(), minified.trim(), 'bookmarklet gunzip matches min.js');
console.log(`  [PASS] bookmarklet gzip roundtrip (${bookmarklet.length} chars)`);

}
