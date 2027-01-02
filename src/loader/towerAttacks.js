// The game checks range before playing a card, expands a target once per
// strike, then applies armor, damage, kill credit and loot. Keep that pipeline
// intact and only change eligibility, recipients and post-armor damage.
export function patchTowerAttacks(rules, hitName) {
  const aim = /function [\w$]+\(([\w$]+),[\w$,]+\)\{let [\w$]+=null,[\w$]+=[\w$]+;for\(let [\w$]+ of \1\.foes\)\{let [\w$]+=[\w$]+\([^;]+?\);if\([\w$]+>[\w$]+\+\.01\|\|([\w$]+)\.iron>0\|\|/;
  const snipe = /=\(([\w$]+),[\w$,]+\)=>\1\.foes\.filter\(([\w$]+)=>[\w$]+\(\1,\2\)&&!\(\2\.iron>0\)&&/;
  const area = rules.indexOf('function ' + hitName + '(');
  const areaHead = area < 0 ? null : /^function [\w$]+\(([\w$]+),[\w$,]+\)\{/.exec(rules.slice(area, area + 110));
  const damage = /function [\w$]+\(([\w$]+),([\w$]+),([\w$]+),\{x:[\w$]+,z:[\w$]+,area:[\w$]+,gun:[\w$]+\}=\{\}\)\{let [\w$]+=[\w$]+\[\2\.id\];if\(\2\.iron>0\)return\{k:\2\.k,n:0,kill:!1,iron:!0\}/;
  const afterArmor = /let [\w$]+=Math\.min\(([\w$]+),Math\.max\(0,([\w$]+)\.hp\)\);if\(([\w$]+)\.tally\[[\w$]+\?[\x60'"]gun[\x60'"]:[\x60'"]you[\x60'"]\]/;
  const gun = /let [\w$]+=![\w$]+\.near&&![\w$]+\.way&&![\w$]+\.chain&&[^;]{1,150}?miss:!0\}\]:([\w$]+)\.map\([\w$]+=>[\w$]+\(([\w$]+),[\w$]+,[\w$]+,\{x:[\w$]+,z:[\w$]+,gun:!0,/;
  const wreck = /([\w$]+)\.foes\.filter\([\w$]+=>![\w$]+\.dead&&!\([\w$]+\.ally>0\)&&[\w$]+\([^()]{1,65}\)<=[\w$]+\.r\+\.5\)(?=\.map\([\w$]+=>[\w$]+\(\1,[\w$]+,\()/;
  const hit = damage.exec(rules), credit = afterArmor.exec(rules);
  if (!areaHead || !hit || !credit || credit.index <= hit.index || credit.index - hit.index > 1900 ||
      hit[1] !== credit[3] || hit[2] !== credit[2] || hit[3] !== credit[1] ||
      !aim.test(rules) || !snipe.test(rules) || !gun.test(rules)) return rules;

  const at = area + areaHead[0].length, state = areaHead[1];
  const expanded = rules.slice(0, at) +
    'if(' + state + '.__cbAttack?.sweep)return ' + state + '.__cbAttack.targets();' + rules.slice(at);
  return expanded
    .replace(aim, (src, s, foe) => src
      .replace('{let ', '{if(' + s + '.__cbAttack?.sweep)return ' + s + '.__cbAttack.first();let ')
      .replace(foe + '.iron>0', foe + '.iron>0&&!' + s + '.__cbAttack?.lethal'))
    .replace(snipe, (src, s, foe) => src
      .replace('=>', '=>' + s + '.__cbAttack?.sweep?' + s + '.__cbAttack.first():')
      .replace('!(' + foe + '.iron>0)', '(!(' + foe + '.iron>0)||' + s + '.__cbAttack?.lethal)'))
    .replace(wreck, (src, s) => '(' + s + '.__cbAttack?.sweep?' + s + '.__cbAttack.targets():' + src + ')')
    .replace(gun, (src, list, s) =>
      'if(' + s + '.__cbAttack?.sweep)' + list + '=' + s + '.__cbAttack.targets();' +
      src.replace('=!', '=!' + s + '.__cbAttack?.sweep&&!' + s + '.__cbAttack?.lethal&&!'))
    .replace(damage, (src, s, foe, n) => src.replace('if(', 'const __cbLethal=' +
      s + '.__cbAttack?.lethal&&' + n + '>0&&!' + foe + '.dead&&!(' + foe + '.ally>0);if(!__cbLethal&&'))
    .replace(afterArmor, (src, n, foe) =>
      'if(__cbLethal){' + n + '=' + foe + '.hp;' + foe + '.revive=!1}' + src);
}
