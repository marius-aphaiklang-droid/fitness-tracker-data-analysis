import {queries, reviewCard, checkClaim} from '../review.mjs';

const {bytes, receipts, pin} = PACK;
const original = Uint8Array.from(atob(bytes), c=>c.charCodeAt(0));
const $ = id => document.getElementById(id);
const tabs = [...document.querySelectorAll('.tabs button')];
const names = {
  neutral:'Overlapping stoppages', recovery:'Missing crossing', minimum:'Minimum leg time',
  echo:'Repeated chip reads', conflict:'Conflicting evidence', clock:'Race clock',
};
const reasons = {
  short_leg:'One leg took less than 60 seconds before adjustments. Check the crossing times.',
  invalid_neutral:'A stoppage falls outside the race clock. Check both endpoints before scoring.',
  extra_backup:'Extra manual readings need reconciliation. Review the original log.',
  turn_order:'Chip readings must increase strictly. Check for duplicate or out-of-order timestamps.',
  turn_count:'The number of retained crossings prevents automatic scoring.',
  missing_backup:'One chip reading is missing. Request one independent marshal record.',
  invalid_clock:'Finish precedes start. Check the clock before assuming a rollover.',
  invalid_penalty:'The penalty must be between 0 and 3,600 whole seconds.',
};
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
  $('heading').textContent = 'Where the pauses overlap';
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
  $('detail').textContent = 'Count the striped interval ('+overlap+') once. The pauses total '+
    audit.rawSeconds+' s individually and cover '+audit.unionSeconds+' s of the race clock.';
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

function render() {
  const id = $('select').value;
  tabs.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
  const image = original.slice();
  if (damaged) image[image.length-1] ^= 1;
  $('break').textContent = damaged ? 'Restore original image' : 'Flip one image byte';
  row = undefined;
  $('decision').hidden = true;
  $('source').textContent = $('inputs').textContent = '';
  let card;
  try {
    card = reviewCard(id,receipts[id],image,pin);
  } catch {
    $('fail').hidden = false;
    $('dot').className = 'bad';
    $('dot').textContent = 'Verification failed';
    $('fail').textContent = damaged ?
      'One byte changed in a temporary copy. The proof failed, so the reader withheld the result. Restore the original image below to try again.' :
      'This image or receipt could not be verified. No race time was issued.';
    return;
  }
  row = card.rows[index];
  const {evidence:e} = card;
  const {input,range,result:r} = row;
  $('fail').hidden = true;
  $('decision').hidden = false;
  $('dot').className = '';
  $('dot').textContent = '✓ Receipt verified locally';
  $('rule').textContent = card.rule;
  $('inputs').textContent = showInputs(input);
  $('source').textContent = [
    'Query   '+e.query, 'Source  '+e.path, 'Input   chunk bytes ['+range.join(', ')+')',
    'File    '+e.file,'Receipt '+e.receiptId,'Object  '+e.objectId,
    'SHA-256 '+pin.sha256,'Root    '+pin.stateRoot,
  ].join('\n');
  const valid = r.status==='ok';
  $('status').textContent = valid ? 'Finish time  /  mm:ss' : 'Human review required';
  $('score').textContent = valid ? formatTime(r.net) : 'HOLD';
  $('math').textContent = valid ? r.elapsed+' − '+r.neutralized+' + '+r.penalty+' = '+r.net+' s' : r.code.replaceAll('_',' ');
  $('desc').textContent = valid ?
    row.audit.duplicateSeconds ? 'Subtracting each pause in full would make the finish time '+row.audit.duplicateSeconds+' seconds too fast.' :
    r.code === 'marshal' ? 'A single manual timestamp fills the missing crossing.' :
    'The timing record passes the crossing and minimum leg checks.' : reasons[r.code];
  draw(row);
  $('claim').value = valid ? r.net-row.audit.duplicateSeconds : Math.max(0,input.finish-input.start);
  compare();
}

$('select').onchange = () => {index=0;render();};
tabs.forEach((b,i)=>{b.onclick = () => {index=i;render();};});
$('break').onclick = () => {damaged=!damaged;render();};
$('claim').oninput = () => {$('answer').textContent='';};
document.querySelector('form').onsubmit = event => {event.preventDefault();compare();};
render();
