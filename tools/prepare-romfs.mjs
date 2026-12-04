import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

await build({
  entryPoints: ['json-edit-source.js'],
  outfile: 'romfs/json-edit.js',
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  mainFields: ['module', 'main'],
  target: 'es2022',
});
await Promise.all([
  copyFile('node_modules/@nx.js/runtime/LICENSE', 'romfs/nxjs-LICENSE.txt'),
  copyFile('node_modules/jsonc-parser/LICENSE.md', 'romfs/jsonc-parser-LICENSE.txt'),
]);
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
await writeFile('romfs/build-info.json', JSON.stringify({ version }) + '\n');
