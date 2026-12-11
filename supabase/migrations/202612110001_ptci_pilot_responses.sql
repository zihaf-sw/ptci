create table if not exists public.ptci_pilot_responses (
  id uuid primary key,
  consent_version text not null check (consent_version = 'ptci-pilot-2026-12-v1'),
  consented_at timestamptz not null,
  started_at timestamptz,
  submitted_at timestamptz not null default now(),
  schema_version text not null default 'ptci-65-v1' check (schema_version = 'ptci-65-v1'),
  answers smallint[] not null,
  result_code text not null check (result_code ~ '^(C|F)(L|M)(T|S)(B|G)$'),
  axis_means numeric[] not null,
  constraint ptci_pilot_answers_valid check (
    cardinality(answers) = 65
    and answers <@ array[1,2,3,4,5]::smallint[]
    and array_position(answers, null::smallint) is null
  ),
  constraint ptci_pilot_axis_means_valid check (
    cardinality(axis_means) = 4
    and axis_means[1] between 1 and 5
    and axis_means[2] between 1 and 5
    and axis_means[3] between 1 and 5
    and axis_means[4] between 1 and 5
    and array_position(axis_means, null::numeric) is null
  )
);

create table if not exists public.ptci_pilot_feedback (
  id uuid primary key default gen_random_uuid(),
  response_id uuid not null unique references public.ptci_pilot_responses(id) on delete cascade,
  submitted_at timestamptz not null default now(),
  fit_ratings smallint[] not null,
  gender text not null check (gender in ('여성','남성','기타','응답 원치 않음')),
  age smallint not null check (age between 1 and 120),
  region text not null check (char_length(region) between 1 and 40),
  constraint ptci_pilot_fit_ratings_valid check (
    cardinality(fit_ratings) = 5
    and fit_ratings <@ array[1,2,3,4,5]::smallint[]
    and array_position(fit_ratings, null::smallint) is null
  )
);

alter table public.ptci_pilot_responses enable row level security;
alter table public.ptci_pilot_feedback enable row level security;

revoke all on table public.ptci_pilot_responses from public, anon, authenticated;
revoke all on table public.ptci_pilot_feedback from public, anon, authenticated;
grant insert on table public.ptci_pilot_responses to anon;
grant insert on table public.ptci_pilot_feedback to anon;

create policy "pilot may insert consented responses"
  on public.ptci_pilot_responses
  for insert to anon
  with check (
    consent_version = 'ptci-pilot-2026-12-v1'
    and consented_at <= now()
    and submitted_at <= now()
  );

create policy "pilot may insert feedback"
  on public.ptci_pilot_feedback
  for insert to anon
  with check (submitted_at <= now());

comment on table public.ptci_pilot_responses is
  'Consent-based PTCI pilot answers. Public clients can insert only; no public read/update/delete.';
comment on table public.ptci_pilot_feedback is
  'Optional PTCI pilot satisfaction and demographics. Public clients can insert only; no public read/update/delete.';
