/*
 * Crab-Bubble - Multilingual trainer for Fishing Crab Adventure (https://cubk.cn/rust-adventure/)
 * Desktop: press INS to toggle menu (macOS: Right Shift) | Mobile: tap the crab button
 */
/* global __CRAB_BUBBLE_ENTRY__, __STYLE_CSS__, __APP_VERSION__ */

import { msg } from './lang/index.js';
import { loadCfg, saveCfg } from './config.js';
import { bootPatchedGame, handleMobileOuterShell } from './loader/boot.js';
import { attachCrabBubbleBridge } from './runtime/bridge.js';
import { mountOverlay } from './ui/overlay.js';

(async function main() {
  'use strict';

  if (window.__CRAB_BUBBLE__?._mounted) {
    window.__CRAB_BUBBLE__.toggleUI(true);
    console.log(msg('ui.opened'));
    return;
  }
  if (window.__CRAB_BUBBLE__?._loading) return;

  const getEntrySource = () =>
    typeof __CRAB_BUBBLE_ENTRY__ === 'function' ? '(' + __CRAB_BUBBLE_ENTRY__.toString() + ')()' : null;

  if (await handleMobileOuterShell(getEntrySource)) return;

  if (window.__CRAB_BUBBLE__?._mounted || window.__CRAB_BUBBLE__?._loading) return;
  const cfg = loadCfg();
  const persistCfg = () => saveCfg(cfg);

  let rtApi = null;
  let ui = null;

  const hack = {
    _loading: true,
    _mounted: false,
    cfg,
    _attach(symbols) {
      attachCrabBubbleBridge(hack, symbols);
    },
    _bind(api) {
      rtApi = api;
      api.applySpeed(cfg.speedMult);
      ui?.sync(true);
    },
    toggleUI(force) {
      if (!ui?.menuWin) return;
      cfg.menuOpen = typeof force === 'boolean' ? force : !cfg.menuOpen;
      ui.menuWin.style.display = cfg.menuOpen ? 'block' : 'none';
      persistCfg();
    },
  };
  window.__CRAB_BUBBLE__ = hack;

  const ok = await bootPatchedGame({ hack, getApi: () => rtApi });
  if (!ok) return;

  ui = mountOverlay({
    hack,
    cfg,
    saveCfg: persistCfg,
    getApi: () => rtApi,
    styleCss: __STYLE_CSS__,
    version: __APP_VERSION__,
  });

  hack._loading = false;
  hack._mounted = true;
  console.log(`[${msg('ui.app_name')}] v${__APP_VERSION__} loaded.`);
})();
