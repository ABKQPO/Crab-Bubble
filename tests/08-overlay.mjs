import assert from 'node:assert/strict';
import vm from 'node:vm';
import { patchGameCode } from '../src/loader/patcher.js';
import { CFG_KEY, LOCALE_KEY, DEFAULT_CFG, loadCfg, saveCfg, PROTECT_KEYS, readPreference, writePreference } from '../src/config.js';
import { installHooks } from '../src/runtime/hooks.js';
import { renderOverlayHtml } from '../src/ui/template.js';
import { beginResize, panelSize } from '../src/ui/gestures.js';
import { statusPlacement } from '../src/ui/statusBar.js';
import { onTitleScreen } from '../src/ui/saves.js';
import { msgAt } from '../src/lang/index.js';

function testSettings() {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
    },
  });
  try {
    assert.equal(CFG_KEY, 'crab-bubble-cfg-v1');
    assert.equal(LOCALE_KEY, 'crab-bubble-locale');
    assert.equal(loadCfg().noAds, false);
    assert.equal(loadCfg().menuWidth, 0);
    assert.equal(loadCfg().menuHeight, 0);
    assert.equal(loadCfg().statusGameX, -1);
    assert.equal(loadCfg().statusHomeY, -1);
    data.set('crabhook-adv-cfg-v1', '{"noShake":true,"noJunk":true}');
    data.set('crab-hook-locale', 'zh-HK');
    data.set('crab-lang', 'zh-TW');
    assert.equal(readPreference(LOCALE_KEY), 'zh-HK');
    assert.equal(data.get(LOCALE_KEY), 'zh-HK');
    writePreference(LOCALE_KEY, 'en');
    assert.equal(readPreference(LOCALE_KEY), 'en');
    assert.equal(data.get('crab-lang'), 'zh-TW');
    const cfg = loadCfg();
    assert.equal(cfg.noAds, true);
    assert.equal(JSON.parse(data.get(CFG_KEY)).noJunk, true);
    cfg.noAds = false;
    Object.assign(cfg, panelSize(450, 315));
    Object.assign(cfg, { statusHomeX: 0, statusHomeY: 1, statusGameX: 0.44, statusGameY: 0.25 });
    saveCfg(cfg);
    assert.deepEqual(loadCfg(), cfg, 'home and game status positions survive reload independently');
    assert.equal(loadCfg().menuWidth, 450);
    assert.equal(loadCfg().menuHeight, 315);
    assert.equal(loadCfg().noAds, false);
    assert.equal(loadCfg().noJunk, true);
    assert.equal('noShake' in JSON.parse(data.get(CFG_KEY)), false);
    data.set(CFG_KEY, '{"noShake":true,"noAds":false}');
    assert.equal(loadCfg().noAds, false);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  }
}

function testStatusBar() {
  const view = { left: -16, top: -14, width: 1400, height: 860 };
  const slot = { left: 400, right: 1084, center: 19, edge: 1368, bottom: 38 };
  const anchored = statusPlacement(view, slot, 240, 38, -1, -1);
  assert.equal(anchored.left + view.left + 6 + 240, slot.right);
  assert.equal(anchored.top + view.top + 6, 0);
  assert.equal(anchored.scale, 1);
  assert.deepEqual(statusPlacement(view, slot, 240, 38, 1.1, 0), anchored);
  const busy = { ...slot, left: slot.right - 60 };
  const below = statusPlacement(view, busy, 240, 38, -1, -1);
  assert.ok(below.top + view.top + 6 > slot.bottom, 'wrap under the buttons when relics take up the row');
  for (const width of [1400, 844, 215]) {
    const saved = statusPlacement({ ...view, width }, busy, 240, 38, 1, 0.5);
    assert.equal(saved.left, saved.rangeX);
    assert.equal(saved.top, saved.rangeY / 2);
    assert.ok(saved.left + 240 * saved.scale + 12 <= width);
  }
  const elements = {};
  const title = () => onTitleScreen({ getElementById: id => elements[id] });
  assert.equal(title(), false);
  elements.home = { matches: selector => selector.includes('#home.layer.front') };
  assert.equal(title(), true);
  elements.map = {};
  assert.equal(title(), false);
  delete elements.map;
  elements.home = { matches: () => false };
  assert.equal(title(), false, 'home settings are not the title screen');
  delete elements.home;
  elements.ide = { matches: selector => selector.includes('#ide.layer') };
  assert.equal(title(), true);
  elements.battle = {};
  assert.equal(title(), false);
}

