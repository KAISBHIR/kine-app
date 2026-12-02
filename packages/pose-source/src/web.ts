import { FilesetResolver, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import { LANDMARK_COUNT, type Frame, type Landmark } from '@kine/shared';
import { BasePoseSource } from './base';

/** Keep in step with the @mediapipe/tasks-vision version in package.json. */
export const TASKS_VISION_VERSION = '1.0.1';

/**
 * Served from our own origin (copied by `npm run fetch:model`): patients'
 * browsers contact no third-party CDN, and a slow or blocked CDN cannot stop
 * a session.
 */
export const DEFAULT_WASM_BASE = '/mediapipe';

/**
 * Vendored locally by `npm run fetch:model`. Do NOT point this at a Google URL
 * for a live demo: a pitch that depends on someone else's CDN over conference
 * wifi is a pitch that fails in front of the audience.
 */
export const MODEL_PATHS = {
  /** Default: noticeably steadier elbows and wrists than lite, still real-time on phones. */
  full: '/models/pose_landmarker_full.task',
  /** Fallback for weak devices, or when the full model fails to load. */
  lite: '/models/pose_landmarker_lite.task',
} as const;

export type PoseModel = keyof typeof MODEL_PATHS;

/** @deprecated use MODEL_PATHS. Kept for callers that pin a path. */
export const DEFAULT_MODEL_PATH = MODEL_PATHS.full;

export interface WebPoseSourceOptions {
  video: HTMLVideoElement;
  /** Which model to try first. Falls back to lite if it cannot load. Default full. */
  model?: PoseModel;
  /** Explicit path; overrides `model` and disables the fallback. */
  modelAssetPath?: string;
  wasmBase?: string;
  delegate?: 'GPU' | 'CPU';
  facingMode?: 'user' | 'environment';
  /** Requested capture size. The browser may return something else. */
  width?: number;
  height?: number;
}

export class WebPoseSource extends BasePoseSource {
  private landmarker: PoseLandmarker | null = null;
  private stream: MediaStream | null = null;
  private rafId = 0;
  private startedAt = 0;
  private lastVideoTime = -1;
  private visibilityReported = false;
  private visibilityChecked = false;
  private loaded: { model: string; delegate: 'GPU' | 'CPU' } | null = null;

  constructor(private readonly opts: WebPoseSourceOptions) {
    super();
  }

  /** True once we have determined whether the model reports real visibility. */
  get modelReportsVisibility(): boolean {
    return this.visibilityReported;
  }

  /** Which model and delegate actually loaded — for the debug panel. */
  get loadedModel(): { model: string; delegate: 'GPU' | 'CPU' } | null {
    return this.loaded;
  }

  /**
   * The raw camera stream, exposed so a caller can record real video
   * alongside pose tracking (with the patient's explicit consent — see the
   * privacy architecture in the README). Returns null before start() or
   * after stop().
   */
  get mediaStream(): MediaStream | null {
    return this.stream;
  }

  async start(): Promise<void> {
    if (this.running) return;

    this.stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: this.opts.facingMode ?? 'user',
        width: { ideal: this.opts.width ?? 1280 },
        height: { ideal: this.opts.height ?? 720 },
      },
      audio: false,
    });

    const video = this.opts.video;
    video.srcObject = this.stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();

    const fileset = await FilesetResolver.forVisionTasks(
      this.opts.wasmBase ?? DEFAULT_WASM_BASE,
    );

    this.landmarker = await this.createLandmarker(fileset);

    this.startedAt = performance.now();
    this.running = true;
    this.loop();
  }

  /**
   * Tries the preferred model on the GPU, then on the CPU, then the lite
   * model. Some Android GPUs fail to initialise the WebGL delegate, and a
   * patient must never be left looking at "camera error" because of it.
   */
  private async createLandmarker(
    fileset: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
  ): Promise<PoseLandmarker> {
    const models: string[] = this.opts.modelAssetPath
      ? [this.opts.modelAssetPath]
      : (this.opts.model ?? 'full') === 'full'
        ? [MODEL_PATHS.full, MODEL_PATHS.lite]
        : [MODEL_PATHS.lite];
    const delegates: Array<'GPU' | 'CPU'> =
      (this.opts.delegate ?? 'GPU') === 'GPU' ? ['GPU', 'CPU'] : ['CPU'];

    let lastError: unknown = null;
    for (const model of models) {
      for (const delegate of delegates) {
        try {
          const lm = await PoseLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: model, delegate },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.5,
            minPosePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
          this.loaded = { model: model.split('/').pop() ?? model, delegate };
          return lm;
        } catch (e) {
          lastError = e;
          console.warn(`[WebPoseSource] ${model} on ${delegate} failed`, e);
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Pose model failed to load');
  }

  stop(): void {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;

    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.stream = null;

    this.landmarker?.close();
    this.landmarker = null;

    const video = this.opts.video;
    if (video.srcObject) video.srcObject = null;
    this.lastVideoTime = -1;
  }

  private loop = (): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.loop);

    const video = this.opts.video;
    const landmarker = this.landmarker;
    if (!landmarker || video.readyState < 2) return;

    // MediaPipe VIDEO mode requires strictly increasing timestamps. Detecting
    // twice on the same decoded frame throws, so skip when time has not moved.
    if (video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = video.currentTime;

    const t = performance.now() - this.startedAt;

    try {
      const result = landmarker.detectForVideo(video, t);
      const pose = result.landmarks?.[0];
      if (!pose || pose.length < LANDMARK_COUNT) return;
      this.emitFrame({ t, landmarks: this.toLandmarks(pose) });
    } catch (e) {
      this.emitError(e instanceof Error ? e : new Error(String(e)));
    }
  };

  /**
   * Converts MediaPipe landmarks to the engine's format.
   *
   * The web build has historically been inconsistent about populating
   * `visibility`. When it is missing or uniformly zero we substitute an
   * in-frame presence heuristic, which still catches the failure that actually
   * matters at home: the patient's leg has left the picture. Verify which path
   * is active on Day 1 — `modelReportsVisibility` tells you.
   */
  private toLandmarks(pose: NormalizedLandmark[]): Landmark[] {
    if (!this.visibilityChecked) {
      this.visibilityChecked = true;
      this.visibilityReported = pose.some((p) => (p.visibility ?? 0) > 0.01);
      if (!this.visibilityReported) {
        console.warn(
          '[WebPoseSource] model is not reporting landmark visibility; ' +
            'falling back to in-frame presence.',
        );
      }
    }

    const out: Landmark[] = new Array(LANDMARK_COUNT);
    for (let i = 0; i < LANDMARK_COUNT; i++) {
      const p = pose[i]!;
      out[i] = {
        x: p.x,
        y: p.y,
        z: p.z ?? 0,
        visibility: this.visibilityReported
          ? (p.visibility ?? 0)
          : inFrame(p.x, p.y)
            ? 0.95
            : 0.05,
      };
    }
    return out;
  }
}

function inFrame(x: number, y: number): boolean {
  const m = 0.02;
  return x > -m && x < 1 + m && y > -m && y < 1 + m;
}
