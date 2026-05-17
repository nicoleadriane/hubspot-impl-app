-- =============================================================================
-- 0007_anthropic_file_id_cache.sql
--
-- Cache for Anthropic Files API uploads. When read_workspace_context_file
-- dispatches a PDF or XLSX to the Anthropic Files API, the returned file_id
-- is cached here so subsequent reads of the same blob reuse it instead of
-- re-uploading.
--
-- Lazy-populated on first read of qualifying MIME types. No TTL in v1;
-- Anthropic does not document expiration for stored files. Revisit if
-- "file not found" errors start appearing in production.
-- =============================================================================


alter table public.workspace_context_files
  add column anthropic_file_id text,
  add column anthropic_uploaded_at timestamptz;
