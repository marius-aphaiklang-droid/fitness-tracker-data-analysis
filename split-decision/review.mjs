import {mountKnowledgeImageV5, verifyKnoloReceiptBundleV1} from '@knolo/core';
import {judge} from './judge.mjs';
import {auditWindows} from './intervals.mjs';

// Bind the intent independently of user-supplied receipt labels and authoring files.
export const queries = Object.freeze({
  neutral: 'overlapping stoppages',
  recovery: 'missing crossing marshal',
  minimum: 'minimum leg boundary',
  echo: 'echo anchor',
  conflict: 'conflicting evidence',
  clock: 'clock rollover',
});

export function receiptName(id) {
  if (!Object.hasOwn(queries, id)) throw new Error('Unknown rule card');
  return (id === 'neutral' ? 'race' : id) + '.receipt.json';
}

function requireCheck(ok, message) {
  if (!ok) throw new Error(message);
}

// Never use the answer to the right of " -> " as an input to the scorer.
function decide(line, start) {
  const separator = line.indexOf(' -> ');
  requireCheck(separator > 0, 'Example lacks an input boundary');
  const source = line.slice(0, separator);
  const input = JSON.parse(source);
  const result = judge(input);
  const end = start + new TextEncoder().encode(source).length;
  const row = {input, range: [start, end], result};
  if (result.status === 'ok') {
    row.audit = auditWindows(input.neutral ?? [], input.start, input.finish);
    requireCheck(row.audit.unionSeconds === result.neutralized, 'Conflicting interval calculations');
    const recomputed = input.finish - input.start - row.audit.unionSeconds + (input.penalty ?? 0);
    requireCheck(recomputed === result.net, 'Conflicting finish times');
  }
  const expected = JSON.parse(line.slice(separator + 4));
  for (const [field,value] of Object.entries(expected)) {
    requireCheck(result[field] === value, 'Published example disagrees on '+field);
  }
  return row;
}

// An image pin is a trust input. Obtain it separately from the proposed receipt.
export function reviewCard(id, bundle, bytes, pin) {
  const file = receiptName(id);
  const report = verifyKnoloReceiptBundleV1(bundle, bytes);
  requireCheck(report.ok && report.integrity === 'record-and-replay' &&
    report.decision === 'allow' && report.principal === 'box:reader', 'Query replay required');
  requireCheck(report.byteSha256 === pin.sha256 && report.stateRoot === pin.stateRoot,
    'Wrong image pin');
  const record = bundle.receipt;
  const {allowedHits, deniedHits} = record.authorization;
  const plan = record.queryResult.plan.textQuery;
  const terms = queries[id].split(' ');
  requireCheck(record.query === queries[id] && record.match === 'all' &&
    plan?.mode === 'all' && plan.terms.length === terms.length &&
    plan.terms.every((t,i) => t.text === terms[i] && t.phrase === false), 'Wrong query for card');
  requireCheck(record.hitCount === 1 && allowedHits.length === 1 && deniedHits.length === 0 &&
    allowedHits[0].kind === 'chunk', 'Expected one authorized chunk');
  const objectId = allowedHits[0].objectId;
  const path = 'skills/'+id+'/SKILL.md';
  const chunk = mountKnowledgeImageV5(bytes).objects.find(o => o.kind === 'chunk' && o.id === objectId);
  requireCheck(chunk && chunk.meta.path === path, 'Unexpected source');
  const spans = record.returned;
  requireCheck(spans?.length === 1 && spans[0].objectId === objectId &&
    spans[0].start === 0 && spans[0].end === chunk.bytes.length, 'Full card required');

  const text = new TextDecoder('utf-8', {fatal:true}).decode(chunk.bytes);
  const [location, header, rule, lines, ...extra] = text.split('\n\n');
  requireCheck(location.startsWith('source: '+path+'\n') && header === '# Split Decision / '+id &&
    rule && lines && !extra.length, 'Unexpected card structure');
  const examples = lines.split('\n');
  requireCheck(examples.length === 3, 'Expected three race records');
  const encoder = new TextEncoder();
  let offset = chunk.bytes.length - encoder.encode(lines).length;
  const rows = examples.map(line => {
    const row = decide(line, offset);
    offset += encoder.encode(line).length + 1;
    return row;
  });
  return {
    id, rule, rows,
    evidence: {file, query:record.query, receiptId:report.receiptId, objectId, path,
      stateRoot:report.stateRoot, bytes:chunk.bytes.length},
  };
}

// The proposed number is explicitly outside the receipt.
export function checkClaim(row, seconds) {
  if (!Number.isSafeInteger(seconds) || seconds < 0) throw new RangeError('Whole seconds required');
  if (row.result.status === 'hold') return {verdict:'hold', code:row.result.code};
  const delta = row.result.net - seconds;
  return {verdict: delta === 0 ? 'match' : 'correct', net:row.result.net, delta};
}
