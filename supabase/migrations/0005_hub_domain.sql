-- =============================================================================
-- 0005_hub_domain.sql
--
-- Add hub_domain (e.g. "myaccount.hubspot.com") to hubspot_connections so the
-- UI can show a human-readable portal identifier instead of the numeric hub_id.
-- Populated from the OAuth introspection response (hub_domain field) at
-- connect time and at every successful token refresh.
--
-- Nullable on purpose: existing rows pre-date this column. They get backfilled
-- naturally on the next refresh, or stay null until the user reconnects.
-- =============================================================================

alter table public.hubspot_connections
  add column hub_domain text;
