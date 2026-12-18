import {readFileSync} from 'node:fs';
import {queries, receiptName, reviewCard} from '../review.mjs';

const read = file => readFileSync(new URL('../pack/'+file, import.meta.url));
export const image = read('race.v5');
export const pin = JSON.parse(read('pin.json'));
export const records = Object.entries(queries).map(([id]) => {
  const bundle = JSON.parse(read(receiptName(id)));
  const card = reviewCard(id, bundle, image, pin);
  return {id, bundle, card};
});
