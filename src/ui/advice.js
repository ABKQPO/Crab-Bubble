import { catalogs, keys, msg } from '../lang/index.js';

// The upstream evaluator returns short English scoring tokens, including numeric deltas.
// Legacy internal tokens (e.g., Energy/Vuln/Weak/Craft/Agent/Vibe/Ultra) stay mapped here
// so localized en_US display strings can use the game's real terminology without breaking lookup.
const reasonAliases = {
  'Agent Counter': 'reason.clawd_counter',
  'Vibe Counter': 'reason.frankenrust_counter',
  'Ultra Counter': 'reason.altman_counter',
  'Ultra Only': 'reason.altman_only',
  'Hits e404': 'reason.hits_404',
  'No Leakmem': 'reason.no_memory_leak',
  'N2 Cost Bug': 'reason.n2_cost_bug',
  'Cleans Soft Junk': 'reason.cleans_bloatware',
  'Bucket Synergy': 'reason.leak_bucket_synergy',
  'Eases Gyro': 'reason.eases_shake',
  'Gyro Only': 'reason.shake_only',
  'EXIT CAGE': 'reason.exit_portrait',
  'TRIGGER OA': 'reason.trigger_approval',
  'CLEAR VERIFY': 'reason.clear_captcha',
  'FEED BP': 'reason.trigger_breakpoint',
  'REWRITE AI': 'reason.rewrite_prompt',
  UNPLUG: 'reason.cut_funding',
  UNEND: 'reason.undo_end_turn',
  'Strips Think': 'reason.strips_thinking',
  'Forget Bug': 'reason.context_amnesia_bug',
  'Halt Bug': 'reason.infinite_loop_bug',
  'Slow Bug': 'reason.stop_the_world_bug',
  'OPEN BIN': 'reason.open_recycle_bin',
  'DELAY ALARM': 'reason.delay_risk_alert',
  'Delays Alarm': 'reason.delays_risk_alert',
  '+1E Engine': 'reason.plus_1c_engine',
  '-1E Bug': 'reason.1c_bug',
  '0E Knives': 'reason.0c_knives',
  '2E+ Block': 'reason.2c_plus_block',
  '2E+ Relic': 'reason.2c_plus_relic',
  'Beat Free 2E+': 'reason.beat_free_2c_plus',
  'Copies 2E': 'reason.copies_2c',
  'Copies 2E Bomb': 'reason.copies_2c_bomb',
  'Energy Cycle': 'reason.compute_cycle',
  'Energy Engine': 'reason.compute_engine',
  'Energy Payoff': 'reason.compute_payoff',
  'Extra Energy': 'reason.extra_compute',
  'FULL ENERGY': 'reason.full_compute',
  'Free 0E Debunk': 'reason.free_0c_debunk',
  'Free 2E+ Card': 'reason.free_2c_plus_card',
  'GIVE ENERGY': 'reason.give_compute',
  'KILL +1E': 'reason.kill_plus_1c',
  'KILL +2E': 'reason.kill_plus_2c',
  'Long-Fight E': 'reason.long_fight_compute',
  'Loop Energy': 'reason.loop_compute',
  'NEW ENERGY': 'reason.new_compute',
  'No 2E+ Cards': 'reason.no_2c_plus_cards',
  'Spam -> Energy': 'reason.spam_compute',
  'Spare E -> Block': 'reason.spare_compute_block',
  'T1 0E 14 Dmg': 'reason.t1_0c_14_dmg',
  'Turn-1 Energy': 'reason.turn_1_compute',
  'Banked Energy': 'reason.banked_compute',
  'Junk -> Energy': 'reason.junk_compute',
  'No 2E+ Target': 'reason.no_2c_target',
  'PATCH 0E': 'reason.patch_0c',
  'Spare E Carry': 'reason.spare_compute_carry',
  'APPLY VULN': 'reason.apply_deprecated',
  'Needs Vuln': 'reason.needs_deprecated',
  'No Vuln': 'reason.no_deprecated',
  'POP VULN': 'reason.pop_deprecated',
  'Pop Vuln Synergy': 'reason.pop_deprecated_synergy',
  'Self Vuln': 'reason.self_deprecated',
  'T1 1.5x Vuln': 'reason.t1_1_5x_deprecated',
  'Team 1.5x Vuln': 'reason.team_1_5x_deprecated',
  'Vuln AoE': 'reason.deprecated_aoe',
  'Vuln Burst': 'reason.deprecated_burst',
  'Blocks Weak': 'reason.blocks_throttled',
  'Self Weak': 'reason.self_throttled',
  'Weak Immune': 'reason.throttled_immune',
  '+2 Craft Start': 'reason.plus_2_start_flow',
  '+CRAFT': 'reason.plus_flow',
  'Breaks Craft': 'reason.breaks_flow',
  'Craft Synergy': 'reason.flow_synergy',
  'Low Craft': 'reason.low_flow',
};

