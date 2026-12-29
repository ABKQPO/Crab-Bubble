import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  catalogs, detectLanguage, format, panelLocale, keys,
  messages, msg, plural, setGameLanguage, setPanelLanguage, tags,
} from '../src/lang/index.js';
import { bossGroups, cardSchools, chapterLabel, saveChapters } from '../src/ui/language.js';
import { matchByPrefix, matchChoiceId, getMatchers, matchForgePromptId, extractBugsFromText } from '../src/ui/matchers.js';
import { formatAdvice } from '../src/ui/advice.js';
import { renderOverlayHtml } from '../src/ui/template.js';

const { version } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const params = text => (text.match(/\{\w+\}/g) || []).sort();

export async function run() {
  console.log('\n=== 9. Localized messages, HUD identification and independent language selection ===');
  const source = catalogs.zh_CN;
  const sections = ['language', 'ui', 'save', 'zone', 'advisor', 'stat', 'reason'];
  const orderedKeys = sections.flatMap(section => keys.filter(key => key.startsWith(section + '.')).sort());
  for (const [tag, locale] of Object.entries(tags)) {
    const dict = catalogs[locale];
    const raw = fs.readFileSync(new URL('../src/lang/' + locale + '.json', import.meta.url), 'utf8');
    const keyCount = [...raw.matchAll(/"(?:[^"\\]|\\.)*"\s*:/g)].length;
    assert.equal(keyCount, keys.length, locale + ' duplicate or missing keys');
    assert.deepEqual(Object.keys(dict), orderedKeys, locale + ' message order');
    setGameLanguage(tag);
    setPanelLanguage('auto');
    assert.equal(panelLocale(), locale);
    for (const key of keys) {
      assert.match(key, /^[a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)+$/);
      assert.ok(typeof dict[key] === 'string' && dict[key].trim(), locale + ' empty ' + key);
      assert.deepEqual(params(dict[key]), params(source[key]), locale + ' placeholders ' + key);
      assert.doesNotMatch(key, /^(?:game|card|card_type|effect|relic|dialogue|choice|bug|forge|rule|perk|service|summary)\./);
      assert.doesNotMatch(key, /^(?:ui\.(?:chapter_|ch_\d|ops_)|save\.chapter|zone\.(?:deck|draw|discard|exhaust)$)/);
    }
    const appName = locale === 'en_US' ? 'Crab-Bubble' : '蟹泡';
    const markup = renderOverlayHtml('', version, key => {
      assert.ok(dict[key], key);
      return msg(key);
    });
    assert.equal(dict['ui.app_name'], appName, locale);
    assert.ok(markup.includes(`id="tt">${appName} v${version}</span>`), locale);
    assert.ok(markup.includes(`id="wm" title="${appName} v${version}"`), locale);
    assert.ok(markup.includes(`aria-label="${dict['ui.open_panel']}"`), locale);
    for (const key of ['language.menu', 'ui.open_panel', 'ui.opened']) {
      assert.ok(dict[key].includes(appName), locale + ' ' + key);
    }
    assert.ok(markup.includes(dict['ui.no_ads']));
    if (locale === 'en_US') assert.doesNotMatch(markup, /\p{Script=Han}/u);
    assert.equal(format('ui.multiplier', 3), dict['ui.multiplier'].replace('{0}', 3));
    assert.deepEqual(messages({ flags: ['ui.no_ads', false] }), { flags: [dict['ui.no_ads'], false] });
    assert.equal(formatAdvice('CLEAR UI'), dict['reason.clear_ui']);
    assert.equal(msg('save.preview', { file: '$&.json' }).includes('$&.json'), true);
  }
  assert.equal(detectLanguage(['zh-Hant-HK']), 'zh-HK');
  assert.equal(detectLanguage(['zh-Hant']), 'zh-TW');
  assert.equal(detectLanguage(['zh-MO']), 'zh-HK');
  assert.equal(detectLanguage(['de', 'en-US']), 'en');
  assert.equal(detectLanguage(['fr']), 'zh-CN');
  checkGameFields();
  setGameLanguage('en');
  setPanelLanguage('zh-HK');
  assert.equal(msg('ui.flashlight_charge'), '電筒電量');
  setGameLanguage('zh-TW');
  assert.equal(panelLocale(), 'zh_HK', 'manual selection stays independent from the game');
  setPanelLanguage('auto');
  assert.equal(panelLocale(), 'zh_TW');
  setGameLanguage('en-US');
  setPanelLanguage('zh-TW');
  assert.equal(msg('ui.flashlight_charge'), '手電筒電量');
  assert.equal(msg('ui.no_ads'), '封鎖廣告');
  setPanelLanguage('auto');
  assert.equal(plural('ui.picker.count', 1), '1 item');
  assert.equal(plural('ui.picker.count', 2), '2 items');
  setGameLanguage('zh-CN');
  console.log('  [PASS] ' + keys.length + ' keys in each of ' + Object.keys(tags).length + ' catalogs');
}

