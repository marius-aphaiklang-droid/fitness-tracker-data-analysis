// Times are integer seconds on a single race clock. A hold never awards a time.
const hold = code => ({ status: 'hold', code });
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
    if (t <= previous) return hold('turn_order');
    previous = t;
    // An echo does not restart the three-second suppression window.
    if (!kept.length || t - kept.at(-1) > 3) kept.push(t);
  }
  if (!Array.isArray(backups)) return hold('invalid_backups');
  for (const t of backups) if (!inside(t)) return hold('invalid_backups');
  const neutralized = unionSeconds(neutral, start, finish);
  if (neutralized === null) return hold('invalid_neutral');

  if (kept.length !== 1 && kept.length !== 2) return hold('turn_count');
  if (backups.length > 2 - kept.length) return hold('extra_backup');
  if (kept.length === 1) {
    if (!backups.length) return hold('missing_backup');
    const [t] = backups;
    kept.splice(t < kept[0] ? 0 : 1, 0, t);
  }
  const [first, second] = kept;
  if (first - start < 60 || second - first < 60 || finish - second < 60) {
    return hold('short_leg');
  }
  const elapsed = finish - start;
  const net = elapsed - neutralized + penalty;
  return {
    status: 'ok', code: backups.length ? 'marshal' : 'chip', turns: kept,
    elapsed, neutralized, penalty, net,
  };
}
