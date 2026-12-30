// Alameda resolves bets and hunts outside enemy turns. Keep the same timeline for hints and auto play.
// Fixed weights from seeded V17 simulations. Timers are in seconds, price gaps in percent.
const policy = {
  buffer: 3,
  attackFloor: 6,
  forecastEdge: 2.2,
  rushDistance: 4,
  sweepScore: 870,
  lazyWindow: 0.75,
  defenseBonus: 290,
  claimScore: 230,
  waitScore: 880,
  damageWeight: 26,
  pureBuffer: 2,
  pureFloor: 11,
  pressBonus: -0.3,
  savePressure: 1,
  sweepCutoff: 2,
  haltMin: 10,
  clearWeight: 10,
  tradeMin: 1,
  skipAttack: 500,
};
const HUNT_DAMAGE = 16;
const ENERGY_TICK = 1.364;
const RESPONSE = 0.35;

function forecastMove(live) {
  let points = live.fore;
  if (!points?.length && typeof live.forecast === 'function') {
    try { points = live.forecast(5); } catch { return null; }
  }
  if (!points?.length || !(live.p > 0)) return null;
  const delta = point => {
    const price = typeof point === 'number' ? point : point?.p ?? point?.[1];
    return Number.isFinite(price) ? (price / live.p - 1) * 100 : null;
  };
  // A mirror may show eight seconds of news. Bets settle after five.
  return { end: delta(points[Math.min(19, points.length - 1)]), near: points.length >= 6 ? delta(points[5]) : 0 };
}

export function readMarket(b, helpers, cards, horizon) {
  const live = b.live;
  const { fx = {}, mode = {}, her, p, next } = live;
  const seat = b.meSeat ?? b.me?.i;
  const bets = (live.bets || []).filter(bt => bt.s === seat || (bt.s == null && !b.seats?.length));
  const wins = [], losses = [];
  // The co-op mirror omits cash and hurt from its compact bet tuples.
  let payout = 0;
  for (const bt of bets) {
    if ((p - bt.entry) * bt.side > 0) {
      wins.push(bt);
      payout += bt.cash ?? cards[bt.side > 0 ? 'tr_up' : 'tr_down']?.n?.cash ?? 0;
    } else losses.push(bt);
  }
  const pause = Math.max(0, fx.halt || 0, fx.hush || 0);
  const lazy = fx.lazy || 0;
  const hunt = mode.key === 'hunt' ? Math.max(0, mode.wait || 0) + Math.max(pause, fx.npe || 0) : Infinity;
  const exposedHunt = hunt <= horizon && hunt >= (fx.ice || 0) && hunt >= lazy;
  const risks = [];
  if (exposedHunt) risks.push({ at: hunt, dmg: HUNT_DAMAGE });
  let stopped = fx.stop > 0;
  let loss = 0;
  for (const bt of losses.sort((a, b) => a.left - b.left)) {
    if (stopped) {
      stopped = false;
      continue;
    }
    const at = bt.left + pause;
    if (at <= horizon && at >= lazy) {
      const dmg = bt.hurt ?? cards[bt.side > 0 ? 'tr_up' : 'tr_down']?.n?.hurt ?? 10;
      risks.push({ at, dmg });
      loss += dmg;
    }
  }
  // Track unaffordable two-cost cards too, so a one-cost filler cannot starve them indefinitely.
  const available = new Set();
  let squeeze = 0, sweep = false, rewind;
  for (const card of b.hand) {
    if (!cards[card.id]?.trade || card.neg || helpers.isCardLocked(b, card)) continue;
    if (card.id === 'tr_squeeze') squeeze++;
    if (card.id === 'tr_gc') sweep = true;
    if (!b.canPlay(card)) continue;
    available.add(card.id);
    if (card.id === 'tr_pure' && live.trail?.length) {
      const seconds = helpers.getCardStats(b, card, cards[card.id]).s || 5;
      rewind = live.trail[Math.max(0, live.trail.length - Math.round(seconds / 0.05))];
    }
  }
  const pressure = fx.squeeze > 0 || fx.press > 0;
  const movesPrice = pressure || live.push?.some(push => push.left > 0);
  const regen = next?.energy ?? ENERGY_TICK;
  const shortfall = live.debt?.t <= regen ? Math.max(0, live.debt.n - b.energy) : 0;
  const nextEnergy = regen + shortfall * ENERGY_TICK;
  const distance = her && p > 0 ? (p - her.liq) * her.side * 100 / p : Infinity;
  const project = !pause && !(fx.npe > 0) &&
    (squeeze || available.has('tr_up') || available.has('tr_down') || available.has('tr_dump') || available.has('tr_pump'));
  // The game projects one sample per quarter second. Sample 6 lines up with the end of a squeeze.
  const path = project ? forecastMove(live) : null;
  const forecast = path?.end ?? null;
  const gap = distance + (path?.near || 0) * (her?.side || 0);
  const pushId = her?.side === 1 ? 'tr_dump' : 'tr_pump';
  const push = her && available.has(pushId);
  // A bare crossing is not enough. Without pressure the boss can move her liquidation line away.
  const hasSetup = her && (pressure || fx.spoof > 0 || bets.some(bt => bt.side === -her.side));
  const rewindKill = !!(her && rewind && (rewind - her.liq) * her.side <= 0);
  return {
    gap, push, hasSetup, rewind, rewindKill,
    bets, wins, payout, pause, lazy, hunt, exposedHunt, risks, loss, nextEnergy, forecast, distance, movesPrice,
    canStop: available.has('tr_stop'), canTake: available.has('tr_take'), canHide: available.has('tr_iceberg'),
    canDodge: available.has('tr_lazy'), squeeze, sweep,
  };
}