function checkGameFields() {
  // Use invented labels so these checks cannot pass by consulting a bundled translation.
  const chapter = { one: { line: 'Alpha' }, two: { line: 'Beta' }, dark: { line: 'Night' } };
  const game = {
    chapters: chapter, codex: { two: ['react'], three: ['faith'] },
    statusName: id => '@effect/' + id,
    cardTerm: id => '@term/' + id,
    endTurn: '@turn',
    schools: { junk: '@junk' },
    types: { power: '@power' },
    enemyName: id => ['agent', 'clawd'].includes(id) ? 'Twins' : '@' + id,
    alameda: 'Market', mech: 'Robot', purge: 'Escape',
    boons: [{ fund: ['Σ', '90 ☀'] }, { fund: ['Ψ', '90 ☀'] }],
    camp: { vacuum: ['A', 'rest'], index: ['B', 'add star'], alter: ['C', 'raise'], rollback: ['D', 'back'] },
    camps: [{ purge: ['wash', 'clear'], purged: 'done' }, { purge: ['remove', 'one'] }],
    atm: { pay: ['+{m}G', 'pay'], early: ['now {m}', 'discount'] },
    bugs: { a: ['shared', 'first issue', 'α'], b: ['shared', 'second issue', 'β'] },
    asks: { x_any: ['[1] (test)?', ['file']] },
    rules: { oom: { name: 'scarcity' } }, perks: { heal: { name: 'bandage' } },
    events: {},
  };
  const pairs = {
    script: ['risk', 'safe'], sudo: ['yes', 'nop'], stable: ['rm', 'nop'], crash: ['yes', 'heal'],
    any: ['copy', 'up'], oneline: ['mut', 'gold'], wait: ['max', 'heal'], compile: ['up', 'gold'],
    fund: ['buy', 'gold'], backup: ['risk', 'safe'], clone: ['gold', 'heal'], paper: ['max', 'gold'],
  };
  for (const key of Object.keys(pairs)) {
    game.events[key] = { options: [[key + '!', 'Take'], [key + '?', 'Leave']] };
  }
  assert.deepEqual(cardSchools({ camps: [{ deck: 'A ×{adb} · B {fork} units，C {hand}' }] }), {
    tab: undefined, lever: undefined, pool: undefined, short: undefined, stake: undefined, check: undefined,
    adb: 'A', fork: 'B', hand: 'C',
  });
  const m = getMatchers(game);
  for (const lang of ['en', 'zh-CN', 'zh-TW', 'zh-HK']) {
    setPanelLanguage(lang);
    assert.equal(formatAdvice('+2 Weak', game), '@effect/weak +2');
    assert.equal(formatAdvice('-1 Pride', game), '@effect/pride -1');
    assert.equal(formatAdvice('CONFUSE / Junk Card', game), '@effect/confuse · @junk');
    assert.equal(formatAdvice('BET DOWN', game), '@term/tr_down');
    assert.equal(formatAdvice('POWER · END TURN', game), '@power · @turn');
    assert.equal(formatAdvice('CLEAR UI', game), msg('reason.clear_ui'));
  }
  assert.equal(m, getMatchers(game), 'cache once per game instance');
  for (const [key, ids] of Object.entries(pairs)) {
    ids.forEach((id, i) => {
      const label = game.events[key].options[i].join(' ');
      assert.equal(matchChoiceId(label, m), id === 'nop' ? 'ev_nop' : 'ev_' + key + '_' + id, label);
    });
  }
  for (const [label, id] of Object.entries({
    'Σ 90 ☀': 'boon_fund', 'Ψ': 'boon_fund', '90☀': 'boon_fund', '900☀': null,
    'Take': null, 'Leave': null, 'A rest': 'camp_heal', 'B add star': 'camp_up',
    'C raise': 'camp_max', 'D back': 'camp_skip', 'wash clear': 'camp_purge', 'remove one': 'camp_remove',
    '+45G pay': 'atm_pay', 'now 0 discount': 'atm_early', '+G pay': null, '+oopsG pay': null,
    'Overwrite save?': null, 'Fight again?': null,
  })) assert.equal(matchChoiceId(label, m), id, label);
  assert.equal(matchChoiceId('Σ 90 ☀', getMatchers({})), null, 'no cross-game aliases');
  assert.equal(matchChoiceId('Σ 90 ☀'), null);
  assert.equal(matchForgePromptId('[1] (test)?', m), 'x_any');
  assert.equal(matchForgePromptId('1 test', m), null);
  assert.deepEqual(extractBugsFromText('shared', m), []);
  assert.deepEqual(extractBugsFromText('shared <b>second issue</b>', m), ['b']);
  assert.deepEqual(extractBugsFromText('α', m), ['a']);
  assert.equal(matchByPrefix('scarcity', m.rule), 'oom');
  assert.equal(matchByPrefix('bandage', m.perk), 'heal');
  assert.equal(chapterLabel(game, saveChapters['crab-dark']), 'Night');
  assert.equal(chapterLabel({}, 'loop'), 'loop');
  const groups = bossGroups(game);
  const names = Object.fromEntries(groups.flatMap(g => g.options.map(o => [o.id, o.name])));
  assert.ok(groups.find(g => g.label === 'Beta').options.some(o => o.id === 'react'), 'codex chapter wins');
  assert.equal(names.agent, 'Twins');
  assert.equal(names.clawd, 'Twins');
  assert.equal(names.tsla, '@tsla / @spcx');
  assert.equal(names.mech, 'Robot');
  assert.equal(names.alameda, 'Market');
  assert.equal(names.purge, 'Escape');
  setPanelLanguage('zh-HK');
  assert.deepEqual(bossGroups(game), groups);
  assert.equal(matchChoiceId('Σ', getMatchers(game)), 'boon_fund');
  assert.equal(bossGroups({})[0].options[0].name, 'react');
}
