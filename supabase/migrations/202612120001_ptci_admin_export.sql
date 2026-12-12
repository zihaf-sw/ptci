create schema if not exists ptci_private;
revoke all on schema ptci_private from public, anon, authenticated;

create table if not exists ptci_private.admin_credentials (
  singleton boolean primary key default true check (singleton),
  password_hash text not null,
  updated_at timestamptz not null default now()
);
revoke all on table ptci_private.admin_credentials from public, anon, authenticated;

create or replace function public.ptci_admin_export(p_password text)
returns table (
  response_id uuid,
  submitted_at timestamptz,
  result_code text,
  answers smallint[],
  axis_means numeric[],
  gender text,
  age smallint,
  region text,
  feedback_submitted_at timestamptz,
  fit_ratings smallint[]
)
language plpgsql
security definer
set search_path = pg_catalog, public, ptci_private, extensions
as $$
declare
  stored_hash text;
begin
  select password_hash into stored_hash
  from ptci_private.admin_credentials
  where singleton = true;

  if stored_hash is null or p_password is null
     or extensions.crypt(p_password, stored_hash) <> stored_hash then
    raise exception using errcode = '42501', message = 'unauthorized';
  end if;

  return query
    select r.id, r.submitted_at, r.result_code, r.answers, r.axis_means,
           f.gender, f.age, f.region, f.submitted_at, f.fit_ratings
    from public.ptci_pilot_responses as r
    left join public.ptci_pilot_feedback as f on f.response_id = r.id
    order by r.submitted_at, r.id;
end;
$$;

revoke all on function public.ptci_admin_export(text) from public, authenticated;
grant execute on function public.ptci_admin_export(text) to anon;

comment on function public.ptci_admin_export(text) is
  'Returns consented pilot response rows only after validating the private bcrypt admin password.';
