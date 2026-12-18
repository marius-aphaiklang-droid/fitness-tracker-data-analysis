import { readFileSync } from 'node:fs';
const read = name => readFileSync(new URL(name, import.meta.url));
export const bytes = read('proof/pickup.v5');
export const pin = JSON.parse(read('proof/pin.json'));
export const rows = JSON.parse(read('rows.json'));
export const evidence = rows.map((_, position) => {
  const receiptJson = read('proof/row-' + position + '.json').toString('utf8');
  const { receiptId } = JSON.parse(receiptJson).receipt;
  return { position, receiptId, receiptJson };
});
