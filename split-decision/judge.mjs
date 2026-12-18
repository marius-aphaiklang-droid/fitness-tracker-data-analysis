// Times are integer seconds on a single race clock. A hold never awards a time.
const clock = t => Number.isInteger(t) && t >= 0 && t <= 86400;

function unionSeconds(windows, start, finish) {
  if (!Array.isArray(windows)) return null;
  for (const pair of windows) {
    if (!Array.isArray(pair) || pair.length !== 2) return null;
    const [a, b] = pair;
    if (!clock(a) || !clock(b) || a < start || a >= b || b > finish) return null;
  }
  // Only the windows may be reordered. Keep the original evidence intact.
  let coveredTo = start;
  let total = 0;
  for (const [a, b] of windows.slice().sort((x, y) => x[0] - y[0])) {
    total += Math.max(0, b - Math.max(a, coveredTo));
    coveredTo = Math.max(coveredTo, b);
  }
  return total;
}

export function judge(input) {
  return judgeWithRules(input).result;
}

// Record the rules at the point of use. An early hold must not imply that
// later checks passed or that any pending deductions were actually made.
export function judgeWithRules(input) {
  const rules = new Set(['clock']);
  function decision(primary, result) {
    rules.delete(primary);
    return {result, ruleIds:[primary, ...rules]};
  }
  const hold = (code, primary = 'clock') => decision(primary, {status:'hold', code});
  if (input === null || typeof input !== 'object' || Array.isArray(input) ||
      !['start', 'turns', 'finish'].every(k => Object.hasOwn(input, k))) {
    return hold('invalid_input');
  }
  const { start, turns, finish } = input;
  const backups = Object.hasOwn(input, 'backups') ? input.backups : [];
  const neutral = Object.hasOwn(input, 'neutral') ? input.neutral : [];
  const penalty = Object.hasOwn(input, 'penalty') ? input.penalty : 0;
  if (!clock(start) || !clock(finish) || start >= finish) return hold('invalid_clock');
  if (!Number.isInteger(penalty) || penalty < 0 || penalty > 3600) return hold('invalid_penalty');

  const inside = t => clock(t) && t > start && t < finish;
  if (!Array.isArray(turns)) return hold('invalid_turns');
  const kept = [];
  let previous = start;
  for (const t of turns) {
    if (!inside(t)) return hold('invalid_turns');
    if (t <= previous) return hold('turn_order', 'echo');
    previous = t;
    // An echo does not restart the three-second suppression window.
    if (!kept.length || t - kept.at(-1) > 3) kept.push(t);
    else rules.add('echo');
  }
  if (!Array.isArray(backups)) return hold('invalid_backups');
  for (const t of backups) if (!inside(t)) {
    rules.add('recovery');
    return hold('invalid_backups');
  }
  const neutralized = unionSeconds(neutral, start, finish);
  if (neutralized === null) return hold('invalid_neutral', 'neutral');

  if (kept.length !== 1 && kept.length !== 2) return hold('turn_count', 'conflict');
  if (kept.length === 1) rules.add('recovery');
  if (backups.length > 2 - kept.length) return hold('extra_backup', 'conflict');
  if (kept.length === 1) {
    if (!backups.length) return hold('missing_backup', 'recovery');
    const [t] = backups;
    kept.splice(t < kept[0] ? 0 : 1, 0, t);
  }
  const [first, second] = kept;
  if (first - start < 60 || second - first < 60 || finish - second < 60) {
    return hold('short_leg', 'minimum');
  }
  rules.add('minimum');
  if (neutral.length) rules.add('neutral');
  const elapsed = finish - start;
  const net = elapsed - neutralized + penalty;
  // Preserve the single lead card returned by earlier readers.
  const primary = backups.length ? 'recovery' : neutral.length ? 'neutral' :
    rules.has('echo') ? 'echo' : 'minimum';
  return decision(primary, {
    status: 'ok', code: backups.length ? 'marshal' : 'chip', turns: kept,
    elapsed, neutralized, penalty, net,
  });
}
