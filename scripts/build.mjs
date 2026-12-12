// Builds the website: src/web -> public/assets. Run with --watch while developing.
import { context } from 'esbuild';
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';

const watch = process.argv.includes('--watch');
const hasMap = existsSync('node_modules/maplibre-gl/package.json');
const hasFirebase = existsSync('node_modules/firebase/package.json');
if (!hasFirebase) console.warn('firebase is not installed: sign-in is left out of this build. Run "npm install".');
if (!hasMap) console.warn('maplibre-gl is not installed: maps are left out of this build. Run "npm install".');

rmSync('public/assets', { recursive: true, force: true });
mkdirSync('public/assets', { recursive: true });

const ctx = await context({
  entryPoints: { main: 'src/web/main.tsx' },
  outdir: 'public/assets',
  bundle: true,
  splitting: true,          // the map library loads only when a listing page needs it
  format: 'esm',
  target: 'es2020',
  jsx: 'automatic',
  minify: !watch,
  sourcemap: watch,
  external: [...(hasMap ? [] : ['maplibre-gl']), ...(hasFirebase ? [] : ['firebase/app', 'firebase/auth'])],
  chunkNames: 'chunk-[hash]',
  legalComments: 'linked',
  define: { 'process.env.NODE_ENV': JSON.stringify(watch ? 'development' : 'production') },
  logLevel: 'info',
});

if (hasMap) copyFileSync('node_modules/maplibre-gl/dist/maplibre-gl.css', 'public/assets/maplibre-gl.css');
if (watch) { await ctx.watch(); console.log('Watching for changes. Press Ctrl+C to stop.'); }
else { await ctx.rebuild(); await ctx.dispose(); }
