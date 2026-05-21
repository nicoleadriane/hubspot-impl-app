-- =============================================================================
-- 0013_per_task_model_preference.sql
--
-- Per-Initiative provider + per-Task model preference. Revises D-PV4 of the
-- multi-provider plan (which had locked per-Workspace) — see ADR 0003 for the
-- full rationale.
--
--   Initiative
--     preferred_provider text NOT NULL DEFAULT 'anthropic'
--       Locks which Chat Provider every Task under this Initiative uses.
--       Switching provider mid-Initiative is allowed but warned in the UI —
--       persona drift between Anthropic and Ollama is the original concern
--       D-PV4 raised. Tasks under the changed Initiative keep their
--       preferred_model row value, but resolution falls back to default_model
--       (or provider default) when that value is incompatible with the new
--       provider — lazy fallback, no cascade clear.
--
--     default_model text NULL
--       Default model new Tasks inherit when created inside this Initiative.
--       Null = fall back to provider's hardcoded default (Sonnet 4.6 for
--       Anthropic).
--
--   Task
--     preferred_model text NULL
--       Per-Task override. Null = inherit from the parent Initiative's
--       default_model, which itself falls through to provider default.
--
-- Resolution chain (in code):
--   provider = task.initiative.preferred_provider
--   model    = task.preferred_model
--           ?? task.initiative.default_model
--           ?? defaultModel(provider)
--
-- Model name is loose text — no CHECK constraint. The validation surface is
-- the chat loop, which catches drift (e.g., 'claude-opus-4-7' set on a Task
-- whose Initiative is now Ollama) and falls back silently.
-- =============================================================================

alter table public.initiatives
  add column preferred_provider text not null default 'anthropic',
  add column default_model text;

-- Provider is one of a small enum. CHECK in lieu of a separate enum type so
-- adding a provider later is just a one-line alter on the constraint.
alter table public.initiatives
  add constraint initiatives_preferred_provider_check
  check (preferred_provider in ('anthropic', 'ollama'));

alter table public.tasks
  add column preferred_model text;
