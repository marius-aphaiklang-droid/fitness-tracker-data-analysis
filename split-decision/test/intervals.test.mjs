import test from 'node:test';
import assert from 'node:assert/strict';
import { auditWindows } from '../intervals.mjs';

test('the 245-second result excludes ten seconds of duplicate deductions', () => {
  const windows = Object.freeze([Object.freeze([140, 180]), Object.freeze([110, 150])]);
  const audit = auditWindows(windows, 0, 300);
  assert.deepEqual(audit, {
    rawSeconds: 80, unionSeconds: 70, duplicateSeconds: 10,
    segments: [
      { start: 110, end: 140, count: 1 },
      { start: 140, end: 150, count: 2 },
      { start: 150, end: 180, count: 1 },
    ],
  });
  assert.equal(300 - audit.unionSeconds + 15, 245);
});

test('three copies yield two extra deductions, adjacent spans merge and gaps remain', () => {
  const windows = [[0, 2], [0, 1], [0, 1], [1, 2], [1, 2], [3, 4]];
  assert.deepEqual(auditWindows(windows, 0, 4), {
    rawSeconds: 7, unionSeconds: 3, duplicateSeconds: 4,
    segments: [{ start: 0, end: 2, count: 3 }, { start: 3, end: 4, count: 1 }],
  });
});

test('empty log and full-day limits', () => {
  assert.deepEqual(auditWindows([], 0, 86400), {
    rawSeconds: 0, unionSeconds: 0, duplicateSeconds: 0, segments: [],
  });
  assert.deepEqual(auditWindows([[0, 86400]], 0, 86400).segments,
    [{ start: 0, end: 86400, count: 1 }]);
});

test('reject malformed windows and clocks before issuing any audit', () => {
  for (const [start, finish] of [[-1, 3], [0, 86401], [2, 2], [5, 4], ['1', 3], [1, 2.5]]) {
    assert.throws(() => auditWindows([], start, finish), RangeError);
  }
  for (const bad of [null, [null], Array(1), [[1]], [[1, 2, 3]]]) {
    assert.throws(() => auditWindows(bad, 1, 5), TypeError);
  }
  for (const pair of [[0, 2], [2, 6], [1, 1], [3, 2], [1.5, 4], [1, '4'], [NaN, 3]]) {
    assert.throws(() => auditWindows([[1, 2], pair], 1, 5), RangeError);
  }
});

// A small clock allows an independent, second-by-second reference calculation.
function countTicks(windows, start, finish) {
  let rawSeconds = 0;
  let unionSeconds = 0;
  let duplicateSeconds = 0;
  const segments = [];
  for (let t = start; t < finish; t++) {
    const count = windows.filter(([a, b]) => a <= t && t < b).length;
    if (!count) continue;
    rawSeconds += count;
    unionSeconds++;
    duplicateSeconds += count - 1;
    const last = segments.at(-1);
    if (last?.end === t && last.count === count) last.end++;
    else segments.push({ start: t, end: t + 1, count });
  }
  return { rawSeconds, unionSeconds, duplicateSeconds, segments };
}

test('all 3,375 ordered triples of windows on a five-second clock match the oracle', () => {
  const windows = [];
  for (let a = 10; a < 15; a++) {
    for (let b = a + 1; b <= 15; b++) windows.push([a, b]);
  }
  assert.equal(windows.length, 15);
  for (const x of windows) for (const y of windows) for (const z of windows) {
    const triple = [x, y, z];
    assert.deepEqual(auditWindows(triple, 10, 15), countTicks(triple, 10, 15),
      JSON.stringify(triple));
  }
});
