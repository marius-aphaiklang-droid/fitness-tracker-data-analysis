import {spawn, execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createInterface} from 'node:readline';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import cases from '../cases.json' with {type: 'json'};

const root = fileURLToPath(new URL('../', import.meta.url));
const scratch = mkdtempSync(join(tmpdir(),'split-decision-'));
const home = p => join(scratch,p);
const pack = p => join(root,'pack',p);
const write = (p, obj) => writeFileSync(p, JSON.stringify(obj,null,2)+'\n');
const read = p => JSON.parse(readFileSync(p, 'utf8'));
const digest = p => createHash('sha256').update(readFileSync(p)).digest('hex');
const bin = (pkg, name = 'knolo') => join(root,'node_modules','@knolo',pkg,'bin',name+'.mjs');
const opts = {cwd:scratch, env:{...process.env,HOME:scratch,USERPROFILE:scratch,GROK_HOME:home('.grok')}};
const run = (path, ...args) => execFileSync(process.execPath,[path,...args],
  {...opts,encoding:'utf8',timeout:30000,stdio:'pipe'}).trim();
const cli = (...args) => run(bin('cli'),...args);
const box = (...args) => run(bin('box','knolo-box'),...args);
const config = home('reader.json');
const image = home('race.v5');
const proof = home('race.receipt.json');

function build() {
  mkdirSync(home('managed'));
  for (const {id, rule, checks} of cases) {
    const dir = home('skills/'+id);
    mkdirSync(dir,{recursive:true});
    const examples = checks.map(([input,result]) =>
      JSON.stringify(input)+' -> '+JSON.stringify(result)).join('\n');
    writeFileSync(join(dir,'SKILL.md'), '# Split Decision / '+id+'\n\n'+rule+'\n\n'+examples+'\n');
  }
  const cfg = home('box.json');
  box('init','--config',cfg,'--skills',home('skills'),'--managed-skills',home('managed'),'--agent','publisher');
  const scopes = read(cfg).scopes;
  for (const key of ['files','transcripts','memory']) assert.deepEqual(scopes[key].roots,[]);
  box('build','--config',cfg);
  box('export','--config',cfg,'--out',home('export'),'--license','Apache-2.0');
  copyFileSync(home('export/skills.v5'), image);
  const {sha256,stateRoot} = read(home('.knolo/box/pins.json')).scopes.skills;
  assert.equal(digest(image), sha256);
  assert.ok(!readFileSync(image).includes(scratch), 'publisher path leaked');
  cli('verify',image);
  cli('mount','add','sha256:'+sha256,'--config',config,'--path',image,
    '--id','race','--policy',home('.knolo/box/policy.json'),'--audit-dir',home('audit'),'--agent','reviewer');
  assert.equal(read(config).mounts[0].stateRoot,stateRoot);
  return {sha256,stateRoot};
}

// A real stdio client. Keep only one request in flight and ignore notifications.
async function search(pin) {
  const server = spawn(process.execPath,[bin('mcp','knolo-mcp'),'--config',config],
    {...opts,stdio:['pipe','pipe','inherit']});
  const timeout = setTimeout(()=>server.kill(), 30000);
  const lines = createInterface({input:server.stdout})[Symbol.asyncIterator]();
  const send = msg => server.stdin.write(JSON.stringify({jsonrpc:'2.0',...msg})+'\n');
  let id = 0;
  async function request(method,params) {
    send({id:++id,method,params});
    for (;;) {
      const {value,done} = await lines.next();
      assert.ok(!done, 'MCP stopped before replying to '+method);
      const msg = JSON.parse(value);
      if (msg.id !== id) continue;
      assert.ok(!msg.error,JSON.stringify(msg.error));
      assert.ok(!msg.result.isError,JSON.stringify(msg.result.content));
      return msg.result.structuredContent ?? msg.result;
    }
  }
  try {
    await request('initialize',{protocolVersion:'2025-06-18',capabilities:{},
      clientInfo:{name:'split-decision-reviewer',version:'1.0.0'}});
    send({method:'notifications/initialized'});
    const call = (name,args={})=>request('tools/call',{name,arguments:args});
    const status = await call('knolo_status');
    assert.deepEqual(status.mounts.map(m=>[m.imageId,m.status,m.stateRoot]),[['race','ready',pin.stateRoot]]);
    let selected;
    for (const {id,query} of cases) {
      const found = await call('knolo_search',{imageIds:['race'],query,limit:3});
      const first = found.hits[0];
      assert.equal(first?.match,'all',query);
      assert.ok(first.excerpt.includes('skills/'+id+'/SKILL.md'),query);
      assert.equal(first.stateRoot,pin.stateRoot);
      assert.equal(first.receiptId,found.receipts[0].receiptId);
      console.log('Matched',query,'->',id);
      if (id === 'neutral') selected = first.receiptId;
    }
    const absent = await call('knolo_search',{query:'snowshoe'});
    assert.equal(absent.hits.length,0);
    return selected;
  } finally {
    clearTimeout(timeout);
    server.stdin.end();
    server.kill();
  }
}

