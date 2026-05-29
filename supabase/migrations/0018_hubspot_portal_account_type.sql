-- =============================================================================
-- 0018_hubspot_portal_account_type.sql
--
-- Store HubSpot Account Information API metadata on each connected portal.
-- account_type is the raw HubSpot enum; portal_type is our normalized product
-- classification used by UI and later write-approval policy.
-- =============================================================================

alter table public.hubspot_connections
  add column if not exists account_type text,
  add column if not exists portal_type text not null default 'unknown',
  add column if not exists data_hosting_location text,
  add column if not exists ui_domain text;

alter table public.hubspot_connections
  drop constraint if exists hubspot_connections_portal_type_check;

alter table public.hubspot_connections
  add constraint hubspot_connections_portal_type_check
  check (portal_type in ('production', 'sandbox', 'developer_test', 'app_developer', 'unknown'));

-- =============================================================================
-- End of migration 0018_hubspot_portal_account_type.sql
-- =============================================================================
