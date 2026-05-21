-- =============================================================================
-- 0012_initiative_files_anthropic_cache.sql
--
-- Parity with workspace_context_files (migration 0007). When the read tool
-- dispatches a PDF/XLSX from an Initiative File to the Anthropic Files API,
-- the returned file_id is now cached on the row instead of re-uploading on
-- every read.
--
-- Lazy-populated on first read of qualifying MIME types. Same no-TTL stance
-- as 0007; revisit only if "file not found" errors appear in production.
-- =============================================================================


alter table public.initiative_files
  add column anthropic_file_id text,
  add column anthropic_uploaded_at timestamptz;
