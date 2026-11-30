/**
 * Local API: bundles server/dev.ts with esbuild (same settings as the deploy
 * build), runs it, and restarts on every change. Env from .env.local.
 *
 *   npm run dev:api -w @kine/demo-web
 */
import { context } from 'esbuild';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const outfile = join(app, 'node_modules', '.kine-api', 'dev.mjs');
let child = null;

const restart = {
  name: 'restart',
  setup(b) {
    b.onEnd((result) => {
      if (result.errors.length) return;
      const start = () => {
        child = spawn(process.execPath, ['--env-file=.env.local', outfile], { cwd: app, stdio: 'inherit' });
      };
      // Wait for the old server to release the port before starting the new one.
      if (child && child.exitCode === null) {
        child.once('exit', start);
        child.kill();
      } else start();
    });
  },
};

const ctx = await context({
  entryPoints: [join(app, 'server', 'dev.ts')],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  outfile,
  tsconfig: join(app, '..', '..', 'tsconfig.json'),
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  plugins: [restart],
  logLevel: 'warning',
});
await ctx.watch();
