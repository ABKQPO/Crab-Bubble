import { patchTowerAttacks } from './towerAttacks.js';

// The real-time renderer owns the input queue for both local and room games.
// Match its consumers, never a particular build's mangled identifiers.
export function patchTower(code) {
  const start = /async function [\w$]+\(([\w$]+),[\w$]+\)\{let ([\w$]+)=[\w$]+\.live,[\w$]+=[`"']tower[`"']\+[\w$]+\.seed;/.exec(code);
  if (!start) return code;
  const end = code.indexOf(',get fps(){return ', start.index);
  if (end < 0) return code;
  const view = code.slice(start.index, end);
  const entry = /return [\w$]+\.follow\.set\([^;]+?\.onframe=function\([\w$,]+\)\{if\([\w$]+\)return;/.exec(view);
  const ops = /,([\w$]+)=[\w$]+\?\{call:\(\)=>[\w$]+\.over/.exec(view);
  const pause = /([\w$]+)=\(\)=>[\w$]+\|\|!![\w$]+\([`"']\.modal/.exec(view);
  const placing = /,([\w$]+)&&![\w$]+\.over&&![\w$]+\?\.3:1/.exec(view);
  const queue = /\.hand\.find\([\w$]+=>[\w$]+\.uid===([\w$]+)\.uid\),[\w$]+=[\w$]+&&([\w$]+)\(/.exec(view);
  const keys = /([\w$]+)\.size\?\[\.\.\.[\w$]+\]\.at\(-1\):([\w$]+);for\(let [\w$]+ of [^;]{1,100}?dash:([\w$]+)/.exec(view);
  const click = /([\w$]+)\?\.block==null\?/.exec(view);
  const ui = /,hand:([\w$]+),crew:[\w$]+,blocks:[\w$]+,root:([\w$]+),lot:/.exec(view);
  const particles = /,([\w$]+)=[\w$]+\([\w$]+,700,\.4\)/.exec(view);
  const flash = /,([\w$]+)=[\w$]+\([`"']div\.td-hurt[`"']\)/.exec(view);
  const text = /"data-tip-html":([\w$]+)\.items\[/.exec(view);
  const build = /\.stock\},[\w$]+=([\w$]+)\[[\w$]+\],[\w$]+=[\w$]+\.filter\(/.exec(view);
  const rules = code.slice(Math.max(0, start.index - 220000), start.index);
  const walk = /,([\w$]+)=\([\w$,]+\)=>[\w$]+\([\w$,]+\)&&![\w$]+\.occ\[/.exec(rules);
  const target = /,([\w$]+)=\([\w$,]+\)=>\([\w$]+\.snipe\?[^;]{1,90}?\.range\),([\w$]+)=[\w$]+,/.exec(rules);
  const cost = /\.energy\+1e-6<([\w$]+)\([\w$,]+\)\?[`"']poor/.exec(rules);
  const hits = /=([\w$]+)\([\w$,]+\);[\w$]+\.way===[`"']blast/.exec(rules);
  const cap = /,([\w$]+)=[\w$]+=>[\w$]+\.energy\+ \+!![\w$]+\([\w$]+,[`"']psu/.exec(rules);
  if (![entry, ops, pause, placing, queue, keys, click, ui, text, build, walk, target, cost, hits, cap].every(Boolean)) return code;
  const attacks = patchTowerAttacks(rules, hits[1]);
  const input = 's:' + start[1] + ',live:' + start[2] + ',ops:' + ops[1] + ',text:' + text[1] +
    ',canAttack:' + (attacks !== rules) +
    (particles ? ',particles:' + particles[1] : '') + (flash ? ',flash:' + flash[1] : '') +
    ',builds:' + build[1] + ',walk:' + walk[1] + ',target:' + target[1] + ',card:' + target[2] +
    ',cost:' + cost[1] + ',hits:' + hits[1] + ',capacity:' + cap[1] + ',why:' + queue[2] +
    ',paused:()=>!!(' + pause[1] + '()||' + placing[1] + '||' + ui[1] + '.drag)' +
    ',manual:()=>!!(' + keys[1] + '.size||' + keys[2] + '!=null||' + keys[3] + '||' + click[1] + ')' +
    ',play:uid=>!' + queue[1] + '&&!!(' + queue[1] + '={uid,t:.3})';
  const at = start.index + entry.index;
  const setup = 'const __cbTower=window.__CRAB_BUBBLE__?._tower?.({' + input +
    '});if(__cbTower)Object.defineProperty(' + ui[2] + ',"__cbTower",{value:__cbTower,configurable:true});';
  // The tower uses raw frame delta, unlike chapter animations. Scale only
  // simulation time. Leave the camera, build-mode easing and room clock alone.
  const frameAt = at + entry[0].length;
  const frame = code.slice(frameAt, frameAt + 600);
  const delta = /(\w+\(\)&&![\w$]+\?0:[\w$]+\*[\w$]+)(?=,[\w$]+=[\w$]+&&[\w$]+\(\);[\w$]+\+=)/;
  const step = /for\(let [\w$]+=0;[\w$]+>=\.0?3+&&[\w$]+<8;[\w$]+\+\+\)\{(?=if\([\w$]+-=)/;
  // At high speeds one display frame can contain several simulation steps.
  const timed = delta.test(frame) && step.test(frame)
    ? frame.replace(delta, '$1*(__cbTower?.speed??1)').replace(step, '$&__cbTower?.tick();')
    : '__cbTower?.tick();' + frame;
  const patched = code.slice(0, start.index - rules.length) + attacks + code.slice(start.index, at) +
    setup + entry[0] + timed + code.slice(frameAt + frame.length);
  // Only replace the result of the two tower pickers. The game still handles
  // choice validation, queue progression, saves and room acknowledgements.
  const picker = /([\w$]+)\.t===[`"']card[`"']\?await [\w$]+\([\w$]+,\{title:[\w$]+\.pick,cards:\1\.list,no:[\w$]+\.pick\.none\}\):await [\w$]+\([\w$]+,\{title:[\w$]+\.relic,sub:[`"']{2},ids:\1\.list\}\)/g;
  return patched.replace(picker, (original, reward, offset) => {
    if (!patched.slice(offset - 100, offset).includes('.owed')) return original;
    return 'window.__CRAB_BUBBLE__?._towerPick?.(' + reward + ')??(' + original + ')';
  });
}
