import { POSE_CONNECTIONS, type Frame, type Landmark, type Side } from '@kine/shared';
import { angleDeg, jointGeometry, type ExerciseDefinition } from '@kine/movement-engine';

/**
 * The angle gauge drawn at the joint being counted: how far the patient is
 * now, and where the target is. Angles are canvas radians (y down).
 */
export interface JointGauge {
  /** Joint position, normalised 0..1. */
  x: number;
  y: number;
  /** Direction of the reference segment (trunk / upper arm). */
  startRad: number;
  /** Signed sweep from the reference to the moving segment, right now. */
  sweepRad: number;
  /** Signed sweep to the target angle, same direction as the movement. */
  targetRad: number;
  reached: boolean;
}

export interface DrawOptions {
  /** Landmark indices to emphasise — the limbs being followed. */
  highlight?: readonly number[];
  /** The limb that is moving right now — drawn in the accent colour. */
  active?: readonly number[];
  gauge?: JointGauge | null;
  /** Landmarks below this visibility are not drawn at all. */
  minVisibility?: number;
  /** Set when tracking has been lost, to grey the whole skeleton out. */
  degraded?: boolean;
}

const BONE = 'rgba(255, 255, 255, 0.82)';
const BONE_TRACKED = 'rgba(94, 234, 212, 0.75)';
const BONE_ACTIVE = '#2dd4bf';
const OUTLINE = 'rgba(8, 20, 24, 0.45)';
const JOINT = '#ffffff';
const FADED = '#6b7780';
const GAUGE_PROGRESS = '#fbbf24';
const GAUGE_REACHED = '#4ade80';
const GAUGE_TARGET = 'rgba(255, 255, 255, 0.55)';

/**
 * Draws the pose over the video.
 *
 * Landmarks below the visibility threshold are omitted rather than drawn in a
 * guessed position: a skeleton with a missing arm tells the patient exactly
 * what to fix, while a skeleton with an arm in the wrong place tells them the
 * app is broken.
 *
 * Every line is drawn twice — a dark outline, then the colour — so the
 * skeleton stays readable on a white wall and on a dark sweater alike.
 */
export function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  landmarks: Landmark[],
  opts: DrawOptions = {},
): void {
  const { width: w, height: h } = ctx.canvas;
  const minVis = opts.minVisibility ?? 0.4;
  const highlight = new Set(opts.highlight ?? []);
  const active = new Set(opts.active ?? []);
  // Line widths scale with the canvas so phones and laptops look the same.
  const unit = Math.max(2, Math.min(w, h) / 160);

  ctx.clearRect(0, 0, w, h);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = opts.degraded ? 0.4 : 1;

  const bones: Array<{ p: Landmark; q: Landmark; color: string; width: number }> = [];
  for (const [a, b] of POSE_CONNECTIONS) {
    const p = landmarks[a];
    const q = landmarks[b];
    if (!p || !q || p.visibility < minVis || q.visibility < minVis) continue;
    // Face mesh lines add clutter without adding information.
    if (a <= 10 && b <= 10) continue;

    const isActive = active.has(a) && active.has(b);
    const isTracked = highlight.has(a) && highlight.has(b);
    const color = opts.degraded ? FADED : isActive ? BONE_ACTIVE : isTracked ? BONE_TRACKED : BONE;
    const width = isActive ? unit * 2.6 : isTracked ? unit * 2 : unit * 1.4;
    bones.push({ p, q, color, width });
  }

  // Outlines first, all of them, so no outline is painted over a bone.
  for (const pass of ['outline', 'fill'] as const) {
    for (const { p, q, color, width } of bones) {
      ctx.strokeStyle = pass === 'outline' ? OUTLINE : color;
      ctx.lineWidth = pass === 'outline' ? width + unit * 1.4 : width;
      ctx.beginPath();
      ctx.moveTo(p.x * w, p.y * h);
      ctx.lineTo(q.x * w, q.y * h);
      ctx.stroke();
    }
  }

  if (opts.gauge && !opts.degraded) drawGauge(ctx, opts.gauge, unit);

  for (let i = 0; i < landmarks.length; i++) {
    const p = landmarks[i];
    if (!p || p.visibility < minVis) continue;
    // A single dot for the head; the other face points are clutter.
    if (i > 0 && i <= 10) continue;
    // Hands: wrist is enough.
    if (i >= 17 && i <= 22) continue;

    const isActive = active.has(i);
    const r = isActive ? unit * 2.4 : highlight.has(i) ? unit * 2 : unit * 1.5;
    ctx.fillStyle = OUTLINE;
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, r + unit * 0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = opts.degraded ? FADED : isActive ? BONE_ACTIVE : JOINT;
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = 1;
}

function drawGauge(ctx: CanvasRenderingContext2D, g: JointGauge, unit: number): void {
  const { width: w, height: h } = ctx.canvas;
  const cx = g.x * w;
  const cy = g.y * h;
  const r = unit * 16;
  const ccw = g.targetRad < 0;

  // Target: a faint dashed arc to where the movement should reach, ending in
  // a tick mark. The patient sees how far is left to go.
  ctx.save();
  ctx.setLineDash([unit * 2, unit * 2]);
  ctx.strokeStyle = GAUGE_TARGET;
  ctx.lineWidth = unit * 1.2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, g.startRad, g.startRad + g.targetRad, ccw);
  ctx.stroke();
  ctx.restore();

  const tickA = g.startRad + g.targetRad;
  ctx.strokeStyle = GAUGE_TARGET;
  ctx.lineWidth = unit * 1.2;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(tickA) * (r - unit * 4), cy + Math.sin(tickA) * (r - unit * 4));
  ctx.lineTo(cx + Math.cos(tickA) * (r + unit * 4), cy + Math.sin(tickA) * (r + unit * 4));
  ctx.stroke();

  // Progress: solid, amber until the target, green once it is reached.
  const sweep = Math.abs(g.sweepRad) < 0.02 ? 0 : g.sweepRad;
  if (sweep !== 0) {
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = unit * 4.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, g.startRad, g.startRad + sweep, sweep < 0);
    ctx.stroke();
    ctx.strokeStyle = g.reached ? GAUGE_REACHED : GAUGE_PROGRESS;
    ctx.lineWidth = unit * 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r, g.startRad, g.startRad + sweep, sweep < 0);
    ctx.stroke();
  }
}