// Keys here are tokens emitted by the evaluator. Never use translated
// display text to infer a card ID, status or action.
const effectIds = {
  Liq: 'liq', RIIR: 'riir', RiiR: 'riir', Vuln: 'vuln', Weak: 'weak',
  Confuse: 'confuse', CONFUSE: 'confuse', Err: 'err', Pride: 'pride', Craft: 'craft',
};
const cardTerms = {
  'BET UP': 'tr_up', 'BET DOWN': 'tr_down', 'STOP LOSS': 'tr_stop',
  LIQUIDATE: 'lv_force', SHORT: 'lv_short', Short: 'lv_short',
};
function nativeTerm(token, game) {
  if (!game) return;
  if (Object.hasOwn(effectIds, token)) return game.statusName?.(effectIds[token]);
  if (Object.hasOwn(cardTerms, token)) return game.cardTerm?.(cardTerms[token]);
  switch (token) {
    case 'Junk': case 'Junk Card': return game.schools?.junk;
    case 'POWER': case 'Power': return game.types?.power;
    case 'ENERGY': case 'Energy': return game.energy;
    case 'END TURN': return game.endTurn;
    case 'BUY FTT': return game.tradeEnd;
    case 'GENERATE': return game.generate;
    case 'CLOSE': return game.close;
    case 'CLEAR AD': return game.closeAd;
    case 'LEAVE': return game.atm?.leave?.[0];
    case 'SKIP': return game.skip;
    case 'TAKE': return game.take;
    case 'UP': return game.upgrade;
    case 'Heal +8 HP': return game.events?.crash?.options?.[1]?.[1];
  }
}

let reasons, stats;
function initTokens() {
  reasons = new Map();
  stats = new Map();
  for (const key of keys) {
    if (key.startsWith('reason.')) reasons.set(catalogs.en_US[key], key);
    if (key.startsWith('stat.')) stats.set(catalogs.en_US[key], key);
  }
  for (const [token, key] of Object.entries(reasonAliases)) reasons.set(token, key);
}
const values = [
  [/^SCORE (.+)$/, 'points'],
  [/^BAD BUGS \(-(\d+)G\)$/, 'bad_bugs'],
  [/^Capped at (.+)$/, 'cap'],
  [/^Boost x(.+)$/, 'boost'],
  [/^Purge (\d+) Debt$/, 'debt'],
  [/^Deck (\d+) \/ Weak$/, 'weak'],
  [/^Deck (\d+) \/ Skip Copy$/, 'skip_copy'],
  [/^(.+)x->(.+)x RIIR$/, 'riir'],
  [/^(.+)x->(.+)x Mul$/, 'mul'],
  [/^(.+)th->(.+)rd 3x$/, 'triple'],
  [/^KILL \+(\d+)E$/, 'kill'],
  [/^CLICK (\d+)X$/, 'click'],
  [/^GEN #(\d+)$/, 'gen'],
];

export function formatAdvice(str, game) {
  if (!str) return '';
  const term = nativeTerm(str, game);
  if (term) return term;
  if (!reasons) initTokens();
  const reason = reasons.get(str);
  if (reason) return msg(reason);
  if (str.includes(' / ') && !str.startsWith('Deck ')) return str.split(' / ').map(part => formatAdvice(part, game)).join(' · ');
  if (str.includes(' · ')) return str.split(' · ').map(part => formatAdvice(part, game)).join(' · ');
  const stat = str.match(/^([+-]\d+%?)\s*(.*)$/);
  if (stat) {
    const label = nativeTerm(stat[2], game) || (stats.has(stat[2]) && msg(stats.get(stat[2])));
    if (label) return label + ' ' + stat[1];
  }
  const score = str.match(/^(UP|DEL|COPY|BUY|BEST|NO GOLD) (?:#(\d+) )?(-?[\d.]+)$/);
  if (score) {
    const action = msg('advisor.action.' + score[1].replace(' ', '_'));
    return msg(score[2] ? 'advisor.rank' : 'advisor.score', { action, rank: score[2], score: score[3] });
  }
  if (str.startsWith('Up: ')) return msg('advisor.up', { value: formatAdvice(str.slice(4), game) });
  if (str.startsWith('DRAG -> ')) return msg('advisor.drag', { target: str.slice(8) });
  if (str.startsWith('PICK ')) return msg('advisor.pick', { target: str.slice(5) });
  for (const [pattern, key] of values) {
    const match = str.match(pattern);
    if (match) return msg('advisor.' + key, { value: match[1], from: match[1], to: match[2] });
  }
  return str;
}
