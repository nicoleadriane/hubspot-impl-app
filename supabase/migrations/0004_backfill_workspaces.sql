-- =============================================================================
-- 0004_backfill_workspaces.sql
--
-- One-time backfill for Clients created before migration 0003 introduced the
-- trg_clients_create_workspace trigger. Idempotent — re-running this against
-- a fully-triggered table is a no-op.
-- =============================================================================

insert into public.workspaces (client_id, name, created_by)
select c.id, c.name, c.created_by
from public.clients c
where not exists (
  select 1 from public.workspaces w where w.client_id = c.id
);
