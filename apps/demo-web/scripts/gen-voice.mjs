/**
 * Generates the spoken coaching clips: every cue in the catalogue
 * (packages/shared/src/cues.ts) and the rep counts, in Arabic, French and
 * English, as MP3 files in public/voice/<locale>/, plus a manifest.
 *
 *   node scripts/gen-voice.mjs                 # Microsoft neural voices via edge-tts
 *   node scripts/gen-voice.mjs --azure         # same voices via a licensed Azure Speech key
 *   node scripts/gen-voice.mjs --force         # regenerate everything
 *
 * edge-tts mode needs the `edge-tts` CLI (pip install edge-tts); set EDGE_TTS
 * to its path if it is not on PATH. It uses Microsoft's consumer read-aloud
 * service: fine for a demo, but for a commercial launch regenerate with
 * --azure (AZURE_SPEECH_KEY + AZURE_SPEECH_REGION), which produces the same
 * voices under a commercial licence.
 *
 * Incremental: a clip is regenerated only when its text, voice or rate
 * changed. The manifest stores the exact text of each clip, so the app never
 * plays a clip whose sentence no longer matches the catalogue.
 */
import { build } from 'esbuild';
import { execFile } from 'node:child_process';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, '..');
const outDir = join(app, 'public', 'voice');
const args = new Set(process.argv.slice(2));
const AZURE = args.has('--azure');
const FORCE = args.has('--force');

/**
 * Warm, clear voices, a little slower than default for older patients.
 * The cues are Modern Standard Arabic, which the Saudi voice reads most
 * naturally; switch to ar-TN-ReemNeural / ar-MA-MounaNeural for a Maghrebi
 * accent.
 */
const VOICES = {
  ar: { name: 'ar-SA-ZariyahNeural', rate: '-8%' },
  fr: { name: 'fr-FR-DeniseNeural', rate: '-6%' },
  en: { name: 'en-GB-SoniaNeural', rate: '-6%' },
};

// The catalogue is TypeScript: bundle it to a temporary module and import it.
const tmp = join(app, 'node_modules', '.kine-voice', 'cues.mjs');
await build({
  entryPoints: [join(app, '..', '..', 'packages', 'shared', 'src', 'cues.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: tmp,
  logLevel: 'warning',
});
const { CUES, COUNT_CUES } = await import(`${pathToFileURL(tmp).href}?t=${Date.now()}`);

/** Everything the app can say, per locale: [key, text]. */
function lines(locale) {
  const out = CUES.filter((c) => c.audio !== false).map((c) => [c.key, c[locale]]);
  COUNT_CUES[locale].forEach((text, i) => out.push([`count.${i + 1}`, text]));
  return out;
}

const manifestPath = join(outDir, 'manifest.json');
let previous = { clips: {} };
try {
  previous = JSON.parse(await readFile(manifestPath, 'utf8'));
} catch {
  // first run
}

const manifest = { version: 1, generatedAt: new Date().toISOString(), provider: AZURE ? 'azure' : 'edge-tts', voices: VOICES, clips: {} };
let made = 0;
let kept = 0;
let failed = 0;

for (const [locale, voice] of Object.entries(VOICES)) {
  await mkdir(join(outDir, locale), { recursive: true });
  manifest.clips[locale] = {};
  for (const [key, text] of lines(locale)) {
    const file = `${locale}/${key}.mp3`;
    const path = join(outDir, file);
    const old = previous.clips?.[locale]?.[key];
    const same = old && old.text === text && old.voice === voice.name && old.rate === voice.rate;
    const exists = await stat(path).then((s) => s.size > 0).catch(() => false);
    if (same && exists && !FORCE) {
      manifest.clips[locale][key] = old;
      kept++;
      continue;
    }
    try {
      if (AZURE) await azure(text, voice, path);
      else await edge(text, voice, path);
      manifest.clips[locale][key] = { file, text, voice: voice.name, rate: voice.rate };
      made++;
      process.stdout.write('.');
    } catch (e) {
      failed++;
      console.error(`\n✗ ${locale} ${key}: ${e instanceof Error ? e.message : e}`);
    }
  }
}

await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`\n✓ voice clips: ${made} generated, ${kept} unchanged, ${failed} failed → public/voice/`);
if (failed) process.exitCode = 1;

async function edge(text, voice, path) {
  const bin = process.env.EDGE_TTS ?? 'edge-tts';
  // Retry: the service occasionally drops a connection.
  for (let attempt = 1; ; attempt++) {
    try {
      await run(bin, ['--voice', voice.name, `--rate=${voice.rate}`, '--text', text, '--write-media', path], {
        timeout: 60_000,
        windowsHide: true,
      });
      return;
    } catch (e) {
      if (attempt >= 3) throw e;
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
}

async function azure(text, voice, path) {
  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  if (!key || !region) throw new Error('AZURE_SPEECH_KEY and AZURE_SPEECH_REGION are required with --azure');
  const lang = voice.name.split('-').slice(0, 2).join('-');
  const escaped = text.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const ssml =
    `<speak version="1.0" xml:lang="${lang}"><voice name="${voice.name}">` +
    `<prosody rate="${voice.rate}">${escaped}</prosody></voice></speak>`;
  const res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
      'User-Agent': 'kine-voice-generator',
    },
    body: ssml,
  });
  if (!res.ok) throw new Error(`Azure TTS ${res.status}: ${await res.text()}`);
  await writeFile(path, Buffer.from(await res.arrayBuffer()));
}
