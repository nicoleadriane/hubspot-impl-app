-- =============================================================================
-- 0010_task_cost_tracking.sql
--
-- Cost-visibility column on claude_usage_metrics + aggregated view per task.
-- PR 13. Independent of multi-provider work (PRs 14+) so this can ship to
-- main alone if desired.
--
-- numeric(20, 6) holds micro-USD precision (6 decimal places of USD).
-- 14 digits before the decimal accommodates pricing through approximately
-- 99,999,999,999,999 micro-USD per row ($99.9M) — far past any conceivable
-- single-turn cost.
-- =============================================================================

alter table public.claude_usage_metrics
  add column cost_micro_usd numeric(20, 6) not null default 0;

-- v_task_costs aggregates token usage and cost per task. security_invoker
-- means workspace members reading the view see only their own workspaces
-- (the RLS on the underlying claude_usage_metrics table does the gating).
create or replace view public.v_task_costs
with (security_invoker = on)
as
select
  task_id,
  workspace_id,
  count(*) as calls,
  sum(cost_micro_usd) as total_cost_micro_usd,
  sum(input_tokens) as total_input_tokens,
  sum(output_tokens) as total_output_tokens,
  sum(cache_creation_input_tokens) as total_cache_creation_tokens,
  sum(cache_read_input_tokens) as total_cache_read_tokens,
  max(created_at) as last_used_at
from public.claude_usage_metrics
where task_id is not null
group by task_id, workspace_id;
