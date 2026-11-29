import { landmarkIndex, say, type BodyPart, type Frame } from '@kine/shared';
import type { ExerciseDefinition } from '@kine/movement-engine';
import { els } from '../app/dom';
import { getLocale, t } from '../i18n';
import { voice } from '../voice';

let cueHideTimer = 0;
let captionTimer = 0;

export function setStatus(text: string, cls: '' | 'ok' | 'lost'): void {
  els.statusText.textContent = text;
  els.status.className = `status ${cls}`;
}

/**
 * Says a line AND shows it. On a muted phone, or one with no voice for the
 * patient's language, the caption is the instruction.
 */
export function speak(cueKey: string, opts: { caption?: boolean } = {}): void {
  const text = say(cueKey, getLocale());
  voice().say(text, 'cue');
  if (opts.caption !== false) showCaption(text);
}

export function showCaption(text: string, ms = 4500): void {
  els.caption.textContent = text;
  els.caption.hidden = false;
  clearTimeout(captionTimer);
  captionTimer = window.setTimeout(() => (els.caption.hidden = true), ms);
}

export function hideCaption(): void {
  clearTimeout(captionTimer);
  els.caption.hidden = true;
}

/** A correction: the prominent card, spoken. Replaces any caption. */
export function showCue(cueKey: string): void {
  const text = say(cueKey, getLocale());
  hideCaption();
  els.cueText.textContent = text;
  // Restart the entrance animation when one cue replaces another.
  els.cue.hidden = true;
  void els.cue.offsetWidth;
  els.cue.hidden = false;
  voice().say(text, 'cue');

  clearTimeout(cueHideTimer);
  cueHideTimer = window.setTimeout(hideCue, 4500);
}

export function hideCue(): void {
  clearTimeout(cueHideTimer);
  els.cue.hidden = true;
}

/** One dot per exercise in the run: done, current, still to come. */
export function renderDots(total: number, current: number, visible: boolean): void {
  els.hudDots.innerHTML = '';
  els.hudDots.hidden = !visible || total < 2;
  for (let i = 0; i < total; i++) {
    const dot = document.createElement('span');
    dot.className = `hud-dots__dot${i < current ? ' is-done' : i === current ? ' is-current' : ''}`;
    els.hudDots.append(dot);
  }
}

/** A small "pop" on every counted rep: the patient sees it registered. */
export function bumpCounter(): void {
  els.ringWrap.classList.remove('is-bump');
  void els.ringWrap.offsetWidth;
  els.ringWrap.classList.add('is-bump');
}

// --- setup framing guide --------------------------------------------------

/** Visibility a part needs, on at least one side, to count as "seen". */
export const SEEN_VISIBILITY = 0.6;

const PART_LABEL: Partial<Record<BodyPart, Parameters<typeof t>[0]>> = {
  shoulder: 'setup.shoulders',
  elbow: 'setup.elbows',
  wrist: 'setup.wrists',
  hip: 'setup.hips',
  knee: 'setup.knees',
  ankle: 'setup.ankles',
};

/** Parts the patient is shown a check for: the required ones, plus the hands for arm work. */
export function guideParts(def: ExerciseDefinition): BodyPart[] {
  const parts = [...def.requiredParts];
  if (parts.includes('elbow') && !parts.includes('wrist')) parts.push('wrist');
  return parts.filter((p) => PART_LABEL[p]);
}

export function partSeen(frame: Frame | null, part: BodyPart): boolean {
  if (!frame) return false;
  return (['left', 'right'] as const).some(
    (sd) => (frame.landmarks[landmarkIndex(part, sd)]?.visibility ?? 0) > SEEN_VISIBILITY,
  );
}

export function showSetupGuide(def: ExerciseDefinition): void {
  els.setupChecks.innerHTML = '';
  for (const part of guideParts(def)) {
    const li = document.createElement('li');
    li.className = 'check';
    li.dataset.part = part;
    li.innerHTML =
      '<span class="check__mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span>';
    const label = document.createElement('span');
    label.textContent = t(PART_LABEL[part]!);
    li.append(label);
    els.setupChecks.append(li);
  }
  els.setupCount.hidden = true;
  els.setupGuide.hidden = false;
}

export function updateSetupGuide(frame: Frame | null): void {
  for (const li of els.setupChecks.querySelectorAll<HTMLElement>('.check')) {
    li.classList.toggle('is-seen', partSeen(frame, li.dataset.part as BodyPart));
  }
}

/** The 3-2-1 before counting starts; null hides it. */
export function setSetupCountdown(n: number | null): void {
  els.setupCount.hidden = n === null;
  if (n !== null && els.setupCount.textContent !== String(n)) {
    els.setupCount.textContent = String(n);
    els.setupCount.classList.remove('is-tick');
    void els.setupCount.offsetWidth;
    els.setupCount.classList.add('is-tick');
  }
}

export function hideSetupGuide(): void {
  els.setupGuide.hidden = true;
}
