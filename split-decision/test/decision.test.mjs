import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {checkClaim} from '../review.mjs';
import {scoreRace} from '../score.mjs';
import {records} from '../scripts/reader.mjs';
import {describeRule, names, proposalFor, reasons, verificationLabel} from '../viewer/decision.mjs';

const race = {start:0,turns:[100,200],finish:300,penalty:15,neutral:[[110,150],[140,180]]};
const edited = {...race,neutral:[[110,150],[150,190]]};
const explain = row => row.ruleIds.map(id => describeRule(id,row)).join(' ');

test('the explanation follows edited intervals while the receipt keeps its source example', () => {
  const source = records.find(r=>r.id==='neutral').card;
  assert.match(source.rule,/245 seconds/);
  const first = source.rows[0];
  const second = scoreRace(edited);
  assert.match(explain(first),/70 s.*245 s/);
  assert.match(explain(second),/80 s.*235 s/);
  assert.doesNotMatch(explain(second),/245|70 s/);
  assert.equal(proposalFor(first),'235');
  assert.equal(checkClaim(second,Number(proposalFor(first))).verdict,'match');
});

test('retain an explicit proposal across a penalty change, hold and correction, even zero or blank', () => {
  const changed = scoreRace({...edited,penalty:20});
  const hold = scoreRace({...edited,turns:[100]});
  for (const value of ['250','0','']) {
    assert.equal(proposalFor(changed,proposalFor(hold,value)),value);
  }
  assert.deepEqual(checkClaim(changed,Number(proposalFor(changed,'250'))),
    {verdict:'correct',net:240,delta:-10});
  assert.match(explain(changed),/20 s in penalties = 240 s/);
});

test('a recovered time explains both the marshal reading and the pause calculation', () => {
  const result = scoreRace({...race,turns:[100,103],backups:[200]});
  assert.match(explain(result),/marshal reading at 200 s/);
  assert.match(explain(result),/Deduct 70 s/);
  assert.match(explain(result),/245 s/);
  assert.match(explain(result),/repeat reads/);
});

test('each displayed rule and hold has a concrete explanation without stale example values', () => {
  const rows = records.flatMap(r=>r.card.rows);
  for (const change of [{turns:[0]},{backups:[300]},{turns:[100],backups:[200,210]}]) {
    rows.push(scoreRace({...race,...change}));
  }
  for (const row of rows) {
    if (row.result.status === 'hold') {
      assert.ok(reasons[row.result.code]);
      assert.doesNotMatch(explain(row),/= \d+ s|Deduct \d+ s/);
    }
    for (const id of row.ruleIds) {
      assert.ok(names[id]);
      const description = describeRule(id,row);
      assert.ok(description);
      assert.doesNotMatch(description,/undefined|null|NaN/);
    }
  }
});

test('a consistency check cannot be mistaken for an independent input hash match', () => {
  assert.match(verificationLabel(), /Six rule receipts/);
  assert.match(verificationLabel({pinned:false}),/Consistency only.*no independent input hash/);
  assert.match(verificationLabel({pinned:true}),/Input hash matches/);
});

test('the example CLI separates the original chunk from the rules behind the decision', () => {
  const path = fileURLToPath(new URL('../scripts/review.mjs',import.meta.url));
  const info = JSON.parse(execFileSync(process.execPath,[path,'--claim','echo','2','300']));
  assert.equal(info.comparison.verdict,'hold');
  assert.equal(info.evidence.path,'skills/echo/SKILL.md');
  assert.deepEqual(info.rules.map(r=>r.path),info.ruleIds.map(id=>'skills/'+id+'/SKILL.md'));
  assert.equal(info.ruleIds[0],'conflict');
});
