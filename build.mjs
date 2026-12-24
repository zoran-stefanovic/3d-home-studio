import { build } from 'esbuild';
import fs from 'node:fs';
const path = 'custom_components/woning3d_studio/';
await build({
  entryPoints: ['frontend/studio.js'],
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: true,
  loader: { '.css': 'text' },
  outfile: path + 'static/studio.js',
  legalComments: 'inline',
});
fs.copyFileSync('node_modules/three/LICENSE', path + 'THREE-LICENSE.txt');
fs.copyFileSync('node_modules/@mdi/js/LICENSE', path + 'MDI-LICENSE.txt');
fs.copyFileSync('frontend/card.js', path + 'static/card.js');