function replay(bundle, path, pin) {
  const record = read(bundle).receipt;
  assert.equal(record.query,'overlapping stoppages');
  assert.equal(record.hitCount,1);
  assert.equal(record.match,'all');
  const verify = JSON.parse(cli('receipt','verify',bundle,'--pack',path));
  assert.equal(verify.ok,true);
  assert.equal(verify.decision,'allow');
  assert.equal(verify.integrity,'record-and-replay');
  assert.equal(verify.byteSha256,pin.sha256);
  assert.equal(verify.stateRoot,pin.stateRoot);
  const cite = JSON.parse(cli('receipt','cite',bundle,'--pack',path));
  assert.equal(cite.bundleSha256,'sha256-'+digest(bundle));
  assert.deepEqual(cite.pack,{byteSha256:pin.sha256,stateRoot:pin.stateRoot});
  return {verify,cite};
}

try {
  const pin = build();
  const receiptId = await search(pin);
  assert.ok(receiptId);
  cli('receipt','export',receiptId,'--config',config,'--out',proof);
  const outputs = replay(proof,image,pin);
  if (process.argv.includes('--record')) {
    // Used once when preparing a release. Never replace an existing fixture.
    mkdirSync(pack(''),{recursive:true});
    for (const [src,name] of [[proof,'race.receipt.json'],[image,'race.v5'],
                              [home('.knolo/box/policy.json'),'policy.json']]) {
      writeFileSync(pack(name),readFileSync(src),{flag:'wx'});
    }
    for (const [name,value] of Object.entries({pin,...outputs})) {
      writeFileSync(pack(name+'.json'),JSON.stringify(value,null,2)+'\n',{flag:'wx'});
    }
  }

  // Verify the shipped pair independently of the new, time-stamped receipt.
  assert.deepEqual(pin,read(pack('pin.json')));
  assert.equal(digest(pack('race.v5')),pin.sha256);
  assert.deepEqual(read(pack('policy.json')),read(proof).policy);
  const stored = replay(pack('race.receipt.json'),pack('race.v5'),pin);
  assert.deepEqual(stored.verify,read(pack('verify.json')));
  assert.deepEqual(stored.cite,read(pack('cite.json')));
  console.log('Rebuilt image, fresh receipt and shipped receipt agree on the pin.');

  const changed = read(proof);
  changed.receipt.query = 'conflicting evidence';
  write(home('wrong.json'),changed);
  const bytes = readFileSync(image);
  bytes[bytes.length-1] ^= 1;
  writeFileSync(home('wrong.v5'),bytes);
  for (const [bundle,path] of [[home('wrong.json'),image],[proof,home('wrong.v5')]]) {
    for (const op of ['verify','cite']) {
      assert.throws(()=>cli('receipt',op,bundle,'--pack',path),
        e => Number.isInteger(e.status) && e.status > 0 && (op !== 'cite' || !e.stdout.trim()));
    }
  }
  console.log('Rejected altered receipt and one-byte image edit. No citation issued.');
} finally {
  rmSync(scratch,{recursive:true,force:true});
}
