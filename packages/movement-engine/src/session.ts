import {
  landmarkIndex,
  type EngineEvent,
  type Frame,
  type Landmark,
  type RepLogEntry,
  type RepSide,
  type SessionSummary,
  type Side,
  type SideSummary,
} from '@kine/shared';
import { clamp, mean } from './math';
import { PoseSmoother } from './smoothing';
import { SideSelector } from './side';
import { VisibilityGate } from './visibility';
import { computeSignal } from './signal';
import { RepMachine } from './repMachine';
import { FormRuleEvaluator } from './formRules';
import { repDirection, type ExerciseDefinition } from './definition';
import type { OneEuroParams } from './oneEuro';

export interface ExerciseSessionOptions {
  smoothing?: OneEuroParams;
  minVisibility?: number;
  /** Disable smoothing in tests that feed already-clean synthetic data. */
  disableSmoothing?: boolean;
}

interface RepRecord extends RepLogEntry {
  /** Peak reached by each side during the rep, in degrees. */
  sidePeakDeg: Partial<Record<Side, number>>;
}

const CUE_PENALTY = { info: 5, warn: 10 } as const;

const SIDES: readonly Side[] = ['left', 'right'];

/**
 * Hysteresis on whether one arm is trusted in `either` mode: it takes good
 * visibility to start using an arm, and a clear drop to stop. Without it an
 * arm hovering at the threshold flickers in and out mid-repetition.
 */
const TRUST_ON = 0.5;
const TRUST_OFF = 0.35;

/**
 * Drives one exercise from a stream of pose frames.
 *
 * Deliberately platform-free: no DOM, no React Native, no camera. It takes
 * landmark frames in and emits coaching events out, which is what lets the same
 * engine serve the web slice and the native Android app without a second
 * implementation.
 */
export class ExerciseSession {
  private readonly smoother: PoseSmoother;
  private readonly sideSelector: SideSelector;
  private readonly gate: VisibilityGate;
  private readonly repMachine: RepMachine;
  private readonly formRules: FormRuleEvaluator;
  private readonly useSmoothing: boolean;

  private lastSignal: number | null = null;
  private lastT: number | null = null;
  private firstT: number | null = null;
  private currentSide: Side = 'left';

  /** Front-view arm work: follow both arms, count whichever moves. */
  private readonly either: boolean;
  private readonly sign: 1 | -1;
  private readonly enterP: number;
  private readonly trusted: Record<Side, boolean> = { left: false, right: false };
  private sideSignals: Partial<Record<Side, number>> = {};
  /** Furthest each side got (progress space) during the rep in flight. */
  private repSidePeakP: Record<Side, number> = { left: -Infinity, right: -Infinity };

  private repStartLandmarks: Landmark[] | null = null;
  private cuePenaltyThisRep = 0;

  private readonly reps: RepRecord[] = [];
  private partialReps = 0;
  private rejectedReps = 0;
  private readonly cueCounts: Record<string, number> = {};
  private framesTotal = 0;
  private framesTracked = 0;

  constructor(
    private readonly def: ExerciseDefinition,
    opts: ExerciseSessionOptions = {},
  ) {
    this.smoother = new PoseSmoother(opts.smoothing);
    this.useSmoothing = !opts.disableSmoothing;
    this.either = def.side === 'either';
    this.sign = repDirection(def) === 'increasing' ? 1 : -1;
    this.enterP = this.sign * def.rep.enterDeg;
    this.sideSelector = new SideSelector(
      def.side === 'either' ? 'auto' : def.side,
      def.requiredParts,
    );
    this.gate = new VisibilityGate(def.requiredParts, opts.minVisibility);
    this.repMachine = new RepMachine(def);
    this.formRules = new FormRuleEvaluator(def.formRules);
  }

  /** The side being followed — in `either` mode, the arm moving the most. */
  get side(): Side {
    return this.currentSide;
  }

  /** True when the exercise counts either arm (front-view arm work). */
  get tracksBothSides(): boolean {
    return this.either;
  }

  /** Latest signal per side, for sides that are currently trusted. */
  get signals(): Partial<Record<Side, number>> {
    return this.sideSignals;
  }

  get repCount(): number {
    return this.repMachine.completedReps;
  }

