import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bytes, pin, rows, evidence } from './sample.mjs';

const local = name => new URL(name, import.meta.url);
const read = name => readFileSync(local(name), 'utf8');
const data = { image: bytes.toString('base64'), pin, rows, evidence };
const { outputFiles } = await build({
  absWorkingDir: fileURLToPath(local('.')),
  entryPoints: ['viewer/app.mjs'],
  bundle: true, write: false, minify: true,
  platform: 'browser', target: 'es2022', legalComments: 'inline',
  define: { SAMPLE: JSON.stringify(data) },
});
const js = outputFiles[0].text;
if (/<\/script/i.test(js)) throw new Error('Unexpected script terminator');
const terms = 'Same Bib includes a bundled, minified copy of @knolo/core.\n\n' +
  read('viewer/NOTICE') + '\n' + read('LICENSE');
const html = read('viewer/index.html')
  .replace('<!-- TERMS -->', () => terms.replaceAll('&', '&amp;').replaceAll('<', '&lt;'))
  .replace('/* APP */', () => js);
if (process.argv.includes('--check')) {
  if (html !== read('demo/Review.html')) throw new Error('Rebuild demo/Review.html');
  console.log('Offline viewer matches the source and receipts.');
} else {
  mkdirSync(local('demo/'), { recursive: true });
  writeFileSync(local('demo/Review.html'), html);
}
