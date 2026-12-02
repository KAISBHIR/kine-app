-- Kiné à domicile — clinic schema (PostgreSQL / Neon).
--
-- A centre has staff (the owner physiotherapist, later colleagues) and
-- patients. Each patient follows a programme: exercises, reps, sets, days of
-- the week, start and end date. Every session a patient completes at home is
-- stored with its full results and skeleton track; the physio reviews it
-- (rating, status, a message back to the patient, a private note).
--
-- Idempotent: safe to run on every deploy.

create extension if not exists pgcrypto;

create table if not exists centers (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  created_at  timestamptz not null default now()
);

create table if not exists staff (
  id             uuid primary key default gen_random_uuid(),
  center_id      uuid not null references centers(id) on delete cascade,
  email          text not null unique,          -- stored lower-case
  name           text not null,
  password_hash  text not null,
  role           text not null default 'owner' check (role in ('owner', 'physio')),
  created_at     timestamptz not null default now()
);

create table if not exists patients (
  id              uuid primary key default gen_random_uuid(),
  center_id       uuid not null references centers(id) on delete cascade,
  first_name      text not null,
  last_name       text not null default '',
  birth_year      int,
  area            text not null default 'shoulder',
  condition_note  text not null default '',     -- for the physio only
  locale          text not null default 'fr',
  email           text unique,                   -- optional email + password login
  password_hash   text,
  status          text not null default 'active' check (status in ('active', 'paused', 'archived')),
  created_by      uuid references staff(id) on delete set null,
  created_at      timestamptz not null default now()
);
create index if not exists patients_center_idx on patients(center_id, status);

-- Personal link (QR) and 6-digit code. Only a hash of the secret is stored.
create table if not exists patient_access (
  id            uuid primary key default gen_random_uuid(),
  patient_id    uuid not null references patients(id) on delete cascade,
  kind          text not null check (kind in ('link', 'code')),
  secret_hash   text not null,
  expires_at    timestamptz not null,
  revoked_at    timestamptz,
  last_used_at  timestamptz,
  created_at    timestamptz not null default now()
);
create unique index if not exists patient_access_secret_idx
  on patient_access(secret_hash) where revoked_at is null;

create table if not exists auth_sessions (
  token_hash    text primary key,
  role          text not null check (role in ('staff', 'patient')),
  subject_id    uuid not null,
  center_id     uuid not null references centers(id) on delete cascade,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  expires_at    timestamptz not null,
  user_agent    text not null default ''
);
create index if not exists auth_sessions_subject_idx on auth_sessions(subject_id);

create table if not exists programs (
  id            uuid primary key default gen_random_uuid(),
  patient_id    uuid not null references patients(id) on delete cascade,
  title         text not null default '',
  start_date    date not null,
  end_date      date,
  days_of_week  smallint[] not null,            -- 0 = Sunday … 6 = Saturday
  notes         text not null default '',       -- shown to the patient
  active        boolean not null default true,
  created_by    uuid references staff(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists programs_patient_idx on programs(patient_id, active);

create table if not exists program_items (
  id           uuid primary key default gen_random_uuid(),
  program_id   uuid not null references programs(id) on delete cascade,
  position     int not null,
  exercise_id  text not null,
  target_reps  int not null check (target_reps between 1 and 50),
  sets         int not null default 1 check (sets between 1 and 6)
);
create index if not exists program_items_program_idx on program_items(program_id, position);

create table if not exists sessions (
  id              text primary key,             -- generated on the phone (idempotent upload)
  patient_id      uuid not null references patients(id) on delete cascade,
  center_id       uuid not null references centers(id) on delete cascade,
  program_id      uuid references programs(id) on delete set null,
  local_date      date not null,                -- the patient's calendar day
  started_at      timestamptz not null,
  ended_at        timestamptz not null,
  totals          jsonb not null,
  exercises       jsonb not null,
  schema_version  int not null,
  app_version     text not null default '',
  video_pathname  text,                          -- private Blob, consented only
  video_meta      jsonb,
  created_at      timestamptz not null default now()
);
create index if not exists sessions_patient_idx on sessions(patient_id, started_at desc);
create index if not exists sessions_center_idx on sessions(center_id, started_at desc);

create table if not exists session_skeletons (
  session_id  text primary key references sessions(id) on delete cascade,
  track       jsonb not null
);

create table if not exists reviews (
  session_id       text primary key references sessions(id) on delete cascade,
  staff_id         uuid references staff(id) on delete set null,
  rating           smallint not null check (rating between 1 and 5),
  status           text not null check (status in ('good', 'watch', 'adjust')),
  comment_patient  text not null default '',
  note_internal    text not null default '',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Brute-force protection for logins and access codes.
create table if not exists login_attempts (
  id          bigserial primary key,
  key         text not null,
  created_at  timestamptz not null default now()
);
create index if not exists login_attempts_key_idx on login_attempts(key, created_at);

-- v2 (2026-11-30): password recovery without email, team members.
alter table staff add column if not exists recovery_hash text;
alter table staff add column if not exists must_change_password boolean not null default false;
alter table staff add column if not exists created_by uuid;

-- v3 (2026-12-02): consent. A patient's sessions reach the centre only after
-- the patient agreed to the current privacy notice; the owner accepts the
-- terms when creating the centre.
alter table patients add column if not exists consent_at timestamptz;
alter table patients add column if not exists consent_version text;
alter table staff add column if not exists terms_at timestamptz;
alter table staff add column if not exists terms_version text;

-- Anonymous client error reports (no personal data), for launch monitoring.
create table if not exists client_errors (
  id          bigserial primary key,
  app         text not null,
  message     text not null,
  stack       text not null default '',
  path        text not null default '',
  app_version text not null default '',
  user_agent  text not null default '',
  created_at  timestamptz not null default now()
);
create index if not exists client_errors_created_idx on client_errors(created_at desc);
