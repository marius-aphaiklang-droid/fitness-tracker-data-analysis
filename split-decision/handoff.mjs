import {queries, reviewCard, checkClaim} from './review.mjs';
import {proveInput, readInput} from './input-proof.mjs';
import {normalizeRace, normalizeProposal} from './race-input.mjs';
import {scoreRace} from './score.mjs';

export const MAX_BYTES = 65536;
const format = 'split-decision-v1';
const reject = message => { throw new Error(message); };

function ruleFor({result, input}) {
  switch (result.code) {
    case 'missing_backup': case 'marshal': return 'recovery';
    case 'extra_backup': case 'turn_count': return 'conflict';
    case 'short_leg': return 'minimum';
    case 'turn_order': return 'echo';
    case 'invalid_neutral': return 'neutral';
    case 'chip': return input.neutral.length ? 'neutral' : input.turns.length > 2 ? 'echo' : 'minimum';
    default: return 'clock';
  }
}

// The receiving installation supplies all six proofs and its own trusted rule pin.
// The sender supplies only a timing record, a proposed time and a checkable outcome.
export function openDesk(bytes, receipts, pin) {
  const root = pin.stateRoot;
  const cards = Object.fromEntries(Object.keys(queries).map(id =>
    [id,reviewCard(id,receipts[id],bytes,pin)]));
  const ruleReceipts = Object.values(cards).map(c => c.evidence.receiptId);

  function assess(input, proposed) {
    const row = scoreRace(normalizeRace(input));
    const comparison = checkClaim(row, normalizeProposal(proposed));
    return {row, proposed, comparison, card:cards[ruleFor(row)], ruleReceipts};
  }

  async function create(input, proposed) {
    const {image, bundle} = await proveInput(input, proposed, root);
    const verified = readInput(image, bundle, root);
    const {comparison} = assess(verified.input, verified.proposed);
    const encoded = btoa(String.fromCharCode(...image));
    // Keep the CLI-compatible receipt intact when a transport reorders JSON fields.
    const receiptJson = JSON.stringify(bundle,null,2)+'\n';
    return JSON.stringify({format, encoded, receiptJson, comparison},null,2)+'\n';
  }

  function replay(text, expectedHash) {
    if (typeof text !== 'string' || text.length > MAX_BYTES ||
        new TextEncoder().encode(text).length > MAX_BYTES) reject('Invalid review file size');
    const packet = JSON.parse(text);
    if (packet?.format !== format || Object.keys(packet).length !== 4 ||
        typeof packet.encoded !== 'string' || typeof packet.receiptJson !== 'string') reject('Unrecognized review file');
    const bundle = JSON.parse(packet.receiptJson);
    const binary = atob(packet.encoded);
    if (packet.encoded !== btoa(binary)) reject('Invalid image encoding');
    const image = Uint8Array.from(binary, c=>c.charCodeAt(0));
    const {input, proposed} = readInput(image, bundle, root);
    const hash = bundle.pack.byteSha256;
    if (expectedHash !== undefined && hash !== expectedHash) reject('Different input hash');
    const decision = assess(input, proposed);
    // Treat the reported verdict as an assertion, even when retrieval verifies.
    const keys = Object.keys(decision.comparison);
    if (!packet.comparison || Object.keys(packet.comparison).length !== keys.length ||
        keys.some(k => packet.comparison[k] !== decision.comparison[k])) reject('Decision mismatch');
    return {...decision, image, bundle, hash, pinned:expectedHash !== undefined};
  }
  return {assess,create,replay};
}
