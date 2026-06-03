-- =============================================================================
-- 0020_task_target_hubspot_portal.sql
--
-- A delivery/chat needs its own target HubSpot portal. Initiatives still carry
-- an initial/default portal, but every Task may operate against production or a
-- sandbox connected to the same client/workspace.
-- =============================================================================

alter table public.tasks
  add column if not exists hubspot_connection_id uuid
    references public.hubspot_connections(id) on delete set null;

update public.tasks t
set hubspot_connection_id = i.hubspot_connection_id
from public.initiatives i
where i.id = t.initiative_id
  and t.hubspot_connection_id is null
  and i.hubspot_connection_id is not null;

create index if not exists idx_tasks_hubspot_connection_id
  on public.tasks(hubspot_connection_id);

create or replace function public.ensure_task_hubspot_connection_scope()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  initiative_workspace_id uuid;
  connection_workspace_id uuid;
begin
  select i.workspace_id
  into initiative_workspace_id
  from public.initiatives i
  where i.id = new.initiative_id;

  if initiative_workspace_id is null then
    raise exception 'Initiative % not found', new.initiative_id;
  end if;

  if initiative_workspace_id <> new.workspace_id then
    raise exception 'Task workspace % does not match initiative workspace %',
      new.workspace_id, initiative_workspace_id;
  end if;

  if new.hubspot_connection_id is null then
    return new;
  end if;

  select hc.workspace_id
  into connection_workspace_id
  from public.hubspot_connections hc
  where hc.id = new.hubspot_connection_id;

  if connection_workspace_id is null then
    raise exception 'HubSpot connection % not found', new.hubspot_connection_id;
  end if;

  if connection_workspace_id <> new.workspace_id then
    raise exception 'HubSpot connection % belongs to workspace %, not %',
      new.hubspot_connection_id, connection_workspace_id, new.workspace_id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_tasks_hubspot_connection_scope on public.tasks;
create trigger trg_tasks_hubspot_connection_scope
  before insert or update of workspace_id, initiative_id, hubspot_connection_id on public.tasks
  for each row execute function public.ensure_task_hubspot_connection_scope();

alter table public.pending_write_approvals
  add column if not exists hubspot_connection_id uuid
    references public.hubspot_connections(id) on delete cascade;

create index if not exists idx_pending_write_approvals_hubspot_connection_id
  on public.pending_write_approvals(hubspot_connection_id);

-- End of migration 0020_task_target_hubspot_portal.sql
