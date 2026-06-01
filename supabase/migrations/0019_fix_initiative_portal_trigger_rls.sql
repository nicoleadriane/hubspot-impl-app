-- =============================================================================
-- 0019_fix_initiative_portal_trigger_rls.sql
--
-- The Initiative -> HubSpot portal validation trigger reads
-- hubspot_connections, a table intentionally hidden from authenticated roles
-- by RLS because it stores encrypted OAuth tokens.
--
-- As a caller-role trigger, that lookup returned no rows and raised
-- "HubSpot connection ... not found" even when the portal existed. Run the
-- trigger function as SECURITY DEFINER so it can validate the FK workspace
-- invariant while still exposing no token data to the caller.
-- =============================================================================

create or replace function public.ensure_initiative_hubspot_connection_workspace()
returns trigger
language plpgsql
security definer
set search_path = public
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

-- =============================================================================
-- End of migration 0019_fix_initiative_portal_trigger_rls.sql
-- =============================================================================
