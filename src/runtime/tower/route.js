// The engine moves exactly one orthogonal cell per step. A single flood finds
// shortest paths to every candidate, including the edges of multi-cell objects.
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const ammo = b => (b.inv?.bin || 0) + (b.inv?.rust || 0) + (b.inv?.log || 0);

export function createRouter(g) {
  const { s } = g;
  const size = s.wall.length, width = Math.sqrt(size);
  const steps = new Int16Array(size), prev = new Int16Array(size);
  const queue = new Int16Array(size), danger = new Uint8Array(size);
  const index = (x, z) => z * width + x;
  const point = i => ({ x: i % width, z: Math.floor(i / width) });
  const home = { x: s.home.x + 0.5, z: s.home.z + 0.5 };
  let count, start, best, score, task, block;

  function flood(foes) {
    start = index(s.p.x, s.p.z);
    danger.fill(0);
    for (const f of foes) {
      for (const [x, z] of f.cells || []) danger[index(x, z)] = 1;
    }
    steps.fill(-1);
    steps[start] = 0;
    queue[0] = start;
    count = 1;
    function visit(i, j) {
      if (steps[j] !== -1 || danger[j] || !g.walk(s, j % width, Math.floor(j / width))) return;
      steps[j] = steps[i] + 1;
      prev[j] = i;
      queue[count++] = j;
    }
    for (let k = 0; k < count; k++) {
      const i = queue[k];
      if (i % width) visit(i, i - 1);
      if (i % width !== width - 1) visit(i, i + 1);
      visit(i, i - width);
      visit(i, i + width);
    }
  }
  function offer(i, price, label, id) {
    if (!(steps[i] >= 0) || price >= score || danger[i]) return;
    score = price;
    best = i;
    task = label;
    block = id;
  }
  function edge(b, w, h, label, penalty = 0, id) {
    for (let x = b.x - 1; x <= b.x + w; x++) {
      for (let z = b.z - 1; z <= b.z + h; z++) {
        const outsideX = x < b.x || x >= b.x + w, outsideZ = z < b.z || z >= b.z + h;
        if ((!outsideX && !outsideZ) || (outsideX && outsideZ && label === 'gather')) continue;
        const i = index(x, z);
        offer(i, steps[i] + penalty, label, id);
      }
    }
  }
  function gather() {
    const taken = new Set(s.smashed);
    for (const p of s.all) if (p !== s.p && p.work) taken.add(p.work.b);
    for (let id = 0; id < s.blocks.length; id++) {
      if (taken.has(id)) continue;
      const b = s.blocks[id], area = b.w * b.d, bonus = Math.min(b.w, b.d) === 2 && area > 4;
      // Reserve travel time back to the server before the next wave.
      const work = (s.dents?.[id] ?? area * 60) / 30;
      if (s.next < work + (dist(s.p, b) + dist(home, b)) / 5 + 4) continue;
      const bias = (s.p.work?.b === id ? -100 : 0) + (s.dents?.[id] ? -8 : 0) +
        (bonus ? -10 : area === 4 && s.stock.log > 40 ? 8 : 0);
      edge(b, b.w, b.d, 'gather', bias, id);
    }
  }
  function supply(urgent = false) {
    const pack = s.p.pouch;
    if (!pack) return;
    let reload = false;
    for (const b of s.builds) {
      if (b.life || b.held || b.stun > 0) continue;
      const def = g.builds[b.kind];
      if (urgent && (!def?.ammo || ammo(b) > 0 || dist(b, home) > 7)) continue;
      const accepts = def?.ammo || (def?.burn && !def.fuel && { log: 1 });
      if (!accepts || ammo(b) > (def.ammo ? 15 : 3)) continue;
      const ids = Object.keys(accepts);
      if (ids.some(k => pack[k] >= 1)) edge(b, def.size, def.size, 'supply', ammo(b) * 0.3);
      else if (ids.some(k => s.stock[k] >= 1 && (k === 'log' ? pack.log < 10 : pack.bin + pack.rust < 20))) reload = true;
    }
    if (reload && best < 0) {
      edge(s.home, 2, 2, 'pickup');
      for (const b of s.builds) if (b.kind === 'depot') {
        const n = g.builds.depot.size;
        edge(b, n, n, 'pickup');
      }
    }
  }
  function intercept(foes) {
    let threat = Infinity, target;
    for (const f of foes) {
      const cost = dist(f, home) + 0.3 * dist(f, s.p) - (f.on === 'home' ? 18 : f.loot ? 5 : 0);
      if (cost < threat) { threat = cost; target = f; }
    }
    const ranges = s.p.hand.map(c => g.card(c)).filter(d => d?.way && !d.fee && d.way !== 'wreck').map(d => d.range);
    const range = Math.min(7, ...ranges);
    const anchor = s.p.role === 'tank' && s.p.hp > s.p.max / 2 ? 2 : Math.max(1.5, Math.min(4, range - 0.5));
    const probe = { ...s, p: { ...s.p } };
    for (let k = 0; k < count; k++) {
      const i = queue[k];
      if (steps[i] * 0.44 >= score) break;
      const pos = point(i), d = dist(pos, target), base = dist(pos, home);
      const price = Math.abs(d - anchor) * 1.6 + steps[i] * 0.44 + base * 0.36 +
        Math.max(0, base - 6) * 2.1 + (d < 2 && range > 2 ? 7 : 0);
      if (price >= score || danger[i]) continue;
      Object.assign(probe.p, pos);
      const blind = d <= range && !g.target(probe, { range });
      offer(i, price + (blind ? 10 : d > range && d <= range + 1 ? 2 : 0), 'defend');
    }
  }
  return (cfg, foes, recall) => {
    best = -1;
    score = Infinity;
    task = 'idle';
    block = undefined;
    const defend = cfg.autoBattle && cfg.towerMove;
    const returning = (cfg.towerGather || defend) && (s.next < 8 || s.queue.length);
    if (!recall && (foes.length ? !defend : !returning && !cfg.towerGather && !cfg.towerSupply))
      return { task, path: [] };
    flood(foes);
    if (recall) edge(s.home, 2, 2, 'return');
    else if (foes.length) {
      if (cfg.towerSupply && !foes.some(f => f.on === 'home' || dist(f, home) < 4)) supply(true);
      if (best < 0) intercept(foes);
    } else {
      if (cfg.towerSupply) supply();
      if (best < 0 && cfg.towerGather && !s.queue.length) gather();
      if (best < 0 && returning) edge(s.home, 2, 2, 'return');
    }
    const path = [];
    for (let i = best; i >= 0 && i !== start; i = prev[i]) path.push(point(i));
    return { task, path: path.reverse(), block };
  };
}

