import test from 'node:test';
import assert from 'node:assert/strict';
import cases from '../cases.json' with {type:'json'};
import {judge} from '../judge.mjs';
import {normalizeRace, normalizeProposal} from '../race-input.mjs';

const race = {finish:300, start:0, turns:[100,200]};
const reject = fields => assert.throws(() => normalizeRace({...race, ...fields}));

test('all published races keep their decisions, including holds', () => {
  for (const {checks} of cases) for (const [input] of checks) {
    const normalized = normalizeRace(input);
    assert.deepEqual(judge(normalized), judge(input));
    assert.deepEqual(normalizeRace(normalized), normalized);
  }
});

test('canonical order, fresh defaults and independent nested copies', () => {
  const a = normalizeRace(race);
  assert.equal(JSON.stringify(a),
    '{"start":0,"turns":[100,200],"finish":300,"backups":[],"neutral":[],"penalty":0}');
  const original = {...race, backups:[80], neutral:[[12,34]]};
  const copy = normalizeRace(original);
  a.backups.push(7);
  copy.turns[0] = copy.backups[0] = copy.neutral[0][0] = 77;
  assert.deepEqual(normalizeRace(race).backups, []);
  assert.deepEqual(original, {start:0, finish:300, turns:[100,200], backups:[80], neutral:[[12,34]]});
});

test('unexpected, inherited, missing or non-data fields cannot enter the handoff', () => {
  for (const value of [null, [], true, {}, new Date(), Object.create(race),
    {start:0, finish:300}, {turns:[], finish:300}, {turns:[], start:0},
    {...race, get penalty() { throw new Error('getter executed'); }}]) {
    assert.throws(() => normalizeRace(value), TypeError);
  }
  reject({name:'runner'});
  reject({[Symbol('name')]:'runner'});
  reject({turns:Object.assign([100,200], {name:'runner'})});
  reject({penalty:undefined});
  reject({backups:null});
});

test('numeric transport bounds preserve invalid clocks and unordered readings for review', () => {
  const odd = normalizeRace({...race, start:-86400, finish:172800, turns:[200,100]});
  assert.equal(judge(odd).code, 'invalid_clock');
  assert.equal(judge(normalizeRace({...race, turns:odd.turns})).code, 'turn_order');
  for (const v of ['12', null, true, {}, NaN, Infinity, 0.5, -86401, 172801, 2**53]) {
    reject({turns:[v]});
    reject({neutral:[[1,v]]});
    reject({penalty:v});
  }
});

test('lists accept 32 entries and reject holes, malformed pairs and surplus values', () => {
  for (const field of ['turns','backups','neutral']) {
    const item = field === 'neutral' ? [12,34] : 12;
    assert.equal(normalizeRace({...race, [field]:Array(32).fill(item)})[field].length,32);
    reject({[field]:Array(33).fill(item)});
    reject({[field]:Array(1)});
  }
  for (const bad of [[], [2], [2,3,4], Array(2), [1,,], '12', null]) reject({neutral:[bad]});
});

test('proposals accept exactly whole seconds in the possible score range', () => {
  for (const v of [0,245,90000]) assert.equal(normalizeProposal(v),v);
  assert.equal(normalizeProposal(-0),0);
  for (const v of [-1, 90001, '245', 0.2, NaN, Infinity, null, false]) {
    assert.throws(() => normalizeProposal(v), RangeError);
  }
});
