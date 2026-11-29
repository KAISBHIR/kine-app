import type { Frame, Landmark } from '@kine/shared';
import { drawSkeleton } from './skeleton';

export interface ReplayOptions {
  /** Landmarks drawn in the accent colour — the limbs that were exercised. */
  highlight?: readonly number[];
  /** Called on every drawn frame with the playback position, ms from the start. */
  onProgress?: (ms: number, durationMs: number) => void;
  /** Called when playback starts or stops (button labels). */
  onStateChange?: (playing: boolean) => void;
}

/**
 * Plays back a recorded landmark sequence as an animated skeleton.
 *
 * This is the default way a clinician reviews a session: it reproduces the
 * movement — timing, range, form — without a real image of the patient ever
 * having existed. It is built from the SAME frames the movement engine
 * processed, so what the clinician sees is exactly what the rep counter saw.
 *
 * Stored tracks are 15 fps; positions are interpolated between frames so the
 * playback is smooth at the display's own frame rate.
 */
export class SkeletonReplay {
  private raf = 0;
  private positionMs = 0;
  private lastTick = 0;
  private _playing = false;
  private _speed = 1;

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly frames: Frame[],
    private readonly opts: ReplayOptions = {},
  ) {
    this.draw();
  }

  get playing(): boolean {
    return this._playing;
  }

  get speed(): number {
    return this._speed;
  }

  set speed(v: number) {
    this._speed = v;
  }

  get durationMs(): number {
    if (this.frames.length < 2) return 0;
    return this.frames[this.frames.length - 1]!.t - this.frames[0]!.t;
  }

  play(): void {
    if (this._playing || this.frames.length < 2) return;
    if (this.positionMs >= this.durationMs) this.positionMs = 0;
    this._playing = true;
    this.lastTick = performance.now();
    this.opts.onStateChange?.(true);
    this.raf = requestAnimationFrame(this.tick);
  }

  pause(): void {
    if (!this._playing) return;
    this._playing = false;
    cancelAnimationFrame(this.raf);
    this.opts.onStateChange?.(false);
  }

  toggle(): void {
    if (this._playing) this.pause();
    else this.play();
  }

  /** Jump to a position, 0..1 of the duration. */
  seek(ratio: number): void {
    this.positionMs = Math.min(Math.max(ratio, 0), 1) * this.durationMs;
    this.draw();
  }

  destroy(): void {
    this._playing = false;
    cancelAnimationFrame(this.raf);
  }

  private tick = (now: number): void => {
    if (!this._playing) return;
    this.positionMs += (now - this.lastTick) * this._speed;
    this.lastTick = now;
    if (this.positionMs >= this.durationMs) {
      // Loop rather than stop dead — a still final frame reads as frozen.
      this.positionMs = 0;
    }
    this.draw();
    this.raf = requestAnimationFrame(this.tick);
  };

  private draw(): void {
    const lms = landmarksAt(this.frames, this.frames[0] ? this.frames[0].t + this.positionMs : 0);
    if (!lms) return;
    drawSkeleton(this.ctx, lms, { highlight: this.opts.highlight ?? [] });
    this.opts.onProgress?.(this.positionMs, this.durationMs);
  }
}

/** Landmarks at time t, linearly interpolated between the two nearest frames. */
export function landmarksAt(frames: Frame[], t: number): Landmark[] | null {
  if (frames.length === 0) return null;
  if (t <= frames[0]!.t) return frames[0]!.landmarks;
  const last = frames[frames.length - 1]!;
  if (t >= last.t) return last.landmarks;

  let lo = 0;
  let hi = frames.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (frames[mid]!.t <= t) lo = mid;
    else hi = mid;
  }
  const a = frames[lo]!;
  const b = frames[hi]!;
  const k = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
  return a.landmarks.map((p, i) => {
    const q = b.landmarks[i];
    if (!p || !q) return p;
    return {
      x: p.x + (q.x - p.x) * k,
      y: p.y + (q.y - p.y) * k,
      z: 0,
      // The weaker of the two: never draw a limb that either frame lost.
      visibility: Math.min(p.visibility, q.visibility),
    };
  });
}

/**
 * Re-maps recorded frames so the body fills the replay canvas.
 *
 * At home the phone sits ~2 m away, so the patient is a small figure in the
 * middle of the camera frame; replayed as-is, the skeleton is a stick figure
 * lost in a big empty box. This zooms onto the box the body actually used over
 * the whole session (arms raised included), keeping proportions.
 */
export function fitFramesToBody(
  frames: Frame[],
  sourceAspect: number,
  targetAspect: number,
  minVisibility = 0.4,
): Frame[] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const f of frames) {
    for (let i = 0; i < f.landmarks.length; i++) {
      if (i > 0 && i <= 10) continue; // face detail
      const p = f.landmarks[i];
      if (!p || p.visibility < minVisibility) continue;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  }
  if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return frames;

  // Work in source pixels (x scaled by aspect) so the figure keeps its shape.
  const pad = 0.12;
  let w = (maxX - minX) * sourceAspect;
  let h = maxY - minY;
  const cx = ((minX + maxX) / 2) * sourceAspect;
  const cy = (minY + maxY) / 2;
  w *= 1 + pad * 2;
  h *= 1 + pad * 2;
  if (w / h > targetAspect) h = w / targetAspect;
  else w = h * targetAspect;
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;

  return frames.map((f) => ({
    t: f.t,
    landmarks: f.landmarks.map((p) =>
      p ? { ...p, x: (p.x * sourceAspect - x0) / w, y: (p.y - y0) / h } : p,
    ),
  }));
}

/** Landmark indices of both arms — what the arm exercises highlight. */
export const ARM_INDICES = [11, 12, 13, 14, 15, 16] as const;