  push(frame: Frame): EngineEvent[] {
    const events: EngineEvent[] = [];
    this.framesTotal++;
    this.firstT ??= frame.t;

    const f = this.useSmoothing ? this.smoother.smooth(frame) : frame;
    if (!this.either) this.currentSide = this.sideSelector.update(f);

    const vis = this.gate.update(f, this.either ? SIDES : this.currentSide);
    if (vis.changed) {
      events.push({ kind: 'visibility', ok: vis.ok, missing: vis.missing });
    }
    if (!vis.ok) {
      this.repMachine.interrupt();
      this.lastSignal = null;
      this.lastT = frame.t;
      this.sideSignals = {};
      return events;
    }

    const signal = this.either
      ? this.eitherSignal(f)
      : computeSignal(f, this.def.signal, this.currentSide);
    if (!this.either) this.sideSignals = signal === null ? {} : { [this.currentSide]: signal };
    if (signal === null) {
      this.lastT = frame.t;
      return events;
    }
    this.framesTracked++;

    const dtSec =
      this.lastT !== null && frame.t > this.lastT ? (frame.t - this.lastT) / 1000 : 0;
    const velocity =
      dtSec > 0 && this.lastSignal !== null ? (signal - this.lastSignal) / dtSec : 0;

    const out = this.repMachine.update(signal, frame.t);

    if (out.phaseChanged) {
      events.push({ kind: 'phase', phase: out.phase });
      if (out.phase === 'concentric' && this.repStartLandmarks === null) {
        this.repStartLandmarks = f.landmarks;
        this.cuePenaltyThisRep = 0;
        this.repSidePeakP = { left: -Infinity, right: -Infinity };
      }
    }
    if (this.repMachine.isInRep || out.rep) this.trackSidePeaks();

    if (out.rep) {
      const quality = this.scoreRep(out.rep.peakDeg, out.rep.durationMs);
      const side = this.repSide();
      const sidePeakDeg: Partial<Record<Side, number>> = {};
      for (const sd of SIDES) {
        const p = this.repSidePeakP[sd];
        if (p > -Infinity) sidePeakDeg[sd] = round1(this.sign * p);
      }
      this.reps.push({
        atMs: out.rep.startedAt - (this.firstT ?? 0),
        peakDeg: round1(out.rep.peakDeg),
        durationMs: out.rep.durationMs,
        quality,
        side,
        sidePeakDeg,
      });
      events.push({
        kind: 'rep',
        index: this.repMachine.completedReps,
        peakDeg: round1(out.rep.peakDeg),
        sweepDeg: round1(out.rep.sweepDeg),
        durationMs: out.rep.durationMs,
        quality,
        side,
      });
      this.repStartLandmarks = null;
    }

    if (out.partial) {
      this.partialReps++;
      events.push({
        kind: 'partialRep',
        peakDeg: round1(out.partial.peakDeg),
        shortfallDeg: round1(out.partial.shortfallDeg),
      });
      this.repStartLandmarks = null;
    }

    if (out.rejected) {
      this.rejectedReps++;
      events.push({ kind: 'rejectedRep', reason: out.rejected.reason });
      this.repStartLandmarks = null;
    }

    // Form rules only run inside a repetition. Outside one the patient is
    // resting or repositioning, and correcting their posture then is noise.
    if (this.repMachine.isInRep) {
      const cues = this.formRules.evaluate({
        frame: f,
        side: this.currentSide,
        velocityDegPerSec: velocity,
        repStartLandmarks: this.repStartLandmarks,
      });
      for (const c of cues) {
        this.cueCounts[c.ruleId] = (this.cueCounts[c.ruleId] ?? 0) + 1;
        this.cuePenaltyThisRep += CUE_PENALTY[c.severity];
        events.push(c);
      }
    }

    this.lastSignal = signal;
    this.lastT = frame.t;
    return events;
  }

  summary(): SessionSummary {
    const peaks = this.reps.map((r) => r.peakDeg);
    const dir = repDirection(this.def);
    const best =
      peaks.length === 0
        ? null
        : dir === 'increasing'
          ? Math.max(...peaks)
          : Math.min(...peaks);

    return {
      exerciseId: this.def.id,
      exerciseVersion: this.def.version,
      reps: this.reps.length,
      partialReps: this.partialReps,
      quality: this.reps.length ? Math.round(mean(this.reps.map((r) => r.quality))) : null,
      bestPeakDeg: best === null ? null : round1(best),
      meanPeakDeg: peaks.length ? round1(mean(peaks)) : null,
      durationMs: this.firstT !== null && this.lastT !== null ? this.lastT - this.firstT : 0,
      cues: { ...this.cueCounts },
      trackingQuality: this.framesTotal ? this.framesTracked / this.framesTotal : 0,
      rejectedReps: this.rejectedReps,
      perSide: this.perSideSummary(),
      repLog: this.reps.map(({ sidePeakDeg: _ignored, ...entry }) => entry),
    };
  }

