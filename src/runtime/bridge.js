// Parameterized runtime bridge attached from inside the patched game ES module scope.
// Receives dynamically extracted game symbols in `S` so Vite minifier renames never break hooks.

import { installHooks } from './hooks.js';
import { createAutoBattle } from './autoBattle/index.js';
import { createActions } from './actions.js';

export function attachCrabBubbleBridge(H, S, env = {}) {
  if (!H || !S) return;
  const { applySpeed, syncDarkMode } = installHooks(H, S);
  const { stepAutoBattle, stepAutoQte, getBattleHint } = createAutoBattle(H, S, env);
  const api = createActions(H, S, { applySpeed, syncDarkMode, stepAutoBattle, stepAutoQte, getBattleHint }, env);
  H._bind(api);
}
