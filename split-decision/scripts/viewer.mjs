import {readFileSync, writeFileSync} from 'node:fs';
import {build} from 'esbuild';
import {image, records, pin} from './reader.mjs';

const location = path => new URL('../'+path, import.meta.url);
const read = path => readFileSync(location(path), 'utf8');
const data = {
  bytes: image.toString('base64'), pin,
  receipts: Object.fromEntries(records.map(({id,bundle})=>[id, bundle])),
};
const result = await build({
  entryPoints:['viewer/app.mjs'], bundle:true, platform:'browser', target:'es2022',
  define:{PACK:JSON.stringify(data)}, minify:true, write:false, legalComments:'inline',
});
const js = result.outputFiles[0].text;
if (/<\/script/i.test(js)) throw new Error('Unexpected script terminator');
const license = 'Split Decision includes a bundled, minified copy of @knolo/core.\n\n' +
  read('viewer/NOTICE') + '\n' + read('LICENSE');
const html = read('viewer/index.html')
  .replace('<!-- TERMS -->', () => license.replaceAll('&','&amp;').replaceAll('<','&lt;'))
  .replace('/* REPLAY */', () => js);
if (process.argv.includes('--check')) {
  if (html !== read('demo/Review.html')) throw new Error('Rebuild demo/Review.html before release');
  console.log('Offline viewer matches a clean build.');
} else {
  writeFileSync(location('Split-Decision.html'),html);
  console.log('Built Split-Decision.html from six verified receipts.');
}
