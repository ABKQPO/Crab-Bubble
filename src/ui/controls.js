import { chapterLabel, plain, saveChapters } from './language.js';
import { msg, panelLocale, optionalMsg } from '../lang/index.js';
import { createFacePreview } from './face.js';
import { mountSaves, onTitleScreen } from './saves.js';
import { mountTower } from './tower.js';
export function controls({ root, host, api, cfg, win, orb, hack, activateTab }) {
  const el = id => root.getElementById(id);
  const tip = el('help'), tabs = el('tabs');
  const btn = (name, fn) => {
    const a = document.createElement('button');
    a.type = 'button';
    a.textContent = name;
    a.onclick = fn;
    return a;
  };
  const ex = () => api()?.extended;
  const face = createFacePreview(tip, win);
  const icons = new Map();
  const statusName = key => ex()?.statusName?.(key) || key;
  const relicInfo = node => [node.querySelector('.pickText')?.textContent, node.getAttribute('aria-description')];
  function iconFor(key) {
    if (!icons.has(key)) {
      const data = ex()?.effectBadge(key);
      const mark = document.createElement('i');
      mark.className = 'fxIcon';
      mark.setAttribute('aria-hidden', 'true');
      if (data?.icon) {
        mark.style.setProperty('--c', data.color);
        mark.innerHTML = data.icon;
      }
      if (!mark.querySelector('svg > *')) mark.textContent = statusName(key)[0];
      icons.set(key, mark);
    }
    return icons.get(key).cloneNode(true);
  }
  el('shield').parentElement.prepend(iconFor(':shield'));
  const cardInfo = (id, up, live, bugs) => {
    const d = ex()?.info(id);
    if (!d) return [];
    const game = api()?.getGameText?.();
    const variant = upgraded => {
      const face = ex().describeCard?.({ id, up: upgraded });
      const values = { ...d.n, ...(upgraded ? d.up : {}) };
      const text = face?.plain || face?.text || d.plain || d.text;
      return [face?.cost ?? values.cost ?? d.cost ?? '—',
        plain(text).replace(/\{(\w+)\}/g, (token, key) => values[key] ?? token)];
    };
    up = !!(up && d.up);
    const [cost, text] = variant(up);
    const [otherCost, otherText] = d.up ? variant(!up) : [];
    return [
      (live?.name || d.name || id) + (up && !live?.name?.endsWith('+') ? ' +' : ''),
      [d.type && (game?.types?.[d.type] || (d.type === 'junk' && game?.schools?.junk) || d.type),
        d.kw?.includes('unplayable') ? game?.unplayable : msg('ui.compute', { cost: live?.cost ?? cost })]
        .filter(Boolean).join(' · '),
      plain(live?.plain || live?.text) || text,
      d.up ? msg('ui.card.variant', { state: up ? msg('ui.base') : msg('ui.upgraded'), cost: otherCost }) +
        '\\n' + otherText : '',
      (bugs || []).map(k => game?.bugs?.[k?.id || k]?.[1]).filter(Boolean).join('\\n'),
    ];
  };
  let fx = 'pride',
    unit,
    units = [],
    sig = '',
    deckSig = '',
    rows = [],
    armed,
    anchor;
  const effectInfo = k => {
    const n = unit?.st?.[k] || 0,
      [name, desc] = ex()?.statusInfo(k, n) || [statusName(k), ''];
    return [name, n ? msg('ui.effect.stacks', { count: n }) : msg('ui.inactive_1_stack_shown'), plain(desc)];
  };
  const hide = () => {
    if (!tip.hidden) tip.hidden = true;
    anchor = null;
  };
  function positionTip(node) {
    const picker = node.closest('.picker'), panel = win.getBoundingClientRect();
    const box = picker ? picker.getBoundingClientRect() : panel;
    const a = node.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, pad = 10;
    let x = Math.max(box.right, panel.right) + pad, y = a.top;
    if (x + w > innerWidth - pad) x = Math.min(box.left, panel.left) - w - pad;
    if (x < pad && picker) {
      x = box.right + w + 2 * pad <= innerWidth ? box.right + pad : box.left - w - pad;
    }
    const overPanel = x < pad || (x < panel.right && x + w > panel.left);
    const top = overPanel ? tabs.getBoundingClientRect().bottom + 6 : pad;
    if (x < pad) {
      x = Math.min(innerWidth - w - pad, a.left);
      y = a.top - top > h + pad || a.top - top > innerHeight - a.bottom ? a.top - h - pad : a.bottom + pad;
    }
    tip.style.left = Math.max(pad, x) + 'px';
    tip.style.top = Math.max(pad, Math.min(innerHeight - h - pad, Math.max(top, y))) + 'px';
  }
  const show = node => {
    if (!node || host.hidden || !node.isConnected || node.getAttribute('aria-expanded') === 'true') return hide();
    const k = node.dataset.help,
      row = rows[+node.dataset.idx];
    const owned = k === 'owned' && row;
    if (owned || k === 'card') {
      const id = node.dataset.card || el('card-sel').value;
      const card = owned ? row.instances.at(-1) || row.card : { id, up: !!(cfg.cardUpgraded && ex()?.info(id)?.up) };
      try {
        const model = ex()?.previewFace(card, owned ? row.live : null);
        if (model && face.show(model, node)) {
          anchor = node;
          return;
        }
      } catch {} // Keep the text tooltip available on incompatible game versions.
    }
    tip.classList.remove('faceTip');
    let lines =
      k === 'shield'
        ? [
            msg('ui.block'),
            msg('ui.effect.block', { count: unit?.block || 0 }),
            msg('ui.block.description'),
            msg('ui.block.piercing'),
          ]
        : k === 'fx'
          ? effectInfo(node.dataset.key || fx)
          : k === 'owned' && row
            ? cardInfo(row.card.id, row.card.up, row.live, row.card.bugs)
            : k === 'relic'
              ? relicInfo(node)
              : cardInfo(node.dataset.card || el('card-sel').value, cfg.cardUpgraded);
    if (!lines?.length) return hide();
    anchor = node;
    tip.replaceChildren(
      ...lines.map((s, i) => {
        let item = document.createElement(i ? 'div' : 'b');
        item.textContent = s || '';
        item.hidden = !s;
        return item;
      }),
    );
    if (k === 'fx' || k === 'shield') {
      const key = k === 'shield' ? ':shield' : node.dataset.key || fx;
      if (key) tip.firstChild.prepend(iconFor(key));
    } else if (k === 'relic') {
      const icon = node.querySelector('img');
      if (icon) tip.firstChild.prepend(icon.cloneNode());
    }
    tip.hidden = false;
    positionTip(node);
  };
  root.addEventListener('pointerover', e => {
    const node = e.target.closest?.('[data-help]');
    if (e.pointerType !== 'touch' && node && anchor !== node) show(node);
  });
  root.addEventListener('pointerout', e => {
    if (e.pointerType !== 'touch' && anchor && !anchor.contains(e.relatedTarget)) hide();
  });
  root.addEventListener('click', e => {
    const node = e.target.closest?.('[data-help]');
    if (node && !e.target.closest('.act')) show(node);
    else hide();
  });
  root.addEventListener('change', e => {
    if (e.target.id === 'card-sel') cardPreview();
    if (e.target.dataset.c === 'cardUpgraded') cardPreview();
    if (anchor) show(anchor);
  });
  root.addEventListener(
    'scroll',
    e => {
      if (!anchor || e.target.id === 'pickList') return;
      if (!anchor.isConnected || !anchor.matches(':hover') || !matchMedia('(hover:hover)').matches) return hide();
      if (tip.classList.contains('faceTip')) face.position(anchor);
      else positionTip(anchor);
    },
    true,
  );
  window.addEventListener('blur', hide);
  window.addEventListener('resize', hide);
  window.addEventListener(
    'pointerdown',
    e => {
      if (!e.composedPath().includes(host)) hide();
    },
    true,
  );
  const note = (id, fn, success = '') => {
    try {
      fn();
      el(id).textContent = success;
      tick();
    } catch (e) {
      el(id).textContent = e.message || msg('ui.operation_failed');
    }
  };
  const val = (id, n) => {
    const a = el(id);
    if (root.activeElement !== a && a.dataset.edited !== '1' && a.value !== String(n ?? '')) a.value = n ?? '';
  };
  const watch = (id, apply) => {
    const a = el(id);
    a.oninput = () => (a.dataset.edited = '1');
    a.onfocus = () => a.select();
    a.onkeydown = e => {
      if (e.key === 'Enter') {
        apply();
        a.blur();
      }
      if (e.key === 'Escape') {
        a.dataset.edited = '';
        a.blur();
      }
    };
  };
  const clean = id => {
    el(id).dataset.edited = '';
    el(id).blur();
  };
  const cardSelect = el('card-sel'), cardList = el('cardList'), cardFilter = el('card-filter');
  let cards = [], chosenCard;
  function cardPreview() {
    const id = cardSelect.value;
    el('cardPreview').textContent =
      cardInfo(id, cfg.cardUpgraded).filter(Boolean).slice(0, 3).join(' · ') || msg('ui.no_matching_cards');
    chosenCard?.classList.remove('chosen');
    chosenCard = cards.find(row => row.id === id)?.button;
    chosenCard?.classList.add('chosen');
    el('b-card-hand').disabled = el('b-card-deck').disabled = !id || !!ex()?.runReadOnly?.();
  }
  function filterRows(rows, input, current) {
    const query = input.value.trim().toLowerCase();
    let first = -1;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], hidden = !row.search.includes(query);
      if (hidden !== row.hidden) row.button.hidden = row.hidden = hidden;
      if (!hidden && first < 0) first = i;
    }
    return rows[current] && !rows[current].hidden ? current : first;
  }
  function filterCards(force = false) {
    const current = cards.findIndex(row => row.id === cardSelect.value);
    const next = filterRows(cards, cardFilter, current);
    if (current !== next || next < 0) cardSelect.value = cards[next]?.id || '';
    if (force || next !== current) cardPreview();
  }
  cardFilter.addEventListener('input', () => filterCards());
  cardList.addEventListener('click', e => {
    const node = e.target.closest('button[data-card]');
    if (!node || node.hidden) return;
    cardSelect.value = node.dataset.card;
    cardPreview();
  });
  function rebuild(items, labelFor) {
    const reuse = cards.length === items.length && cards.every((row, i) => row.id === items[i].id);
    if (!reuse) {
      cards = items.map(({ id }) => {
        const button = document.createElement('button');
        button.type = 'button';
        Object.assign(button.dataset, { help: 'card', card: id });
        return { button, id, hidden: false };
      });
    }
    for (let i = 0; i < items.length; i++) {
      const row = cards[i], label = labelFor(items[i]);
      if (row.label === label) continue;
      row.button.textContent = row.label = label;
      row.search = (label + row.id).toLowerCase();
    }
    if (!reuse) cardList.replaceChildren(...cards.map(row => row.button));
    filterCards(true);
  }
  const fxQuery = el('fxQuery'), fxList = el('fxList');
  let effects = [], chosenEffect, previewCount;
  function renderFx() {
    const active = Object.keys(unit?.st || {}).filter(k => Number.isFinite(unit.st[k]));
    const available = new Set([...(ex()?.statusKeys?.() || []), ...active]);
    effects = Array.from(available, key => {
      const name = statusName(key), button = document.createElement('button');
      const label = document.createElement('span');
      label.textContent = name;
      button.type = 'button';
      button.append(iconFor(key), label);
      Object.assign(button.dataset, { help: 'fx', key });
      return { button, key, search: (name + key).toLowerCase(), hidden: false };
    });
    fxList.replaceChildren(...effects.map(row => row.button));
    previewCount = undefined;
    filterEffects();
  }
  function filterEffects() {
    const selected = filterRows(effects, fxQuery, effects.findIndex(row => row.key === fx));
    choose(effects[selected]?.button);
  }
  function choose(button) {
    const k = button?.dataset.key;
    if (fx !== k) {
      clean('layers');
      previewCount = undefined;
    }
    fx = k;
    chosenEffect?.classList.remove('chosen');
    chosenEffect = button;
    chosenEffect?.classList.add('chosen');
    syncFx();
  }
  function syncFx() {
    const count = unit?.st?.[fx] || 0;
    val('layers', count);
    val('shield', unit?.block || 0);
    if (count === previewCount) return;
    previewCount = count;
    el('layers').min = fx === 'pride' || fx === 'liq' ? -999 : 0;
    const info = fx ? effectInfo(fx).join(' · ') : msg('ui.no_matching_effects');
    const preview = el('fxPreview');
    if (preview.dataset.summary !== info || preview.dataset.key !== (fx || '')) {
      preview.dataset.summary = info;
      preview.dataset.key = fx || '';
      preview.textContent = info;
      if (fx) preview.prepend(iconFor(fx));
    }
  }
  function target(u) {
    unit = u;
    sig = '';
    clean('shield');
    clean('layers');
    renderFx();
  }
  fxQuery.oninput = filterEffects;
  fxList.addEventListener('click', e => {
    const button = e.target.closest('button[data-key]');
    if (button && !button.hidden) choose(button);
  });
  el('target').onchange = () => target(units[el('target').selectedIndex]);
  for (const id of ['less', 'more', 'layerSet', 'clearFx', 'shieldSet']) {
    const edit = () =>
      note(
        'fxMsg',
        () => {
          const block = id === 'shieldSet',
            key = block ? ':shield' : fx,
            input = block ? 'shield' : 'layers';
          const n = unit?.st?.[fx] || 0;
          ex().changeValue(
            unit,
            key,
            id === 'less' ? n - 1 : id === 'more' ? n + 1 : id === 'clearFx' ? 0 : el(input).valueAsNumber,
          );
          clean(input);
          syncFx();
        },
        msg('ui.applied'),
      );
    el(id).onclick = edit;
    if (id.endsWith('Set')) watch(id === 'shieldSet' ? 'shield' : 'layers', edit);
  }
  const pileBar = el('roomPiles');
  const pileButtons = ['draw', 'disc', 'exh'].map(key => {
    const button = btn('', () => ex().openPile(key));
    pileBar.append(button);
    return { key, button };
  });
  function owned() {
    const counts = ex().roomPiles?.(), names = api()?.getGameText?.()?.piles;
    const hidePiles = !counts || !names;
    if (pileBar.hidden !== hidePiles) pileBar.hidden = hidePiles;
    if (!hidePiles) for (const { key, button } of pileButtons) {
      const n = counts[key] || 0, label = names[key] + ' × ' + n;
      if (button.textContent !== label) button.textContent = label;
      if (button.disabled !== !n) button.disabled = !n;
    }
    const next = ex().deckRows(),
      q = el('ownedQuery').value.trim().toLowerCase();
    const key = next.map(r => r.card.id + !!r.card.up + r.zone + (r.readOnly ? '#' + (r.card.uid ?? '') : '')).join('|') + ':' + q;
    if (deckSig === key && rows.every((r, i) => r.readOnly || r.card === next[i]?.card)) {
      rows = next;
      return;
    }
    if (anchor?.dataset.help === 'owned') hide();
    deckSig = key;
    rows = next;
    armed = null;
    const nodes = [];
    const game = api()?.getGameText?.();
    const piles = { deck: game?.deck, draw: game?.piles?.draw, discard: game?.piles?.disc, exhaust: game?.piles?.exh };
    rows.forEach((r, i) => {
      const c = r.card,
        d = ex().info(c.id);
      if (!d || !(d.name + c.id).toLowerCase().includes(q)) return;
      const item = document.createElement('div');
      item.className = 'ownedRow';
      Object.assign(item.dataset, { help: 'owned', idx: i });
      const zone = piles[r.zone] || optionalMsg('zone.' + r.zone) || r.zone;
      const prefix = r.permanent || (r.readOnly && !c.temp) ? zone : msg('ui.temp_zone', { zone });
      const title = btn(prefix + '  ' + d.name + (c.up ? ' +' : ''), () => {});
      const up = btn(c.up ? msg('ui.downgrade') : msg('ui.upgrade'), () => note('ownedMsg', () => ex().deckChange(c, !c.up)));
      up.disabled = !d.up || !!r.readOnly || readOnly;
      up.className = 'act';
      const del = btn(msg('ui.remove'), () => {
        if (armed !== item) {
          if (armed) armed.lastChild.textContent = msg('ui.remove');
          armed = item;
          del.textContent = msg('ui.confirm');
          setTimeout(() => {
            if (armed === item) {
              armed = null;
              del.textContent = msg('ui.remove');
            }
          }, 3000);
          return;
        }
        note('ownedMsg', () => ex().deckChange(c, null), msg('ui.removed'));
      });
      del.className = 'act danger';
      del.disabled = !!r.readOnly || readOnly;
      item.append(title, up, del);
      nodes.push(item);
    });
    el('owned').replaceChildren(...(nodes.length ? nodes : [rows.length ? msg('ui.deck.no_matches') : msg('ui.start_a_run_first')]));
  }
  el('ownedQuery').oninput = owned;
  for (const [id, up] of [
    ['b-up-all', true],
    ['b-down-all', false],
  ])
    el(id).onclick = () => note('ownedMsg', () => ex().deckChange(null, up), up ? msg('ui.all_cards_upgraded') : msg('ui.all_upgrades_reverted'));
  el('redeal').onclick = () => note('cardMsg', () => ex().redeal(), msg('ui.hand_redrawn'));
  for (const k of ['energy', 'maxEnergy', 'tabs', 'light', 'tickets', 'levers']) {
    const set = () =>
      note(
        'valueMsg',
        () => {
          ex()[['light', 'tickets'].includes(k) ? 'runValue' : 'combatValue'](k, el('val-' + k).valueAsNumber);
          clean('val-' + k);
        },
        msg('ui.updated'),
      );
    el('set-' + k).onclick = set;
    watch('val-' + k, set);
  }
  const saves = mountSaves({ root, el, hack, api });
  const tower = mountTower(root, api, cfg, activateTab);
  const saveLabel = k => chapterLabel(api()?.getGameText?.(), saveChapters[k]);
  let stamp = null,
    editing = null;
  const readSlot = () => {
    editing = null;
    el('saveFields').replaceChildren();
    try {
      const k = el('saveKey').value;
      if (!Object.hasOwn(saveChapters, k)) return;
      const raw = localStorage.getItem(k),
        d = JSON.parse(raw),
        r = d.run,
        items = [];
      if (!r || !Number.isFinite(r.gold)) throw Error(msg('ui.no_local_save_found'));
      for (const [id, title, max] of [
        ['gold', 'ui.gold', 99999999],
        ['maxHp', 'ui.max_hp', 999999],
        ['hp', 'ui.hp', 999999],
        ['light', 'ui.flashlight_charge', 100],
        ['tickets', 'ui.vouchers', 999999],
      ]) {
        const obj = id === 'light' ? r.dark : r;
        if (!Number.isFinite(obj?.[id]) || (id === 'tickets' && r.side !== 'rush')) continue;
        const line = document.createElement('label'),
          n = document.createElement('input');
        n.type = 'number';
        n.min = ['maxHp', 'hp'].includes(id) ? 1 : 0;
        n.max = max;
        n.value = obj[id];
        line.className = 'row';
        line.append(msg(title), n);
        el('saveFields').append(line);
        items.push({ id, title, obj, n });
      }
      editing = { k, raw, d, items };
      el('saveNote').textContent = msg('ui.save.auto_backup');
    } catch (e) {
      el('saveNote').textContent = msg('ui.unable_to_read_save');
    }
  };
  el('saveKey').onchange = readSlot;
  el('saveBackup').onclick = () => {
    if (!editing) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([editing.raw], { type: 'application/json' }));
    a.download = editing.k + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  };
  el('saveApply').onclick = () => {
    if (!editing || !onTitleScreen()) return;
    try {
      const { k, raw, d, items } = editing;
      if (localStorage.getItem(k) !== raw || el('saveKey').value !== k) {
        readSlot();
        throw Error(msg('ui.save.stale'));
      }
      for (const { n, title } of items)
        if (!Number.isSafeInteger(n.valueAsNumber) || !n.validity.valid)
          throw Error(msg('ui.range', { name: msg(title), min: n.min, max: n.max }));
      const max = items.find(a => a.id === 'maxHp')?.n.valueAsNumber,
        hp = items.find(a => a.id === 'hp')?.n.valueAsNumber;
      if (hp > max) throw Error(msg('ui.hp_cannot_exceed_max_hp'));
      if (!items.some(({ n, obj, id }) => obj[id] !== n.valueAsNumber)) throw Error(msg('ui.change_a_value_first'));
      localStorage.setItem(k + '-before-panel', raw);
      for (const { n, obj, id } of items) obj[id] = n.valueAsNumber;
      const next = JSON.stringify(d);
      if (hack._setItem) hack._setItem(k, next);
      else localStorage.setItem(k, next);
      if (localStorage.getItem(k) !== next) throw Error(msg('ui.write_failed_please_reload'));
      location.reload();
    } catch (e) {
      el('saveNote').textContent = e.message;
    }
  };
  for (const id of ['renewPass', 'clearMobile']) el(id).onclick = () => note('valueMsg', () => ex()[id](), msg('ui.done'));
  el('buyOut').onclick = e => {
    const button = e.currentTarget;
    if (ex().buyOut(button.dataset.effect)) button.disabled = true;
    chapterStamp = '';
  };
  function chapterHint(id, game) {
    if (id === 'captcha') {
      const card = ex().describeCard?.({ id: 'dirty_verify', up: false });
      return plain(card?.plain || card?.text) || game?.cardName?.('dirty_verify') || id;
    }
    if (id === 'due') return msg('ui.turns_left');
    if (id === 'order') return game?.oa?.hint || id;
    if (id === 'groupA' || id === 'groupB') return game?.gray?.[id === 'groupA' ? 'a' : 'b'] || id;
    if (id.startsWith('g_')) return ex().statusInfo(id, 1)?.[1] || statusName(id);
    return statusName(id);
  }
  let chapterStamp;
  function chapterPanel() {
    const info = ex().chapterInfo(),
      key = panelLocale() + JSON.stringify(info);
    if (key === chapterStamp) return;
    chapterStamp = key;
    const { ch4, hints = [], known, battle, clear, steps } = info;
    el('chapterExtra').hidden = known == null && !battle && steps == null && !hints.length;
    const game = api()?.getGameText?.();
    el('chapterName').textContent = chapterLabel(game, ch4 ? 'four' : 'hard');
    el('clearMobile').hidden = !battle || readOnly;
    el('clearMobile').disabled = !clear;
    const buyOut = el('buyOut');
    buyOut.hidden = !info.release;
    if (info.release) {
      buyOut.dataset.effect = info.release;
      buyOut.textContent = msg('ui.buy_out', { name: statusName(info.release) });
      buyOut.disabled = !info.canRelease;
    }
    el('renewPass').hidden = steps == null;
    el('renewPass').disabled = readOnly || steps === 30;
    const lines = hints.map(hint => {
      if (typeof hint === 'string') return [chapterHint(hint, game)];
      const [id, value] = hint;
      if (id === 'bp') {
        const description = ex().statusInfo(id, value)?.[1];
        if (description) return [plain(description)];
      }
      const detail = id === 'order' ? value.map(i => game?.oa?.name?.[i] || i).join(' → ') : value;
      return [chapterHint(id, game), detail];
    });
    if (known != null) lines.push([msg('ui.terms_learned'), known]);
    if (steps != null) lines.push([msg('ui.steps_left_on_pass'), steps]);
    const target = el('chapterHint');
    target.replaceChildren();
    for (const line of lines) {
      const row = document.createElement('div');
      for (const [i, l] of line.entries()) {
        if (i) row.append(' · ');
        for (const [j, p] of String(l).split(' → ').entries()) {
          if (j) row.append(' → ');
          row.append(document.createTextNode(p));
        }
      }
      target.append(row);
    }
  }
  const editableKeys = Object.keys(saveChapters);
  const writeControls = [
    's-dmg', 'b-block', 'b-en', 'b-draw', 'b-win',
    'redeal', 'b-add-relic', 'b-all-relics', 'b-up-all', 'b-down-all', 'b-purge',
    'b-hp', 'b-maxhp', 'b-heal', 'b-gold', 'b-g10k', 'b-g99k', 'b-gates', 'b-services', 'b-boss',
    'set-energy', 'set-maxEnergy', 'set-tabs', 'set-levers', 'set-light', 'set-tickets',
  ].map(el);
  for (const name of ['godMode', 'oneShot', 'infEnergy', 'noJunk', 'infLight', 'freezeFoes']) {
    writeControls.push(root.querySelector('input[data-c="' + name + '"]'));
  }
  let readOnly = false, inputs;
  function syncAccess(tab, defense) {
    const locked = defense ? defense.live : !!ex()?.runReadOnly?.();
    const note = el('snapshotNote');
    const hideNote = !locked || tab === 'misc' || tab === 'agi' || !!defense && tab === 'combat';
    if (note.hidden !== hideNote) note.hidden = hideNote;
    if (tab === 'combat') {
      const button = el('b-clear-fx');
      const caption = msg(locked ? 'ui.close_popups' : 'ui.clear_pop_ups_debuffs');
      if (button.textContent !== caption) button.textContent = caption;
      const disabled = locked && !ex().canClosePopups?.();
      if (button.disabled !== disabled) button.disabled = disabled;
    }
    if (locked === readOnly) return;
    readOnly = locked;
    deckSig = chapterStamp = '';
    for (const button of writeControls) button.disabled = locked;
    if (locked) inputs = [el('in-hp').value, el('in-gold').value];
    else [el('in-hp').value, el('in-gold').value] = inputs;
    for (const id of ['in-hp', 'in-gold', 'val-energy', 'val-maxEnergy', 'val-tabs', 'val-levers', 'val-light', 'val-tickets']) {
      clean(id);
      el(id).readOnly = locked;
    }
    cardPreview();
  }
  function unitLabel(u, i) {
    return i ? (u.name || (u.def?.name || msg('ui.enemy')) + ' · ' + i) : msg('ui.self');
  }
  let prevScene;
  function tick() {
    if (document.hidden || host.hidden || !cfg.menuOpen || cfg.menuCollapsed) return;
    const defense = tower(), tab = cfg.activeTab;
    syncAccess(tab, defense);
    if (tab === 'misc') {
      const slots = saves();
      const keys = slots ? editableKeys.filter(k => slots.has(k)) : [];
      const nextStamp = keys.join();
      if (stamp !== nextStamp) {
        stamp = nextStamp;
        el('saveEdit').hidden = !keys.length;
        el('saveKey').replaceChildren(...keys.map(k => new Option(saveLabel(k), k)));
        readSlot();
      }
      return;
    }
    if (tab !== 'run' && tab !== 'effect' && tab !== 'library') return;
    if (!ex()) return;
    if (tab === 'library') return owned();
    const s = ex().scene(),
      b = s.b;
    if (prevScene !== b) {
      prevScene = b;
      for (const k of ['energy', 'maxEnergy', 'tabs', 'light', 'tickets', 'levers']) clean('val-' + k);
    }
    if (tab === 'run') {
      chapterPanel();
      const state = api().getState();
      if (readOnly) {
        val('in-hp', state.hp);
        val('in-gold', state.gold);
      }
      for (const [k, n] of Object.entries({
        energy: b?.energy,
        maxEnergy: b?.maxEnergy,
        levers: b?.base?.lev?.n ?? (b?.ch3 ? b.levers : null),
        tabs: b?.base?.tab?.n ?? (b?.ch2 && !b.run?.dark ? b.tabs : null),
        light: state.darkLight,
        tickets: ex().tickets(),
      })) {
        const row = el('val-' + k).parentElement;
        const hidden = !Number.isFinite(n);
        if (row.hidden !== hidden) row.hidden = hidden;
        val('val-' + k, n);
      }
      return;
    }
    const next = s.units || [];
    if (next.length !== units.length || next.some((x, i) => x !== units[i] || (s.readOnly && unitLabel(x, i) !== el('target').options[i]?.textContent))) {
      units = next;
      el('target').replaceChildren(
        ...(units.length
          ? units.map((u, i) => new Option(unitLabel(u, i), i))
          : [new Option(msg('ui.editable_in_combat'), '')]),
      );
      if (!units.includes(unit)) target(units[0]);
      el('target').selectedIndex = Math.max(0, units.indexOf(unit));
    }
    const vitals = el('targetVitals');
    const hpText = unit && s.readOnly ? msg('ui.hp') + ' ' + unit.hp + '/' + unit.maxHp : '';
    if (vitals.textContent !== hpText) vitals.textContent = hpText;
    if (vitals.hidden !== !hpText) vitals.hidden = !hpText;
    el('shield').readOnly = el('layers').readOnly = !!s.readOnly;
    for (const id of ['shieldSet', 'layerSet', 'clearFx', 'less', 'more']) {
      const button = el(id), disabled = !unit || !!s.busy || (!fx && id !== 'shieldSet');
      if (button.disabled !== disabled) button.disabled = disabled;
    }
    const stacks = Object.entries(unit?.st || {}).filter(([k, n]) => Number.isFinite(n) && n);
    const key = JSON.stringify(stacks);
    if (key !== sig) {
      sig = key;
      el('current').replaceChildren(
        ...stacks.map(([k, n]) => {
          const a = btn(statusName(k) + ' × ' + n, () => {
            fxQuery.value = '';
            const index = effects.findIndex(row => row.key === k);
            if (index < 0) {
              fx = k;
              renderFx();
            } else {
              filterRows(effects, fxQuery, index);
              choose(effects[index].button);
            }
          });
          a.prepend(iconFor(k));
          Object.assign(a.dataset, { help: 'fx', key: k });
          return a;
        }),
      );
    }
    syncFx();
  }
  el('target').add(new Option(msg('ui.editable_in_combat'), ''));
  renderFx();
  root.addEventListener('click', () => queueMicrotask(tick));
  setInterval(tick, 220);
  root.addEventListener('localechange', () => {
    hide();
    sig = deckSig = '';
    for (const option of el('saveKey').options) option.textContent = saveLabel(option.value);
    for (const { title, n } of editing?.items || []) n.previousSibling.data = msg(title);
    if (editing) el('saveNote').textContent = msg('ui.save.auto_backup');
    for (const [i, option] of Array.from(el('target').options).entries()) {
      option.textContent = !units.length ? msg('ui.editable_in_combat') : unitLabel(units[i], i);
    }
    previewCount = undefined;
    syncFx();
    tick();
  });
  return { rebuild, hide, show, tick };
}
