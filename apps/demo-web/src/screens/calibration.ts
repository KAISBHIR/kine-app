import type { Frame } from '@kine/shared';
import {
  applySuggestion,
  calibrate,
  verifyCalibration,
  type CalibrationReport,
  type ExerciseDefinition,
} from '@kine/movement-engine';
import { els } from '../app/dom';
import { escapeHtml } from '../app/format';
import { showScreen } from '../app/router';
import { t } from '../i18n';
import { downloadBlob } from '../share/share';

let calibratedJson = '';
let calibratedId = '';

export function configureCalibration(onAgain: () => void): void {
  els.btnCalCopy.addEventListener('click', () => void copyCalibration());
  els.btnCalDownload.addEventListener('click', () => {
    if (!calibratedJson) return;
    downloadBlob(new Blob([calibratedJson], { type: 'application/json' }), `${calibratedId}.json`);
  });
  els.btnCalAgain.addEventListener('click', onAgain);
}

/**
 * Turns a recording of the patient moving into thresholds that fit them.
 *
 * The verdict line is the important part of this screen. Suggested numbers are
 * only worth pasting into a definition if the engine, run against the same
 * recording with those numbers, counts the movements that are actually in it.
 */
export function showCalibration(frames: Frame[], def: ExerciseDefinition): void {
  showScreen('calibrated');
  els.calError.hidden = true;
  calibratedJson = '';
  calibratedId = def.id;

  let report: CalibrationReport;
  try {
    report = calibrate({
      frames,
      signal: def.signal,
      requiredParts: def.requiredParts,
      side: def.side === 'either' ? 'auto' : def.side,
    });
  } catch (e) {
    els.calRest.textContent = '—';
    els.calPeak.textContent = '—';
    els.calCycles.textContent = '—';
    els.calVerdict.className = 'verdict bad';
    els.calVerdict.textContent = t('cal.impossible');
    els.calWarnings.textContent = '';
    els.calJson.textContent = '';
    els.calError.hidden = false;
    els.calError.textContent = e instanceof Error ? e.message : String(e);
    return;
  }

  const complete = report.cycles.filter((c) => c.complete).length;
  els.calRest.textContent = `${Math.round(report.restDeg)}°`;
  els.calPeak.textContent = `${Math.round(report.peakDeg)}°`;
  els.calCycles.textContent = String(complete);

  const tuned = applySuggestion(def, report.suggested);
  const check = verifyCalibration(frames, tuned, report);
  if (check.agrees) {
    els.calVerdict.className = 'verdict ok';
    els.calVerdict.textContent = t('cal.verdictOk', { reps: check.reps });
  } else {
    els.calVerdict.className = 'verdict bad';
    els.calVerdict.textContent = t('cal.verdictBad', { reps: check.reps, expected: check.expectedReps });
  }

  els.calWarnings.innerHTML = report.warnings.length
    ? `<b>${escapeHtml(t('cal.warningsTitle'))}</b><br />` + report.warnings.map(escapeHtml).join('<br />')
    : '';

  calibratedJson = JSON.stringify(tuned, null, 2);
  els.calJson.textContent = calibratedJson;
}

async function copyCalibration(): Promise<void> {
  if (!calibratedJson) return;
  try {
    await navigator.clipboard.writeText(calibratedJson);
    els.btnCalCopy.textContent = t('cal.copied');
    setTimeout(() => (els.btnCalCopy.textContent = t('cal.copy')), 1500);
  } catch {
    els.calError.hidden = false;
    els.calError.textContent = t('cal.copyDenied');
  }
}
