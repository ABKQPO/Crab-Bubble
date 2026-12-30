// Snapshot-only planning for the co-op Hitman escape. Never budget a
// teammate's hand, energy or future attacks as part of a lethal sequence.
export function isCoopOpsDash(raw, view) {
  const config = raw?.rule?.run;
  return Boolean(raw?.far && raw.rule?.dash && !raw.rule.rush && !raw.rule.live &&
    view?.run?.ops && raw.base?.seats?.length > 1 && (config?.song || config?.size));
}

// The four lanes refill together. Only count attacks that breaking the lane
// NOW would prevent. A quiet lane with a long countdown can be left alone.
function lanePressure(run, left, enemies) {
  const { last, song } = run || {};
  if (!last?.keys || !song?.order || !(song.beat > 0) || !(song.beats > 0) ||
      !(last.phrase > 0) || !Number.isFinite(left)) return null;
  let beat = left / song.beat;
  let section;
  for (let i = song.order.length - 1; i >= 0; i--) {
    beat -= song.beats;
    section = last.keys[song.order[i]];
    if (beat <= 0 || !last.keys[song.order[i - 1]]) break;
  }
  if (!section) return null;
  const end = Math.max(1, Math.floor(-beat / last.phrase) + 1) * last.phrase;
  const lanes = enemies.filter(e => e?.def?.hang === 'key');
  const damage = new Map();
  for (const [at, , length, lane] of section) {
    if (at < -beat || at >= end || !lanes[lane]) continue;
    const e = lanes[lane];
    const move = e.def.moves?.[length >= last.hold ? 'hold' : 'tap'];
    damage.set(e, (damage.get(e) || 0) + (Number(move?.dmg) || 1));
  }
  return damage;
}

function rankTargets(b, foes, helpers, clock) {
  const lanes = foes.some(e => e.def.hang === 'key') && lanePressure(b.rule.run, clock?.left, b.enemies);
  return foes.map(e => {
    const cd = Number.isFinite(e.cd) ? Math.max(0, e.cd) : Infinity;
    const hp = e.hp + (e.block || 0) + (e.st.shell || 0);
    const hit = helpers.getEnemyThreat(b, e);
    const gun = e.def.hang;
    const danger = gun === 'key' && lanes ? lanes.get(e) || 0 :
      gun === 'pulse' ? hit * 3 : gun === 'quad' ? hit * 4 : hit;
    // Countdown alone would chase the next single shot forever while
    // ignoring a nearly broken lane with several more shots queued.
    let priority = 24 + 3 * danger + 48 / (1 + cd) + 15 * (1 - hp / (e.maxHp || hp));
    if (gun === 'key') priority += danger ? 30 + 10 * danger : -32;
    else if (gun) priority += gun === 'quad' ? 275 : 115;
    if (e.st.vuln) priority += 23;
    if (e.key === 'taser') priority += 34;
    if (e.id === 'camera' && !hit) priority += 50;
    if (e.id === 'sniper' && hit >= 18) priority += 95;
    if (e.id === 'stim') priority += 28;
    return { e, gun, cd, hp, hit, priority, quiet: gun === 'key' && lanes && !danger };
  }).sort((a, z) => z.priority - a.priority);
}

