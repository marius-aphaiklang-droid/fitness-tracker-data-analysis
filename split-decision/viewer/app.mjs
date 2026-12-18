import {openDesk, MAX_BYTES} from '../handoff.mjs';
import {formRace, raceForm} from './form.mjs';
import {queries, reviewCard, checkClaim} from '../review.mjs';
import {names, reasons, proposalFor, describeRule, verificationLabel} from './decision.mjs';

const {bytes, receipts, pin} = PACK;
const original = Uint8Array.from(atob(bytes), c=>c.charCodeAt(0));
const $ = id => document.getElementById(id);
const tabs = [...document.querySelectorAll('.tabs button')];
for (const id of Object.keys(queries)) $('select').add(new Option(names[id],id));
let index = 0;
let damaged = false;
let row;

function formatTime(seconds) {
  return [Math.floor(seconds/60),seconds%60].map(v=>String(v).padStart(2,'0')).join(':');
}

function showInputs(input) {
  return 'Start  '+input.start+' s     Finish  '+input.finish+' s\nChip reads  '+
    (input.turns.join(', ')||'none')+'\nMarshal  '+(input.backups?.join(', ')||'none')+
    '\nStoppages  '+(input.neutral?.map(([a,b])=>'['+a+', '+b+')').join(' ')||'none')+
    '\nPenalty  '+(input.penalty??0)+' s';
}

function draw(row) {
  const {audit, input, result} = row;
  const graph = $('graphic');
  graph.replaceChildren();
  if (!audit?.rawSeconds) {
    $('heading').textContent = 'Recorded times';
    const raw = document.createElement('pre');
    raw.textContent = showInputs(input);
    graph.append(raw);
    $('detail').textContent = result.status === 'hold' ?
      'No time can be released for this record.' : 'Accepted crossings at '+result.turns.join(' and ')+' seconds.';
    return;
  }
  $('heading').textContent = audit.duplicateSeconds ? 'Where the pauses overlap' : 'Time taken off the clock';
  const lo = audit.segments[0].start, hi = audit.segments.at(-1).end;
  const pct = s => (s*100/(hi-lo))+'%';
  function track(label,segments) {
    const track = document.createElement('div');
    track.className = 'track';
    const rail = document.createElement('div');
    rail.className = 'rail';
    for (const {start,end,count} of segments) {
      const bar = document.createElement('span');
      bar.className = count > 1 ? 'bar multi' : 'bar';
      bar.style.left = pct(start-lo);
      bar.style.width = pct(end-start);
      bar.title = start+'–'+end+' s';
      rail.append(bar);
    }
    track.append(label,rail);
    graph.append(track);
  }
  input.neutral.forEach(([start,end],i)=>track('Pause '+(i+1),[{start,end}]));
  track('Deduct',audit.segments);
  const labels = document.createElement('div');
  labels.className = 'labels';
  for (const t of [lo,hi]) {
    const label = document.createElement('span');
    label.textContent = t+' s';
    labels.append(label);
  }
  graph.append(labels);
  const overlap = audit.segments.filter(s=>s.count>1).map(s=>s.start+'–'+s.end+' s').join(', ');
  $('detail').textContent = overlap ? 'Count the striped sections ('+overlap+') once. The pauses total '+
    audit.rawSeconds+' s individually and cover '+audit.unionSeconds+' s of the race clock.' :
    'No duplicate deductions. The approved pauses cover '+audit.unionSeconds+' seconds.';
}

function compare() {
  if (!row || !$('claim').checkValidity()) return;
  const value = Number($('claim').value);
  const answer = checkClaim(row,value);
  $('answer').className = answer.verdict === 'match' ? '' : 'warn';
  $('answer').textContent = answer.verdict === 'hold' ? 'On hold. No proposed time can be accepted.' :
    answer.verdict === 'match' ? 'Matches the calculation at '+value+' seconds.' :
    value+' s is '+Math.abs(answer.delta)+' s too '+(answer.delta>0?'fast':'slow')+'. The computed time is '+answer.net+' s.';
}

let mode = 'example';
let epoch = 0;
let desk;
let lastInput;
let proposal;
let invalidField;
const fields = ['start','finish','turns','backups','neutral','penalty'];

