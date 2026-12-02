/**
 * Builds the deployable output (Vercel Build Output API v3):
 *   .vercel/output/static/              the Vite build (patient app + /pro)
 *   .vercel/output/functions/api.func/  the bundled API
 *   .vercel/output/config.json          routing
 *
 * Run after `vite build`. Deploy with `vercel deploy --prebuilt --prod`.
 * Building locally is deliberate: the pose models are not in git (see README).
 */
import { build } from 'esbuild';
import { cp, mkdir, rm, writeFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CACHE_ROUTES, SECURITY_HEADERS } from './security.mjs';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(app, '.vercel', 'output');

for (const model of [
  'models/pose_landmarker_full.task',
  'models/pose_landmarker_lite.task',
  'mediapipe/vision_wasm_internal.wasm',
  'mediapipe/vision_wasm_nosimd_internal.wasm',
]) {
  await stat(join(app, 'dist', model)).catch(() => {
    console.error(`✗ dist/${model} missing — run npm run fetch:model, then vite build`);
    process.exit(1);
  });
}

await rm(join(out, 'static'), { recursive: true, force: true });
await rm(join(out, 'functions'), { recursive: true, force: true });
await mkdir(join(out, 'static'), { recursive: true });
await cp(join(app, 'dist'), join(out, 'static'), { recursive: true });

const fn = join(out, 'functions', 'api.func');
await mkdir(fn, { recursive: true });
await build({
  entryPoints: [join(app, 'server', 'handler.ts')],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  outfile: join(fn, 'index.mjs'),
  tsconfig: join(app, '..', '..', 'tsconfig.json'),
  // Some dependencies still `require()` Node built-ins from ESM.
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: 'warning',
});
await writeFile(
  join(fn, '.vc-config.json'),
  JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false }, null, 2),
);

await writeFile(
  join(out, 'config.json'),
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '^/(.*)$', headers: SECURITY_HEADERS, continue: true },
        ...CACHE_ROUTES,
        { src: '^/api/(.*)$', dest: '/api?__path=$1' },
        { handle: 'filesystem' },
        { src: '^/pro(/.*)?$', dest: '/pro.html' },
      ],
    },
    null,
    2,
  ),
);
console.log('✓ .vercel/output ready (static + api function)');
