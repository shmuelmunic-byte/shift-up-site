// בונה את הרנדרר לקובץ אחד מוקטן בתוך הדף: public/s/maitzim/t3d/tender3d.js
import { build } from '../../node_modules/esbuild/lib/main.js';
await build({
  entryPoints: [new URL('./main.js', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')],
  bundle: true, format: 'esm', minify: true, target: 'es2020', legalComments: 'none',
  outfile: new URL('../../public/s/maitzim/t3d/tender3d.js', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'),
  logLevel: 'info',
});
