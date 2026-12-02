/**
 * The API contract shared by the server, the patient app and the physio
 * dashboard. Dates are 'YYYY-MM-DD' (the patient's calendar day); instants
 * are ISO 8601 strings.
 */
import type { SessionRecord, SessionTotals, ExerciseRecord, SkeletonTrack, VideoMeta } from '@kine/shared';

export type ReviewStatus = 'good' | 'watch' | 'adjust';

/**
 * Version of the patient privacy notice (public/privacy.html). Bump it when
 * the notice changes materially: every patient is asked again.
 */
export const CONSENT_VERSION = '2026-12-02';
/** Version of the terms the centre owner accepts (public/terms.html). */
export const TERMS_VERSION = '2026-12-02';

export interface ProgramItemDto {
  exerciseId: string;
  targetReps: number;
  sets: number;
}

export interface ProgramDto {
  id: string;
  title: string;
  startDate: string;
  endDate: string | null;
  /** 0 = Sunday … 6 = Saturday. */
  daysOfWeek: number[];
  notes: string;
  items: ProgramItemDto[];
}

export interface ReviewDto {
  rating: number;
  status: ReviewStatus;
  commentPatient: string;
  /** Never sent to the patient. */
  noteInternal?: string;
  staffName: string | null;
  updatedAt: string;
}

/** A session as listed (no skeleton). */
export interface SessionSummaryDto {
  id: string;
  localDate: string;
  startedAt: string;
  endedAt: string;
  totals: SessionTotals;
  hasVideo: boolean;
  review: ReviewDto | null;
}

/** A session in full, for review. */
export interface SessionDetailDto extends SessionSummaryDto {
  patientId: string;
  patientName: string;
  exercises: ExerciseRecord[];
  skeleton: SkeletonTrack | null;
  videoMeta: VideoMeta | null;
  schemaVersion: number;
  appVersion: string;
}

// --- patient side -------------------------------------------------------------

export interface PatientMeDto {
  patient: { id: string; firstName: string; locale: string };
  center: { name: string };
  /** The patient has not (yet) agreed to the current privacy notice: nothing is uploaded. */
  consentRequired: boolean;
  program: ProgramDto | null;
  /** Today in the patient's calendar is a scheduled day of the programme. */
  scheduledToday: boolean;
  doneToday: boolean;
  /** Next scheduled day after today, if any. */
  nextDate: string | null;
  /** Latest physio feedback the patient has not necessarily seen yet. */
  feedback: Array<{ sessionId: string; localDate: string; review: ReviewDto }>;
}

export interface UploadSessionBody {
  record: SessionRecord;
  localDate: string;
  programId: string | null;
}

// --- staff side ---------------------------------------------------------------

export interface StaffMeDto {
  staff: { id: string; name: string; email: string; role: 'owner' | 'physio'; mustChangePassword: boolean };
  center: { id: string; name: string };
  /** Only right after creating a centre or regenerating it: shown once. */
  recoveryKey?: string;
}

export interface TeamMemberDto {
  id: string;
  name: string;
  email: string;
  role: 'owner' | 'physio';
  mustChangePassword: boolean;
  createdAt: string;
  reviews: number;
}

/** Everything the centre holds about one patient (right of access). */
export interface PatientExportDto {
  exportedAt: string;
  center: string;
  patient: PatientDetailDto['patient'];
  programs: Array<ProgramDto & { active: boolean; createdAt: string }>;
  sessions: Array<SessionDetailDto>;
}

export type DayStatus = 'done' | 'missed' | 'planned' | 'rest' | 'extra';

export interface PatientListItemDto {
  id: string;
  firstName: string;
  lastName: string;
  status: 'active' | 'paused' | 'archived';
  area: string;
  hasProgram: boolean;
  /** The patient agreed to the current privacy notice. */
  consent: boolean;
  todayStatus: DayStatus;
  /** Scheduled days done over the last 14 days, 0..1. Null when nothing was scheduled. */
  adherence14: number | null;
  lastSessionAt: string | null;
  lastQuality: number | null;
  toReview: number;
}

export interface OverviewDto {
  today: string;
  kpis: {
    activePatients: number;
    scheduledToday: number;
    doneToday: number;
    toReview: number;
    adherence7: number | null;
  };
  toReview: Array<SessionSummaryDto & { patientId: string; patientName: string }>;
  todayPlan: Array<{ patientId: string; patientName: string; status: DayStatus; sessionId: string | null }>;
}

export interface PatientDetailDto {
  patient: {
    id: string;
    firstName: string;
    lastName: string;
    birthYear: number | null;
    area: string;
    conditionNote: string;
    locale: string;
    email: string | null;
    status: 'active' | 'paused' | 'archived';
    createdAt: string;
    /** When the patient agreed to the current privacy notice; null = not yet. */
    consentAt: string | null;
  };
  program: ProgramDto | null;
  sessions: SessionSummaryDto[];
  /** Last 28 days, oldest first. */
  calendar: Array<{ date: string; status: DayStatus; sessionId: string | null; quality: number | null }>;
  access: { link: { expiresAt: string } | null; code: { expiresAt: string } | null; email: boolean };
}

export interface NewPatientBody {
  firstName: string;
  lastName?: string;
  birthYear?: number | null;
  area?: string;
  conditionNote?: string;
  locale?: string;
}

export interface ReviewBody {
  rating: number;
  status: ReviewStatus;
  commentPatient: string;
  noteInternal: string;
}

export interface AccessIssued {
  kind: 'link' | 'code';
  /** Shown once: the server keeps only a hash. */
  secret: string;
  expiresAt: string;
}

export type ApiError = { error: string; message?: string };