// The eight-second beat halves existing block before the next bot swing. Node and plate then replenish it.
export function projectMarketDamage(b, market) {
  const { risks } = market;
  risks.sort((a, b) => a.at - b.at);
  const st = b.player.st || {};
  let beat = b.live.next?.beat ?? (b.live.far && Number.isFinite(b.live.t) ? 8 - (b.live.t % 8) : Infinity);
  let block = b.player.block || 0;
  let missing = 0;
  let first = Infinity;
  let urgent = 0;
  let damage = 0;
  for (const { at, dmg } of risks) {
    if (at >= beat) {
      if (!st.keepb && !st.static_life) block = Math.floor(block / 2);
      block += (st.node || 0) + (st.plate || 0);
      beat = Infinity;
    }
    damage += dmg;
    if (dmg > block) {
      first = Math.min(first, at);
      missing += dmg - block;
      if (at <= market.nextEnergy + RESPONSE) urgent = missing;
    }
    block = Math.max(0, block - dmg);
  }
  market.urgent = urgent;
  market.first = first;
  market.damage = damage;
  market.needBlock = missing;
}

export function scoreTrade(H, b, alive, ctx, c) {
  const { card, def, stats } = c;
  const { live } = b;
  const { fx = {}, her, p, mode = {} } = live;
  const m = ctx.market;
  const { wins, bets, distance, pause, movesPrice, forecast } = m;
  const danger = !H.cfg.godMode && ctx.needBlock > 0;
  const emergency = danger && (m.urgent > 0 || ctx.playerHp <= ctx.needBlock);
  switch (def.id) {
    case 'tr_take':
      if (!wins.length) return -1;
      return m.payout * (1 + (stats.pct || 50) / 100) >= live.pool ? 9000 : 1450;
    case 'tr_stop':
      return bets.length && !(fx.stop > 0) ? (m.loss ? 3800 : 950) : -1;
    case 'tr_iceberg':
      return m.exposedHunt && m.hunt < (stats.s || 9) ? 4200 : -1;
    case 'tr_lazy':
      if (fx.lazy > 0 || !danger || m.first > policy.lazyWindow || pause) return -1;
      if (m.urgent >= ctx.playerHp && !(m.exposedHunt && m.canHide && m.urgent <= HUNT_DAMAGE)) return 6000;
      return 3400;
    case 'tr_halt':
      if (pause || movesPrice || fx.lazy > 0 || wins.length || !danger || m.first > 1.5) return -1;
      return emergency && !m.canDodge && (ctx.needBlock >= policy.haltMin || ctx.playerHp <= ctx.needBlock) ? 1900 : -1;
    case 'tr_gc':
      if (!alive.length) return -1;
      return alive.length > 1 || c.off.killsAny ? policy.sweepScore + 120 * (alive.length - 1) : 160;
    case 'tr_flash':
      if (H.cfg.infEnergy || b.energy > 2 || live.debt?.n >= 2) return -1;
      return b.hand.some(h => h !== card && !h.neg && Number(b.cost(h)) > 0) ? 1500 : -1;
    case 'tr_news':
      return !(fx.news > 0) && !live.fore?.length && (live.far || !live.forecast) && !danger && b.energy >= 3 ? 280 : -1;
    case 'tr_npe':
      if (fx.npe > 0 || pause || movesPrice || !m.exposedHunt || m.canHide || m.canDodge) return -1;
      return m.hunt < 1.2 ? 1700 : -1;
    case 'tr_pure': {
      const prev = m.rewind;
      if (prev == null || pause || fx.npe > 0) return -1;
      const prevWins = bets.filter(bt => (prev - bt.entry) * bt.side > 0).length;
      if (m.rewindKill && m.hasSetup) return 1380;
      if (movesPrice || prevWins < wins.length) return -1;
      if (prevWins > wins.length && (m.canTake || bets.some(bt => bt.left < 1))) return 1100;
      return her && m.squeeze && (p - prev) * her.side > 2 && (prev - her.liq) * her.side < p * 0.045 ? 630 : -1;
    }
    case 'tr_up':
    case 'tr_down': {
      const side = def.id === 'tr_up' ? 1 : -1;
      const hurt = stats.hurt || 10;
      const protectedBet = (!bets.length && (fx.stop > 0 || m.canStop)) || fx.lazy > (stats.s || 5);
      if (pause || (bets.length && (bets.length > 1 || bets[0].side !== side || side * forecast < 3))) return -1;
      if (!H.cfg.godMode && !protectedBet && ctx.playerHp <= hurt * (1 + bets.length) + ctx.needBlock) return -1;
      if (her && m.rewindKill && !m.hasSetup && side === -her.side && b.energy >= c.costNum + 1) return 1250;
      if (her && side === her.side && (movesPrice || (m.squeeze && m.gap < policy.rushDistance))) return -1;
      if (forecast != null) {
        if (side * forecast < (protectedBet || m.canTake ? 0.3 : policy.forecastEdge)) return -1;
      } else {
        const direction = mode.key === 'trend' ? mode.dir : mode.key === 'ramp' ? 1 : Math.sign((live.anchor ?? p) - p);
        if (direction !== side) return -1;
      }
      if (danger && b.energy <= policy.tradeMin && !m.canTake && m.urgent) return -1;
      if (m.canTake) return 830;
      return b.rule?.pure && !ctx.allLiveIncomingDmg ? 550 : policy.claimScore;
    }
    case 'tr_spoof':
      if (!her || pause || fx.spoof > 0 || fx.npe > 0 || distance < 1) return -1;
      if (!m.hasSetup && m.rewind != null && (m.rewind - (p + her.liq) / 2) * her.side <= 0) return 1250;
      if (!movesPrice && m.gap > 11) return -1;
      if (!movesPrice && b.energy < 2 && (m.squeeze || m.push) && danger) return -1;
      return m.squeeze || movesPrice || m.push ? 1140 : -1;
    case 'tr_squeeze':
      if (!her || pause || fx.npe > 0 || (fx.squeeze > 0 && distance < 2)) return -1;
      if (m.gap <= Math.max(stats.pct || 6, policy.rushDistance) || movesPrice) return 1100;
      return m.push || fx.spoof > 0 || m.squeeze > 1 ? 790 : -1;
    case 'tr_pump':
    case 'tr_dump': {
      if (pause || fx.npe > 0) return -1;
      const dir = def.id === 'tr_pump' ? 1 : -1;
      if (her && dir === -her.side) {
        if (bets.some(bt => bt.side !== dir) && distance > stats.pct) return -1;
        if (m.gap <= (stats.pct || 4) + (forecast == null ? 0 : policy.pressBonus) || movesPrice || fx.spoof > 0) return 920;
        return m.squeeze && b.energy >= 2 && m.gap <= 8 ? 800 : -1;
      }
      return (!her || !b.rule?.away) && bets.some(bt => bt.side === dir) ? 710 : -1;
    }
    default:
      return -1;
  }
}

