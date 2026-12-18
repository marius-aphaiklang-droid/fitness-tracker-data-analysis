import {pin, records} from './reader.mjs';
import {checkClaim} from '../review.mjs';

const args = process.argv.slice(2);
function run() {
  const cards = records.map(r => r.card);
  if (args.length === 1 && args[0] === '--json') {
    return console.log(JSON.stringify({pin, cards}, null, 2));
  }
  if (args.length === 4 && args[0] === '--claim') {
    const [, id, example, seconds] = args;
    const card = cards.find(c => c.id === id);
    if (card && /^[123]$/.test(example) && /^\d+$/.test(seconds)) {
      const row = card.rows[Number(example)-1];
      const comparison = checkClaim(row, Number(seconds));
      return console.log(JSON.stringify({id, example:Number(example), proposed:Number(seconds),
        comparison, ...row, evidence:card.evidence,
        rules:row.ruleIds.map(key=>cards.find(c=>c.id===key).evidence)}, null, 2));
    }
  }
  if (args.length) {
    console.error('Usage: node scripts/review.mjs [--json | --claim CARD EXAMPLE SECONDS]');
    process.exitCode = 2;
    return;
  }
  for (const {id, evidence, rows} of cards) {
    console.log('\n'+id+' / '+evidence.file+' / '+evidence.receiptId);
    for (const [index, {result:r, range:[a,b], audit}] of rows.entries()) {
      const summary = r.status === 'hold' ? 'HOLD '+r.code :
        r.elapsed+' - '+r.neutralized+' + '+r.penalty+' = '+r.net+' s ('+r.code+')';
      console.log('  '+(index+1)+'. '+summary+'   chunk bytes ['+a+', '+b+')');
      if (audit?.duplicateSeconds) console.log('     Duplicate time excluded: '+audit.duplicateSeconds+' s');
    }
  }
}
run();
