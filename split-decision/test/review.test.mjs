import test from 'node:test';
import assert from 'node:assert/strict';
import {mountKnowledgeImageV5, verifyKnoloReceiptBundleV1} from '@knolo/core';
import cases from '../cases.json' with {type: 'json'};
import {checkClaim, reviewCard} from '../review.mjs';
import {image, pin, records} from '../scripts/reader.mjs';

const {objects} = mountKnowledgeImageV5(image);
const byId = id => records.find(r => r.id === id);
const echo = byId('echo').bundle;

for (const {id, query, rule, checks} of cases) {
  test(id+' replays three decisions from exact, non-overlapping byte ranges', () => {
    const {card, bundle} = byId(id);
    assert.equal(card.rule, rule);
    assert.equal(card.evidence.query, query);
    const [span] = bundle.receipt.returned;
    const chunk = objects.find(o => o.id === span.objectId);
    assert.equal(card.evidence.objectId, chunk.id);
    assert.equal(chunk.meta.path, 'skills/'+id+'/SKILL.md');
    assert.equal(card.rows.length, 3);
    let previous = span.start;
    for (const [i, [input, expected]] of checks.entries()) {
      const {range:[start,end], result, input:actual} = card.rows[i];
      assert.ok(previous <= start && start < end && end <= span.end);
      const source = Buffer.from(chunk.bytes.subarray(start,end)).toString('utf8');
      assert.equal(source, JSON.stringify(input));
      assert.deepEqual(actual, input);
      for (const [key,value] of Object.entries(expected)) assert.equal(result[key], value, key);
      if (expected.status === 'hold') assert.ok(!('net' in result));
      previous = end;
    }
  });
}

test('even a valid proof cannot replace the requested card or trusted pin', () => {
  assert.throws(() => reviewCard('clock', echo, image, pin), /Wrong query/);
  for (const key of ['sha256','stateRoot']) {
    assert.throws(() => reviewCard('echo', echo, image, {...pin,[key]:'wrong'}), /Wrong image pin/);
  }
});

for (const [name, edit] of [
  ['truncated', spans => spans[0].end--],
  ['duplicate', spans => spans.push({...spans[0]})],
  ['absent', spans => spans.pop()],
]) {
  test('reject '+name+' coverage even when Knolo verifies the receipt', () => {
    const b = structuredClone(echo);
    edit(b.receipt.returned);
    const report = verifyKnoloReceiptBundleV1(b, image);
    assert.ok(report.ok && report.redactedCaller);
    assert.throws(() => reviewCard('echo', b, image, pin), /Full card required/);
  });
}

test('reject added query words, revoked authorization and changed image bytes', () => {
  const query = structuredClone(echo);
  query.receipt.query += ' unrelated';
  assert.throws(() => reviewCard('echo', query, image, pin), /Wrong query/);
  const access = structuredClone(echo);
  access.receipt.authorization.allowedHits = [];
  assert.throws(() => reviewCard('echo', access, image, pin), /authorization mismatch/);
  const altered = Buffer.from(image);
  altered[altered.length-1] ^= 1;
  assert.throws(() => reviewCard('echo', echo, altered, pin), /digest mismatch/);
});

test('correct both directions, confirm a match and never award held results', () => {
  const [row,, held] = byId('neutral').card.rows;
  assert.deepEqual(checkClaim(row,235), {verdict:'correct',net:245,delta:10});
  assert.deepEqual(checkClaim(row,255), {verdict:'correct',net:245,delta:-10});
  assert.deepEqual(checkClaim(row,245), {verdict:'match',net:245,delta:0});
  assert.deepEqual(checkClaim(held,245), {verdict:'hold',code:'invalid_neutral'});
  for (const n of [-1,0.5,'245',NaN,Infinity,2**53]) assert.throws(() => checkClaim(row,n), RangeError);
});
