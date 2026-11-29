import { describe, expect, it } from 'vitest';
import { pickBestVoice } from '../src/voice';

const v = (name: string, lang: string, localService = true) =>
  ({ name, lang, localService, default: false, voiceURI: name }) as SpeechSynthesisVoice;

describe('choosing the voice the patient hears', () => {
  it('prefers a natural / neural voice over a basic one in the same language', () => {
    const voices = [v('French Basic', 'fr-FR'), v('Microsoft Denise Online (Natural)', 'fr-FR', false)];
    expect(pickBestVoice(voices, 'fr')?.name).toContain('Natural');
  });

  it('prefers the exact regional voice over another region', () => {
    const voices = [v('Amélie', 'fr-CA'), v('Thomas', 'fr-FR')];
    expect(pickBestVoice(voices, 'fr')?.name).toBe('Thomas');
  });

  it('accepts any Arabic voice when the regional one is missing', () => {
    expect(pickBestVoice([v('Maged', 'ar-EG'), v('Daniel', 'en-GB')], 'ar')?.name).toBe('Maged');
  });

  it('returns nothing rather than a voice in the wrong language', () => {
    expect(pickBestVoice([v('Daniel', 'en-GB'), v('Thomas', 'fr-FR')], 'ar')).toBeNull();
  });

  it('copes with Android-style underscores in language tags', () => {
    expect(pickBestVoice([v('ar', 'ar_SA')], 'ar')?.name).toBe('ar');
  });
});
