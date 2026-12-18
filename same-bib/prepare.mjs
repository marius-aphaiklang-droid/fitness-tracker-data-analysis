// Rebuild in an isolated folder. Only the two fictional cards are inputs.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const base = fileURLToPath(new URL('.', import.meta.url));
const dir = resolve(process.argv[2]);
const local = name => join(dir, name);
const read = name => JSON.parse(readFileSync(local(name), 'utf8'));
const run = (pkg, name, ...args) => execFileSync(process.execPath, [
  join(base, 'node_modules/@knolo', pkg, 'bin', name + '.mjs'), ...args,
], {
  cwd: dir, stdio: 'pipe', timeout: 30000,
  env: { ...process.env, HOME: dir, USERPROFILE: dir, GROK_HOME: local('.grok') },
});
const box = (...args) => run('box', 'knolo-box', ...args);
const cli = (...args) => run('cli', 'knolo', ...args);
mkdirSync(local('managed'));
for (const key of ['relay', 'marathon']) {
  const folder = local('skills/' + key);
  mkdirSync(folder, { recursive: true });
  copyFileSync(join(base, 'rules', key + '.md'), join(folder, 'SKILL.md'));
}
const cfg = local('box.json');
box('init', '--config', cfg, '--skills', local('skills'),
    '--managed-skills', local('managed'), '--agent', 'publisher');
for (const scope of ['files', 'transcripts', 'memory']) {
  assert.deepEqual(read('box.json').scopes[scope].roots, []);
}
box('build', '--config', cfg);
box('export', '--config', cfg, '--out', local('export'), '--license', 'Apache-2.0');
const image = local('export/skills.v5');
const bytes = readFileSync(image);
const sha = createHash('sha256').update(bytes).digest('hex');
assert.ok(!bytes.includes(dir));
const config = local('reader.json');
cli('mount', 'add', 'sha256:' + sha, '--config', config, '--path', image,
    '--id', 'pickup', '--policy', local('.knolo/box/policy.json'),
    '--audit-dir', local('audit'), '--agent', 'reader');
const [mount] = read('reader.json').mounts;
assert.equal(mount.sha256, sha);
assert.equal(mount.stateRoot, read('.knolo/box/pins.json').scopes.skills.stateRoot);
console.log(config);
