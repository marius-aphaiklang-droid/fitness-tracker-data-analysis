// Both the Python host and the offline viewer use this exact reader.
import { mountKnowledgeImageV5, verifyKnoloReceiptBundleV1 } from '@knolo/core';

const decoder = new TextDecoder('utf-8', { fatal: true });
function requireCheck(condition, message) {
  if (!condition) throw new Error(message);
}

// Respect array order. Ignore object key order. Reject missing or extra keys.
function sameJson(left, right) {
  if (Object.is(left, right)) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object' ||
      Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(right);
  return keys.length === Object.keys(left).length &&
    keys.every(k => Object.hasOwn(left, k) && sameJson(left[k], right[k]));
}

function expectedPlan(query, match) {
  return {
    version: 1, source: 'knowledge-image-v5', kind: 'chunk', filters: [],
    search: null, limit: 2,
    textQuery: {
      mode: match === 'partial' ? 'partial' : 'all',
      terms: query.split(' ').map(text => ({ text, phrase: false })),
      rank: 'relevance',
    },
  };
}

function inspect(reply, query, bytes, image, pin) {
  const { position, receiptId, receiptJson } = reply;
  const bundle = JSON.parse(receiptJson);
  const check = verifyKnoloReceiptBundleV1(bundle, bytes);
  requireCheck(check.ok && check.redactedCaller && check.integrity === 'record-and-replay' &&
    check.decision === 'allow' && check.principal === pin.principal, 'Expected authorized query replay');
  requireCheck(check.byteSha256 === pin.sha256 && check.stateRoot === pin.stateRoot, 'Wrong image pin');
  requireCheck(check.receiptId === receiptId, 'Receipt ID mismatch');
  const record = bundle.receipt;
  requireCheck(record.imageId === pin.id, 'Wrong mount');
  requireCheck(record.query === query, 'Wrong query at position ' + position);
  // A query label alone cannot establish which words drove retrieval.
  requireCheck(sameJson(record.queryResult.plan, expectedPlan(query, record.match)),
    'Wrong search plan at position ' + position);
  const { allowedHits, deniedHits } = record.authorization;
  requireCheck(deniedHits.length === 0 && record.hitCount === allowedHits.length &&
    Array.isArray(record.returned) && record.returned.length === allowedHits.length, 'Hit count mismatch');
  const chunks = allowedHits.map((hit, i) => {
    const chunk = image.objects.find(o => o.kind === 'chunk' && o.id === hit.objectId);
    requireCheck(hit.kind === 'chunk' && chunk &&
      sameJson(record.returned[i], { objectId: chunk.id, start: 0, end: chunk.bytes.length }),
      'Incomplete source at position ' + position);
    return chunk;
  });
  if (record.match === 'none' && !chunks.length) return { status: 'no-match' };
  if (record.match === 'partial' && chunks.length) return { status: 'partial' };
  if (record.match === 'all' && chunks.length > 1) return { status: 'ambiguous' };
  requireCheck(record.match === 'all' && chunks.length === 1, 'Inconsistent match');
  const [chunk] = chunks;
  return { status: 'quoted', objectId: chunk.id, text: decoder.decode(chunk.bytes) };
}

// The receiver supplies rows, pin and bytes separately from the sender's replies.
export function replay(rows, evidence, bytes, pin) {
  requireCheck(Array.isArray(rows) && rows.length > 0, 'Expected at least one request');
  requireCheck(Array.isArray(evidence) && evidence.length === rows.length, 'Incomplete batch');
  const image = mountKnowledgeImageV5(bytes);
  const ordered = Array(rows.length);
  for (const reply of evidence) {
    const {position, receiptId} = reply;
    requireCheck(Number.isSafeInteger(position) && position >= 0 && position < rows.length,
      'Invalid position');
    requireCheck(!Object.hasOwn(ordered, position), 'Repeated position');
    const [label, query] = rows[position];
    requireCheck(typeof label === 'string' && typeof query === 'string' && query.length,
      'Expected a text label and a query');
    ordered[position] = { position, label, query, receiptId, ...inspect(reply, query, bytes, image, pin) };
  }
  return ordered;
}
