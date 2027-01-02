import { chapterLabel, saveChapters } from './language.js';
import { msg, plural, panelLocale, msgAt } from '../lang/index.js';

export function onTitleScreen(doc = document) {
  const title = doc.getElementById('home') || doc.getElementById('ide');
  return !!title?.matches('#home.layer.front, #ide.layer') && !doc.getElementById('battle') && !doc.getElementById('map');
}

export function validTowerSave(d) {
  const s = d?.s, p = s?.all?.[0];
  const nonnegative = n => Number.isFinite(n) && n >= 0;
  return s?.v === 2 && Number.isInteger(s.seed) && Number.isInteger(s.r) && Number.isInteger(s.n) &&
    nonnegative(d.at) && nonnegative(s.t) && s.home?.kind === 'home' &&
    nonnegative(s.home.hp) && s.home.max > 0 && s.home.hp <= s.home.max &&
    Array.isArray(s.all) && s.all.length === 1 && ['crab', 'tank', 'priest'].includes(p?.role) &&
    nonnegative(p.gold) && nonnegative(p.hp) && p.max > 0 && p.hp <= p.max &&
    ['hand', 'draw', 'done', 'gone', 'packs', 'owed'].every(key => Array.isArray(p[key])) &&
    ['foes', 'builds', 'smashed', 'queue', 'ruins', 'waves'].every(key => Array.isArray(s[key])) &&
    ['rust', 'si', 'log', 'bin', 'chip'].every(key => nonnegative(s.stock?.[key]));
}

