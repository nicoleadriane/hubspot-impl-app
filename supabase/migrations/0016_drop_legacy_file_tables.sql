-- =============================================================================
-- 0016_drop_legacy_file_tables.sql
--
-- Cleanup migration paired with 0015 (ADR 0005). Drops the legacy
-- workspace_context_files + initiative_files tables and their storage RLS
-- policies, then leaves the legacy buckets `workspace-context` and
-- `initiative-files` to be deleted manually via Supabase Studio (the storage
-- API does not expose bucket deletion through SQL).
--
-- !! PREREQUISITES — DO NOT APPLY THIS MIGRATION UNTIL ALL HOLD:
--   1. Migration 0015 has been applied.
--   2. scripts/migrate-workspace-files-storage.ts has run with --apply and
--      reported zero failures.
--   3. The app code has been deployed and verified to read from
--      `workspace_files` + the `workspace-files` bucket (no callers are
--      still pointing at the legacy tables/buckets).
--   4. A backup snapshot exists (Supabase Studio → Database → Backups).
--
-- This migration is destructive. The companion 0015 INSERT FROM logic copied
-- every legacy row into `workspace_files`, so dropping the source tables is
-- safe once the data is verified to be present and the app is using the new
-- path. But there is no in-migration rollback once the DROPs execute.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Drop storage RLS policies for the legacy buckets. Required before the
--    buckets themselves are deleted (manually) — otherwise the rules linger
--    against orphan bucket ids.
-- -----------------------------------------------------------------------------
drop policy if exists "ws_ctx_select" on storage.objects;
drop policy if exists "ws_ctx_insert" on storage.objects;
drop policy if exists "ws_ctx_delete" on storage.objects;

drop policy if exists "if_storage_select" on storage.objects;
drop policy if exists "if_storage_insert" on storage.objects;
drop policy if exists "if_storage_delete" on storage.objects;


-- -----------------------------------------------------------------------------
-- 2. Drop the metadata tables. CASCADE handles the FK from
--    workspaces.context_updated_by_message_id is unrelated; the only inbound
--    FK on these tables is users.id (uploaded_by), which CASCADE does not
--    need to traverse — DROP TABLE alone suffices.
-- -----------------------------------------------------------------------------
drop table if exists public.workspace_context_files;
drop table if exists public.initiative_files;


-- -----------------------------------------------------------------------------
-- 3. Manual follow-up (NOT in this migration):
--    Open Supabase Studio → Storage → delete buckets `workspace-context` and
--    `initiative-files`. Doing this in SQL would require an undocumented
--    storage.buckets DELETE; Studio is the supported path.
-- -----------------------------------------------------------------------------


-- =============================================================================
-- End of migration 0016_drop_legacy_file_tables.sql
-- =============================================================================