// Opt-in only. Leave the centre and four access lanes open. Never replace
// an existing building or spend the last ammunition on another printer.
export function placeGun(g) {
  const { s, builds } = g;
  const guns = s.builds.filter(b => builds[b.kind]?.ammo && !b.life);
  if (guns.length >= 8) return false;
  const kind = s.stock.si >= 40 && s.stock.rust >= 100 ? 'gatling' : 'printer';
  if (!builds[kind] || s.stock.rust < builds[kind].cost.rust + 20) return false;
  const slots = [];
  for (const dx of [-3, -2, 3, 4]) for (const dz of [-3, -2, 3, 4]) {
    const x = s.home.x + dx, z = s.home.z + dz, pos = { x, z, dir: 2 };
    if (!g.walk(s, x, z) || s.cell[z * Math.sqrt(s.cell.length) + x]) continue;
    const spread = Math.min(6, ...guns.map(b => dist(pos, b)));
    const coverage = Math.min(...s.gates.slice(0, s.open).map(([a, b]) => Math.hypot(a - x, b - z)));
    slots.push({ pos, rank: spread * 2 - coverage * 0.3 - Math.hypot(dx - 0.5, dz - 0.5) });
  }
  slots.sort((a, b) => b.rank - a.rank);
  return slots.some(({ pos }) => g.ops.build(kind, [pos]) > 0);
}
