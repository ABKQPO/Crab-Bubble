const distance = (p, f) => Math.hypot(p.x - f.x, p.z - f.z);
function attackDamage(d) {
  const hits = d.times || 1;
  if (!d.half) return (d.hit || 0) * hits;
  let total = 0;
  for (let i = 0; i < hits; i++) total += Math.ceil(d.hit / 2 ** i);
  return total;
}

// Score only plays accepted by the tower rules. Target choice, line of sight,
// energy discounts and area hits all come from the running game.
export function choosePlay(g, foes, pending) {
  const { s } = g, p = s.p;
  const danger = foes.some(f => distance(p, f) < 3 || f.on === 'you');
  const siege = foes.some(f => f.on === 'home' || distance(s.home, f) < 5);
  const saving = foes.length && p.energy < 2 && p.hand.some(c => {
    const d = g.card(c);
    return d?.way && d.way !== 'wreck' && !d.fee && g.cost(s, c) > p.energy && g.target(s, d);
  });
  let best, reserve, score = 0;
  for (const c of p.hand) {
    if (pending.has(c.uid)) continue;
    const d = g.card(c);
    if (!d || d.way === 'wreck' || d.fee > 0 || d.warp || d.walls || g.why(s, c)) continue;
    const cost = g.cost(s, c);
    let value = 0;
    if (d.way) {
      const target = g.target(s, d);
      if (!target) continue;
      const lethal = s.__cbAttack?.lethal;
      const power = attackDamage(d) + ((d.weight || 0) * p.block + (p.sharp || 0) +
        (d.per || 0) * s.builds.length) * (d.times || 1);
      for (const f of g.hits(s, d, target)) {
        if ((!lethal && f.iron > 0) || f.dead || f.ally > 0) continue;
        const raw = d.mul ? (f.riir || 0) * d.mul : power * (f.vuln > 0 ? 1.5 : 1);
        const hit = lethal && raw > 0 ? f.hp : raw;
        const kill = hit >= f.hp;
        value += (Math.min(hit, f.hp) + (kill ? 6 + 5 * (d.refund || 0) : 0) +
          (d.riir || 0) * 0.65 + (d.vuln && !f.vuln ? 5 : 0) + (d.shove || 0)) *
          (f.on === 'home' ? 2 : f.loot ? 1.5 : 1);
      }
      value -= (d.hp || 0) * 1.5 + (d.risk || 0) * 0.3;
    }
    if (d.power) value += 23;
    if (d.rust) value += 14;
    if (d.en && p.energy < g.capacity(s) - 1) value += 9 * d.en;
    if ((d.twice || d.off) && foes.length && !p.twice && !p.off) value += 12;
    if (d.heal && p.hp <= p.max - d.heal) value += p.hp < p.max / 2 ? 32 : 12;
    if (d.heal && p.energy >= 4 && foes.length && p.hand.filter(h => g.card(h)?.heal).length > 1) value += 0.2;
    if (d.home) value += Math.min(d.home, s.home.max - s.home.hp) * 1.5;
    if (d.raise && s.ruins.length) value += 32;
    if (d.fix && s.builds.some(b => b.hp < b.max && distance(p, b) <= d.r)) value += 16;
    if (d.ammo && s.builds.some(b => g.builds[b.kind]?.ammo && !(b.inv?.rust || b.inv?.bin || b.inv?.log))) value += 24;
    if (foes.length) {
      if (d.stun || d.calm) value += foes.filter(f => distance(p, f) <= d.r && !f.stop).length * (d.stun ? 8 : 2);
      if (d.zone && (danger || p.hp < p.max * 0.8)) value += 15;
      if (d.temp || d.mates || d.hot || d.over || d.crunch) value += 14;
      if ((d.rush || d.cover || d.bless || d.holy || d.volley) &&
        s.builds.some(b => g.builds[b.kind]?.hit && (!d.r || distance(p, b) <= d.r))) value += 12;
      if (p.block < 20 && (d.block || d.double)) {
        value += (d.block || p.block) * (danger ? (p.hp < p.max / 2 ? 2.2 : 1.1) : 0.24);
      }
      // Rotate utility cards when a starter hand has no attacks left.
      if (!d.way && !d.ex && !d.hp && p.energy >= 3) value += 0.5;
      if (siege && d.way) value *= 1.4;
    }
    if (saving && cost && !d.en && !d.home && !d.heal && !d.power && !d.stun &&
        ((!d.way && (siege || p.hp > p.max * 0.35)) || (d.way && value < 9 && !d.refund))) continue;
    value /= 0.55 + cost * 0.65;
    // HP costs stop at 1 in the game. Hold these cards at low health unless
    // the entire hand is stalled and the player or the server is under attack.
    if (d.hp && p.hp <= d.hp + p.max * 0.25) {
      if (value > 0 && (siege || danger || p.energy >= 5) && (!reserve || d.hp < g.card(reserve).hp)) reserve = c;
    } else if (value > score) { score = value; best = c; }
  }
  return best || reserve;
}

export function shouldCast(s, foes) {
  const p = s.p;
  if (p.ult > 0 || p.on > 0 || !foes.length) return false;
  if (p.role === 'priest' && (s.ruins.length || s.builds.some(b => b.hp < b.max * 0.55))) return true;
  const near = foes.filter(f => distance(p, f) <= 7);
  return near.some(f => f.on === 'home' || f.hp >= 45) ||
    near.length >= 3 || (near.length && p.hp < p.max * 0.35);
}

// Power cards leave the draw cycle. Prefer scaling, then efficient ranged
// damage. Avoid filling a small deck with unusable or destructive tools.
export function chooseReward(g, { t, list }, cfg) {
  if (!list?.length) return;
  const { s } = g;
  const guns = s.builds.some(b => g.builds[b.kind]?.hit && !b.life) || (!g.live && cfg.towerBuild);
  if (t === 'relic') {
    const order = ['psu', 'keyboard', 'intern', 'firewall', 'backup', 'dongle', 'ssd', 'lambda',
      'monitor', 'weekly', 'plush', 'gitignore', 'headphone', 'chair', 'bonus'];
    if (guns) order.splice(2, 0, 'bucket', 'cooler', 'rgb');
    for (const id of order) if (list.includes(id)) return list.indexOf(id);
    return 0;
  }
  if (t !== 'card') return;
  let selected = -1, best = 0;
  for (const [i, c] of list.entries()) {
    const d = g.card(c);
    if (!d || d.way === 'wreck' || d.fee || d.walls || d.warp) continue;
    let score = 0;
    if (d.power) {
      score = ({ compound: 100, smite: 60, flow: 42, merge: 48, deploy: 35, crawler: 25,
        link: guns ? 46 : 0, lts: guns ? 20 : 0, fund: 12 })[d.power] ?? 8;
    } else if (d.way) {
      const damage = attackDamage(d) + (d.riir || 0);
      const area = ['line', 'round', 'fan', 'blast'].includes(d.way);
      score = (damage * (area ? 1.7 : 1) + (d.refund || 0) * 6 + (d.vuln ? 5 : 0)) /
        (0.5 + 0.5 * d.cost) + d.range - 8 - (d.hp || 0) * 3;
    } else if (d.temp || d.mates) score = 28;
    else if (d.en || d.stun || d.rust || d.heal || d.twice) score = 7;
    else if (guns && (d.ammo || d.volley || d.bless || d.rush)) score = 12;
    if (score > best) { selected = i; best = score; }
  }
  return selected;
}
