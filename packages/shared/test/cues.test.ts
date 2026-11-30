import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { COUNT_CUES, CUES, LOCALES, countWord, say } from '@kine/shared';

describe('the cue catalogue', () => {
  it('has no duplicate keys (a duplicate silently replaces the first sentence)', () => {
    const keys = CUES.map((c) => c.key);
    const dupes = keys.filter((k, i) => keys.indexOf(k) !== i);
    expect(dupes).toEqual([]);
  });

  it('has every sentence in every language', () => {
    for (const c of CUES) for (const l of LOCALES) expect(c[l].trim(), `${c.key} ${l}`).not.toBe('');
  });
});

/**
 * Every sentence the app can say has a recorded clip whose text matches the
 * catalogue word for word. Fails when a cue is added or reworded without
 * re-running `node scripts/gen-voice.mjs` — the app would then fall back to
 * the device voice for that sentence.
 */
describe('recorded voice clips', () => {
  const root = fileURLToPath(new URL('../../../apps/demo-web/public/voice/', import.meta.url));
  const manifest = JSON.parse(readFileSync(`${root}manifest.json`, 'utf8')) as {
    clips: Record<string, Record<string, { file: string; text: string }>>;
  };

  it.each(LOCALES)('%s: every cue and count has a matching clip on disk', (locale) => {
    const clips = manifest.clips[locale] ?? {};
    const byText = new Map(Object.values(clips).map((c) => [c.text, c.file]));
    const missing: string[] = [];
    for (const c of CUES) {
      if (c.audio === false) continue;
      const file = byText.get(say(c.key, locale));
      if (!file || !existsSync(`${root}${file}`)) missing.push(c.key);
    }
    for (let n = 1; n <= COUNT_CUES[locale].length; n++) {
      const file = byText.get(countWord(n, locale));
      if (!file || !existsSync(`${root}${file}`)) missing.push(`count.${n}`);
    }
    expect(missing).toEqual([]);
  });
});
