import { msg } from '../lang/index.js';

const clamp = (value, max) => Math.max(0, Math.min(max, value));

// Coordinates here are local CSS pixels. The menu uses zoom, while the
// chapter-four phone battle scales the entire HUD.
export function statusPlacement(view, slot, width, height, x, y) {
  const custom = x >= 0 && x <= 1 && y >= 0 && y <= 1;
  const room = slot.right - slot.left;
  const below = !custom && room < width * 0.8;
  const scale = Math.min(1, (view.width - 12) / width, (view.height - 12) / height, custom || below ? 1 : room / width);
  const rangeX = Math.max(0, view.width - width * scale - 12);
  const rangeY = Math.max(0, view.height - height * scale - 12);
  const left = (below ? slot.edge : slot.right) - width * scale;
  const top = below ? slot.bottom + 10 : slot.center - height * scale / 2;
  return {
    scale, rangeX, rangeY,
    left: custom ? rangeX * x : clamp(left - view.left - 6, rangeX),
    top: custom ? rangeY * y : clamp(top - view.top - 6, rangeY),
  };
}

function statusFields(bar, root) {
  const contents = bar.attachShadow({ mode: 'open' });
  contents.innerHTML = `<style>
    :host{position:absolute;left:0;top:0;width:max-content;transform-origin:0 0;cursor:grab;touch-action:none;user-select:none;white-space:nowrap}
    :host([hidden]){display:none!important}
    :host([data-drag]){cursor:grabbing;transform:none!important;transition:none!important}
    section{display:grid;height:100%;align-content:space-evenly;font:14px/1 var(--head);font-variant-numeric:tabular-nums}
    div{display:flex;gap:.85em}
    b{color:#007b77;font-weight:400}
    b.low{color:#d84607}
    :host(.m-chip) section{font-size:15px}
    :host(.m-chip) b{color:var(--sun)}
    .fps{display:inline-block;min-width:2.8ch}
  </style><section><div></div><div></div></section>`;
  const rows = contents.querySelectorAll('div');
  const fields = {};
  function translate() {
    for (const [key, field] of Object.entries(fields)) field.label.data = msg('ui.' + key) + ' ';
  }
  for (const [index, names] of [
    ['codex', 'hp', 'gold', 'compute_label', 'block'],
    ['achievements', 'deck', 'relics', 'charge', 'round', 'stacks', 'turn', 'auto_battle', 'play_hints', 'fps'],
  ].entries()) {
    for (const key of names) {
      const span = document.createElement('span'), value = document.createElement('b');
      const label = document.createTextNode('');
      if (key === 'fps') value.className = 'fps';
      span.append(label, value);
      rows[index].append(span);
      fields[key] = { span, label, value };
    }
  }
  translate();
  root.addEventListener('localechange', translate);
  return (key, show, text = '', low = false) => {
    const field = fields[key];
    if (field.show !== show) {
      field.show = show;
      field.span.hidden = !show;
    }
    if (!show) return;
    if (field.text !== text) field.value.textContent = field.text = text;
    if (field.low !== low) {
      field.low = low;
      field.value.classList.toggle('low', low);
    }
  };
}

