-- =============================================================================
-- 0022_hubspot_connection_authorized_by.sql
--
-- Who authorized each HubSpot Portal connection, as reported by HubSpot's
-- token introspection (/oauth/v1/access-tokens: `user` + `user_id`). This is
-- the HubSpot user (normally a Super Admin of the Portal), not the app user.
-- Updated on every connect/reconnect. Shown in the Workspace "Portais HubSpot"
-- table as "conectado por".
--
-- hubspot_connections stays service-role only (RLS denies all to
-- authenticated/anon, see 0003); no policy change here.
-- =============================================================================

alter table public.hubspot_connections
  add column if not exists authorized_by_email text,
  add column if not exists authorized_by_hubspot_user_id text;

-- =============================================================================
-- End of migration 0022_hubspot_connection_authorized_by.sql
-- =============================================================================
