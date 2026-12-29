import { chapterLabel, plain, saveChapters } from './language.js';
import { msg, hookLocale, optionalMsg } from '../lang/index.js';
import { createFacePreview } from './face.js';
export function controls({ root, host, api, cfg, win, orb, hack }) {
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
  const relicInfo = node => [node.querySelector('.pickText')?.textContent, node.getAttribute('aria-description')];
  const enabled = () => api()?.isOnline() === false;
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
      k === 'owned' && row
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
    if (k === 'relic') {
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
      if (!enabled()) throw Error(msg('ui.solo_runs_only'));
      fn();
      el(id).textContent = success;
      tick();
    } catch (e) {
      el(id).textContent = e.message || msg('ui.operation_failed');
    }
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
    el('b-card-hand').disabled = el('b-card-deck').disabled = !id || !enabled();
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
  function tick() {
    if (document.hidden || host.hidden || !cfg.menuOpen || cfg.menuCollapsed) return;
    const tab = cfg.activeTab;
    if (!enabled()) return;
  }
  root.addEventListener('click', () => queueMicrotask(tick));
  setInterval(tick, 220);
  root.addEventListener('localechange', () => {
    hide();
    sig = deckSig = '';
    tick();
  });
  return { rebuild, hide, show, tick };
}
