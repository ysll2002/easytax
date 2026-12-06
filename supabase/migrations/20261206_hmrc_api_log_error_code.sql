-- HMRC's error code for a failed call (e.g. RULE_TAX_YEAR_NOT_SUPPORTED, or
-- several comma-separated codes when HMRC returns INVALID_REQUEST with a list).
-- Only the code is stored, never the response body, which can echo request
-- values. NULL for successful calls.
--
-- Why: on 2026-12-05 the first real quarterly update was refused with a 400
-- and the log held only the status, so the reason could not be found without
-- asking HMRC. lib/hmrc.ts writes this column and falls back to a row without
-- it until this migration is applied.
alter table public.hmrc_api_log add column if not exists error_code text;

create index if not exists hmrc_api_log_error_idx
  on public.hmrc_api_log (created_at desc)
  where http_status >= 400;
