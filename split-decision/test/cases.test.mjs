import test from 'node:test';
import assert from 'node:assert/strict';
import cases from '../cases.json' with {type: 'json'};
import {judge} from '../judge.mjs';

for (const {id, checks} of cases) {
  for (const [i, [input, expected]] of checks.entries()) {
    test(id + ' / example ' + (i+1), () => {
      const actual = judge(input);
      for (const [key, value] of Object.entries(expected)) assert.deepEqual(actual[key], value, key);
      if (actual.status === 'hold') assert.ok(!('net' in actual));
    });
  }
}