  reset(): void {
    this.smoother.reset();
    this.sideSelector.reset();
    this.gate.reset();
    this.formRules.reset();
    this.repMachine.interrupt();
    this.lastSignal = null;
    this.lastT = null;
    this.firstT = null;
    this.repStartLandmarks = null;
    this.reps.length = 0;
    this.partialReps = 0;
    this.rejectedReps = 0;
    this.trusted.left = false;
    this.trusted.right = false;
    this.sideSignals = {};
    this.repSidePeakP = { left: -Infinity, right: -Infinity };
    this.framesTotal = 0;
    this.framesTracked = 0;
    for (const k of Object.keys(this.cueCounts)) delete this.cueCounts[k];
  }

  /**
   * `either` mode: the signal of whichever trusted arm is furthest along the
   * movement. One arm, the other, alternating or both together therefore
   * drive ONE rep machine — each movement counts once, never twice.
   */
  private eitherSignal(f: Frame): number | null {
    const signals: Partial<Record<Side, number>> = {};
    let best: number | null = null;
    let bestSide: Side | null = null;

    for (const sd of SIDES) {
      const minVis = this.minRequiredVisibility(f, sd);
      this.trusted[sd] = this.trusted[sd] ? minVis >= TRUST_OFF : minVis >= TRUST_ON;
      if (!this.trusted[sd]) continue;
      const v = computeSignal(f, this.def.signal, sd);
      if (v === null) continue;
      signals[sd] = v;
      if (best === null || this.sign * v > this.sign * best) {
        best = v;
        bestSide = sd;
      }
    }

    this.sideSignals = signals;
    if (bestSide) this.currentSide = bestSide;
    return best;
  }

  private minRequiredVisibility(f: Frame, side: Side): number {
    let min = 1;
    for (const part of this.def.requiredParts) {
      const v = f.landmarks[landmarkIndex(part, side)]?.visibility ?? 0;
      if (v < min) min = v;
    }
    return min;
  }

  private trackSidePeaks(): void {
    for (const sd of SIDES) {
      const v = this.sideSignals[sd];
      if (v === undefined) continue;
      const p = this.sign * v;
      if (p > this.repSidePeakP[sd]) this.repSidePeakP[sd] = p;
    }
  }

  /** Which side(s) actually reached the target during the rep just counted. */
  private repSide(): RepSide {
    if (!this.either) return this.currentSide;
    const reached = SIDES.filter((sd) => this.repSidePeakP[sd] >= this.enterP);
    if (reached.length === 2) return 'both';
    if (reached.length === 1) return reached[0]!;
    return this.repSidePeakP.left >= this.repSidePeakP.right ? 'left' : 'right';
  }

  private perSideSummary(): Partial<Record<Side, SideSummary>> {
    const out: Partial<Record<Side, SideSummary>> = {};
    for (const sd of SIDES) {
      const mine = this.reps.filter((r) => r.side === sd || r.side === 'both');
      if (mine.length === 0) continue;
      const peaks = mine.flatMap((r) => {
        const p = r.sidePeakDeg[sd];
        return p === undefined ? [] : [p];
      });
      out[sd] = {
        reps: mine.length,
        bestPeakDeg: peaks.length ? (this.sign > 0 ? Math.max(...peaks) : Math.min(...peaks)) : null,
      };
    }
    return out;
  }

  /**
   * 0..100. Range achieved dominates, tempo modulates, fired cues subtract.
   * The patient never sees this number directly — it feeds the "your movement
   * is improving" trend. The clinician sees it aggregated.
   */
  private scoreRep(peakDeg: number, durationMs: number): number {
    const s = repDirection(this.def) === 'increasing' ? 1 : -1;
    const { goalPeakDeg, minAcceptablePeakDeg } = this.def.rom;
    const span = s * goalPeakDeg - s * minAcceptablePeakDeg;
    const romScore =
      span > 0 ? clamp((s * peakDeg - s * minAcceptablePeakDeg) / span, 0, 1) : 1;

    let tempoScore = 1;
    if (this.def.tempo) {
      const ideal = this.def.tempo.idealMs;
      tempoScore = clamp(1 - Math.abs(durationMs - ideal) / ideal, 0, 1);
    }

    const raw = 100 * (0.7 * romScore + 0.3 * tempoScore) - this.cuePenaltyThisRep;
    return Math.round(clamp(raw, 0, 100));
  }
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
