-- =============================================================================
-- 0021_provider_registry_bedrock_vertex.sql
--
-- Prepare the Initiative provider enum for future Bedrock and Vertex AI
-- adapters. Runtime availability remains controlled in the application
-- registry (`PROVIDER_AVAILABLE`); this migration only makes the database
-- schema ready for those provider ids.
-- =============================================================================

alter table public.initiatives
  drop constraint if exists initiatives_preferred_provider_check;

alter table public.initiatives
  add constraint initiatives_preferred_provider_check
  check (preferred_provider in ('anthropic', 'ollama', 'bedrock', 'vertex'));
