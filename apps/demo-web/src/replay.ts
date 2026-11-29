import type { Frame } from '@kine/shared';
import { drawSkeleton } from './skeleton';

export interface ReplayOptions {
  /** Landmarks drawn in the accent colour — the limbs that were exercised. */
  highlight?: readonly number[];
  /** Called on every drawn frame with playback position 0..1. */
  onProgress?: (ratio: number) => void;
}

/**
 * Plays back a recorded landmark sequence as an animated skeleton.
 *
 * This is the default way a clinician reviews a session: it reproduces the
 * movement — timing, range, form — without a real image of the patient ever
 * having existed. It is built from the SAME frames the movement engine already
 * processes during the session, so what the clinician sees is exactly what the
 * rep counter saw, not a separate recording that could disagree with it.
 */
export class SkeletonReplay {
  private raf = 0;
  private startedAt = 0;
  private cursor = 0;
  private _playing = false;

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private frames: Frame[],
    private readonly opts: ReplayOptions = {},
  ) {}

  get playing(): boolean {
    return this._playing;
  }

  get durationMs(): number {
    if (this.frames.length < 2) return 0;
    return this.frames[this.frames.length - 1]!.t - this.frames[0]!.t;
  }

  setFrames(frames: Frame[]): void {
    this.frames = frames;
    this.cursor = 0;
    this.drawCurrent();
  }

  play(): void {
    if (this._playing || this.frames.length < 2) return;
    this._playing = true;
    this.startedAt = performance.now() - (this.frames[this.cursor]!.t - this.frames[0]!.t);
    this.tick();
  }

  pause(): void {
    this._playing = false;
    if (this.raf) cancelAnimationFrame(this.raf);
  }

  private tick = (): void => {
    if (!this._playing) return;
    const base = this.frames[0]!.t;
    const elapsed = performance.now() - this.startedAt;

    while (this.cursor < this.frames.length - 1 && this.frames[this.cursor]!.t - base <= elapsed) {
      this.cursor++;
    }

    this.drawCurrent();

    if (this.cursor >= this.frames.length - 1) {
      // Loop rather than stop dead — a still final frame reads as frozen/broken.
      this.cursor = 0;
      this.startedAt = performance.now();
    }

    this.raf = requestAnimationFrame(this.tick);
  };

  private drawCurrent(): void {
    const frame = this.frames[this.cursor];
    if (!frame) return;
    drawSkeleton(this.ctx, frame.landmarks, { highlight: this.opts.highlight ?? [] });
    const total = this.durationMs;
    if (this.opts.onProgress && total > 0) {
      this.opts.onProgress((frame.t - this.frames[0]!.t) / total);
    }
  }

  destroy(): void {
    this.pause();
  }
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