// undefined delegates unusual decks to the general advisor. null means
// deliberately wait for a draw, energy tick or the next target.
export function planOpsDash(b, alive, cards, helpers, clock, debug) {
  if (b.hand.some(c => !cards[c.id]?.ops || c.urge != null || c.neg || cards[c.id].pick)) return undefined;
  const hand = b.hand.filter(c => b.canPlay(c) && !helpers.isCardLocked(b, c)).map(card => {
    const def = cards[card.id];
    return { card, def, id: card.id, cost: Number(b.cost(card)) || 0, stats: helpers.getCardStats(b, card, def) };
  });
  if (!hand.length) return null;

  const { hp, maxHp, st, block } = b.player;
  const purge = b.enemies.some(e => e?.def.screen);
  const targets = rankTargets(b, alive.filter(e => !e.def.screen), helpers, clock);
  const focus = targets[0];
  const attacks = hand.filter(x => x.def.type === 'attack' && (x.stats.hp || 0) < hp);
  const damage = (x, e) => helpers.estimateCardDamage(b, x.card, x.def, x.stats, e, 0, x.cost);
  const soon = targets.filter(t => t.hit && t.cd <= 1.6);
  if (st.catcher) soon.sort((a, z) => a.cd - z.cd).splice(0, st.catcher);
  const incoming = soon.reduce((v, t) => v + t.hit, 0);
  const danger = Math.max(0, incoming - block);
  const lethal = danger >= hp;
  const full = b.hand.length >= (b.rule.run?.hand || 5);
  const ready = b.energy >= b.maxEnergy;
  const hits = b.flags.hits || 0;
  const run = b.rule.run;
  // The final four-shot turret arrives with the last lane refill.
  const phrase = run?.song?.beat * run?.last?.phrase;
  const quad = targets.some(t => t.gun === 'quad');
  const beforeQuad = !quad && clock?.left > phrase && clock.left < phrase * 2.5;
  const burst = st.four && hits + 1 === st.four;
  const reward = x => x.id === 'op_rush' || (x.id === 'op_order' && !b.flags.again);
  const knife = hand.some(x => x.id === 'op_sleeve');
  const spareMark = hand.filter(x => x.id === 'op_mark').length > 1;
  const reserve = !full && hp > 12 && !lethal && !quad;
  const options = debug ? [] : null;
  let best = null;
  function offer(x, score, reason, e) {
    if (!(score > 0)) return;
    const targetIdx = e?.i ?? -1;
    options?.push({ id: x.id, uid: x.card.uid, score, reason, targetIdx });
    if (!best || score > best.score) {
      best = { type: 'play', uid: x.card.uid, cardId: x.id, targetIdx, reason, score,
        mateSeat: -1, toSeat: -1, dragging: false };
    }
  }

  for (const x of hand) {
    const { id, stats, cost } = x;
    switch (id) {
      case 'op_mark': {
        const t = targets.find(t => !t.quiet && !t.e.st.vuln && t.hp >= 10);
        if (t && (t.cd > 0.32 || !attacks.length) && (!beforeQuad || full || spareMark) &&
            !attacks.some(a => a.id !== 'op_both' && damage(a, t.e) >= t.hp))
          offer(x, t.priority + (t.gun === 'quad' || t.gun === 'purge' ? 275 : 126) - 18 * cost, 'APPLY VULN', t.e);
        break;
      }
      case 'op_ghost':
        if (!st.catcher) offer(x, lethal ? 1050 : danger ? 151 : 33, 'DODGE HIT');
        break;
      case 'op_duck':
        if (danger || ready || full) offer(x, lethal ? 950 : danger ? 142 : 22, 'BLOCK');
        break;
      case 'op_drink':
        if (hp < maxHp && (hp + stats.heal <= maxHp || lethal)) offer(x, lethal ? 965 : 75, 'HEAL');
        break;
      case 'op_smoke':
        if (focus && (targets.length > 1 || b.hand.length < 3)) offer(x, 155 + targets.length * 28, 'WEAKEN FOE');
        break;
      case 'op_pain':
        if (!st.pain && (st.pride || 0) < stats.max) offer(x, 395, 'BLOOD +PRIDE');
        break;
      case 'op_four':
        if (!st.four || st.four > stats.v) offer(x, ready && !danger ? 260 : 148, '3X 4TH ATK');
        break;
      // During Purge these have no useful targets. Only pay spare energy
      // to remove the power/exhaust card from subsequent reshuffles.
      case 'op_reap':
        if (!purge || ready) offer(x, purge ? 10 : 350, 'ON-KILL HEAL');
        break;
      case 'op_wire':
        if (ready && purge) offer(x, 8, 'SETUP');
        break;
      case 'op_focus':
        if (!st.focus && focus && hp > stats.hp + Math.max(5, danger) && attacks.length >= 2 &&
            attacks.some(a => a.cost + cost <= b.energy) && !(clock?.t % 8 > 7.5))
          offer(x, 284, '2X FOCUS');
        break;
      case 'op_twin':
        if (!st.macro) offer(x, 282, '2X NEXT ATK');
        break;
      case 'op_sleeve':
        if (b.hand.length <= 5 && (!burst || !attacks.length)) offer(x, hits < 2 ? 245 : 123, 'GEN KNIVES');
        break;
      case 'op_scout':
        if (b.hand.length <= 3) offer(x, 135, 'DRAW');
        break;
      case 'op_adren':
        if (hp > stats.hp + Math.max(4, danger) && b.energy <= 1 && b.hand.length > 1 && focus) offer(x, 125, 'ENERGY');
        break;
      case 'op_tempo':
        if ((hits && b.energy < b.maxEnergy) || (stats.draw && b.hand.length < 3)) offer(x, 160, 'ENERGY');
        break;
    }
  }

  for (const x of attacks) {
    if (!focus) break;
    const { id, stats, cost } = x;
    const pain = id === 'op_both' ? Math.floor(hp / 2) : stats.hp || 0;
    const aoe = x.def.target === 'all';
    const multi = aoe && targets.length > 1;
    const splash = multi ? targets.reduce((v, t) => v + Math.min(t.hp, damage(x, t.e)), 0) : 0;
    for (const t of targets) {
      const { e, priority, gun, cd } = t;
      const raw = damage(x, e) + (id === 'op_heavy' ? e.block : 0);
      const dealt = Math.min(t.hp, raw);
      const kill = raw >= t.hp;
      if (t.quiet && !kill && !multi) continue;
      const prevented = kill && soon.includes(t) ? t.hit : 0;
      if (id === 'op_both') {
        const bigGun = (gun === 'quad' || gun === 'purge') && t.hp >= 35;
        if (!bigGun && !(lethal && prevented >= danger)) continue;
        if (attacks.some(a => a.id !== id && damage(a, e) >= t.hp)) continue;
      }
      if (beforeQuad && !multi && !kill && reserve &&
          (clock.left <= phrase + 4 || id === 'op_chain' || id === 'op_breath' || id === 'op_order' || raw >= 15)) continue;
      if (id === 'op_order' && b.flags.again && !cost && reserve && (!kill || cd > 0.4 || !gun)) continue;
      if (reserve && !kill && !burst && gun !== 'purge') {
        if (id === 'op_chain' && !hits && cd > 0.6) continue;
        if (aoe && !multi && (id === 'op_share' || cd > 0.45)) continue;
        if (id === 'op_exec' && e.hp > e.maxHp / 2 && cd > 0.5) continue;
        if (st.four && st.four > hits + 1 && clock?.t % 8 > 6 && cd > 2.4 && !e.st.vuln) continue;
      }
      // Save Rush and Order for a kill so they draw cards or return for free.
      if (reward(x) && !kill && !full && !lethal && !quad && gun !== 'purge') continue;
      if (!kill && gun === 'key' && !multi && !full && !quad && hp > 12 &&
          cd > 0.5 && attacks.length === 1 && t.hp > dealt * 2 && !e.st.vuln) continue;
      if (!dealt || (pain && hp <= pain + danger - prevented)) continue;
      let score = priority + dealt * 2.6 - 7 * cost - pain * (hp < 15 ? 8 : 2);
      if (id === 'op_both') score += 40;
      if (kill) {
        score += 80 + (cd <= 0.55 ? 55 : 0) - Math.min(32, (raw - dealt) * 1.4);
        if (reward(x)) score += 170 + dealt * 1.4;
        if (id === 'op_last') score += 24;
        if (lethal && danger - prevented < hp - pain) score += 1100;
      } else if (!burst && !st.macro && cd > 0.4 && id !== 'op_pop') {
        // Look one card ahead with our own energy. Crossing half health
        // enables Execute. A prior attack adds a hit to Chain.
        let setup = 0;
        for (const y of attacks) {
          if (x === y || cost + y.cost > b.energy || pain + (y.stats.hp || 0) >= hp) continue;
          if (!reward(y) && y.id !== 'op_exec' && y.id !== 'op_chain') continue;
          const left = t.hp - dealt;
          const next = y.id === 'op_chain' ? { ...y, stats: { ...y.stats, times: hits + 2 } } : y;
          const follow = damage(next, { ...e, hp: Math.min(e.hp, left) });
          if (follow >= left && damage(y, e) < t.hp) setup = Math.max(setup, reward(y) ? 120 : 56);
        }
        score += setup;
      }
      if (id === 'op_leech' && hp < maxHp) score += Math.min(maxHp - hp, dealt / 3) * 5;
      if (multi) score += 4 * (splash - dealt);
      if (!kill && !burst && (id === 'op_chain' || id === 'op_breath') && (attacks.length > 1 || knife)) score -= 65;
      if (!kill && (id === 'op_rush' || id === 'op_order') && attacks.length > 1 && cd > 0.5) score -= 75;
      offer(x, score, gun ? 'BREAK TURRET' : kill ? 'KILL' : 'DAMAGE', aoe ? null : e);
    }
  }
  if (debug && best) best.trace = { activeModes: ['coop', 'ops', 'realtime'], candidates: options,
    gated: [], orderEdges: [], droppedCycles: [], planner: { id: 'opsDash' }, winner: { ...best } };
  return best;
}