function testResizeFrames() {
  const frames = new Map(), calls = [];
  let id = 0;
  const viewport = { innerWidth: 800, innerHeight: 600, cancelAnimationFrame: key => frames.delete(key) };
  const panel = {
    ownerDocument: { defaultView: viewport },
    offsetWidth: 400, offsetHeight: 300, offsetLeft: 80, offsetTop: 60,
  };
  const frame = fn => {
    frames.set(++id, fn);
    return id;
  };
  const start = () => beginResize(panel, frame, (size, commit) => calls.push([size, commit]));
  const drag = start();
  for (let i = 1; i <= 100; i++) drag.move(i, i);
  assert.equal(frames.size, 1);
  assert.equal(calls.length, 0);
  frames.get(id)();
  frames.delete(id);
  assert.deepEqual(calls.pop(), [{ menuWidth: 500, menuHeight: 400 }, false]);
  drag.move(150, 125);
  drag.finish(500, 400);
  assert.equal(frames.size, 0, 'release cancels the pending frame');
  assert.deepEqual(calls.pop(), [{ menuWidth: 714, menuHeight: 534 }, true]);
  const interrupted = start();
  interrupted.move(-180, -100);
  interrupted.finish();
  assert.equal(frames.size, 0);
  assert.deepEqual(calls, [[{ menuWidth: 340, menuHeight: 240 }, true]]);
}

async function testAdRules() {
  class Battle {
    ch4 = true;
    energy = 1;
    hp = 10;
    events = [];
    shake() {
      if (this.energy) this.energy--;
      else this.hp -= 2;
      this.events.push('ad');
      return true;
    }
    popups() {
      this.events.push('popup');
    }
    add(id) {
      this.events.push(id);
    }
  }
  class View {
    async show(ev) {
      return ev.type;
    }
  }
  const b = new Battle();
  const bv = new View();
  bv.b = b;
  const state = { run: {}, bv };
  const cfg = { ...DEFAULT_CFG };
  const room = {};
  installHooks({ cfg }, { BattleEngine: Battle, BattleView: View, STATE: state, ONLINE_STATE: room });

  cfg.noAds = true;
  assert.equal(b.shake(), false);
  assert.equal(b.energy, 1);
  b.energy = 0;
  assert.equal(b.shake(), false);
  assert.equal(b.hp, 10);
  assert.deepEqual(b.events, []);
  assert.equal(await bv.show({ type: 'ad' }), undefined);
  assert.equal(await bv.show({ type: 'ready' }), 'ready');
  b.popups();
  b.add('dirty_ad');
  assert.deepEqual(b.events, ['popup', 'dirty_ad'], 'separate popup and Junk rules');
  cfg.noAds = false;
  cfg.noPopups = cfg.noJunk = true;
  assert.equal(b.shake(), true);
  assert.equal(b.hp, 8);
  assert.equal(await bv.show({ type: 'ad' }), 'ad');
  cfg.noAds = true;
  b.ch4 = false;
  assert.equal(b.shake(), true);
  b.ch4 = true;
  for (const [obj, key] of [
    [state.run, 'net'],
    [room, 'room'],
    [b, 'far'],
  ]) {
    obj[key] = true;
    assert.equal(b.shake(), false, key);
    assert.equal(await bv.show({ type: 'ad' }), undefined, key);
    delete obj[key];
  }
}

