-- =============================================================================
-- 0009_observability_and_cleanup.sql
--
-- PR 11 polish layer:
--   - Hourly pg_cron job that deletes expired pending_write_approvals rows
--     (10-min TTL; the executor already filters by expires_at > now() but
--     the rows would otherwise accumulate forever).
--   - SECURITY INVOKER views over claude_usage_metrics and audit_log to seed
--     the observability deck (D7j / plan PR 11). RLS on the base tables is
--     respected because the views run as the calling user, not the view
--     owner.
-- =============================================================================


-- =============================================================================
-- 1. pg_cron job: clean up expired pending approvals
-- =============================================================================

create extension if not exists pg_cron;

-- Idempotent: drop any prior schedule with the same name before re-creating.
do $$
declare
  prior_jobid bigint;
begin
  select jobid into prior_jobid from cron.job where jobname = 'cleanup-expired-pending-approvals';
  if prior_jobid is not null then
    perform cron.unschedule(prior_jobid);
  end if;
end
$$;

select cron.schedule(
  'cleanup-expired-pending-approvals',
  '15 * * * *',  -- every hour at :15
  $$delete from public.pending_write_approvals where expires_at < now()$$
);


-- =============================================================================
-- 2. Observability views (security_invoker = on so RLS is respected)
-- =============================================================================

-- Daily Claude activity per workspace: token volume + cache effectiveness.
-- Use case: "is workspace X warming the prompt cache or constantly missing?"
create or replace view public.v_claude_workspace_daily
with (security_invoker = on)
as
select
  workspace_id,
  date_trunc('day', created_at) as day,
  count(*) as calls,
  sum(input_tokens) as input_tokens,
  sum(output_tokens) as output_tokens,
  sum(cache_creation_input_tokens) as cache_creation_tokens,
  sum(cache_read_input_tokens) as cache_read_tokens,
  case
    when sum(input_tokens + cache_read_input_tokens) = 0 then 0
    else round(
      sum(cache_read_input_tokens)::numeric
        / sum(input_tokens + cache_read_input_tokens)::numeric * 100,
      1
    )
  end as cache_hit_pct
from public.claude_usage_metrics
group by workspace_id, date_trunc('day', created_at);

-- Write-tool errors in the last 24h. Read tools (search_, get_, list_,
-- read_workspace_context_file) are excluded — they fail loudly inside the
-- chat and don't need a separate dashboard. update_client_context is also
-- excluded since it's user-visible by design.
create or replace view public.v_audit_write_errors_24h
with (security_invoker = on)
as
select
  workspace_id,
  tool_name,
  executed_at,
  duration_ms,
  result
from public.audit_log
where executed_at > now() - interval '24 hours'
  and is_error = true
  and tool_name in (
    'create_hubspot_object',
    'update_hubspot_object',
    'bulk_upsert_hubspot_objects'
  )
order by executed_at desc;

-- Write-tool volume (real executions only — dry-runs are not rate-limited
-- and would flood the picture). Joins via tool_name; the executor records
-- dry-runs with a "_dry_run" suffix elsewhere in plan-aligned variants, but
-- v1 uses the same tool name for both. Distinguish by the result payload's
-- `mode` field when needed; here we just count all rows.
create or replace view public.v_audit_write_volume_7d
with (security_invoker = on)
as
select
  workspace_id,
  tool_name,
  count(*) as total_calls,
  sum(case when is_error then 1 else 0 end) as errors,
  round(avg(duration_ms)::numeric, 0) as avg_duration_ms
from public.audit_log
where executed_at > now() - interval '7 days'
  and tool_name in (
    'create_hubspot_object',
    'update_hubspot_object',
    'bulk_upsert_hubspot_objects'
  )
group by workspace_id, tool_name;
