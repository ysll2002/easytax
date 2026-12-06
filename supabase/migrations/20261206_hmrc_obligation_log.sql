-- The obligation dates HMRC returned for a user's self-employment business
-- (period key, start, end, due date, status, received date). No figures and
-- no NINO. lib/hmrc.ts writes a row only when the list differs from the
-- user's previous one.
--
-- Why: on 2026-12-06 a user's only quarterly task read 6 Apr 2026 – 5 Apr 2027
-- and we could not see what HMRC had sent, because hmrc_api_log keeps only
-- the status code.
create table if not exists public.hmrc_obligation_log (
  id          bigint generated always as identity primary key,
  user_id     uuid not null,
  obligations jsonb not null,
  created_at  timestamptz not null default now()
);

create index if not exists hmrc_obligation_log_user_idx
  on public.hmrc_obligation_log (user_id, created_at desc);

-- Server-side only (service role). No policies: nobody else can read it.
alter table public.hmrc_obligation_log enable row level security;
