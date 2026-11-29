import type { Locale } from '@kine/shared';

export type VoicePriority = 'count' | 'cue';

export interface Voice {
  say(text: string, priority?: VoicePriority): void;
  stop(): void;
  readonly available: boolean;
}

const LOCALE_TAG: Record<Locale, string> = {
  fr: 'fr-FR',
  ar: 'ar-SA',
  en: 'en-GB',
};

/** Names that mark a device's higher-quality (neural / downloaded) voices. */
const QUALITY_HINT = /natural|neural|enhanced|premium|online|google|siri|microsoft/i;

/**
 * Ranks the voices a phone already has for one language. A better voice
 * matters more than it sounds: older patients follow a clear, warm voice and
 * tune out a robotic one.
 *
 *   exact regional tag (fr-FR) > same language (fr-CA)
 *   + "natural/neural/enhanced…" in the name (the downloadable voices)
 *   + a local voice over a network one (no lag mid-exercise)
 */
export function pickBestVoice(
  voices: readonly SpeechSynthesisVoice[],
  locale: Locale,
): SpeechSynthesisVoice | null {
  const tag = LOCALE_TAG[locale].toLowerCase();
  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -1;
  for (const v of voices) {
    const lang = v.lang.toLowerCase().replace('_', '-');
    if (!lang.startsWith(locale)) continue;
    let score = lang === tag ? 4 : 2;
    if (QUALITY_HINT.test(v.name)) score += 3;
    if (v.localService) score += 1;
    if (score > bestScore) {
      best = v;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Web Speech synthesis using the best voice installed on the device.
 *
 * Recorded clips would be warmer still and remove the per-device lottery over
 * whether an Arabic voice exists at all. They can replace this class behind
 * the `Voice` interface without touching any call site. Until then every
 * spoken line is also shown on screen, so a missing voice never means a
 * missing instruction.
 */
export class WebSpeechVoice implements Voice {
  private lastSpokenAt = 0;
  private voice: SpeechSynthesisVoice | null = null;

  constructor(private readonly locale: Locale = 'fr') {
    if (this.available) {
      const pick = () => {
        this.voice = pickBestVoice(speechSynthesis.getVoices(), this.locale);
      };
      pick();
      speechSynthesis.addEventListener('voiceschanged', pick);
    }
  }

  get available(): boolean {
    return typeof speechSynthesis !== 'undefined';
  }

  /** False when the device has no voice at all for this language. */
  get hasVoiceForLocale(): boolean {
    return this.voice !== null;
  }

  say(text: string, priority: VoicePriority = 'count'): void {
    if (!this.available) return;

    const now = performance.now();
    // A correction interrupts counting; counting never interrupts anything.
    if (priority === 'cue') {
      speechSynthesis.cancel();
    } else if (speechSynthesis.speaking || now - this.lastSpokenAt < 250) {
      return;
    }

    const u = new SpeechSynthesisUtterance(text);
    u.lang = this.voice?.lang ?? LOCALE_TAG[this.locale];
    if (this.voice) u.voice = this.voice;
    // A touch slower than default: easier to follow while moving.
    u.rate = 0.92;
    u.pitch = 1;
    speechSynthesis.speak(u);
    this.lastSpokenAt = now;
  }

  stop(): void {
    if (this.available) speechSynthesis.cancel();
  }
}

let current: WebSpeechVoice = new WebSpeechVoice('fr');

/** The app-wide voice. Re-created when the language changes. */
export function voice(): WebSpeechVoice {
  return current;
}

export function setVoiceLocale(locale: Locale): void {
  current.stop();
  current = new WebSpeechVoice(locale);
}
