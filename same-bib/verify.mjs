// Check all published bytes with the public CLI and rebuild both source cards.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { replay } from './replay.mjs';
import { rows, evidence, bytes, pin } from './sample.mjs';

const local = path => fileURLToPath(new URL(path, import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), 'same bib '));
const run = (script, ...args) => execFileSync(process.execPath, [local(script), ...args], {
  cwd: scratch, encoding: 'utf8', timeout: 30000, stdio: 'pipe',
  env: { ...process.env, HOME: scratch, USERPROFILE: scratch },
}).trim();

try {
  const config = JSON.parse(readFileSync(run('prepare.mjs', scratch)));
  const [mount] = config.mounts;
  assert.deepEqual(readFileSync(mount.path), bytes);
  for (const [key, value] of Object.entries(pin)) assert.equal(mount[key], value);
  const result = replay(rows, evidence, bytes, pin);
  const reports = evidence.map(({ position, receiptJson, receiptId }) => {
    const file = 'proof/row-' + position + '.json';
    const cli = operation => JSON.parse(run('node_modules/@knolo/cli/bin/knolo.mjs',
      'receipt', operation, local(file), '--pack', mount.path));
    const verify = cli('verify');
    assert.ok(verify.ok && verify.redactedCaller);
    assert.equal(verify.receiptId, receiptId);
    assert.equal(verify.integrity, 'record-and-replay');
    assert.equal(verify.decision, 'allow');
    assert.equal(verify.byteSha256, pin.sha256);
    assert.equal(verify.stateRoot, pin.stateRoot);
    const cite = cli('cite');
    assert.equal(cite.version, 'knolo-verified-answer-v1');
    assert.equal(cite.bundleSha256, 'sha256-' + createHash('sha256').update(receiptJson).digest('hex'));
    assert.deepEqual(cite.pack, { byteSha256: pin.sha256, stateRoot: pin.stateRoot });
    return { file, query: rows[position][1], status: result[position].status, verify, cite };
  });
  if (process.argv.includes('--print')) console.log(JSON.stringify(reports, null, 2));
  else {
    assert.deepEqual(reports, JSON.parse(readFileSync(local('proof/reports.json'))));
    console.log('Exact rebuild. All five CLI verification reports and citations match.');
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