export function mountStatusBar(root, cfg, saveCfg, getApi, frame) {
  const bar = root.getElementById('wm'), reset = root.getElementById('resetStatus');
  const field = statusFields(bar, root);
  let home, layer, anchor, relics, view, position, drag, pending;
  let xKey, yKey;

  function update(st) {
    const hidden = !st || !layer || (home?.id === 'home' && !home.classList.contains('front'));
    if (bar.hidden !== hidden) {
      bar.hidden = hidden;
      if (hidden) cancel();
    }
    if (hidden) return;
    const run = !home && st.inRun, battle = run && st.inBattle;
    field('codex', !run, st.codexCount + '/' + st.codexTotal);
    field('achievements', !run, st.achCount + '/' + st.achTotal);
    field('hp', run, st.hp + '/' + st.maxHp, st.hp <= st.maxHp * 0.25);
    field('gold', run, st.gold);
    field('compute_label', battle, st.energy + '/' + st.maxEnergy);
    field('block', battle, st.block);
    field('deck', run, st.deckCount);
    field('relics', run, st.relicCount);
    field('charge', run && st.darkLight != null, st.darkLight + '%', st.darkLight <= 15);
    field('round', run && !!st.round, st.round);
    field('stacks', run && !!st.depth, st.depth);
    field('turn', battle, st.turn);
    field('auto_battle', (battle || run && st.tower) && cfg.autoBattle);
    field('play_hints', battle && !cfg.autoBattle && cfg.agiBattle);
    field('fps', true, st.fps);
  }

  function paint() {
    pending = 0;
    const { left, top } = position;
    bar.style.translate = (view.left + 6 + left) + 'px ' + (view.top + 6 + top) + 'px';
  }

  function layout() {
    if (bar.hidden || drag || !layer) return;
    const width = bar.offsetWidth, height = bar.offsetHeight, edge = layer.offsetWidth;
    if (!width || !height || !edge) return;
    const rect = layer.getBoundingClientRect(), zoom = rect.width / edge;
    if (!zoom) return;
    view = { left: -rect.left / zoom, top: -rect.top / zoom, width: innerWidth / zoom, height: innerHeight / zoom, zoom };
    // Layout offsets ignore the native buttons' hover transforms.
    let slot;
    if (home) {
      const end = anchor ? anchor.offsetLeft + anchor.offsetWidth : edge - 16;
      slot = { left: 16, right: end, edge: end, center: anchor ? layer.offsetHeight / 2 : 36, bottom: 60 };
    } else {
      const first = anchor?.offsetWidth ? anchor : [...layer.querySelectorAll('button.hudbtn')].find(el => el.offsetWidth);
      if (!first?.offsetWidth) {
        bar.style.visibility = 'hidden';
        return;
      }
      const gap = parseFloat(getComputedStyle(layer).columnGap) || 12;
      const last = relics?.lastElementChild;
      const busy = last && (last.offsetTop !== relics.firstElementChild.offsetTop || relics.scrollWidth > relics.clientWidth);
      const left = busy ? edge : last ? last.offsetLeft + last.offsetWidth + gap : relics?.offsetLeft || 0;
      slot = { left, right: first.offsetLeft - gap, edge, center: first.offsetTop + first.offsetHeight / 2,
        bottom: first.offsetTop + first.offsetHeight };
    }
    position = statusPlacement(view, slot, width, height, cfg[xKey], cfg[yKey]);
    bar.style.scale = String(position.scale);
    paint();
    bar.style.visibility = '';
  }

  // Keep the native stacking context, film fades, display switches and phone
  // scaling. Only watch structural changes, never the game's animation frames.
  const sizes = new ResizeObserver(layout);
  const structure = new MutationObserver(changes => {
    // A modal is a sibling of the HUD. Opening one does not change our anchor.
    if (changes.every(e => e.target.id === 'ui') && layer?.isConnected &&
        (document.getElementById('home') || document.getElementById('ide')) === home) return;
    connect();
  });
  function connect() {
    structure.disconnect();
    sizes.disconnect();
    home = document.getElementById('home') || document.getElementById('ide');
    const next = home ? home.querySelector('.m-top') || home : document.getElementById('hud');
    if (layer !== next) {
      cancel();
      layer = next;
      position = null;
      xKey = home ? 'statusHomeX' : 'statusGameX';
      yKey = home ? 'statusHomeY' : 'statusGameY';
      bar.className = home?.id === 'home' ? 'm-chip' : 'hudbtn';
      bar.style.visibility = 'hidden';
    }
    reset.disabled = !layer;
    if (layer && bar.parentNode !== layer) layer.append(bar);
    structure.observe(document.getElementById('ui') || document.body, { childList: true });
    if (home) structure.observe(home, { childList: true, attributeFilter: ['class'] });
    if (layer) {
      if (layer !== home) structure.observe(layer, { childList: true });
      anchor = layer.querySelector(home ? '.m-gap' : 'button.hudbtn');
      relics = home ? null : layer.querySelector('.relics');
      if (relics) structure.observe(relics, { childList: true });
      for (const el of [bar, layer, anchor, relics]) if (el) sizes.observe(el);
    }
    update(cfg.watermark && !root.host.hidden ? getApi()?.getState() : null);
  }

  function cancel() {
    if (pending) cancelAnimationFrame(pending);
    pending = 0;
    if (!drag) return;
    const id = drag.id;
    drag = null;
    delete bar.dataset.drag;
    if (bar.hasPointerCapture(id)) bar.releasePointerCapture(id);
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    position.left = clamp(drag.left + dx / view.zoom, position.rangeX);
    position.top = clamp(drag.top + dy / view.zoom, position.rangeY);
    if (!pending) pending = frame(paint);
  }
  function finish(e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (e.type === 'pointerup') {
      move(e);
      if (drag.moved) {
        cfg[xKey] = position.left / (position.rangeX || 1);
        cfg[yKey] = position.top / (position.rangeY || 1);
        saveCfg();
      }
    }
    cancel();
    layout();
  }
  bar.onpointerdown = e => {
    if (!position || drag || !e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: position.left, top: position.top };
    bar.dataset.drag = '';
    bar.setPointerCapture(e.pointerId);
  };
  bar.onpointermove = move;
  bar.onpointerup = bar.onpointercancel = bar.onlostpointercapture = finish;
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'click', 'touchstart', 'touchmove', 'touchend'])
    bar.addEventListener(type, e => e.stopPropagation());
  reset.onclick = () => {
    if (!layer) return;
    cancel();
    cfg[xKey] = cfg[yKey] = -1;
    saveCfg();
    layout();
  };
  const restore = () => {
    cancel();
    layout();
  };
  window.addEventListener('resize', restore);
  window.addEventListener('blur', () => { if (drag) restore(); });
  connect();
  return update;
}