export function paceMarket(H, b, ctx, c) {
  const { market: m, needBlock, playerHp } = ctx;
  const { def, off, surv, costNum, stats } = c;
  const block = c.giftAllyBlock ? 0 : surv.cardBlockNow;
  const stopped = off.killedThreatDmg || 0;
  const saves = stopped + block + (surv.cardHealNow || 0);
  const danger = !H.cfg.godMode && needBlock > 0;
  const urgent = danger && (m.urgent > 0 || needBlock >= playerHp);
  if (danger && saves && c.score > 0 && (!def.trade || def.id === 'tr_gc')) {
    const enough = playerHp + saves > needBlock;
    c.score += (urgent ? 1500 : policy.defenseBonus) + Math.min(needBlock, saves) * policy.damageWeight + (urgent && enough ? 450 : 0);
  }
  if (b.rule?.pure && off.killsThreat && c.score > 0) c.score += policy.clearWeight;
  if (H.cfg.infEnergy || !costNum || c.score <= 0 || c.score >= 1500) return;
  const remaining = b.energy - costNum;
  const utility = off.killsAny || stats.en || stats.e || def.type === 'power' || def.id === 'tr_gc';
  if (urgent && !saves && remaining === 0 && !utility && !stats.draw && !def.trade) {
    c.abort = 'alameda:wait-for-defense';
    return;
  }
  if (danger && m.canDodge && !saves && remaining < 1 && m.first <= m.nextEnergy + RESPONSE &&
      !stats.en && !stats.e && c.score < policy.skipAttack) {
    c.abort = 'alameda:reserve-dodge';
    return;
  }
  if (!b.live.next || (saves && danger) || utility) return;

  // Holding a point lets a two-cost sweep or squeeze come online between bot attacks.
  const pure = b.rule?.pure;
  const sweep = m.sweep && ctx.alive.length >= policy.sweepCutoff && !m.pause;
  const canPush = m.squeeze && m.gap <= policy.rushDistance + 0.3 && !m.movesPrice;
  if (b.energy === 1 && !m.urgent && (sweep || canPush) && m.first > m.nextEnergy + RESPONSE && c.score < policy.waitScore) {
    c.abort = 'alameda:save-for-combo';
    return;
  }
  const reserve = pure ? policy.pureBuffer : policy.buffer;
  const floor = pure ? policy.pureFloor : policy.attackFloor;
  const setup = m.squeeze && !m.movesPrice && (m.gap <= 8 || b.hand.some(h => h.id === 'tr_spoof'));
  if (setup && !def.trade && !danger && remaining < policy.savePressure && !ctx.energyNearCap && off.totalDmg < 14) {
    c.abort = 'alameda:prepare-squeeze';
    return;
  }
  if (remaining < reserve && !ctx.energyNearCap && !def.trade && !stats.weak && !stats.vuln && !stats.heal &&
      off.totalDmg < floor && !block && (pure || c.card !== ctx.realtimeEvictCard)) {
    c.abort = 'alameda:hold-energy';
  }
}
