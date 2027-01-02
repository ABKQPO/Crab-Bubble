import { msg } from '../lang/index.js';

export function towerHtml(text) {
  const toggle = (key, label) => '<label class="chk"><input type="checkbox" data-c="' + key +
    '"><span>' + text(label) + '</span></label>';
  const button = key => '<button class="btn" data-tower="' + key + '">' + text('ui.tower.' + key) + '</button>';
  return `<section id="towerPanel" hidden>
    <div class="sep" id="towerTitle"></div>
    <div id="towerStats"></div>
    <div id="towerAttacks" class="grid2" hidden>
      ${toggle('towerOneShot', 'ui.one_hit_kill')}${toggle('towerSweep', 'ui.tower.sweep')}
    </div>
    <div class="grid2">
      ${toggle('autoBattle', 'ui.auto_battle')}${toggle('towerUlt', 'ui.tower.auto_ult')}
      ${toggle('towerMove', 'ui.tower.move')}${toggle('towerGather', 'ui.tower.harvest')}
      ${toggle('towerSupply', 'ui.tower.deliver')}${toggle('towerBuild', 'ui.tower.build')}
      ${button('return')}${button('ult')}
    </div>
    ${toggle('towerRewards', 'ui.tower.rewards')}
    <div class="note" id="towerNote"></div>
    <div class="sep">${text('ui.tower.inventory')}</div>
    <div id="towerStock"></div>
    <div id="towerSolo">
      <div class="row"><label for="towerAmount">${text('ui.tower.all')}</label>
        <input type="number" id="towerAmount" min="0" max="99999999" value="9999">${button('stock')}</div>
      <div class="sep">${text('ui.tower.defense')}</div>
      <div class="grid2">
        ${toggle('towerGuard', 'ui.tower.guard')}${toggle('towerShield', 'ui.god_mode')}
        ${toggle('towerEnergy', 'ui.infinite_compute')}${toggle('towerCooldown', 'ui.tower.cooldown')}
        ${button('repair')}${button('reload')}${button('raise')}${button('upgrade')}
      </div>
      ${button('call')}
    </div>
    <div id="towerMsg" role="status"></div>
  </section>`;
}

export function mountTower(root, api, cfg, activateTab) {
  const el = id => root.getElementById(id);
  const panel = el('towerPanel'), stock = el('towerStock'), note = el('towerMsg');
  const roomSpeed = el('towerRoomSpeed');
  const text = (node, label) => { if (node.textContent !== label) node.textContent = label; };
  let signature, active = false, rows = [], timeout;
  function run(key, input) {
    const ok = api()?.towerCommand(key, input?.valueAsNumber);
    text(note, msg(ok ? 'ui.updated' : 'ui.tower.unavailable'));
    note.dataset.error = String(!ok);
    if (ok && input && key !== 'stock') input.value = '';
    clearTimeout(timeout);
    timeout = setTimeout(() => text(note, ''), 2600);
  }
  panel.addEventListener('click', event => {
    const key = event.target.closest('[data-tower]')?.dataset.tower;
    if (key) run(key, key === 'stock' ? el('towerAmount') : null);
  });
  function row(key) {
    const line = document.createElement('div'), label = document.createElement('label');
    const n = document.createElement('input'), button = document.createElement('button');
    line.className = 'row';
    n.type = 'number';
    n.min = key === 'base' ? 1 : 0;
    n.max = 99999999;
    label.htmlFor = n.id = 'tower-' + key;
    button.className = 'btn';
    button.onclick = () => run(key, n);
    n.onkeydown = e => { if (e.key === 'Enter') run(key, n); };
    line.append(label, n, button);
    stock.append(line);
    return { key, n, label, button };
  }
  return () => {
    const info = api()?.towerInfo?.();
    const hideRoomSpeed = !info?.live;
    if (roomSpeed.hidden !== hideRoomSpeed) roomSpeed.hidden = hideRoomSpeed;
    if (!!info !== active) {
      active = !!info;
      panel.hidden = !active;
      el('regularCombat').hidden = active;
      el('regularWorld').hidden = active;
      for (const tab of el('tabs').children) {
        if (['deck', 'library', 'effect'].includes(tab.dataset.t)) tab.hidden = active;
      }
      if (active && !['combat', 'misc'].includes(cfg.activeTab)) {
        activateTab('combat');
        panel.closest('.content').scrollTop = 0;
      }
      signature = null;
      text(note, '');
    }
    if (!active || cfg.activeTab !== 'combat') return info;
    const keys = Object.keys(info.stock);
    const sig = [info.live, info.canAttack, info.spectator, ...keys].join();
    if (sig !== signature) {
      signature = sig;
      stock.replaceChildren();
      rows = [...keys, 'base'].map(row);
      el('towerSolo').hidden = info.live;
      el('towerAttacks').hidden = !info.canAttack;
      for (const control of panel.querySelectorAll('input,button')) {
        control.disabled = info.spectator || (info.live && control.dataset.c === 'towerBuild');
      }
      for (const { n, button } of rows) {
        n.readOnly = info.live;
        button.hidden = info.live;
      }
    }
    text(el('towerTitle'), info.title);
    text(el('towerStats'), msg('ui.tower.stats', info) + '\n' + msg('ui.tower.task.' + info.task) +
      (info.steps ? ' · ' + msg('ui.tower.steps', info) : ''));
    text(el('towerNote'), msg(info.spectator ? 'ui.tower.spectator' : info.live ? 'ui.tower.room' : 'ui.tower.help'));
    for (const { key, label, button, n } of rows) {
      const base = key === 'base', bag = info.pouch[key];
      text(label, (base ? msg('ui.tower.base') : info.labels[key] || key) + (bag ? ' (+' + bag + ')' : ''));
      text(button, msg('ui.set'));
      const current = base ? info.base + '/' + info.max : String(info.stock[key]);
      if (n.placeholder !== current) n.placeholder = current;
    }
    return info;
  };
}