function clearResult() {
  epoch++;
  row = undefined;
  if (invalidField) {
    invalidField.removeAttribute('aria-invalid');
    invalidField.removeAttribute('aria-describedby');
    invalidField = undefined;
  }
  $('fieldError').hidden = $('traceData').hidden = true;
  $('outcome').replaceChildren();
  $('rule').replaceChildren();
  $('evidence').replaceChildren();
  $('answer').textContent = '';
  $('issue').disabled = false;
  $('decision').hidden = $('fail').hidden = $('saveBox').hidden = $('trace').hidden = true;
  $('source').textContent = $('inputs').textContent = $('proofStatus').textContent = '';
  $('dot').className = '';
  $('dot').textContent = mode === 'open' ? 'Awaiting review file' : 'Awaiting calculation';
}
function fail(message, field) {
  clearResult();
  $('dot').className = 'bad';
  $('dot').textContent = 'No result';
  if (field) {
    invalidField = $(field);
    const hint = $('fieldError');
    hint.textContent = message;
    hint.hidden = false;
    invalidField.insertAdjacentElement('afterend',hint);
    invalidField.setAttribute('aria-invalid','true');
    invalidField.setAttribute('aria-describedby','fieldError');
    invalidField.focus();
    hint.scrollIntoView({block:'nearest'});
    return;
  }
  $('fail').hidden = false;
  $('fail').textContent = message;
  $('fail').focus();
}
function localDesk() {
  return desk ??= openDesk(original,receipts,pin);
}

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

// Keep derived summaries out of the verbatim source and its byte ranges.
function showEvidence(cards, selected, imported, example) {
  $('inputs').textContent = showInputs(selected.input);
  $('source').textContent = [
    example ? 'Example  '+example.evidence.path+' · chunk bytes ['+selected.range.join(', ')+')' :
      imported ? 'Input receipt  '+imported.bundle.receipt.receiptId : 'Input  Local edit, outside the rule receipts',
    'Rule SHA-256  '+pin.sha256,'Root  '+pin.stateRoot,
  ].join('\n');
  for (const {id,rule,evidence:e} of cards) {
    const item = document.createElement('li');
    item.append(element('b',names[id]),describeRule(id,selected));
    $('rule').append(item);
    const section = document.createElement('details');
    section.append(element('summary',names[id]),element('p',rule),element('pre',[
      'Query    '+e.query, 'Source   '+e.path, 'File     '+e.file,
      'Receipt  '+e.receiptId, 'Object   '+e.objectId,
    ].join('\n')));
    $('evidence').append(section);
  }
}

function display(selected, {imported,example} = {}) {
  row = selected;
  lastInput = row.input;
  const {result:r} = row;
  const valid = r.status === 'ok';
  $('decision').hidden = $('saveBox').hidden = $('trace').hidden = $('traceData').hidden = false;
  $('break').hidden = mode !== 'example';
  $('trace').querySelector('summary').textContent = mode === 'example' ?
    'Inspect the receipts and test a damaged copy' : 'Inspect the timing record and rule evidence';
  const evidenceStatus = verificationLabel(imported);
  $('dot').textContent = evidenceStatus;
  $('dot').className = imported && !imported.pinned ? 'caution' : '';
  showEvidence(localDesk().cardsFor(row),row,imported,example);
  $('status').textContent = valid ? 'Finish time  /  mm:ss' : 'Human review required';
  $('score').textContent = valid ? formatTime(r.net) : 'HOLD';
  $('math').textContent = valid ? r.elapsed+' − '+r.neutralized+' + '+r.penalty+' = '+r.net+' s' : r.code.replaceAll('_',' ');
  $('desc').textContent = valid ?
    row.audit.duplicateSeconds ? 'Subtracting each pause in full would make the finish time '+row.audit.duplicateSeconds+' seconds too fast.' :
    r.code === 'marshal' ? 'A single manual timestamp fills the missing crossing.' :
    'The timing record passes the crossing and minimum leg checks.' : reasons[r.code];
  draw(row);
  if (imported) proposal = String(imported.proposed);
  proposal = proposalFor(row,example ? undefined : proposal);
  $('claim').value = proposal;
  $('claim').disabled = Boolean(imported);
  $('check').hidden = $('issue').hidden = Boolean(imported);
  $('claimTitle').textContent = imported ? 'Replayed proposal' : 'Check a proposed time';
  $('claimHint').textContent = imported ? 'The saved decision agrees with a fresh calculation.' :
    'Your proposal stays fixed when you edit the race times.';
  $('saveTitle').textContent = imported ? (imported.pinned ? 'Independent hash matched' : 'Consistency check only') : 'Hand off this decision';
  $('saveHelp').textContent = imported ?
    (imported.pinned ? 'The independent input hash matches.' :
      'No independent hash was supplied. This checks consistency only.') :
    'The file includes the readings, proposed time, verdict and query receipt. Share the input hash separately.';
  if (imported) $('proofStatus').textContent = 'Input SHA-256  '+imported.hash;
  compare();
  if (!example) {
    const outcome = $('outcome');
    outcome.className = valid ? '' : 'hold';
    outcome.append(element('strong',valid ? 'Calculated time · '+formatTime(r.net)+' ('+r.net+' s)' :
      'HOLD · '+reasons[r.code]));
    if (imported) outcome.append(element('span',evidenceStatus));
    outcome.scrollIntoView({block:'nearest'});
  }
}

