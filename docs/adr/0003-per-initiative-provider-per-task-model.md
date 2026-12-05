# ADR 0003 — Per-Initiative provider + Per-Task model

**Status:** Accepted — 2026-05-21
**Context:** Multi-provider plan PR 16 grilling. Revises D-PV4 of `~/.claude/plans/fizzy-wibbling-lampson.md`.

## Context

The multi-provider plan (PR 13–17) introduced the provider adapter seam so the app can run the chat loop on Anthropic or Ollama interchangeably. ADR 0007 (originally numbered 0004; renumbered because 0004 was already taken by the auth-seam ADR) now names the technical contract as `ProviderAdapter` (`ChatProvider` remains a backwards-compatible alias). D-PV4 of that plan locked the **Model Preference** at the **Workspace** level: one provider + one model per Workspace, switching would invalidate cache but every Task inside followed the Workspace's choice.

When implementing PR 16, the user pushed back: per-Workspace is too coarse for the actual working pattern. Real Client work mixes complexity levels — some Tasks are simple HubSpot lookups that suit Sonnet 4.6 (or even Haiku); a single audit/migration Task inside the same Client demands Opus 4.7 reasoning; an experimental Initiative might run on self-hosted Ollama while a compliance-sensitive one stays on Anthropic. Forcing one Workspace = one (provider, model) tuple meant either upgrading the whole Workspace to Opus (3× cost on every Task) or fragmenting Clients into multiple Workspaces just to vary the model.

D-PV4's underlying concern was **persona drift mid-conversation when switching between Claude and Ollama** — open-weight 7–12B models have weaker persona fidelity than Anthropic frontier models, so alternating mid-Task would produce visibly inconsistent assistant turns. This concern is **real but narrow**: it applies to cross-provider switching, not to Sonnet ↔ Opus inside Anthropic where persona format is identical.

## Decision

**Provider lives at the Initiative level. Model lives at both the Initiative level (default) and the Task level (override).**

Schema (migration 0013):

```sql
ALTER TABLE initiatives
  ADD COLUMN preferred_provider text NOT NULL DEFAULT 'anthropic'
    CHECK (preferred_provider IN ('anthropic', 'ollama')),
  ADD COLUMN default_model text;

ALTER TABLE tasks
  ADD COLUMN preferred_model text;
```

Migration 0021 later expanded the provider CHECK to include future managed
providers:

```sql
CHECK (preferred_provider IN ('anthropic', 'ollama', 'bedrock', 'vertex'))
```

The schema enum is intentionally ahead of runtime availability. The app-level
registry (`PROVIDER_AVAILABLE`) remains the gate for whether a provider can be
selected or executed.

Resolution chain (in `src/lib/claude/providers/resolveModel`):

```
provider = initiative.preferred_provider
model    = task.preferred_model
        ?? initiative.default_model
        ?? defaultModel(provider)
```

If `initiative.preferred_provider` is known but currently unavailable, the
resolver falls back to Anthropic so a future-provider row cannot crash the chat
loop before its adapter is shipped.

UX:

- **Initiative creation + Visão Geral**: dropdowns for `Provider` (locked CHECK enum) and `Modelo padrão` (filtered by provider). Switching provider on an existing Initiative opens a confirmation modal listing the four real impacts on child Tasks (override ignored, history preserved, capability gaps, tool-call reliability).
- **Task creation**: dropdown for `Modelo`, options filtered by the Initiative's current provider, default selection is "Herdar da iniciativa".
- **Chat header (mid-conversation)**: inline `Modelo` selector next to the status badge. Switching mid-Task is permitted — the next turn uses the new model. Within the same provider this is free; cross-provider isn't reachable from this control because the Initiative locks the provider.

## Alternatives considered

**(A) Per-Workspace (D-PV4 original).** One provider + one model per Workspace. Rejected because it forces either Opus-everywhere costs or Workspace-fragmentation for the realistic case of "this Client mostly runs Sonnet but this one audit Task needs Opus".

**(B) Pure per-Task — provider + model both at Task level.** Maximum granularity. Rejected because (i) D-PV4's persona-drift concern applies when a Task could mix Anthropic and Ollama turns — Task is too narrow a unit to guarantee provider stability across all its turns, especially if mid-Task switching is allowed; (ii) Initiative is a more natural commitment boundary for provider choice ("this whole migration runs on Ollama").