/**
 * Builds the gauge for the joint an exercise counts, on one side. Null when
 * the exercise is not a joint angle, or the joint is not seen.
 *
 * The movement direction comes from the current pose when the limb is clearly
 * moving, and otherwise from which side of the body it is on (an arm raised
 * sideways moves away from the body).
 */
export function buildGauge(
  frame: Frame,
  def: ExerciseDefinition,
  side: Side,
  canvas: { width: number; height: number },
): JointGauge | null {
  if (def.signal.type !== 'jointAngle') return null;
  const g = jointGeometry(frame, def.signal.joint, side);
  if (!g) return null;

  const { width: w, height: h } = canvas;
  const startRad = Math.atan2((g.a.y - g.b.y) * h, (g.a.x - g.b.x) * w);
  const endRad = Math.atan2((g.c.y - g.b.y) * h, (g.c.x - g.b.x) * w);
  let sweep = endRad - startRad;
  while (sweep > Math.PI) sweep -= 2 * Math.PI;
  while (sweep <= -Math.PI) sweep += 2 * Math.PI;

  // Near the start position the sweep's sign is noise. In un-mirrored image
  // coordinates the patient's left arm is on the right of the image and
  // rises with a negative (counter-clockwise) sweep.
  const dir = Math.abs(sweep) > (15 * Math.PI) / 180 ? Math.sign(sweep) : side === 'left' ? -1 : 1;

  // Same rule as the counter: the 2D angle at the joint.
  const angle = angleDeg(g.a, g.b, g.c);
  const increasing = def.rep.enterDeg > def.rep.exitDeg;

  return {
    x: g.b.x,
    y: g.b.y,
    startRad,
    sweepRad: dir * Math.abs(sweep),
    targetRad: (dir * def.rep.enterDeg * Math.PI) / 180,
    reached: increasing ? angle >= def.rep.enterDeg : angle <= def.rep.enterDeg,
  };
}

/**
 * Sizes the overlay canvas to match how the video is actually letterboxed by
 * `object-fit: contain`, so the skeleton lands on the body rather than beside
 * it. Getting this wrong is the most common reason an overlay looks "offset".
 */
export function fitOverlay(video: HTMLVideoElement, canvas: HTMLCanvasElement): void {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return;

  const box = video.getBoundingClientRect();
  const scale = Math.min(box.width / vw, box.height / vh);
  const dw = vw * scale;
  const dh = vh * scale;

  // Assigning width/height clears and reallocates the canvas even when the
  // value is unchanged — only do it when the camera resolution changes.
  if (canvas.width !== vw) canvas.width = vw;
  if (canvas.height !== vh) canvas.height = vh;
  canvas.style.width = `${dw}px`;
  canvas.style.height = `${dh}px`;
  canvas.style.left = `${(box.width - dw) / 2}px`;
  canvas.style.top = `${(box.height - dh) / 2}px`;
  canvas.style.right = 'auto';
  canvas.style.bottom = 'auto';
}