export function mountSaves({ root, el, hack, api }) {
  const localRun = r =>
    r &&
    [1, 2, 3, 4].includes(r.ch) &&
    Number.isInteger(r.seed) &&
    Array.isArray(r.deck) &&
    Number.isFinite(r.hp) &&
    Number.isFinite(r.maxHp);

  function runSlot(r) {
    if (r.side) return r.side === 'rush' ? 'crab-rush' : null;
    if (r.loop) return 'crab-loop';
    if (r.hard) return 'crab-hard';
    if (r.dark) return r.dark.ng ? 'crab-dark-ng' : r.dark.raw ? 'crab-dark-0' : 'crab-dark';
    if (r.ops) return 'crab-ops';
    return r.ch === 1 ? 'crab-save' : 'crab-save-' + r.ch;
  }
  const slots = new Set([...Object.keys(saveChapters), 'crab-tower', 'crab-meta', 'fishing-crab-master-v1']);
  function slotLabel(k) {
    if (k === 'crab-tower') return msg('save.tower');
    if (k === 'crab-meta') return msg('save.codex_achievements');
    if (k === 'fishing-crab-master-v1') return msg('save.crab_fishing_minigame');
    return slots.has(k) ? chapterLabel(api()?.getGameText?.(), saveChapters[k]) : msg('save.unknown_save');
  }
  const format = 'crab-adventure-saves',
    copiesKey = 'crab-panel-copies-v1';
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const read = k => localStorage.getItem(k);
  const dateText = at => (Number.isFinite(at) ? new Date(at).toLocaleString(panelLocale().replace('_', '-'), { hour12: false }) : msg('save.time_not_recorded'));
  const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
  const onTitle = () => root.isConnected && onTitleScreen();
  const snapshot = keys => Object.fromEntries(Array.from(keys, k => [k, read(k)]));
  const present = () => [...slots].filter(k => read(k) !== null);
  let review = null,
    saving = false;
  const message = (text, error = false) => {
    el('saveMsg').textContent = text;
    el('saveMsg').dataset.error = String(error);
  };
  function guard(fn) {
    return async () => {
      if (saving) return;
      saving = true;
      message('');
      try {
        await fn();
      } catch (e) {
        message(
          e.name === 'SyntaxError'
            ? msg('save.error.invalid_json')
            : e.name === 'QuotaExceededError'
              ? msg('save.error.storage_full')
              : e.message || msg('save.operation_failed'),
          true,
        );
      } finally {
        saving = false;
        syncSaves(true);
      }
    };
  }
  function safeParse(raw) {
    return JSON.parse(raw, (key, v) => {
      if (
        ['__proto__', 'prototype', 'constructor'].includes(key) ||
        (typeof v === 'number' && !Number.isFinite(v)) ||
        (typeof v === 'string' && /<\s*\/?[a-z][^>]*>/i.test(v))
      )
        throw Error(msg('save.file_contains_unsupported_data'));
      return v;
    });
  }
  function checkSlot(k, d) {
    const bad = () => {
      throw Error(msg('save.mismatch', { slot: slotLabel(k) }));
    };
    if (!slots.has(k) || !isObj(d)) bad();
    if (k === 'crab-tower') {
      if (!validTowerSave(d)) bad();
      return;
    }
    if (k === 'crab-meta') {
      if (!Array.isArray(d.seen) || !Array.isArray(d.achieved) || !Number.isFinite(d.wins)) bad();
      return;
    }
    if (k === 'fishing-crab-master-v1') {
      if (!Number.isFinite(d.coins) || !Number.isFinite(d.caught) || !isObj(d.dex)) bad();
      return;
    }
    const r = d.run,
      w = d.world;
    if (
      !isObj(r) ||
      !localRun(r) ||
      runSlot(r) !== k ||
      r.v !== 1 ||
      !Number.isInteger(r.s) ||
      !Number.isFinite(r.gold) ||
      r.maxHp < 1 ||
      !isObj(r.flags) ||
      !isObj(r.stats) ||
      !Array.isArray(r.beaten) ||
      !Array.isArray(r.relics) ||
      !Number.isFinite(d.at) ||
      !r.deck.every(
        c =>
          isObj(c) &&
          typeof c.id === 'string' &&
          /^[a-zA-Z0-9_-]+$/.test(c.id) &&
          typeof api()?.extended?.info(c.id)?.name === 'string' &&
          (c.up == null || typeof c.up === 'boolean'),
      )
    )
      bad();
    if (r.side === 'rush') {
      if (!Number.isInteger(r.round) || r.round < 1) bad();
      return;
    }
    if (
      !isObj(w) ||
      !Number.isInteger(w.x) ||
      !Number.isInteger(w.z) ||
      !Array.isArray(w.foes) ||
      !Array.isArray(w.camp) ||
      typeof w.seen !== 'string' ||
      !Array.isArray(w.chests) ||
      !Array.isArray(w.coins) ||
      !isObj(w.gates) ||
      !isObj(w.talked)
    )
      bad();
    if ((r.ch > 1 || r.loop) && (!isObj(w.map) || !Array.isArray(w.map.grid) || !isObj(w.map.spots))) bad();
    if (r.dark && (!Number.isFinite(r.dark.light) || r.ch !== 2)) bad();
    if (r.ch === 4 && (k !== 'crab-save-4' || !Array.isArray(w.map?.lists?.FOUNTS) || !Number.isInteger(w.map?.seed)))
      bad();
    if (k === 'crab-save-3' && r.flags.map3 !== 2) bad();
    if (r.ops && !w.map?.tower) bad();
    if (r.hard && !isObj(r.hard.known)) bad();
  }
  function summary(raw) {
    if (raw === null) return msg('save.empty_slot');
    try {
      const d = JSON.parse(raw);
      if (d.s?.v === 2 && d.s.home) {
        const { n, home, builds } = d.s;
        return msg('save.summary.tower', { wave: n, hp: Math.ceil(home.hp), max: home.max, count: builds.length }) + '\n' + dateText(d.at);
      }
      if (d.run) {
        const r = d.run;
        return (
          msg('save.summary.run', { hp: r.hp, max: r.maxHp, gold: r.gold, cards: r.deck.length }) + '\n' + dateText(d.at)
        );
      }
      if (Array.isArray(d.seen)) return msg('save.summary.meta', { seen: d.seen.length, achievements: d.achieved.length, wins: d.wins });
      return msg('save.summary.fishing', { caught: d.caught, coins: d.coins });
    } catch {
      return msg('save.unreadable_save');
    }
  }
  // Earlier backups used a translated label as their identifier.
  const beforeImport = copy => isObj(copy?.data) &&
    (copy.label === 'pre-import' || copy.label === msgAt('save.before_import', 'zh_CN'));
  function getCopies() {
    const entries = JSON.parse(read(copiesKey) || '[]');
    if (!Array.isArray(entries)) throw Error(msg('save.local_backup_list_cannot_be_read'));
    return entries;
  }
  function archive(data, label) {
    const next = [{ at: Date.now(), label, data }, ...getCopies()].slice(0, 3);
    localStorage.setItem(copiesKey, JSON.stringify(next));
  }
  function exportData(data, name) {
    if (!Object.keys(data).length) throw Error(msg('save.no_saves_to_export'));
    const entries = {};
    for (const [k, v] of Object.entries(data)) {
      if (!slots.has(k)) throw Error(msg('save.unknown_save_entry'));
      entries[k] = v === null ? null : JSON.parse(v);
    }
    const contents = JSON.stringify({ format, version: 1, createdAt: Date.now(), entries }, null, 2);
    const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name + '-' + stamp() + '.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    message(plural('save.downloading', Object.keys(entries).length));
  }
  function cancelReview() {
    review = null;
    el('saveHome').hidden = false;
    el('review').hidden = true;
    el('saveItems').replaceChildren();
  }
  function preview(data, file) {
    cancelReview();
    const items = Object.entries(data);
    if (!items.length) throw Error(msg('save.no_save_found_in_file'));
    const rows = items.map(([k, raw]) => {
      if (!slots.has(k) || (raw !== null && typeof raw !== 'string')) throw Error(msg('save.contains_unknown_save_entry'));
      if (raw !== null) checkSlot(k, safeParse(raw));
      const old = read(k);
      const label = document.createElement('label'),
        box = document.createElement('input'),
        desc = document.createElement('span');
      label.className = 'chk';
      box.dataset.slot = k;
      box.type = 'checkbox';
      box.checked = raw !== old && raw !== null;
      box.disabled = raw === old;
      const render = () => {
        const change = raw === old ? 'save.identical' : raw === null ? 'save.clear' : old === null ? 'save.new' : 'save.overwrite';
        desc.textContent =
          slotLabel(k) +
          ' · ' +
          msg(change) +
          '\n' +
          summary(raw) +
          (raw !== old && old !== null ? '\n' + msg('save.local', { summary: summary(old) }) : '');
      };
      label.append(box, desc);
      return { k, raw, old, box, label, render };
    });
    review = rows;
    reviewFile = file;
    renderReview();
    el('selectActions').hidden = rows.filter(r => !r.box.disabled).length < 2;
    el('saveItems').replaceChildren(...rows.map(r => r.label));
    el('saveHome').hidden = true;
    el('review').hidden = false;
    root.querySelector('.content').scrollTop = 0;
  }
  let reviewFile;
  function renderReview() {
    el('reviewName').textContent = msg('save.preview', { file: reviewFile });
    for (const row of review) row.render();
    countSelected();
    message(review.every(r => r.raw === r.old) ? msg('save.review.unchanged') : msg('save.review.overwrite'));
  }
  function countSelected() {
    if (!review) return;
    const selected = review.filter(r => r.box.checked && !r.box.disabled);
    const cleared = selected.filter(r => r.raw === null).length;
    el('saveCount').textContent =
      msg('save.selected', { count: selected.length, total: review.length }) + (cleared ? msg('save.cleared', { count: cleared }) : '');
  }
  function parseFile(text) {
    const file = safeParse(text.replace(/^\uFEFF/, ''));
    if (!isObj(file)) throw Error(msg('save.please_select_a_valid_json_save'));
    let entries = file;
    if (Object.hasOwn(file, 'format')) {
      if (file.format !== format || file.version !== 1 || !isObj(file.entries)) throw Error(msg('save.unsupported_backup_version'));
      entries = file.entries;
    } else if (file.s?.v === 2 && file.s.home) {
      entries = { 'crab-tower': file };
    } else if (isObj(file.run)) {
      const key = runSlot(file.run);
      entries = { [key]: file };
    }
    const data = Object.create(null);
    for (const [k, item] of Object.entries(entries)) {
      if (!slots.has(k)) throw Error(msg('save.error.unknown_entries'));
      data[k] = item === null && file.format === format ? null : typeof item === 'string' ? item : JSON.stringify(item);
    }
    return data;
  }
  function applyReview() {
    if (!onTitle()) throw Error(msg('save.error.title_required'));
    const selected = review?.filter(r => r.box.checked && !r.box.disabled) || [];
    if (!selected.length) throw Error(msg('save.error.empty_selection'));
    if (selected.some(r => read(r.k) !== r.old)) throw Error(msg('save.error.stale'));
    const previous = read(copiesKey);
    archive(Object.fromEntries(selected.map(r => [r.k, r.old])), 'pre-import');
    const write = (k, raw) =>
      raw === null
        ? hack._removeItem
          ? hack._removeItem(k)
          : localStorage.removeItem(k)
        : hack._setItem
          ? hack._setItem(k, raw)
          : localStorage.setItem(k, raw);
    try {
      for (const r of selected) write(r.k, r.raw);
      if (selected.some(r => read(r.k) !== r.raw)) throw Error(msg('save.saved_data_failed_verification'));
    } catch (err) {
      try {
        const delta = r => (r.raw?.length ?? 0) - (r.old?.length ?? 0);
        for (const r of selected.sort((a, b) => delta(b) - delta(a))) {
          if (read(r.k) === r.raw) write(r.k, r.old);
        }
        if (selected.some(r => read(r.k) !== r.old)) throw Error();
        write(copiesKey, previous);
      } catch {
        throw Error(msg('save.error.rollback'));
      }
      throw Error(msg('save.rollback', { error: err.message }));
    }
    cancelReview();
    message(msg('save.imported_reloading'));
    location.reload();
  }
  let hasBackup, visibleSlots, last = -Infinity;
  window.addEventListener('storage', e => {
    if (e.key === null || e.key === copiesKey) hasBackup = undefined;
    if (e.key === null || slots.has(e.key)) last = -Infinity;
  });
  function disable(id, disabled) {
    const button = el(id);
    if (button.disabled !== disabled) button.disabled = disabled;
  }
  function syncSaves(force = false) {
    const here = onTitle();
    const canImport = here && !saving;
    disable('openSave', !canImport);
    disable('importSave', !canImport || !review?.some(r => r.box.checked && !r.box.disabled));
    const now = performance.now();
    if (!force && here === !!visibleSlots && now - last < 600) return visibleSlots;
    last = now;
    try {
      const keys = present(), count = keys.length;
      visibleSlots = here ? new Set(keys) : null;
      disable('exportAll', saving || !count);
      const text = !here
        ? msg('save.context.in_game')
        : count ? plural('save.count', count) : msg('save.context.empty');
      if (el('saveContext').textContent !== text) el('saveContext').textContent = text;
      if (hasBackup === undefined || force) hasBackup = getCopies().some(beforeImport);
      if (el('priorCopy').hidden !== !hasBackup) el('priorCopy').hidden = !hasBackup;
    } catch (e) {
      message(msg('save.error.unreadable'), true);
    }
    return here ? visibleSlots : null;
  }
  el('exportAll').onclick = guard(() => exportData(snapshot(present()), 'crab-all'));
  el('priorCopy').onclick = guard(() => {
    const copy = getCopies().find(beforeImport);
    if (!copy) throw Error(msg('save.no_pre_overwrite_backup_found'));
    exportData(copy.data, 'crab-before-import');
  });
  el('openSave').onclick = () => {
    if (!onTitle() || saving) return;
    const input = el('saveFile');
    input.value = '';
    message('');
    input.click();
  };
  el('saveFile').onchange = guard(async () => {
    const file = el('saveFile').files?.[0];
    if (!file) return;
    cancelReview();
    if (file.size > 16 * 1024 * 1024) throw Error(msg('save.file_exceeds_16_mb'));
    const data = parseFile(await file.text());
    if (!onTitle()) throw Error(msg('save.error.reselect'));
    preview(data, file.name);
  });
  el('saveItems').onchange = () => {
    countSelected();
    syncSaves(true);
  };
  const checkAll = on => {
    for (const r of review || []) r.box.checked = on && !r.box.disabled && r.raw !== null;
    countSelected();
    syncSaves(true);
  };
  el('pickAll').onclick = () => checkAll(true);
  el('pickNone').onclick = () => checkAll(false);
  el('cancelSave').onclick = () => {
    cancelReview();
    message(msg('save.canceled_local_progress_unchanged'));
    root.querySelector('.content').scrollTop = 0;
  };
  el('importSave').onclick = guard(applyReview);
  root.addEventListener('localechange', () => {
    if (review) renderReview();
    syncSaves(true);
  });
  return syncSaves;
}
