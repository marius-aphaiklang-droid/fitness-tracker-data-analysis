const clock = t => Number.isInteger(t) && t >= 0 && t <= 86400;

// Independently reconstruct how many stoppages cover each part of the clock.
// Windows are half-open. Coverage k means k - 1 extra copies of that time.
export function auditWindows(windows, start, finish) {
  if (!clock(start) || !clock(finish) || start >= finish) {
    throw new RangeError('Invalid race clock');
  }
  if (!Array.isArray(windows)) throw new TypeError('Expected an array of windows');

  const changes = new Map();
  let rawSeconds = 0;
  for (const pair of windows) {
    if (!Array.isArray(pair) || pair.length !== 2) {
      throw new TypeError('Expected a pair of timestamps');
    }
    const [a, b] = pair;
    if (!clock(a) || !clock(b) || a < start || a >= b || b > finish) {
      throw new RangeError('Invalid stoppage window');
    }
    changes.set(a, (changes.get(a) ?? 0) + 1);
    changes.set(b, (changes.get(b) ?? 0) - 1);
    rawSeconds += b - a;
  }

  let count = 0;
  let previous = start;
  let unionSeconds = 0;
  const segments = [];
  for (const t of [...changes.keys()].sort((a, b) => a - b)) {
    const delta = changes.get(t);
    // A start and an end at the same instant can leave coverage unchanged.
    if (delta === 0) continue;
    if (count > 0) {
      segments.push({ start: previous, end: t, count });
      unionSeconds += t - previous;
    }
    count += delta;
    previous = t;
  }
  return { rawSeconds, unionSeconds, duplicateSeconds: rawSeconds - unionSeconds, segments };
}
