// The advisor scores stable action IDs. All visible strings come from the
// game that rendered the current modal, independent of the panel language.
function normalize(text) {
  return String(text || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, '')
    .replace(/&(?:#39|apos);|[’‘]/gi, "'").replace(/[\s\u200b\u2060]/g, '')
    .replace(/[。.!！]$/, '').toLowerCase();
}

const eventIds = {
  script: ['ev_script_risk', 'ev_script_safe'],
  sudo: ['ev_sudo_yes', 'ev_nop'],
  stable: ['ev_stable_rm', 'ev_nop'],
  crash: ['ev_crash_yes', 'ev_crash_heal'],
  any: ['ev_any_copy', 'ev_any_up'],
  oneline: ['ev_oneline_mut', 'ev_oneline_gold'],
  wait: ['ev_wait_max', 'ev_wait_heal'],
  compile: ['ev_compile_up', 'ev_compile_gold'],
  fund: ['ev_fund_buy', 'ev_fund_gold'],
  backup: ['ev_backup_risk', 'ev_backup_safe'],
  clone: ['ev_clone_gold', 'ev_clone_heal'],
  paper: ['ev_paper_max', 'ev_paper_gold'],
};

function choices(game) {
  const full = new Map(), parts = new Map(), priced = [];
  function index(map, key, id) {
    if (!map.has(key)) map.set(key, id);
    else if (map.get(key) !== id) map.set(key, null);
  }
  function add(id, option) {
    if (!option) return;
    const fields = Array.isArray(option) ? option : [option];
    const pair = fields.filter(s => typeof s === 'string' && s);
    if (!pair.length) return;
    // Join before normalizing so punctuation between the label and note survives.
    const label = normalize(pair.join(''));
    if (!label) return;
    if (label.includes('{m}')) {
      const [before, after] = label.split('{m}');
      priced.push({ before, after, id });
    } else {
      index(full, label, id);
    }
    // A shared note alone cannot identify an action.
    for (const field of pair) index(parts, normalize(field), id);
  }
  for (const [key, ids] of Object.entries(eventIds)) {
    const options = game.events?.[key]?.options;
    ids.forEach((id, i) => add(id, options?.[i]));
  }
  for (const boon of game.boons || []) {
    for (const key of ['book', 'fund', 'pack', 'bless', 'random']) add('boon_' + key, boon?.[key]);
  }
  const camp = game.camp;
  add('camp_heal', camp?.vacuum);
  add('camp_up', camp?.index);
  add('camp_skip', camp?.rollback);
  for (const key of ['alter', 'altered', 'alterLoop']) add('camp_max', camp?.[key]);
  for (const c of game.camps || []) {
    add('camp_heal', c?.rest);
    add('camp_up', c?.up);
    add('camp_max', c?.max);
    add(c?.purged ? 'camp_purge' : 'camp_remove', c?.purge);
  }
  add('camp_heal', game.rest?.heal);
  add('camp_up', game.rest?.up);
  add('camp_remove', game.rest?.drop);
  add('ops_bluff_pass', game.bluff?.[0]);
  add('ops_bluff_fight', game.bluff?.[1]);
  add('atm_pay', game.atm?.pay);
  add('atm_early', game.atm?.early);
  return { full, parts, priced };
}

function matches(...fields) {
  const terms = fields.flat().map(normalize).filter(Boolean);
  return { test(value) {
    const s = normalize(value);
    return terms.some(term => s.includes(term));
  } };
}

function rows(table, terms) {
  return Object.entries(table || {}).filter(([, value]) => value).map(([id, value]) => [
    id, terms(value).map(normalize).filter(Boolean),
  ]);
}

const empty = {};
const cache = new WeakMap();
export function getMatchers(game) {
  if (!game || typeof game !== 'object') game = empty;
  const saved = cache.get(game);
  if (saved) return saved;
  const { bench, benchPick, shop, atm } = game;
  const bugs = rows(game.bugs, item => Array.isArray(item) ? item : []);
  const shared = new Set(), seen = new Set();
  for (const [, terms] of bugs) for (const term of terms) {
    if (seen.has(term)) shared.add(term);
    seen.add(term);
  }
  const index = {
    choice: choices(game),
    bug: bugs.map(([key, terms]) => [key, terms.filter(term => !shared.has(term))]),
    forge: rows(game.asks, item => [item[0]]),
    rule: rows(game.rules, item => [item.name]),
    perk: rows(game.perks, item => [item.name]),
    shopRemove: matches(shop?.remove, game.remove),
    shopUpgrade: matches(shop?.upgrade, game.upgrade),
    shredder: matches(bench?.rm?.title, bench?.rm?.sub, bench?.some?.[1], benchPick?.rm, game.remove, game.camp?.sqlite),
    press: matches(bench?.up?.title, bench?.some?.[0], benchPick?.up, game.camp?.wasm),
    copy: matches(bench?.copy?.title, bench?.copy?.sub, benchPick?.copy),
    atmLeave: matches(atm?.leave),
    watchAd: matches(game.watchAd),
  };
  cache.set(game, index);
  return index;
}

export function matchByPrefix(text, list) {
  const s = normalize(text);
  return list.find(([, variants]) => variants.some(v => s.includes(v)))?.[0] || '';
}

export function matchChoiceId(text, m = getMatchers()) {
  const s = normalize(text);
  const { full, parts, priced } = m.choice;
  if (full.has(s)) return full.get(s);
  if (parts.has(s)) return parts.get(s);
  // The ATM interpolates live prices. Match the two localized parts around
  // the placeholder, never an arbitrary substring from a different event.
  for (const { before, after, id } of priced) {
    if (s.startsWith(before) && s.endsWith(after) &&
        /^\d+$/.test(s.slice(before.length, s.length - after.length))) return id;
  }
  return null;
}

export const matchForgePromptId = (text, m) => matchByPrefix(text, m.forge) || null;

export function extractBugsFromText(text, m) {
  const s = normalize(text);
  return m.bug.filter(([, variants]) => variants.some(v => s.includes(v))).map(([id]) => id);
}

export function extractCardBugs(el, m) {
  const tip = el.getAttribute?.('data-tip-html') || '';
  return tip.includes('class="ai') ? extractBugsFromText(tip, m) : [];
}
