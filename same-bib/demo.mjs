import assert from 'node:assert/strict';
import { verifyKnoloReceiptBundleV1 } from '@knolo/core';
import { replay } from './replay.mjs';
import { bytes, pin, rows, evidence } from './sample.mjs';

const results = replay(rows, evidence.toReversed(), bytes, pin);
console.log('Five replies arrived in reverse order. Original requests follow.');
for (const r of results) {
  console.log('\n' + r.label + '  /  ' + r.query + '  /  ' + r.status);
  if (r.status === 'quoted') console.log(r.text.trim().split('\n').at(-1));
}

const swapped = structuredClone(evidence);
swapped[0].position = 1;
swapped[1].position = 0;
for (const reply of swapped) {
  assert.ok(verifyKnoloReceiptBundleV1(JSON.parse(reply.receiptJson), bytes).ok);
}
console.log('\nSwap the two 041 assignments. All five receipts still verify.');
assert.throws(() => replay(rows, swapped, bytes, pin), /Wrong query at position 1/);
console.log('Batch rejected. The junior relay receipt was assigned to the marathon request.');
