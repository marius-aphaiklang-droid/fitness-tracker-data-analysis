import {
  createKnowledgeImageV5, mountKnowledgeImageV5, queryKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5, verifyKnoloReceiptBundleV1,
  KNOLO_RECEIPT_BUNDLE_VERSION, OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION,
} from '@knolo/core';
import {normalizeRace, normalizeProposal} from './race-input.mjs';

const principal = 'box:reader';
const query = 'FROM chunk LIMIT 1';
const policy = Object.freeze({
  version: 1, default: 'deny',
  rules: Object.freeze(['query','read'].map(action =>
    Object.freeze({effect:'allow', action, principal, kind:'chunk'}))),
});

function canonical(input, proposed, ruleRoot) {
  if (typeof ruleRoot !== 'string' || !/^sha256-[0-9a-f]{64}$/.test(ruleRoot)) {
    throw new TypeError('Expected the trusted rule image state root');
  }
  return {input:normalizeRace(input), proposed:normalizeProposal(proposed), ruleRoot};
}

function build(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  return createKnowledgeImageV5({
    actor:'reviewer', policy,
    objects:[{kind:'chunk', bytes, meta:{path:'race.json'}}],
  });
}

// Run a local Knolo Core query. No network call, user identifiers or MCP session.
function issue(image, byteSha256, createdAt) {
  const type = OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION;
  const pack = {byteSha256, stateRoot:image.stateRoot};
  const queryResult = queryKnowledgeImageV5(image, query);
  const authorization = evaluateKnowledgeQueryPolicyV5(image, queryResult, policy, principal);
  const chunk = image.objects[0];
  return {
    version:KNOLO_RECEIPT_BUNDLE_VERSION, type, pack, principal, policy, redacted:{caller:true},
    receipt:{
      version:type, receiptId:'qr_'+byteSha256.slice(0,24), createdAt, imageId:'race-input',
      ...pack, query, queryResult, authorization,
      returned:[{objectId:chunk.id, start:0, end:chunk.bytes.length}],
    },
  };
}

export async function proveInput(input, proposed, ruleRoot) {
  const image = build(canonical(input, proposed, ruleRoot));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', image.bytes));
  const sha = Array.from(hash, b => b.toString(16).padStart(2,'0')).join('');
  const bundle = issue(image, sha, new Date().toISOString());
  return {image:image.bytes, bundle};
}

// Recreate only the supported one-chunk format. An independent rule pin is required.
// Anyone can generate an input proof. It does not authenticate the clock or author.
export function readInput(image, bundle, ruleRoot) {
  if (!(image instanceof Uint8Array) || image.length > 8192 ||
      !bundle || typeof bundle !== 'object' || JSON.stringify(bundle).length > 8192) {
    throw new RangeError('Invalid input proof or size');
  }
  const report = verifyKnoloReceiptBundleV1(bundle, image);
  if (report.integrity !== 'record-and-replay' || !report.redactedCaller ||
      report.principal !== principal || report.decision !== 'allow') {
    throw new Error('Input query not authorized');
  }
  const {objects} = mountKnowledgeImageV5(image);
  if (objects.length !== 1 || objects[0].kind !== 'chunk' || objects[0].bytes.length > 2048) {
    throw new Error('Expected one compact race record');
  }
  const raw = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(objects[0].bytes));
  if (raw.ruleRoot !== ruleRoot) throw new Error('Wrong rule image');
  const data = canonical(raw.input, raw.proposed, ruleRoot);
  const expected = build(data);
  if (expected.bytes.length !== image.length || !image.every((v,i)=>v === expected.bytes[i])) {
    throw new Error('Noncanonical input image');
  }
  // Core verifies the plan and authorization. This application additionally requires
  // the exact query, full byte span, fixed path and no extra fields in the envelope.
  const time = bundle.receipt.createdAt;
  if (new Date(time).toISOString() !== time ||
      JSON.stringify(bundle) !== JSON.stringify(issue(expected,report.byteSha256,time))) {
    throw new Error('Unexpected input query or incomplete record');
  }
  return data;
}
