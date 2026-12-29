import {
  tags, setGameLanguage, detectLanguage, hookLocale, hookPreference, hookTag, msg, msgAt, setHookLanguage,
} from '../lang/index.js';

function stored(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function save(key, value) {
  try { localStorage.setItem(key, value); } catch { /* session only */ }
}

// Bind only explicit template references. Dynamic labels are produced by their
// renderers, so a language switch never rewrites arbitrary text in the document.
export function bindTemplate(root, render) {
  // The game finishes locale initialization before mounting the overlay.
  function followGame() {
    const tag = document.documentElement.lang || stored('crab-lang') ||
      detectLanguage(navigator.languages?.length ? navigator.languages : [navigator.language]);
    setGameLanguage(tag);
  }
  followGame();
  const observer = new MutationObserver(() => {
    if (!root.host.isConnected) return observer.disconnect();
    const previous = hookLocale();
    followGame();
    if (hookLocale() !== previous) root.dispatchEvent(new Event('localechange'));
  });
  observer.observe(document.documentElement, { attributeFilter: ['lang'] });
  setHookLanguage(stored('crab-hook-locale'));
  root.innerHTML = render(key => '@@' + key + '@@');
  const bindings = [];
  function bind(node) {
    const property = node.nodeType === 3 ? 'data' : 'value';
    const source = node[property];
    if (!source.includes('@@')) return;
    bindings.push(() => {
      node[property] = source.replace(/@@([\w.]+)@@/g, (_, key) => msg(key));
    });
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.nodeType === 3) bind(node);
    else for (const attr of node.attributes) bind(attr);
  }
  function update() {
    root.host.lang = hookTag();
    for (const renderLabel of bindings) renderLabel();
  }
  root.addEventListener('localechange', update);
  update();
}

export function mountLanguagePicker(root) {
  const pane = root.querySelector('[data-p="misc"]');
  const wrap = document.createElement('details');
  wrap.className = 'langPick';
  const summary = document.createElement('summary');
  const list = document.createElement('div');
  wrap.append(summary, list);
  for (const tag of ['auto', ...Object.keys(tags)]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.lang = tag;
    list.append(button);
  }
  function update() {
    const selected = hookPreference();
    for (const button of list.children) {
      const tag = button.dataset.lang;
      const active = selected === tag;
      button.classList.toggle('on', active);
      button.setAttribute('aria-pressed', String(active));
      button.textContent = tag === 'auto' ? msg('language.follow_game') : msgAt('language.name', tags[tag]);
      if (active) summary.textContent = msg('language.menu', { language: button.textContent });
    }
  }
  list.addEventListener('click', event => {
    const tag = event.target.dataset.lang;
    if (!tag) return;
    wrap.open = false;
    if (tag === hookPreference()) return;
    setHookLanguage(tag);
    save('crab-hook-locale', tag);
    root.dispatchEvent(new Event('localechange'));
  });
  root.addEventListener('localechange', update);
  update();
  pane.prepend(wrap);
}

// These are the encounter IDs supported by fightBoss. Display names and
// chapter headings belong to the running game, including non-codex fights.
const encounters = {
  one: ['react', 'kubernetes', 'archlinux', 'cplusplus', 'unsafe'],
  two: ['indie', 'viberust', 'agent', 'ultraman'],
  dark: ['painter', 'madindie'],
  three: ['tsla', 'clawd', 'hotlist', 'deepfake', 'chief', 'alameda'],
  ops: ['faith', 'captain', 'lawyer', 'purge'],
  four: ['gradle', 'conductor', 'reviewer', 'frontend', 'leader', 'ceo', 'mech'],
};

export const saveChapters = {
  'crab-save': 'one',
  'crab-save-2': 'two',
  'crab-save-3': 'three',
  'crab-save-4': 'four',
  'crab-hard': 'hard',
  'crab-loop': 'loop',
  'crab-dark': 'dark',
  'crab-dark-0': 'dark0',
  'crab-dark-ng': 'ng',
  'crab-ops': 'ops',
  'crab-rush': 'rush',
};

// Later chapters only label some schools in the deck breakdown. Its named
// counters identify the school even when the order or separators change.
export function cardSchools(game) {
  const labels = {
    ...game?.schools, tab: game?.tab, lever: game?.lever, pool: game?.statusName?.('liq'),
    short: game?.cardTerm?.('lv_short'), stake: game?.cardTerm?.('st_stake'), check: game?.cardName?.('fact'),
  };
  for (const camp of game?.camps || []) {
    for (const part of camp?.deck?.split(/[,，、·;；|]/) || []) {
      const match = part.match(/^\s*([^{}]+?)\s*×?\s*\{(\w+)\}/);
      if (match) labels[match[2]] ||= match[1];
    }
  }
  return labels;
}

export function chapterLabel(text, key) {
  return text?.chapters?.[key]?.line || key;
}

export function bossGroups(text) {
  const enemy = id => text?.enemyName?.(id) || id;
  const titles = { alameda: text?.alameda, purge: text?.purge, mech: text?.mech };
  const chapters = Object.entries(text?.codex || {}).filter(([key]) => Object.hasOwn(encounters, key));
  const groups = new Map(Object.keys(encounters).map(key => [key, []]));
  for (const [mode, ids] of Object.entries(encounters)) {
    for (const id of ids) {
      // The codex lists Ops enemies under chapter 3. Keep the actual battle
      // mode for these and for dark encounters, which have their own menus.
      const chapter = mode === 'ops' || mode === 'dark' ? mode :
        chapters.find(([, list]) => list?.includes(id))?.[0] || mode;
      const name = id === 'tsla' ? [enemy(id), enemy('spcx')].join(' / ') : titles[id] || enemy(id);
      groups.get(chapter).push({ id, name });
    }
  }
  return [...groups].filter(([, options]) => options.length).map(([key, options]) => ({
    label: chapterLabel(text, key), options,
  }));
}

export function populateBosses(select, text) {
  const previous = select.value;
  select.replaceChildren(...bossGroups(text).map(({ label, options }) => {
    const group = document.createElement('optgroup');
    group.label = label;
    group.append(...options.map(({ id, name }) => new Option(name, id)));
    return group;
  }));
  if (previous) select.value = previous;
  if (select.selectedIndex < 0 && select.options.length) select.selectedIndex = 0;
}

export const plain = t =>
  String(t || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