function render() {
  clearResult();
  const id = $('select').value;
  tabs.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
  const image = original.slice();
  if (damaged) image[image.length-1] ^= 1;
  $('break').textContent = damaged ? 'Restore original image' : 'Flip one image byte';
  let card;
  try {
    card = reviewCard(id,receipts[id],image,pin);
    localDesk();
  } catch {
    fail(damaged ? 'One byte changed in a temporary copy. The proof failed. Restore the original image below to try again.' :
      'The example or receipt could not be verified.');
    $('trace').hidden = $('break').hidden = false;
    return;
  }
  display(card.rows[index],{example:card});
}

function changeMode(next) {
  if (mode === next) return;
  mode = next;
  clearResult();
  damaged = false;
  $('trace').open = false;
  for (const id of ['example','edit','open']) {
    $(id+'Mode').setAttribute('aria-pressed',String(mode===id));
    $(id==='example'?'examples':id).hidden = mode !== id;
  }
  $('kicker').textContent = mode==='example' ? 'Timing desk  /  18 synthetic records' :
    mode==='edit' ? 'Timing desk  /  Local record' : 'Timing desk  /  Second review';
  if (mode === 'example') render();
  if (mode === 'edit' && lastInput) {
    for (const [id,value] of Object.entries(raceForm(lastInput))) $(id).value = value;
  }
}

for (const id of ['example','edit','open']) $(id+'Mode').onclick = () => changeMode(id);
$('select').onchange = () => {index=0;render();};
tabs.forEach((b,i)=>{b.onclick = () => {index=i;render();};});
$('break').onclick = () => {damaged=!damaged;render();};
$('claim').oninput = () => {
  proposal = $('claim').value;
  epoch++;
  $('issue').disabled = false;
  $('proofStatus').textContent = $('answer').textContent = '';
};
$('claimForm').onsubmit = event => {event.preventDefault();compare();};

$('raceForm').oninput = clearResult;
$('raceForm').onsubmit = event => {
  event.preventDefault();
  clearResult();
  try {
    const input = formRace(Object.fromEntries(fields.map(id=>[id,$(id).value])));
    const review = localDesk().assess(input, 0);
    display(review.row);
  } catch (err) {
    if (fields.includes(err.field)) fail(err.message,err.field);
    else fail('Rule verification failed.');
  }
};
$('issue').onclick = async () => {
  if (!row || !$('claim').reportValidity()) return;
  compare();
  const turn = ++epoch;
  $('issue').disabled = true;
  try {
    const content = await localDesk().create(row.input, Number($('claim').value));
    if (turn !== epoch) return;
    const {hash} = localDesk().replay(content);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content],{type:'application/json'}));
    a.download = 'race-'+hash.slice(0,12)+'.json';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href), 30000);
    $('proofStatus').textContent = 'Send this input SHA-256 separately for an independent check. '+hash;
  } catch {
    if (turn === epoch) $('proofStatus').textContent = 'Could not create a proof. Open this file in a current browser with Web Crypto enabled.';
  } finally {
    if (turn === epoch) $('issue').disabled = false;
  }
};
$('fileForm').oninput = clearResult;
$('fileForm').onsubmit = async event => {
  event.preventDefault();
  clearResult();
  const turn = epoch;
  const file = $('upload').files[0];
  if (!file || file.size > MAX_BYTES) return fail('Choose a review JSON up to 64 KiB.','upload');
  const expected = $('expected').value.trim().toLowerCase();
  if (expected && !/^[a-f0-9]{64}$/.test(expected)) return fail('Use a 64-character hexadecimal input hash.','expected');
  try {
    const content = await file.text();
    if (turn !== epoch) return;
    const verified = localDesk().replay(content,expected||undefined);
    display(verified.row,{imported:verified});
  } catch (e) {
    if (turn === epoch) fail(e.message === 'Different input hash' ? 'The supplied input hash does not match this record.' :
      e.message === 'Decision mismatch' ? 'The saved verdict disagrees with the calculation. No time was released.' :
      'The file, rule version or input proof could not be verified.');
  }
};
render();
