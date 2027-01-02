import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DEFAULT_CFG, PROTECT_KEYS } from '../src/config.js';
import { patchTower } from '../src/loader/tower.js';
import { patchGameCode } from '../src/loader/patcher.js';
import { createTower } from '../src/runtime/tower/index.js';
import { createRouter } from '../src/runtime/tower/route.js';
import { choosePlay, chooseReward } from '../src/runtime/tower/battle.js';
import { validTowerSave } from '../src/ui/saves.js';

function fixture() {
  const stock = { rust: 200, si: 0, log: 0, bin: 0, chip: 0 };
  const p = {
    i: 0, x: 1, z: 1, role: 'crab', path: [], pouch: { rust: 0, bin: 0, log: 0 },
    hp: 8, max: 50, energy: 3, block: 0, safe: 0, ult: 8, gold: 0, packs: [], owed: [],
    hand: [], draw: [], done: [], gone: [],
  };
  const wall = new Uint8Array(100);
  const s = {
    p, all: [p], stock, wall, home: { x: 5, z: 5, kind: 'home', hp: 20, max: 80 },
    t: 0, n: 0, next: 90, queue: [], waves: [], foes: [], builds: [], ruins: [],
    blocks: [{ x: 4, z: 1, w: 1, d: 1 }], smashed: [], owed: p.owed,
  };
  const actions = [];
  const g = {
    s, actions, text: {}, builds: { printer: { size: 1, hit: 5, ammo: { rust: 5 } } },
    capacity: () => 6, paused: () => false, manual: () => false,
    walk: (_, x, z) => !wall[z * 10 + x], play: uid => !!actions.push(uid),
    card: c => c, why: (_, c) => c.why, cost: (_, c) => c.cost,
    target: () => s.foes[0], hits: (_, c) => s.foes.slice(0, c.count || 1),
    ops: { wreck: id => actions.push(['wreck', id]), ult: () => !!actions.push('ult') },
  };
  return g;
}

