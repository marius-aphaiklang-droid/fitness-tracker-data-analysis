import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {MAX_BYTES, openDesk} from '../handoff.mjs';
import {image, pin, records} from '../scripts/reader.mjs';

const rules = Object.fromEntries(records.map(r => [r.id,r.bundle]));
const desk = openDesk(image, rules, pin);
const input = {start:0, turns:[100,200], finish:300, neutral:[[110,150],[140,180]], penalty:15};
const correction = {verdict:'correct', net:245, delta:10};
const text = await desk.create(input,235);
const hash = desk.replay(text).hash;

test('a second reader reproduces all 18 outcomes, including 12 holds without a time', async () => {
  const receiver = openDesk(image.slice(), structuredClone(rules), {...pin});
  let count = 0, holds = 0;
  for (const {card} of records) for (const row of card.rows) {
    const sent = await desk.create(row.input, row.result.net ?? 0);
    const {comparison, row:received, ruleReceipts, cards} = receiver.replay(sent);
    assert.deepEqual(received.result, row.result);
    assert.deepEqual(received.audit, row.audit);
    assert.equal(new Set(ruleReceipts).size, 6);
    assert.ok(cards.some(c => c.id === card.id));
    assert.deepEqual(cards, desk.cardsFor(row));
    if (row.result.status === 'hold') {
      assert.deepEqual(comparison, {verdict:'hold', code:row.result.code});
      assert.ok(!('net' in received.result));
      holds++;
    } else assert.equal(comparison.verdict,'match');
    count++;
  }
  assert.deepEqual([count,holds],[18,12]);
});

test('a marshal, echo and overlapping pauses have distinct supporting receipts on replay', async () => {
  const combined = {...input,turns:[100,103],backups:[200]};
  const local = desk.assess(combined,235);
  const sent = await desk.create(combined,235);
  const received = desk.replay(sent);
  for (const review of [local, received]) {
    assert.deepEqual(review.comparison,correction);
    assert.equal(review.card.id,'recovery');
    assert.equal(review.card,review.cards[0]);
    const ids = review.cards.map(c => c.id);
    assert.deepEqual(ids.toSorted(),['clock','echo','minimum','neutral','recovery']);
    for (const {id,evidence} of review.cards) {
      assert.deepEqual(evidence,records.find(r => r.id === id).card.evidence);
    }
  }
  // The sender cannot add a self-selected rule list to the review file.
  assert.throws(() => desk.replay(JSON.stringify({...JSON.parse(sent),rules:[]})),/Unrecognized/);
});

test('the rule list follows the decisions reached before each hold', () => {
  for (const [change,code,ids] of [
    [{finish:0},'invalid_clock',['clock']],
    [{turns:[100,102]},'missing_backup',['recovery','clock','echo']],
    [{turns:[100],backups:[150]},'short_leg',['minimum','clock','recovery']],
    [{turns:[100,103,106,200]},'turn_count',['conflict','clock','echo']],
    [{neutral:[[200,301]]},'invalid_neutral',['neutral','clock']],
  ]) {
    const {cards,comparison} = desk.assess({...input,...change},235);
    assert.deepEqual(comparison,{verdict:'hold',code});
    assert.deepEqual(cards.map(c => c.id),ids);
  }
});

test('a valid input proof cannot justify a changed verdict or extra claim', () => {
  const packet = JSON.parse(text);
  for (const comparison of [{...correction, net:235}, {...correction, verdict:'match'},
    {...correction, approved:true}, null]) {
    assert.throws(() => desk.replay(JSON.stringify({...packet, comparison})), /Decision mismatch/);
  }
});

test('the expected hash distinguishes two independently valid records', async () => {
  const second = await desk.create(input,245);
  assert.equal(desk.replay(second).comparison.verdict,'match');
  assert.throws(() => desk.replay(second,hash), /Different input hash/);
  assert.equal(desk.replay(text,hash).pinned,true);
  const a = JSON.parse(text), b = JSON.parse(second);
  for (const key of ['encoded','receiptJson']) {
    assert.throws(() => desk.replay(JSON.stringify({...a,[key]:b[key]})));
  }
});

