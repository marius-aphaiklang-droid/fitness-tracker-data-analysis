import {mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {openDesk, MAX_BYTES} from '../handoff.mjs';
import {image, pin, records} from './reader.mjs';

function load(file) {
  const f = statSync(file);
  if (!f.isFile() || f.size > MAX_BYTES) throw new Error('Expected a file of at most 64 KiB');
  return readFileSync(file,'utf8');
}

async function run([action, file, target, expected, ...rest]) {
  const desk = openDesk(image,Object.fromEntries(records.map(r=>[r.id,r.bundle])),pin);
  let text;
  let trust;
  if (action === 'create' && file && target && !expected && !rest.length) {
    const src = JSON.parse(load(file));
    if (Object.keys(src).length !== 2 || !Object.hasOwn(src,'input') || !Object.hasOwn(src,'proposed')) {
      throw new Error('Expected only input and proposed');
    }
    text = await desk.create(src.input,src.proposed);
  } else if ((action === 'verify' && file && !expected || action === 'extract' && file && target) && !rest.length) {
    text = load(file);
    trust = action === 'verify' ? target : expected;
  } else {
    throw new Error('Usage: create INPUT OUTPUT | verify FILE [SHA256] | extract FILE NEW_DIR [SHA256]');
  }

  const {row, comparison, proposed, hash, pinned, card, cards, image:bytes, bundle} = desk.replay(text,trust);
  if (action === 'create') writeFileSync(target,text,{flag:'wx',mode:0o600});
  if (action === 'extract') {
    mkdirSync(target,{mode:0o700});
    writeFileSync(join(target,'input.v5'),bytes,{flag:'wx',mode:0o600});
    writeFileSync(join(target,'receipt.json'),JSON.parse(text).receiptJson,{flag:'wx',mode:0o600});
  }
  const rules = cards.map(c => c.evidence);
  console.log(JSON.stringify({comparison,proposed,hash,pinned,rule:card.evidence,rules,inputReceipt:bundle.receipt.receiptId,...row}, null,2));
}

run(process.argv.slice(2)).catch(e=>{
  console.error('Review failed:', e instanceof SyntaxError ? 'Invalid JSON' : e.message);
  process.exitCode = 1;
});
