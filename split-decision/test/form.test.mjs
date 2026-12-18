import test from 'node:test';
import assert from 'node:assert/strict';
import cases from '../cases.json' with {type:'json'};
import {judge} from '../judge.mjs';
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

test('malformed controls identify the first affected field and give a correction', () => {
  const fields = [
    ['start','','Start',/whole number/],
    ['finish','1e3','Finish',/whole number/],
    ['penalty','1.5','Penalty',/whole number/],
    ['turns','100, ?','Chip reads',/commas/],
    ['backups','100, ?','Marshal reads',/commas/],
    ['neutral','100-','Pauses',/start-end/],
  ];
  const values = {...controls};
  for (const [key,value] of fields) values[key] = value;
  for (const [field,,label,fix] of fields) {
    assert.throws(() => formRace(values), error =>
      error instanceof TypeError && error.field === field &&
      error.message.startsWith(label) && fix.test(error.message));
    values[field] = controls[field];
  }
});

test('transport errors name the field, even before a later syntax error', () => {
  for (const field of Object.keys(controls)) {
    for (const value of ['-86401','172801','9007199254740992']) {
      const text = field === 'neutral' ? '10-'+value : value;
      assert.throws(() => formRace({...controls,neutral:'?', [field]:text}),
        {name:'RangeError',field,message:/-86400 to 172800/});
    }
  }
});

test('each reading list accepts 32 items and identifies the 33rd as too many', () => {
  for (const field of ['turns','backups','neutral']) {
    const item = field === 'neutral' ? '10-20' : '10';
    const list = Array(32).fill(item).join(', ');
    assert.equal(formRace({...controls,[field]:list})[field].length,32);
    assert.throws(() => formRace({...controls,[field]:list+', '+item}),
      {field,message:/at most 32/});
  }
});

test('transport boundaries and implausible readings reach the scorer for a hold', () => {
  for (const [change,code] of [
    [{start:'-86400',finish:'172800'},'invalid_clock'],
    [{penalty:'3601'},'invalid_penalty'],
    [{turns:'200,100'},'turn_order'],
    [{backups:'0'},'invalid_backups'],
    [{neutral:'10-301'},'invalid_neutral'],
  ]) {
    assert.deepEqual(judge(formRace({...controls,...change})),{status:'hold',code});
  }
});
