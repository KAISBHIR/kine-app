import { upload } from '@vercel/blob/client';
import type { UploadSessionBody } from '../api/types';
import { ApiError, post } from '../api/client';
import { sessionStore, type OutboxItem } from '../store/db';
import { account } from './account';

/**
 * Delivers finished sessions to the centre.
 *
 * Every session is saved on the phone first, then queued here. The queue is
 * in IndexedDB, so a patient with a flaky connection, or who closes the app
 * straight after the session, loses nothing: the next app open sends it.
 * Uploads are idempotent on the session id, so a retry never duplicates.
 */

export type SendState = 'sending' | 'sent' | 'queued' | 'failed';

let flushing: Promise<void> | null = null;
const listeners = new Set<(id: string, state: SendState, progress?: number) => void>();

export function onSendState(fn: (id: string, state: SendState, progress?: number) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(id: string, state: SendState, progress?: number): void {
  for (const fn of listeners) fn(id, state, progress);
}

export async function enqueue(id: string, localDate: string, programId: string | null): Promise<void> {
  await sessionStore.outboxPut({ id, localDate, programId, sessionSent: false, videoSent: false, attempts: 0 });
}

/** Sends everything waiting. Concurrent calls share one run. */
export function flushOutbox(): Promise<void> {
  flushing ??= run().finally(() => (flushing = null));
  return flushing;
}

async function run(): Promise<void> {
  const me = account();
  if (!me) return;
  let items: OutboxItem[] = [];
  try {
    items = await sessionStore.outboxList();
  } catch {
    return;
  }
  for (const item of items) {
    emit(item.id, 'sending');
    try {
      await sendOne(item, me.patient.id);
      await sessionStore.outboxRemove(item.id);
      emit(item.id, 'sent');
    } catch (e) {
      item.attempts++;
      await sessionStore.outboxPut(item).catch(() => undefined);
      // Offline or signed out: keep it for later. Anything else is a real failure.
      const later = e instanceof ApiError ? e.status === 0 || e.status === 401 || e.status >= 500 : true;
      emit(item.id, later ? 'queued' : 'failed');
      if (later) return;
    }
  }
}

async function sendOne(item: OutboxItem, patientId: string): Promise<void> {
  const record = await sessionStore.get(item.id);
  if (!record) return; // deleted locally before it could be sent

  if (!item.sessionSent) {
    const body: UploadSessionBody = { record, localDate: item.localDate, programId: item.programId };
    await post('/patient/sessions', body);
    item.sessionSent = true;
    await sessionStore.outboxPut(item);
  }

  if (record.video && !item.videoSent) {
    const blob = await sessionStore.getVideo(item.id);
    if (blob) {
      const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
      const result = await upload(`videos/${patientId}/${item.id}.${ext}`, blob, {
        access: 'private',
        handleUploadUrl: '/api/patient/video-upload',
        headers: { 'X-Kine': '1' },
        contentType: blob.type || 'video/webm',
        multipart: blob.size > 8 * 1024 * 1024,
        onUploadProgress: (p) => emit(item.id, 'sending', p.percentage / 100),
      });
      await post(`/patient/sessions/${encodeURIComponent(item.id)}/video`, {
        pathname: result.pathname,
        contentType: blob.type,
        size: blob.size,
      });
    }
    item.videoSent = true;
    await sessionStore.outboxPut(item);
  }
}

/** Retry whenever the phone comes back online. */
export function startAutoSync(): void {
  window.addEventListener('online', () => void flushOutbox());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void flushOutbox();
  });
}
