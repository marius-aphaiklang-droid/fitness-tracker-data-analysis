import test from 'node:test';
import assert from 'node:assert/strict';
import {mountKnowledgeImageV5, verifyKnoloReceiptBundleV1} from '@knolo/core';
import {proveInput, readInput} from '../input-proof.mjs';
import pin from '../pack/pin.json' with {type:'json'};

const root = pin.stateRoot;
const race = {start:0, turns:[100,200], finish:300, neutral:[[110,150],[140,180]], penalty:15};
const {image,bundle} = await proveInput(race,235,root);

test('portable input independently replays a caller-redacted, complete Core query', () => {
  const report = verifyKnoloReceiptBundleV1(bundle,image);
  assert.equal(report.decision,'allow');
  assert.equal(report.redactedCaller,true);
  const copy = JSON.parse(JSON.stringify(bundle));
  const normalized = readInput(new Uint8Array(image),copy,root);
  assert.deepEqual(normalized,{input:{...race,backups:[]},proposed:235,ruleRoot:root});
  const {objects:[chunk]} = mountKnowledgeImageV5(image);
  assert.equal(chunk.meta.path,'race.json');
  assert.equal(new TextDecoder().decode(chunk.bytes),JSON.stringify(normalized));
  assert.equal(bundle.receipt.authorization.allowedHits[0].objectId,chunk.id);
});

test('canonical images bind readings, proposal and rule root regardless of key order', async () => {
  const flipped = Object.fromEntries(Object.entries(race).reverse());
  const repeat = await proveInput({...flipped,backups:[]},235,root);
  assert.deepEqual(repeat.image,image);
  const other = 'sha256-'+'0'.repeat(64);
  for (const args of [[{...race,finish:301},235,root],[race,245,root],[race,235,other]]) {
    const changed = await proveInput(...args);
    assert.notEqual(changed.bundle.pack.byteSha256,bundle.pack.byteSha256);
    assert.throws(()=>readInput(changed.image,bundle,root));
  }
  assert.throws(()=>readInput(image,bundle,other),/Wrong rule image/);
});

test('changing the image, allowed hit, query, or covered bytes prevents scoring', () => {
  const damaged = image.slice();
  damaged[damaged.length-1] ^= 1;
  assert.throws(()=>readInput(damaged,bundle,root));
  for (const edit of [
    r => r.authorization.allowedHits.pop(),
    r => r.query = 'FROM source LIMIT 1',
    r => r.imageId = 'race',
    r => r.returned[0].end--,
    r => r.returned.push({...r.returned[0]}),
    r => r.returned.pop(),
  ]) {
    const copy = structuredClone(bundle);
    edit(copy.receipt);
    assert.throws(()=>readInput(image,copy,root));
  }
});

test('reject extra fields, invalid proposals and oversized input envelopes', async () => {
  await assert.rejects(proveInput({...race,note:'ignored?'},235,root));
  await assert.rejects(proveInput(race,'235',root));
  await assert.rejects(proveInput(race,235,'untrusted'));
  assert.throws(()=>readInput(new Uint8Array(8193),bundle,root),RangeError);
  assert.throws(()=>readInput(image,{...bundle,extra:'x'.repeat(8193)},root),RangeError);
});

test('largest permitted timing vectors fit in the image and survive replay', async () => {
  const input = {start:0,finish:86400,penalty:3600,turns:Array(32).fill(172800),
    backups:Array(32).fill(172800),neutral:Array(32).fill([172800,172800])};
  const packet = await proveInput(input,90000,root);
  assert.deepEqual(readInput(packet.image,packet.bundle,root).input,input);
});
