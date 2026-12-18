import { verifyKnoloReceiptBundleV1 } from '@knolo/core';
import { replay } from '../replay.mjs';

const { image, pin, rows, evidence } = SAMPLE;
const bytes = Uint8Array.from(atob(image), c => c.charCodeAt(0));
const $ = id => document.getElementById(id);
const title = text => text.replace(/\b\w/g, c => c.toUpperCase());
function element(tag, text, style) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (style) node.className = style;
  return node;
}
function fact(key, value) {
  $('evidence').append(element('dt', key), element('dd', value));
}

function draw(replies, results) {
  replies.forEach(({ position, receiptId, receiptJson }) => {
    const query = JSON.parse(receiptJson).receipt.query;
    fact('Position ' + position + ' · ' + rows[position][1],
      'Received “' + query + '”\n' + receiptId);
  });
  fact('Image SHA-256', pin.sha256);
  fact('State root', pin.stateRoot);

  rows.forEach(([label, query], i) => {
    const row = results?.[i];
    if (label !== '041') {
      const item = element('div', '', 'item');
      const status = row?.status.replace('-', ' ') ?? 'Withheld';
      item.append(element('b', label), title(query), element('span', status, 'stamp'));
      $('other').append(item);
      return;
    }
    const ticket = element('article', '', 'ticket');
    const tag = element('div', '', 'tag');
    const heading = element('div');
    heading.append(element('strong', 'Bib · Request ' + (i + 1)), element('h2', title(query)));
    tag.append(element('span', label, 'number'), heading);
    const body = element('div', '', 'body');
    if (row?.status === 'quoted') {
      body.append(element('span', 'Matched receipt', 'stamp'),
        element('blockquote', row.text.trim().split('\n').at(-1)));
    } else if (!row) {
      const assigned = replies.find(r => r.position === i);
      const received = JSON.parse(assigned.receiptJson).receipt.query;
      body.append(element('span', 'Wrong assignment', 'stamp'),
        element('p', 'Received the ' + received + ' receipt. Pickup instructions withheld.', 'failure'));
    } else {
      body.append(element('span', row.status, 'stamp'));
    }
    ticket.append(tag, body);
    $('tickets').append(ticket);
  });
}

let swapped = false;
function render() {
  for (const id of ['tickets', 'other', 'evidence']) $(id).replaceChildren();
  const replies = evidence.map(r => ({ ...r })).reverse();
  if (swapped) {
    for (const r of replies) if (r.position < 2) r.position = 1 - r.position;
  }
  let count = 0;
  let results;
  try {
    for (const r of replies) {
      const report = verifyKnoloReceiptBundleV1(JSON.parse(r.receiptJson), bytes);
      if (!report.ok) throw new Error('Receipt check failed');
      count++;
    }
    try {
      results = replay(rows, replies, bytes, pin);
    } catch (err) {
      if (!swapped || !/^Wrong query at position [01]$/.test(err.message)) throw err;
    }
    draw(replies, results);
    document.body.classList.toggle('bad', !results);
    $('verified').textContent = count + ' of ' + evidence.length + ' receipts verified locally';
    $('verdict').textContent = results ? 'Batch accepted' : 'Batch rejected';
    $('reason').textContent = results ?
      results.filter(r => r.status === 'quoted').length + ' exact quotes. Each reply follows its original request.' :
      'The 041 receipts belong to different requests. All five rows are withheld.';
    $('swap').textContent = swapped ? 'Restore assignments' : 'Swap assignments';
    $('swap').disabled = false;
  } catch {
    for (const id of ['tickets', 'other', 'evidence']) $(id).replaceChildren();
    document.body.classList.add('bad');
    $('verified').className = 'error';
    $('verified').textContent = 'Evidence check failed';
    $('verdict').textContent = 'Batch rejected';
    $('reason').textContent = 'No instructions released. Check the original files and the image pin.';
    $('swap').disabled = true;
  }
}
$('swap').onclick = () => { swapped = !swapped; render(); };
render();
