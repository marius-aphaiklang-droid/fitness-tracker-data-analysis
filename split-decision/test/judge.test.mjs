import test from 'node:test';
import assert from 'node:assert/strict';
import { judge } from '../judge.mjs';

const race = { start: 0, turns: [60, 120], finish: 180 };
const score = changes => judge({ ...race, ...changes });
const held = (changes, code) => assert.deepEqual(score(changes), { status: 'hold', code });

test('three 60-second legs qualify, including an echo exactly 3 seconds later', () => {
  assert.deepEqual(score({ turns: [60, 61, 63, 120, 123] }), {
    status: 'ok', code: 'chip', turns: [60, 120],
    elapsed: 180, neutralized: 0, penalty: 0, net: 180,
  });
});

test('a discarded echo cannot hide an additional read or fix a reversal', () => {
  held({ turns: [60, 63, 64, 120] }, 'turn_count');
  held({ turns: [60, 63, 62, 120] }, 'turn_order');
  held({ turns: [60, 60, 120] }, 'turn_order');
  held({ turns: [120, 60] }, 'turn_order');
});

test('a marshal can fill either missing turn after echo removal', () => {
  for (const [turns, backups] of [[[60, 63], [120]], [[120], [60]]]) {
    assert.deepEqual(score({ turns, backups }), { ...judge(race), code: 'marshal' });
  }
});

test('ambiguous and insufficient evidence never yields a net time', () => {
  held({ turns: [], backups: [60, 120] }, 'turn_count');
  held({ turns: [60, 63] }, 'missing_backup');
  held({ turns: [60], backups: [119, 120] }, 'extra_backup');
  held({ backups: [60] }, 'extra_backup');
});

test('59 seconds fails on each leg for both chip and marshal evidence', () => {
  for (const [a, b] of [[59, 120], [60, 119], [60, 121]]) {
    held({ turns: [a, b] }, 'short_leg');
    held({ turns: [b], backups: [a] }, 'short_leg');
  }
  held({ turns: [60], backups: [60] }, 'short_leg');
});

test('nested, repeated, adjacent and overlapping windows count once, without mutation', () => {
  const neutral = [[80, 90], [20, 75], [20, 75], [25, 30], [60, 80], [130, 140]];
  const before = structuredClone(neutral);
  const result = score({ neutral, penalty: 15 });
  assert.equal(result.neutralized, 80);
  assert.equal(result.net, 115);
  assert.deepEqual(neutral, before);
});

test('full neutralization leaves zero or exactly one penalty, even at 86400', () => {
  const day = { start: 86220, turns: [86280, 86340], finish: 86400, neutral: [[86220, 86400]] };
  assert.equal(judge(day).net, 0);
  assert.equal(judge({ ...day, penalty: 3600 }).net, 3600);
});

test('reject malformed clocks and penalty values instead of coercing them', () => {
  for (const bad of [undefined, null, [], 1, {}, Object.create(race)]) {
    assert.deepEqual(judge(bad), { status: 'hold', code: 'invalid_input' });
  }
  for (const start of [-1, 0.5, '0', NaN, null, 180, 181]) held({ start }, 'invalid_clock');
  held({ finish: 86401 }, 'invalid_clock');
  for (const penalty of [-1, 3601, 0.5, '5', null, Infinity]) held({ penalty }, 'invalid_penalty');
});

test('all turn and backup reads must be whole seconds strictly inside the race', () => {
  for (const reads of [null, '60', [0], [180], [60.5], [NaN], ['60'], Array(1)]) {
    held({ turns: reads }, 'invalid_turns');
    held({ turns: [120], backups: reads }, 'invalid_backups');
  }
});

test('invalid neutral windows are not clipped, reversed or silently dropped', () => {
  for (const neutral of [null, [null], [[-1, 1]], [[1, 181]], [[1, 1]], [[2, 1]],
    [[0, 1], [2, 3.5]], [[0, '1']], [[1]], [[1, 2, 3]], Array(1)]) {
    held({ neutral }, 'invalid_neutral');
  }
});
