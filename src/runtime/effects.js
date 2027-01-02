// Only wrap decorative effects. Projectile delivery and cleanup can resolve
// promises that the game awaits before completing a turn.
export function gateEffects(target, methods, cfg) {
  if (!target) return;
  for (const name of methods) {
    const original = target[name];
    if (typeof original !== 'function') continue;
    target[name] = function (...args) {
      if (!cfg.noVisualFx) return original.apply(this, args);
    };
  }
}
