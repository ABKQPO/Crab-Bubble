import { msg, plural } from '../lang/index.js';
import { plain } from './language.js';
import art from './pick-art.json' with { type: 'json' };

export function pickers(root, aux) {
  const content = root.querySelector('.content');
  const tabs = root.getElementById('tabs'), panel = root.getElementById('win');
  const labels = {
    'relic-sel': 'ui.relics',
    'boss-sel': 'ui.boss',
    target: 'ui.target',
    saveKey: 'ui.local_saves',
  };
  const create = (tag, cls, text) => {
    const x = document.createElement(tag);
    x.className = cls;
    if (text != null) x.textContent = text;
    return x;
  };

  const pop = create('section', 'picker');
  pop.hidden = true;
  pop.innerHTML =
    '<div class="pickHead"><b></b><small></small></div><input class="find" type="text" autocomplete="off" spellcheck="false"><div id="pickList" role="listbox" tabindex="-1"></div>';
  root.appendChild(pop);
  const title = pop.querySelector('b'),
    count = pop.querySelector('small'),
    list = pop.querySelector('#pickList'),
    find = pop.querySelector('input');
  let active, cached,
    items = [],
    focusIndex = -1,
    rows = [],
    transition;
  function paint(node, select, option) {
    const type = select.id,
      value = option?.value;
    node.replaceChildren();
    if (type === 'relic-sel') {
      node.dataset.help = 'relic';
      node.setAttribute('aria-description', plain(option?.dataset.description));
    }
    const src = art[type]?.[value];
    if (src) {
      const img = create('img', 'pickIcon');
      img.src = src;
      img.alt = '';
      img.draggable = false;
      node.append(img);
    } else if (type === 'target' || type === 'saveKey') {
      const symbol = create('span', 'pickGlyph');
      symbol.innerHTML =
        type === 'target'
          ? '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/></svg>'
          : '<svg viewBox="0 0 24 24"><path d="M4 3h12l5 5v13H3V3z M7 3v6h9V3 M7 21v-8h10v8"/></svg>';
      node.append(symbol);
    }
    const label = option?.textContent || msg('ui.no_options');
    const chapter = type === 'boss-sel' && option?.parentElement?.label;
    const name = create('span', chapter ? 'pickText bossName' : 'pickText', label);
    if (chapter && node.tagName === 'BUTTON') {
      const caption = create('span', 'pickBoss');
      caption.append(create('small', 'pickBadge', chapter), name);
      node.append(caption);
    } else node.append(name);
  }
  function position() {
    const a = active.button.getBoundingClientRect(),
      limit = tabs.getBoundingClientRect().bottom + 6,
      up = a.top - limit - 6,
      down = innerHeight - a.bottom - 15;
    const desired = Math.min(366, active.select.options.length * 40 + 54);
    let width = Math.min(innerWidth - 16, Math.max(a.width, active.select.id === 'relic-sel' ? 322 : 265));
    let side = null;
    // Short landscape screens can put the list beside the panel instead of covering the tabs.
    if (Math.max(up, down) < Math.min(210, desired)) {
      const box = panel.getBoundingClientRect(), room = Math.max(box.left, innerWidth - box.right) - 16;
      if (room >= 245) {
        width = Math.min(width, room);
        side = box.left > innerWidth - box.right ? box.left - width - 8 : box.right + 8;
      }
    }
    const inside = side === null && Math.max(up, down) < 100;
    const flip = !inside && side === null && down < desired && up > down;
    const height = Math.min(366, side !== null ? innerHeight - 16 : inside ? innerHeight - limit - 8 : flip ? up : down);
    const top = side !== null ? Math.max(8, Math.min(a.top, innerHeight - height - 8)) : inside ? limit : a.bottom + 6;
    Object.assign(pop.style, {
      width: width + 'px',
      left: (side ?? Math.max(8, Math.min(innerWidth - 8 - width, a.left))) + 'px',
      maxHeight: height + 'px',
      top: flip ? 'auto' : top + 'px',
      bottom: flip ? innerHeight - a.top + 6 + 'px' : 'auto',
      transformOrigin: flip ? 'center bottom' : 'center top',
    });
    pop.classList.toggle('above', flip);
  }
  function highlight(i, scroll, preview = false) {
    const r = rows[i];
    if (focusIndex !== i) {
      rows[focusIndex]?.classList.remove('lit');
      focusIndex = i;
      r?.classList.add('lit');
      for (const n of [find, list]) {
        if (r) n.setAttribute('aria-activedescendant', r.id);
        else n.removeAttribute('aria-activedescendant');
      }
    }
    if (!r) {
      aux.hide();
      return;
    }
    if (scroll) {
      const b = r.getBoundingClientRect(),
        v = list.getBoundingClientRect();
      if (b.top < v.top + 3) list.scrollTop += b.top - v.top - 3;
      else if (b.bottom > v.bottom - 3) list.scrollTop += b.bottom - v.bottom + 3;
    }
    if (preview && r.dataset.help) aux.show(r);
  }
  // Keep only the last list. Filtering and reopening it reuse the same rows and decoded icons.
  const empty = create('div', 'noMatch');
  function build(select) {
    const fragment = document.createDocumentFragment();
    items = [];
    let lastGroup, heading;
    for (const option of select.options) {
      const group = option.parentElement.tagName === 'OPTGROUP' ? option.parentElement : null;
      if (option.disabled || group?.disabled) continue;
      if (group !== lastGroup) {
        lastGroup = group;
        heading = group && create('div', 'pickGroup', group.label);
        if (heading) fragment.append(heading);
      }
      const node = create('div', 'pickItem');
      node.id = 'pick-opt-' + items.length;
      node.dataset.value = option.value;
      node.setAttribute('role', 'option');
      paint(node, select, option);
      node.append(create('span', 'pickMark'));
      const search = (option.textContent + ' ' + (group?.label || '') + ' ' + option.value).toLowerCase();
      items.push({ node, option, heading, search });
      fragment.append(node);
    }
    empty.textContent = msg('ui.no_matches_found');
    fragment.append(empty);
    list.replaceChildren(fragment);
    cached = select;
  }
  function render(preview = false) {
    if (!active) return;
    const { select } = active, q = find.value.toLowerCase().trim();
    aux.hide();
    rows[focusIndex]?.classList.remove('lit');
    focusIndex = -1;
    rows = [];
    if (cached !== select) build(select);
    let selected = 0, group, groupStart;
    for (const item of items) {
      const { node, option, heading } = item;
      if (heading !== group) {
        if (group) group.hidden = rows.length === groupStart;
        group = heading;
        groupStart = rows.length;
      }
      const hidden = !item.search.includes(q);
      if (node.hidden !== hidden) node.hidden = hidden;
      if (hidden) continue;
      if (item.selected !== option.selected) {
        item.selected = option.selected;
        node.setAttribute('aria-selected', String(item.selected));
        node.lastChild.textContent = item.selected ? '✓' : '';
      }
      if (item.selected) selected = rows.length;
      rows.push(node);
    }
    if (group) group.hidden = rows.length === groupStart;
    count.textContent = plural('ui.picker.count', rows.length);
    empty.hidden = !!rows.length;
    list.scrollTop = 0;
    highlight(selected, true, preview);
  }

  function rowIndex(event) {
    const row = event.target.closest('.pickItem');
    return row && active ? rows.indexOf(row) : -1;
  }
  list.addEventListener('pointerover', e => {
    if (e.pointerType === 'touch') return;
    const i = rowIndex(e);
    if (i >= 0 && i !== focusIndex) highlight(i, false);
  });
  list.addEventListener('preview', e => {
    const i = rowIndex(e);
    if (i >= 0) highlight(i, false, true);
  });
  list.addEventListener('click', e => {
    const i = rowIndex(e);
    if (i >= 0) choose(i);
  });
  list.addEventListener('wheel', aux.hide, { passive: true });
  function close(focus = false, instant = false) {
    if (!active) {
      if (instant) {
        transition?.cancel();
        pop.hidden = true;
      }
      return;
    }
    const { button } = active;
    aux.hide();
    active = null;
    button.setAttribute('aria-expanded', 'false');
    pop.inert = true;
    if (focus) button.focus({ preventScroll: true });
    transition?.cancel();
    if (instant) pop.hidden = true;
    else {
      transition = pop.animate(
        [
          { opacity: 1, transform: 'scale(1)' },
          { opacity: 0, transform: 'scale(.96)' },
        ],
        { duration: 120, easing: 'ease-in' },
      );
      transition.onfinish = () => {
        if (!active) pop.hidden = true;
      };
    }
  }
  function choose(i) {
    if (!active || !rows[i]) return;
    const { select } = active;
    if (select.disabled) return close();
    select.value = rows[i].dataset.value;
    close(true);
    for (const ev of ['input', 'change']) select.dispatchEvent(new Event(ev, { bubbles: true }));
  }
  function open(h, viaKey) {
    const { select, button } = h;
    if (active === h) {
      close(true);
      return;
    }
    close(false, true);
    aux.hide();
    transition?.cancel();
    active = h;
    pop.hidden = false;
    pop.inert = false;
    button.setAttribute('aria-expanded', 'true');
    title.textContent = msg('ui.picker.select', { label: msg(labels[select.id]) });
    list.setAttribute('aria-label', title.textContent);
    find.hidden = select.options.length < 9;
    find.placeholder = msg('ui.picker.search', { label: msg(labels[select.id]) });
    find.setAttribute('aria-label', find.placeholder);
    find.value = '';
    active.scrollTop = content.scrollTop;
    position();
    render(viaKey);
    (viaKey && !find.hidden ? find : list).focus({ preventScroll: true });
    transition = pop.animate(
      [
        { opacity: 0, transform: 'scale(.95) translateY(' + (pop.classList.contains('above') ? '6' : '-6') + 'px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 200, easing: 'cubic-bezier(.15,.83,.26,1)' },
    );
  }
  for (const [id, label] of Object.entries(labels)) {
    const select = root.getElementById(id);
    const button = create('button', 'pickTrigger');
    button.type = 'button';
    button.id = 'open-' + id;
    button.setAttribute('aria-haspopup', 'listbox');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', 'pickList');
    select.hidden = true;
    select.tabIndex = -1;
    select.after(button);
    const refresh = () => {
      const option = select.options[select.selectedIndex];
      button.disabled = select.disabled || !option || !option.value;
      button.setAttribute('aria-label', [msg(label), option?.parentElement?.label, option?.textContent].filter(Boolean).join(' '));
      paint(button, select, option);
      button.append(create('span', 'arrow'));
      if (active?.select === select) close(false, true);
    };
    const picker = { select, button };
    const invalidate = () => {
      if (cached === select) cached = null;
      refresh();
    };
    new MutationObserver(invalidate).observe(select, {
      childList: true,
      attributes: true,
      subtree: true,
      attributeFilter: ['disabled', 'selected', 'label', 'data-description', 'value'],
    });
    root.addEventListener('localechange', invalidate);
    select.addEventListener('change', refresh);
    button.onclick = e => {
      e.stopPropagation();
      open(picker, !e.detail);
    };
    button.onkeydown = e => {
      if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        open(picker, true);
      }
    };
    refresh();
  }
  find.oninput = () => render(true);
  find.setAttribute('role', 'combobox');
  find.setAttribute('aria-controls', 'pickList');
  find.setAttribute('aria-expanded', 'true');
  pop.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
      return;
    }
    if (e.key === 'Tab') {
      close(true);
      return;
    }
    if (e.key === 'Enter' || (e.key === ' ' && e.target === list)) {
      e.preventDefault();
      choose(focusIndex);
      return;
    }
    if (e.target === list && !find.hidden && e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      find.focus();
      find.value = e.key;
      render(true);
      return;
    }
    const indexes = {
      ArrowDown: focusIndex + 1,
      ArrowUp: focusIndex - 1,
      Home: 0,
      End: rows.length - 1,
      PageDown: focusIndex + 5,
      PageUp: focusIndex - 5,
    };
    if (e.key in indexes) {
      e.preventDefault();
      highlight(Math.max(0, Math.min(rows.length - 1, indexes[e.key])), true, true);
    }
  });
  for (const ev of ['pointerdown', 'mousedown', 'click', 'wheel']) pop.addEventListener(ev, e => e.stopPropagation());
  document.addEventListener(
    'pointerdown',
    e => {
      if (active && !e.composedPath().includes(pop) && !e.composedPath().includes(active.button)) close();
    },
    true,
  );
  content.addEventListener('scroll', () => {
    // A tab's entry animation can settle the scroll offset by one pixel.
    if (active && Math.abs(content.scrollTop - active.scrollTop) > 1) close(false, true);
  });
  window.addEventListener('resize', () => close(false, true));
  window.addEventListener('blur', () => close(false, true));
  return () => close(false, true);
}