**(C) Per-Initiative provider + per-Initiative model (no Task override).** Provider and model both at Initiative. Rejected because it loses the use case of "this single audit Task needs Opus" inside an otherwise-Sonnet Initiative — forcing an Initiative split just to vary the model is the same fragmentation pain (A) had, scaled down one level.

**(D) Chosen.** Provider at Initiative (matches the commitment boundary, contains the persona-drift risk), model at Task (allows fine-grained Sonnet ↔ Opus within a coherent Initiative).

## Lazy fallback on Initiative provider change

When a user switches `initiatives.preferred_provider` (e.g., Anthropic → Ollama), child Tasks with `preferred_model = 'claude-opus-4-7'` retain that value — but the resolver detects the mismatch (`'claude-opus-4-7'` isn't in Ollama's model catalog) and silently falls through to `initiative.default_model`, then to the provider default.

Three alternatives were on the table:

- **Cascade clear** — server action wipes `tasks.preferred_model = NULL` on every child Task when provider changes. Rejected because it destroys recorded intent: `preferred_model = 'opus-4-7'` on a Task meant "this Task needs Opus" — silently erasing that signal makes the user lose information when they switch back later.
- **Block the change** — UI rejects the provider switch until all Tasks have their override cleared. Rejected as over-rigid for a rare operation done by one operator.
- **Lazy fallback — chosen.** Resolver tolerates drift at request time. Recorded intent stays on the row; if the user switches back to the original provider, the Task's `preferred_model` springs back into effect.

This pairs with the alert modal: the user **sees** the impact before confirming the provider change, then the system tolerates the drift silently after. Behavior matches the rest of the app's "tolerate drift, surface intent" pattern (e.g., `requireInitiativeMember` collapsing `not_found` and `forbidden` to avoid leaking ID existence).

## Cache implications

Anthropic prompt cache is keyed by model — Sonnet and Opus have separate cache buckets within the same Anthropic Console workspace. Per-Task model means:

- Two Tasks in the same Initiative using different Anthropic models build independent caches in their respective buckets. M1 + M2 markers (persona + tools, byte-stable) are still **shared across all Tasks using the same model**, since they're identical content. M3 (workspace + task block) varies per Task and was never widely cached anyway.
- Switching a Task mid-conversation from Sonnet to Opus pays one extra `cache_creation` on the Opus bucket. No history is lost; the model just reads existing history and answers fresh.
- Ollama is self-hosted, no token cost, no cache concept — moot.

No cache degradation worth designing around. The locked per-Workspace decision in D-PV4 implied "all Tasks share cache" but in practice Anthropic's model-keyed cache already gives us that benefit within each model bucket regardless of how many Workspaces use it.

## Consequences

- The chat loop's provider/model selection moves from hardcoded `getProvider("anthropic")` in `chat.ts:73` to a `resolveModel({initiative, task})` call in the API route (`POST /api/tasks/[taskId]/messages`), which passes the resolved `(provider, model)` tuple into `runChatLoop`.
- Initiative creation/edit and Task creation/edit forms grow new dropdowns. The mid-conversation chat header gains an inline model selector.
- Server actions for both create + update on Initiative and Task validate the `(provider, model)` pair against the catalog (`isModelValidForProvider`). Lazy fallback is **for cross-Initiative drift after a provider switch**, not for user-driven mismatches at submit time.
- A new term, **Model Preference**, lives in CONTEXT.md to describe the resolution chain. The existing **Chat Provider** entry is unchanged.
- Initiative gains two columns in the glossary entry: `preferred_provider`, `default_model`. Task gains `preferred_model`.

## Reversibility

Reversing to (A) Per-Workspace would require a migration moving `preferred_provider` + `default_model` from `initiatives` to `workspaces`, dropping `tasks.preferred_model`, and collapsing the UI. Data-lossy (per-Task and per-Initiative intent is destroyed). Not free, but not catastrophic — the data is recoverable by Workspace-grouping the current Initiatives' values and picking a winner.

Reversing to (B) Pure per-Task would be additive — drop the Initiative columns, move them to Task. Data-lossy in the opposite direction (per-Initiative default disappears).

The chosen design is the most defensible — it splits provider and model along their natural commitment boundaries — but the door is open either way if usage reveals a different pattern is right.