export function run() {
  console.log('\n=== 10. Tower combat, routes, room isolation and saves ===');
  assert(PROTECT_KEYS.has('crab-tower'));
  assert(!DEFAULT_CFG.towerBuild && !DEFAULT_CFG.towerRewards);
  const g = fixture(), { s } = g, { p } = s;
  const cfg = { ...DEFAULT_CFG, towerGather: true };
  let flashes = 0, sparks = 0;
  g.flash = { animate: () => ++flashes };
  g.particles = { spark: () => ++sparks };
  const plan = createRouter(g);
  s.wall[12] = 1;
  const path = plan(cfg, [], false).path;
  assert.equal(path.length, 4);
  assert(path.every(({ x, z }) => !s.wall[z * 10 + x]));
  assert.equal(Math.abs(path.at(-1).x - 4) + Math.abs(path.at(-1).z - 1), 1);
  let writes = 0;
  const local = createTower(g, cfg, () => writes++);
  assert.equal(local.speed, 1);
  cfg.speedMult = 5;
  assert.equal(local.speed, 5);
  cfg.noVisualFx = true;
  g.flash.animate();
  g.particles.spark();
  assert.deepEqual([flashes, sparks], [0, 0]);
  cfg.noVisualFx = false;
  assert.equal(g.flash.animate(), 1);
  assert.equal(g.particles.spark(), 1);
  local.tick();
  const clicked = p.path = [{ x: 0, z: 1 }];
  s.t = 1;
  local.tick();
  assert.equal(p.path, clicked, 'never replace a manual click path');
  p.path = [];
  p.x = 3;
  s.t = 3;
  local.tick();
  assert.deepEqual(g.actions, [['wreck', 0]]);
  s.smashed.push(0);
  s.builds.push({ kind: 'printer', x: 8, z: 3, inv: {}, hp: 3, max: 50 });
  cfg.towerSupply = true;
  assert.equal(plan(cfg, [], false).task, 'pickup');
  p.pouch.rust = 3;
  assert.equal(plan(cfg, [], false).task, 'supply');
  const foe = { hp: 15, x: 5, z: 1, on: 'home', cells: [[3, 1], [3, 2]] };
  const defense = plan({ ...cfg, autoBattle: true }, [foe], false);
  assert.equal(defense.task, 'defend');
  assert(defense.path.length && defense.path.every(a => a.x !== 3 || a.z > 2 || a.z === 0));
  g.paused = () => true;
  assert(!local.command('return') && !local.command('stock', ''));
  assert(local.command('stock', 9999));
  g.paused = () => false;
  assert(Object.values(s.stock).every(n => n === 9999));
  assert(local.command('rust', 0));
  assert(!local.command('rust', -1) && !local.command('bin', NaN) && !local.command('__proto__', 9));
  assert(local.command('repair') && local.command('reload'));
  assert.equal(s.home.hp, 80);
  assert.equal(s.builds[0].inv.rust, 24);
  assert.equal(writes, 4);
  const data = { at: 1, s: { ...s, seed: 1, r: 1, v: 2 } };
  assert(validTowerSave(data));
  assert(!validTowerSave({ ...data, s: { ...data.s, stock: {} } }));
  assert(!validTowerSave({ ...data, s: { ...data.s, v: 1 } }));

  const hit = { uid: 1, way: 'one', hit: 10, range: 6, cost: 1 };
  const area = { ...hit, uid: 2, count: 3, way: 'blast', hit: 9, cost: 2 };
  const wreck = { ...hit, uid: 3, way: 'wreck', hit: 500 };
  s.foes = [foe, foe, foe];
  p.hand = [hit, area, wreck, { ...hit, fee: 2, hit: 100 }, { ...hit, why: 'poor', hit: 300 }];
  assert.equal(choosePlay(g, s.foes, new Map()), area);
  assert.equal(choosePlay(g, s.foes, new Map([[2, 10]])), hit);
  assert.equal(chooseReward(g, { t: 'card', list: [wreck, area] }, cfg), 1);
  assert.equal(chooseReward(g, { t: 'card', list: [wreck] }, cfg), -1);
  const reward = { t: 'relic', list: ['bonus', 'psu'] };
  s.owed.push(reward);
  assert.equal(local.pick(reward), undefined);
  cfg.towerRewards = true;
  assert.equal(local.pick(reward), 1);
  assert.equal(local.pick({ ...reward }), undefined);

  const solo = fixture();
  solo.canAttack = true;
  const flags = { ...DEFAULT_CFG };
  const combat = createTower(solo, flags);
  const enemies = [{ hp: 9 }, { hp: 7, iron: 3 }, { hp: 8, ally: 5 }, { dead: true }];
  solo.s.foes = enemies;
  assert.equal(combat.info().canAttack, true);
  const attacks = solo.s.__cbAttack;
  assert.equal(Object.keys(solo.s).includes('__cbAttack'), false, 'save never includes trainer rules');
  assert(!attacks.sweep && !attacks.lethal);
  flags.towerSweep = true;
  assert.equal(attacks.first(), enemies[0]);
  assert.deepEqual(attacks.targets(), [enemies[0]]);
  flags.towerOneShot = true;
  assert.deepEqual(attacks.targets(), enemies.slice(0, 2));
  flags.towerSweep = false;
  assert(!attacks.sweep && attacks.lethal);
  enemies[0].dead = true;
  assert.equal(attacks.first(), enemies[1]);
  flags.towerOneShot = false;
  assert.equal(attacks.first(), null);

  const room = fixture(), me = room.s.p;
  room.s.all = [{ i: 0 }, { i: 1 }, me];
  me.i = 2;
  room.live = { s: room.s, me: 2 };
  room.canAttack = true;
  room.s.foes = [foe];
  me.hand = [hit];
  const remote = createTower(room, { ...cfg, autoBattle: true, towerShield: true,
    towerEnergy: true, towerGuard: true, towerCooldown: true, towerBuild: true,
    towerOneShot: true, towerSweep: true });
  assert.equal(remote.info().canAttack, false);
  assert(!room.s.__cbAttack);
  assert.equal(remote.speed, 1, 'the room clock always runs at native speed');
  room.paused = () => true;
  remote.tick();
  assert.deepEqual(room.actions, []);
  room.paused = () => false;
  for (const key of ['rust', 'stock', 'hp', 'max', 'gold', 'base', 'call', 'raise', 'upgrade', 'repair', 'reload'])
    assert.equal(remote.command(key, 42), false);
  for (room.s.t = 0.1; room.s.t < 1; room.s.t += 0.1) remote.tick();
  assert.deepEqual(room.actions, [1], 'one play per pending UID');
  assert.deepEqual([me.hp, me.energy, me.ult, room.s.home.hp], [8, 3, 8, 20]);
  room.live.idle = true;
  room.s.t = 2;
  remote.tick();
  room.live.idle = false;
  room.live.me = 1;
  room.s.t = 3;
  remote.tick();
  assert.deepEqual(room.actions, [1]);

  const legacy = 'async function start(a,b){let c=b.live,d=`tower`+a.seed;}';
  assert.equal(patchTower(legacy), legacy, 'partial matches leave the renderer untouched');
  if (process.env.CRAB_BUBBLE_TOWER_GAME) {
    const raw = fs.readFileSync(process.env.CRAB_BUBBLE_TOWER_GAME, 'utf8');
    const { code } = patchGameCode(raw, 'https://localhost/game/js/');
    assert.equal(code.match(/__cbTower\?\.tick\(\)/g)?.length, 1);
    assert.match(code, /\*\(__cbTower\?\.speed\?\?1\)/);
    assert.match(code, /\+\+\)\{__cbTower\?\.tick\(\);if\(/);
    assert.match(code, /,particles:[\w$]+,flash:[\w$]+,/);
    assert.match(code, /,Impact:[\w$]+,/);
    assert.match(code, /,canAttack:true,/);
    assert.equal(code.match(/__cbAttack\.targets\(\)/g)?.length, 3, 'card, demolition and turret hits');
    assert.match(code, /if\(__cbLethal\)\{[\w$]+=[\w$]+\.hp;[\w$]+\.revive=!1\}/);
    assert.equal(code.match(/_towerPick\?\./g)?.length, 2);
    assert.match(code, /TOWER:[\w$]+/);
    new vm.SourceTextModule(code);
  }
  console.log('  [PASS] shortest safe paths, supplies, native picks, stock editing, saves and room seats');
}