test('missing or swapped rule receipts stop the reader before any decision', () => {
  const {clock, ...incomplete} = rules;
  assert.throws(() => openDesk(image,incomplete,pin));
  assert.throws(() => openDesk(image,{...rules,neutral:clock},pin));
});

test('reject altered image bytes, truncated evidence and invalid files', () => {
  const packet = JSON.parse(text);
  const bytes = Buffer.from(packet.encoded,'base64');
  bytes[bytes.length-1] ^= 1;
  assert.throws(() => desk.replay(JSON.stringify({...packet,encoded:bytes.toString('base64')})));
  const bundle = JSON.parse(packet.receiptJson);
  bundle.receipt.returned[0].end--;
  packet.receiptJson = JSON.stringify(bundle);
  assert.throws(() => desk.replay(JSON.stringify(packet)));
  for (const value of ['{', 'null', '{}', ' '.repeat(MAX_BYTES+1), JSON.stringify({...packet,extra:1})]) {
    assert.throws(() => desk.replay(value));
  }
});

test('isolated CLI handoff, independent Knolo verify and cite, no replacement of existing files', t => {
  const cwd = mkdtempSync(join(tmpdir(),'split review '));
  t.after(() => rmSync(cwd,{recursive:true,force:true}));
  const run = (path,...args) => JSON.parse(execFileSync(process.execPath,
    [fileURLToPath(new URL(path,import.meta.url)), ...args], {
      cwd, env:{...process.env,HOME:cwd,USERPROFILE:cwd}, encoding:'utf8', stdio:'pipe', timeout:30000,
    }));
  const cli = (...args) => run('../scripts/handoff.mjs',...args);
  const knolo = op => run('../node_modules/@knolo/cli/bin/knolo.mjs','receipt',op,
    'proof/receipt.json','--pack','proof/input.v5');
  const read = name => readFileSync(join(cwd,name));
  writeFileSync(join(cwd,'race.json'),JSON.stringify({input,proposed:235}));
  const made = cli('create','race.json','review.json');
  const original = read('review.json');
  assert.equal(made.hash,hash);
  assert.equal(made.pinned,false);
  assert.deepEqual(made.rule,made.rules[0]);
  assert.deepEqual(made.rules,desk.assess(input,235).cards.map(c => c.evidence));
  assert.deepEqual(made.rules.map(r=>r.path).toSorted(),
    ['skills/clock/SKILL.md','skills/minimum/SKILL.md','skills/neutral/SKILL.md']);
  assert.deepEqual(cli('verify','review.json',hash), {...made,pinned:true});
  assert.deepEqual(cli('extract','review.json','proof',hash).comparison,correction);
  const bytes = read('proof/input.v5');
  const receipt = read('proof/receipt.json');
  assert.equal(createHash('sha256').update(bytes).digest('hex'),hash);
  const report = knolo('verify');
  assert.equal(report.ok,true);
  assert.equal(report.receiptId,made.inputReceipt);
  assert.equal(report.byteSha256,hash);
  assert.equal(knolo('cite').bundleSha256,'sha256-'+createHash('sha256').update(receipt).digest('hex'));
  const failed = e => e.status === 1 && e.stdout === '';
  assert.throws(() => cli('create','race.json','review.json'),failed);
  assert.throws(() => cli('extract','review.json','proof',hash),failed);
  assert.throws(() => cli('verify','review.json','0'.repeat(64)),failed);
  assert.deepEqual(read('review.json'),original);
  assert.deepEqual(read('proof/input.v5'),bytes);
  assert.deepEqual(read('proof/receipt.json'),receipt);
});

test('transport may sort JSON keys without rewriting the original Knolo receipt', () => {
  const sorted = JSON.stringify(JSON.parse(text), (key,v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v);
  assert.notEqual(sorted,text);
  assert.equal(JSON.parse(sorted).receiptJson,JSON.parse(text).receiptJson);
  assert.deepEqual(desk.replay(sorted,hash).comparison,correction);
});
