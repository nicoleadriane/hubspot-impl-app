-- =============================================================================
-- 0017_multiportal_base.sql
--
-- Base support for multiple HubSpot portals per Workspace.
--
-- Before this migration, hubspot_connections.workspace_id was UNIQUE, which
-- encoded "one HubSpot portal per workspace". The SaaS target model is:
--
--   Workspace
--     └── HubSpot Connection / Portal (many)
--           └── Initiative (many)
--                 └── Task / Chat (many)
--
-- This migration keeps existing data working by marking the current connection
-- as the default portal and backfilling all existing initiatives to it.
-- =============================================================================

-- 1. hubspot_connections becomes "many per workspace".
alter table public.hubspot_connections
  drop constraint if exists hubspot_connections_workspace_id_key;

alter table public.hubspot_connections
  add column if not exists display_name text,
  add column if not exists is_default boolean not null default false;

update public.hubspot_connections
set is_default = true
where is_default = false;

create unique index if not exists idx_hubspot_connections_workspace_hub
  on public.hubspot_connections(workspace_id, hub_id);

create unique index if not exists idx_hubspot_connections_one_default
  on public.hubspot_connections(workspace_id)
  where is_default;

create index if not exists idx_hubspot_connections_workspace
  on public.hubspot_connections(workspace_id);

-- 2. Initiatives attach to the HubSpot portal they operate against.
alter table public.initiatives
  add column if not exists hubspot_connection_id uuid
    references public.hubspot_connections(id) on delete set null;

update public.initiatives i
set hubspot_connection_id = c.id
from (
  select distinct on (workspace_id)
    id,
    workspace_id
  from public.hubspot_connections
  order by workspace_id, is_default desc, created_at asc
) c
where i.workspace_id = c.workspace_id
  and i.hubspot_connection_id is null;

create index if not exists idx_initiatives_hubspot_connection_id
  on public.initiatives(hubspot_connection_id);

-- 3. Guard denormalized workspace_id: the Initiative's portal must belong to
--    the same Workspace. Keeping workspace_id on initiatives preserves the
--    existing RLS shape and query ergonomics.
create or replace function public.ensure_initiative_hubspot_connection_workspace()
returns trigger
language plpgsql
as $$
declare
  connection_workspace_id uuid;
begin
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
    raise exception 'Initiative workspace_id (%) must match HubSpot connection workspace_id (%)',
      new.workspace_id,
      connection_workspace_id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_initiatives_hubspot_connection_workspace on public.initiatives;
create trigger trg_initiatives_hubspot_connection_workspace
  before insert or update of workspace_id, hubspot_connection_id on public.initiatives
  for each row execute function public.ensure_initiative_hubspot_connection_workspace();

-- =============================================================================
-- End of migration 0017_multiportal_base.sql
-- =============================================================================
