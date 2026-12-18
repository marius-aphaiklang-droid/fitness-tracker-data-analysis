import test from 'node:test';
import assert from 'node:assert/strict';
import cases from '../cases.json' with {type:'json'};
import {normalizeRace} from '../race-input.mjs';
import {formRace, raceForm} from '../viewer/form.mjs';

test('all 18 shipped examples can be edited and read back faithfully', () => {
  for (const card of cases) for (const [race] of card.checks) {
    assert.deepEqual(formRace(raceForm(race)),normalizeRace(race));
  }
});

const controls = raceForm({start:0,finish:300,turns:[100,200]});

test('empty lists, signed times and pasted dashes are preserved for judgment', () => {
  const data = formRace({...controls,turns:' ',neutral:'10 – 11, 110-180, -3--2'});
  assert.deepEqual(data.turns,[]);
  assert.deepEqual(data.neutral,[[10,11],[110,180],[-3,-2]]);
});

test('the form never turns blank or malformed values into zeroes', () => {
  for (const change of [{start:''},{finish:'1e4'},{penalty:'0.5'},{turns:'1,,2'},
    {neutral:'12-'},{backups:'name'},{turns:'0,'},{neutral:'one,two'}]) {
    assert.throws(()=>formRace({...controls,...change}));
  }
});
