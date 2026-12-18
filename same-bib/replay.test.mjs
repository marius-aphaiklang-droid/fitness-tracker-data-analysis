import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verifyKnoloReceiptBundleV1 } from '@knolo/core';
import { replay } from './replay.mjs';
import { rows, evidence, bytes, pin } from './sample.mjs';

const run = replies => replay(rows, replies, bytes, pin);
function changed(index, edit) {
  const copy = structuredClone(evidence);
  const bundle = JSON.parse(copy[index].receiptJson);
  edit(bundle.receipt);
  copy[index].receiptJson = JSON.stringify(bundle);
  return copy;
}

function* permutations(items) {
  if (!items.length) yield [];
  for (const [i, item] of items.entries()) {
    for (const tail of permutations(items.toSpliced(i, 1))) yield [item, ...tail];
  }
}

test('all 120 arrival orders yield the same five decisions and two exact quotes', () => {
  const baseline = run(evidence);
  assert.deepEqual(baseline.map(r => r.status), ['quoted', 'quoted', 'no-match', 'partial', 'ambiguous']);
  for (const [i, name] of ['relay', 'marathon'].entries()) {
    assert.equal(baseline[i].label, '041');
    const source = readFileSync(new URL('rules/'+name+'.md', import.meta.url), 'utf8');
    assert.ok(baseline[i].text.endsWith(source.trimEnd()));
  }
  for (const row of baseline.slice(2)) assert.ok(!('text' in row));
  let accepted = 0;
  for (const order of permutations(evidence)) {
    assert.deepEqual(run(order), baseline);
    accepted++;
  }
  assert.equal(accepted, 120);
});

test('reject all 119 wrong assignments even though each receipt verifies', () => {
  for (const e of evidence) assert.ok(verifyKnoloReceiptBundleV1(JSON.parse(e.receiptJson), bytes).ok);
  let rejected = 0;
  for (const order of permutations(evidence)) {
    if (order.every((entry, i) => entry.position === i)) continue;
    const wrong = order.map((entry, position) => ({ ...entry, position }));
    assert.throws(() => run(wrong), /Wrong query/);
    rejected++;
  }
  assert.equal(rejected, 119);
});

test('renaming the question cannot move an old search plan onto a new request', () => {
  const forged = changed(0, r => { r.query = rows[1][1]; });
  [forged[0].position, forged[1].position] = [1, 0];
  assert.throws(() => run(forged), /query text does not match its plan/);
});

test('missing, duplicate and out-of-range positions stop the entire batch', () => {
  assert.throws(() => run(evidence.slice(1)), /Incomplete batch/);
  for (const position of [1, -1, 5, 2.4, '0', null]) {
    assert.throws(() => run([{ ...evidence[0], position }, ...evidence.slice(1)]), /position/);
  }
});

test('a shortened receipt span cannot support a full quote', () => {
  assert.throws(() => run(changed(0, r => r.returned[0].end--)), /Incomplete source/);
  assert.throws(() => run(changed(1, r => { r.returned = []; })), /Hit count mismatch/);
});

test('an untrusted preview or label never enters the response', () => {
  const preview = evidence.map(e => ({...e, excerpt: 'fake', label: 'fake'}));
  assert.deepEqual(run(preview), run(evidence));
});

test('wrong identity, mount, principal or pin fails', () => {
  for (const key of ['sha256','id','stateRoot','principal']) {
    assert.throws(() => replay(rows, evidence, bytes, { ...pin, [key]: 'different' }));
  }
  assert.throws(() => run([{...evidence[0],receiptId:evidence[1].receiptId}, ...evidence.slice(1)]),
    /Receipt ID mismatch/);
});

test('a changed image fails before any quote can be returned', () => {
  const broken = Uint8Array.from(bytes);
  broken[broken.length-1] ^= 1;
  assert.throws(() => replay(rows, evidence, broken, pin));
});
