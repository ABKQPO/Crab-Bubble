// Parameterized runtime bridge attached from inside the patched game ES module scope.
// Receives dynamically extracted game symbols in `S` so Vite minifier renames never break hooks.

import { installHooks } from './hooks.js';
import { createAutoBattle } from './autoBattle/index.js';
import { createActions } from './actions.js';
import { createTower } from './tower/index.js';

export function attachCrabBubbleBridge(H, S, env = {}) {
  if (!H || !S) return;
  const { applySpeed, syncDarkMode } = installHooks(H, S);
  H._tower = game => createTower(game, H.cfg, S.saveRun, S.SPEEDS);
  H._towerPick = reward => S.STATE?.wv?.root?.__cbTower?.pick(reward);
  const battle = createAutoBattle(H, S, env);
  const api = createActions(H, S, { applySpeed, syncDarkMode, ...battle }, env);
  H._bind(api);
}
