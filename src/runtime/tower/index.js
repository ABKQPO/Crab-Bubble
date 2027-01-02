import { choosePlay, chooseReward, shouldCast } from './battle.js';
import { createRouter, placeGun } from './route.js';
import { gateEffects } from '../effects.js';

// One controller per mounted renderer. The view owns the clock and lifetime.
export function createTower(g, cfg, save, speeds) {
  const { s, live, ops } = g;
  gateEffects(g.particles, ['puff', 'spark', 'fire', 'smoke', 'steam'], cfg);
  gateEffects(g.flash, ['animate'], cfg);
  // A room snapshot has no local damage authority. Keep the adapter out of
  // save data and off the shared enemy and card definitions.
  const canAttack = !live && g.canAttack;
  if (canAttack) {
    const enemy = f => !f.dead && !(f.ally > 0) && (!(f.iron > 0) || cfg.towerOneShot);
    Object.defineProperty(s, '__cbAttack', { configurable: true, value: {
      get sweep() { return cfg.towerSweep; },
      get lethal() { return cfg.towerOneShot; },
      first: () => s.foes.find(enemy) || null,
      targets: () => s.foes.filter(enemy),
    } });
  }
  const pending = new Map();
  const spectator = () => !!live && (live.idle || live.s !== s || s.all[live.me] !== s.p);
  let player, path, router, task = 'idle', recall = false;
  let nextPlan = 0, nextPlay = 0, nextBuild = 0, nextUlt = 0, nextWork = 0, last = -1, manualUntil = 0;
  let error = false;
  function stop() {
    if (path === s.p.path && path?.length) s.p.path = [];
    path = null;
    task = 'idle';
  }
  function command(key, value) {
    const p = s.p;
    if (s.over || spectator()) return false;
    // Stock editing is useful with the construction palette open. Keep
    // movement and native gameplay actions suspended while it owns input.
    if (['return', 'ult', 'raise', 'call', 'upgrade'].includes(key) && g.paused()) return false;
    if (key === 'return') {
      if (p.down) return false;
      recall = true;
      nextPlan = manualUntil = 0;
      return true;
    }
    if (key === 'ult') {
      if (p.down || p.ult > 0 || s.t < nextUlt) return false;
      nextUlt = s.t + 1;
      return !!ops.ult();
    }
    if (live) return false;
    const v = Math.floor(Number(value));
    if (key === 'repair') {
      s.home.hp = s.home.max;
      for (const b of s.builds) if (b.max) b.hp = b.max;
    } else if (key === 'reload') {
      for (const b of s.builds) {
        const d = g.builds[b.kind];
        if (!b.inv || !d || b.life) continue;
        if (d.ammo) {
          const k = Object.keys(d.ammo)[0], a = b.inv;
          const missing = 24 - (a.rust || 0) - (a.bin || 0) - (a.log || 0);
          if (missing > 0) a[k] = (a[k] || 0) + missing;
        } else if (d.burn) b.inv[d.fuel || 'log'] = 5;
      }
    } else if (key === 'upgrade') {
      let count = 0;
      for (const b of s.builds) if (!b.life && g.builds[b.kind]?.hit && ops.upgrade(b)) count++;
      if (!count) return false;
    } else if (key === 'raise' || key === 'call') {
      if (!ops[key]()) return false;
    } else {
      if (value == null || String(value).trim() === '' || !Number.isFinite(v) || v < 0 || v > 99999999) return false;
      if (key === 'stock') {
        for (const k of Object.keys(s.stock)) s.stock[k] = v;
      } else if (Object.hasOwn(s.stock, key)) s.stock[key] = v;
      else if (key === 'gold') s.gold = v;
      else if (key === 'hp' && v > 0 && !p.down) {
        p.max = Math.max(v, p.max);
        p.hp = v;
      } else if (key === 'max' && v > 0) {
        p.max = v;
        p.hp = Math.min(p.hp, v);
      } else if (key === 'base' && v > 0) {
        s.home.max = Math.max(s.home.max, v);
        s.home.hp = v;
      } else return false;
    }
    save?.();
    return true;
  }
  function step() {
    const p = s.p, t = s.t;
    if (s.over || spectator()) return;
    if (p !== player || last > t) {
      player = p;
      pending.clear();
      path = router = null;
      recall = false;
      nextPlan = nextPlay = nextBuild = nextUlt = nextWork = manualUntil = 0;
      task = 'idle';
    }
    if (t === last) return;
    last = t;
    if (!live) {
      if (cfg.towerGuard) s.home.hp = s.home.max;
      if (cfg.towerShield && !p.down) { p.hp = p.max; p.safe = Math.max(p.safe, 0.4); }
      if (cfg.towerEnergy) p.energy = Math.max(p.energy, g.capacity(s));
      if (cfg.towerCooldown) { p.dashCd = 0; if (!p.on) p.ult = 0; }
    }
    const moving = recall || (cfg.autoBattle && cfg.towerMove) || cfg.towerGather || cfg.towerSupply;
    if (!moving && path) stop();
    if (!moving && !cfg.autoBattle && (live || !cfg.towerBuild)) return;
    if (p.down || g.paused()) { stop(); return; }
    if (g.manual() || (p.path?.length && p.path !== path)) {
      manualUntil = t + 1.2;
      recall = false;
      stop();
    }
    if (t < manualUntil) return;
    if (!live && cfg.towerBuild && t >= nextBuild) {
      nextBuild = t + 2;
      placeGun(g);
    }
    const fight = cfg.autoBattle && t >= nextPlay && !(p.gap > 0);
    if (!fight && (!moving || t < nextPlan)) return;
    const foes = s.foes.filter(f => !f.dead && !(f.ally > 0));
    if (fight) {
      nextPlay = t + (live ? 0.2 : 0.09);
      if (cfg.towerUlt && t >= nextUlt && shouldCast(s, foes)) command('ult');
      for (const [id, until] of pending) if (until <= t) pending.delete(id);
      const card = choosePlay(g, foes, pending);
      if (card && g.play(card.uid) && live) pending.set(card.uid, t + 1);
    }
    if (!moving || t < nextPlan) return;
    nextPlan = t + (foes.length ? 0.32 : 0.55);
    router ||= createRouter(g);
    const plan = router(cfg, foes, recall);
    task = plan.task;
    if (recall && !plan.path.length) recall = false;
    if (plan.block != null && !plan.path.length && p.work?.b !== plan.block && t >= nextWork) {
      ops.wreck(plan.block);
      nextWork = t + (live ? 1.5 : 0.5);
    }
    if (plan.path.length || p.path === path) p.path = path = plan.path;
  }
  return {
    get speed() {
      return live ? 1 : Math.min(5, Math.max(0.5, Number(speeds?.[0] ?? cfg.speedMult) || 1));
    },
    tick() {
      if (error) return;
      try { step(); } catch (e) {
        error = true;
        stop();
        console.warn('[Crab-Bubble] Tower', e);
      }
    },
    command,
    pick(reward) {
      if (!cfg.towerRewards || error || spectator() || s.over || !s.owed?.includes(reward)) return;
      try { return chooseReward(g, reward, cfg); } catch { /* Keep the manual picker. */ }
    },
    info() {
      const p = s.p;
      return {
        title: g.text.name, labels: g.text.items, stock: { ...s.stock }, pouch: { ...p.pouch },
        live: !!live, canAttack, spectator: spectator(), task: error ? 'error' : task, steps: path?.length || 0,
        wave: s.n, next: Math.max(0, Math.ceil(s.next)), enemies: s.foes.length,
        base: Math.ceil(s.home.hp), max: s.home.max, ult: Math.ceil(p.ult || 0),
        energy: Math.floor(p.energy), capacity: g.capacity(s), block: Math.floor(p.block),
      };
    },
  };
}
