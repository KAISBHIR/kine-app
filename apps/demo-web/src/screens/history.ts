import type { SessionRecord } from '@kine/shared';
import type { ReviewDto, SessionSummaryDto } from '../api/types';
import { get } from '../api/client';
import { account } from '../patient/account';
import { els } from '../app/dom';
import { escapeHtml, formatTime, relativeDay } from '../app/format';
import { showScreen } from '../app/router';
import { t } from '../i18n';
import { sessionStore } from '../store/db';
import { showSummary } from './summary';
import { qualityClass, starsHtml } from '../ui/report';

export function configureHistory(opts: { onBack: () => void; onStart: () => void }): void {
  els.btnHistoryBack.addEventListener('click', opts.onBack);
  els.btnHistoryStart.addEventListener('click', opts.onStart);
}

export async function showHistory(): Promise<void> {
  showScreen('history');
  els.historyList.innerHTML = '';
  els.historyTrend.hidden = true;
  els.historyEmpty.hidden = true;

  let sessions: SessionRecord[] = [];
  try {
    sessions = await sessionStore.list();
  } catch {
    // Storage blocked (some private modes): show the empty state.
  }

  if (sessions.length === 0) {
    els.historyEmpty.hidden = false;
    return;
  }

  renderTrend(sessions);

  // A patient of a centre: show which sessions the physio has reviewed.
  const reviews = new Map<string, ReviewDto>();
  if (account()) {
    try {
      for (const s of await get<SessionSummaryDto[]>('/patient/sessions')) {
        if (s.review) reviews.set(s.id, s.review);
      }
    } catch {
      // Offline: the list still shows, just without the physio's stars.
    }
  }

  // Grouped by day, newest first.
  let lastDay = '';
  for (const rec of sessions) {
    const day = relativeDay(rec.startedAt);
    if (day !== lastDay) {
      lastDay = day;
      const h = document.createElement('h2');
      h.className = 'history__day';
      h.textContent = day.charAt(0).toUpperCase() + day.slice(1);
      els.historyList.append(h);
    }
    els.historyList.append(sessionCard(rec, reviews.get(rec.id) ?? null));
  }
}

function sessionCard(rec: SessionRecord, review: ReviewDto | null): HTMLButtonElement {
  const tt = rec.totals;
  const btn = document.createElement('button');
  btn.className = 'hcard';
  btn.type = 'button';

  btn.innerHTML =
    `<span class="hcard__time">${escapeHtml(formatTime(rec.startedAt))}</span>` +
    `<span class="hcard__body">` +
    `<span class="hcard__title">${escapeHtml(t('history.reps', { n: tt.reps }))}</span>` +
    `<span class="hcard__meta">${escapeHtml(t('history.exercises', { done: tt.exercisesDone, total: tt.exercisesPlanned }))}${rec.video ? ` · ${escapeHtml(t('history.video'))}` : ''}</span>` +
    (review ? `<span class="hcard__review" title="${escapeHtml(t('history.reviewed'))}">${starsHtml(review.rating)}</span>` : '') +
    `</span>` +
    `<span class="hcard__q ${tt.quality === null ? '' : qualityClass(tt.quality)}">${tt.quality === null ? '—' : `${tt.quality}%`}</span>` +
    `<svg class="hcard__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>`;
  btn.addEventListener('click', () => showSummary(rec, { fresh: false, review }));
  return btn;
}

/**
 * Quality over the last sessions, oldest to newest. The point of the screen:
 * a clinic owner sees at a glance that the product tracks progress over time.
 */
function renderTrend(sessions: SessionRecord[]): void {
  const rated = sessions
    .filter((s) => s.totals.quality !== null)
    .slice(0, 12)
    .reverse();
  const count = sessions.length;
  const repsTotal = sessions.reduce((n, s) => n + s.totals.reps, 0);
  const now = Date.now();
  const thisWeek = sessions.filter((s) => now - new Date(s.startedAt).getTime() < 7 * 86_400_000).length;

  const stats =
    `<div class="trend__stats">` +
    `<div><b>${count}</b><span>${escapeHtml(t(count === 1 ? 'history.sessionOne' : 'history.sessionMany'))}</span></div>` +
    `<div><b>${thisWeek}</b><span>${escapeHtml(t('history.thisWeek'))}</span></div>` +
    `<div><b>${repsTotal}</b><span>${escapeHtml(t('done.reps'))}</span></div>` +
    `</div>`;

  let chart = '';
  if (rated.length >= 2) {
    const W = 320;
    const H = 110;
    const pad = 12;
    const qs = rated.map((s) => s.totals.quality!);
    const lo = Math.max(0, Math.min(...qs) - 10);
    const hi = Math.min(100, Math.max(...qs) + 10);
    const x = (i: number) => pad + (i * (W - pad * 2)) / (qs.length - 1);
    const y = (q: number) => H - pad - ((q - lo) / Math.max(1, hi - lo)) * (H - pad * 2);
    const pts = qs.map((q, i) => `${x(i).toFixed(1)},${y(q).toFixed(1)}`).join(' ');
    const area = `${x(0).toFixed(1)},${H} ${pts} ${x(qs.length - 1).toFixed(1)},${H}`;
    const dots = qs
      .map(
        (q, i) =>
          `<circle cx="${x(i).toFixed(1)}" cy="${y(q).toFixed(1)}" r="${i === qs.length - 1 ? 6 : 4}" class="${i === qs.length - 1 ? 'is-last' : ''}" />`,
      )
      .join('');
    const delta = qs[qs.length - 1]! - qs[0]!;
    const deltaText =
      delta === 0
        ? t('history.trendFlat')
        : t(delta > 0 ? 'history.trendUp' : 'history.trendDown', { n: Math.abs(delta) });
    chart =
      `<div class="trend__head"><span>${escapeHtml(t('history.trendTitle'))}</span>` +
      `<span class="trend__delta ${delta > 0 ? 'is-up' : delta < 0 ? 'is-down' : ''}">${escapeHtml(deltaText)}</span></div>` +
      `<svg class="trend__chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(t('history.trendTitle'))}">` +
      `<polygon class="trend__area" points="${area}" /><polyline class="trend__line" points="${pts}" />${dots}</svg>`;
  } else {
    chart = `<p class="trend__hint">${escapeHtml(t('history.trendHint'))}</p>`;
  }

  els.historyTrend.innerHTML = stats + chart;
  els.historyTrend.hidden = false;
}
