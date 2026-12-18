// Only a local caller chooses the image, the pin and the request list.
import { readFileSync } from 'node:fs';
import { replay } from './replay.mjs';

const [path, pin] = process.argv.slice(2);
const { rows, evidence } = JSON.parse(readFileSync(0, 'utf8'));
const result = replay(rows, evidence, readFileSync(path), JSON.parse(pin));
console.log(JSON.stringify(result));
