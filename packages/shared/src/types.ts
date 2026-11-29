import type { BodyPart, Side } from './landmarks';

/**
 * A single pose landmark in normalised image coordinates.
 * x, y are 0..1 relative to the frame. z is depth (unreliable on a single
 * camera — the engine deliberately never uses it for clinical signals).
 */
export interface Landmark {
  x: number;
  y: number;
  z: number;
  visibility: number;
}

/** One pose observation. `t` is milliseconds, monotonic within a session. */
export interface Frame {
  t: number;
  landmarks: Landmark[];
}

export type EnginePhase = 'idle' | 'ready' | 'concentric' | 'hold' | 'eccentric';

export type CueSeverity = 'info' | 'warn';

export interface RepEvent {
  kind: 'rep';
  index: number;
  /** Extreme angle reached in the movement direction. Reported as ESTIMATED. */
  peakDeg: number;
  /** Total angular sweep of the repetition (max - min). */
  sweepDeg: number;
  durationMs: number;
  /** 0..100, combining range achieved, tempo, and cues fired during the rep. */
  quality: number;
  /** Which arm/leg did it. `both` when both arms reached the target together. */
  side: RepSide;
}

export type RepSide = Side | 'both';

/**
 * The patient REACHED the target but the movement could not be counted. It
 * must never be reported as a partial: telling someone who got there to "go
 * further" is a wrong correction, and wrong corrections cost trust.
 */
export interface RejectedRepEvent {
  kind: 'rejectedRep';
  /** tooFast: quicker than a controlled repetition. noHold: no pause at the top. */
  reason: RejectReason;
}

export type RejectReason = 'tooFast' | 'noHold';

/**
 * The patient moved but never reached the target range. This is what drives
 * "try extending your leg a little further" — it is NOT counted as a rep.
 */
export interface PartialRepEvent {
  kind: 'partialRep';
  peakDeg: number;
  shortfallDeg: number;
}

export interface FormCueEvent {
  kind: 'formCue';
  ruleId: string;
  severity: CueSeverity;
  cueKey: string;
}

export interface VisibilityEvent {
  kind: 'visibility';
  ok: boolean;
  /** Body parts the model cannot currently see, e.g. ['knee','ankle']. */
  missing: BodyPart[];
}

export interface PhaseEvent {
  kind: 'phase';
  phase: EnginePhase;
}

export type EngineEvent =
  | RepEvent
  | PartialRepEvent
  | RejectedRepEvent
  | FormCueEvent
  | VisibilityEvent
  | PhaseEvent;

export interface SessionSummary {
  exerciseId: string;
  exerciseVersion: number;
  reps: number;
  partialReps: number;
  /** Mean rep quality, 0..100. Null when no rep completed. */
  quality: number | null;
  /** Best estimated peak angle across reps. Presented as a TREND, never as a measurement. */
  bestPeakDeg: number | null;
  meanPeakDeg: number | null;
  durationMs: number;
  /** Count of each form cue fired, keyed by rule id. */
  cues: Record<string, number>;
  /** Fraction of frames where required landmarks were visible, 0..1. */
  trackingQuality: number;
  /** Movements that reached the target but were too fast or not held. */
  rejectedReps: number;
  /**
   * Reps credited to each side. A rep done with both arms counts for both.
   * Only sides that did at least one rep appear.
   */
  perSide: Partial<Record<Side, SideSummary>>;
  /** Every counted rep, in order — what charts and the clinician review use. */
  repLog: RepLogEntry[];
}

export interface SideSummary {
  reps: number;
  bestPeakDeg: number | null;
}

export interface RepLogEntry {
  /** ms since the exercise started. */
  atMs: number;
  peakDeg: number;
  durationMs: number;
  quality: number;
  side: RepSide;
}

/**
 * The payload that is allowed to leave the device. Deliberately contains no
 * imagery and no raw landmarks — see the privacy architecture in the plan.
 */
export interface SessionReport extends SessionSummary {
  startedAt: string;
  side: Side;
  appVersion: string;
}

export type { BodyPart, Side };