async function testVendingAds() {
  const fixture = `const shop={__name:"Vending",async watch(){
    if(busy.value||stock.off)return;busy.value=!0,sound("click");let seen=(meta.ads||[]);
    try{
      play();
      meta.ads=[...seen,1],stock.off=rates[Math.floor(Math.random()*rates.length)],view.shot.off(stock.off),sound("chest"),view.hud(),await view.shot.fill(items.value)
    }finally{await view.shot.focus(null),sync(),busy.value=!1}}
  };watch=shop.watch;`;
  const patch = raw => patchGameCode(raw, 'https://example.org/').code;
  for (const other of [fixture.replace('Vending', 'Cinema'), fixture.replace('shot.fill', 'shot.update')]) {
    assert.ok(!patch(other).includes('_shouldBlockAds'), 'leave unrelated or changed handlers alone');
  }

  const H = { cfg: { ...DEFAULT_CFG }, _attach() {} };
  const state = { run: {}, bv: { b: {} } };
  const online = {};
  installHooks(H, { STATE: state, ONLINE_STATE: online });
  const calls = [];
  const ctx = {
    window: { __CRAB_BUBBLE__: H },
    stock: {}, busy: { value: false }, meta: { ads: [] }, items: { value: 'prices' },
    rates: [9, 8.5, 5], Math: { floor: Math.floor, random: () => 0.5 },
    sound: name => calls.push(name), play: () => calls.push('play'), sync: () => calls.push('sync'),
    view: {
      hud: () => calls.push('hud'),
      shot: { off: n => calls.push(n), fill: items => calls.push(items), focus: () => calls.push('focus') },
    },
  };
  vm.runInNewContext(patch(fixture), ctx);
  H.cfg.noAds = true;
  ctx.busy.value = true;
  await ctx.watch();
  assert.deepEqual(calls, []);
  ctx.busy.value = false;
  await Promise.all([ctx.watch(), ctx.watch()]);
  await ctx.watch();
  assert.deepEqual(calls, ['click', 8.5, 'chest', 'hud', 'prices', 'sync']);
  assert.deepEqual(ctx.meta.ads, []);
  assert.equal(ctx.busy.value, false);

  for (const [obj, key] of [[state.run, 'net'], [online, 'room'], [state.bv.b, 'far'], [H.cfg, 'noAds']]) {
    calls.length = 0;
    ctx.stock.off = 0;
    obj[key] = key !== 'noAds';
    await ctx.watch();
    assert.equal(calls.includes('play'), key === 'noAds', key);
    delete obj[key];
  }
  assert.equal(ctx.meta.ads.length, 1);
  H.cfg.noAds = true;
  ctx.stock.off = 0;
  ctx.view.shot.fill = async () => { throw new Error('refresh failed'); };
  await assert.rejects(ctx.watch(), /refresh failed/);
  assert.equal(ctx.busy.value, false);
  assert.equal(ctx.stock.off, 8.5);
}

export async function run() {
  console.log('\n=== 8. Overlay, locale data and ad rules ===');
  const html = renderOverlayHtml('');
  const header = html.slice(html.indexOf('class="panelBody"'), html.indexOf('class="content"'));
  assert.deepEqual([...header.matchAll(/data-t="(\w+)"/g)].map(m => m[1]),
    ['combat', 'effect', 'deck', 'library', 'run', 'agi', 'misc'], 'all tabs sit outside the scrolling content');
  assert.match(html, /id="resizeGrip"[^>]+aria-label=/);
  assert.match(html, /id="resetStatus">重置当前界面的状态栏位置/);
  assert.deepEqual(panelSize(-10, 95), { menuWidth: 340, menuHeight: 240 });
  assert.deepEqual(panelSize(390.6, 901, 420, 550), { menuWidth: 391, menuHeight: 550 });
  assert.deepEqual(panelSize(912, 320, 510, 700), { menuWidth: 510, menuHeight: 320 });
  assert.ok(PROTECT_KEYS.has('crab-save-4'));
  assert.equal(html.match(/data-c="noAds"/g)?.length, 1);
  assert.doesNotMatch(html, /data-solo|coop-bar/);
  assert.match(html, /data-p="combat"[^]*?data-c="noAds"><span>屏蔽广告<\/span>/);
  assert.equal(msgAt('ui.no_ads', 'en_US'), 'No Ads');
  testSettings();
  testStatusBar();
  testResizeFrames();
  await testAdRules();
  await testVendingAds();
  console.log('  [PASS] status placement, title screens, config migration, ad costs, queued ads, vending discounts and independent toggles');
}
