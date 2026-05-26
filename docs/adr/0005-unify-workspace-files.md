# ADR 0005 — Unify Workspace Files: single concept with optional Initiative location

**Status:** Accepted — 2026-05-25
**Supersedes:** ADR 0002 (Context Catalog scope = Workspace-wide) — on the *file-shape question only*. The scope decision of ADR 0002 (Catalog is Workspace-wide, with `initiative_status` exposed for recency weighting) is preserved verbatim. Only the "two file types" framing is rewritten.
**Context:** `improve-codebase-architecture` review on 2026-05-25. Triggered by side-by-side reading of `src/lib/workspace-context/` and `src/lib/initiative-files/`, which were ~90% textually identical (same MIME whitelist, same size cap, same orphan-cleanup pattern, same RLS predicate, same `Result`/`Error` union shape, even a verbatim `sanitizeForStorageKey` helper).

## Context

The original design (ADR 0001 + ADR 0002) introduced two file concepts:

- **Workspace Context File** — Client-wide, attached at the Workspace level, no category.
- **Initiative File** — scoped to one Initiative, classified by one of four semantic categories (`context`, `discovery`, `output`, `test-data`).

The two were modeled as different tables (`workspace_context_files`, `initiative_files`), different Supabase Storage buckets (`workspace-context`, `initiative-files`), and different modules (`src/lib/workspace-context/`, `src/lib/initiative-files/`). The Context Catalog query (chat system prompt) UNIONed the two and tagged each entry with its source.

In practice the two carried the **same access predicate** (`is_workspace_member(workspace_id)`), the **same MIME whitelist** (`ACCEPTED_MIMES` declared identically in both `types.ts`), the **same size cap** (`MAX_FILE_BYTES = 25MB`), the **same upload-then-metadata pattern with orphan-cleanup**, and **near-identical error unions**. The material differences were narrow:

- `initiative_id` (present on Initiative Files, absent on Workspace Context Files)
- `category` (required on Initiative Files, absent on Workspace Context Files)
- `description` (optional on Initiative Files, absent on Workspace Context Files)
- Storage path depth (`{ws}/{init}/{file}/{name}` vs `{ws}/{file}/{name}`)
- Bucket name

In the implementer's mental model — explicitly compared to the Claude Code file system during the design grilling — these are not two concepts. They are **one concept with location as an attribute**: a File lives somewhere in the Workspace, either at the Workspace root (`initiative_id IS NULL`) or under a specific Initiative (`initiative_id` set). The four categories apply equally at both locations.

ADR 0002 implicitly treated location as constitutive of the type ("Workspace Context File" vs "Initiative File" were different things). That framing produced parallel modules with shallow seams. This ADR collapses the framing.

## Decision

**Collapse Workspace Context File + Initiative File into a single domain concept: Workspace File.**

Schema (migration 0015):

```sql
CREATE TABLE workspace_files (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id  uuid NOT NULL REFERENCES workspaces(id)  ON DELETE CASCADE,
  initiative_id uuid          REFERENCES initiatives(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('context','discovery','output','test-data')),
  name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL,
  storage_path text NOT NULL UNIQUE,
  description text,
  uploaded_by uuid NOT NULL REFERENCES users(id),
  uploaded_at timestamptz NOT NULL DEFAULT now()
);
```

- `initiative_id` is nullable: `NULL` ⇒ Workspace-level File, set ⇒ Initiative-level File.
- `category` is required on every row (no longer Initiative-only). Legacy Workspace Context Files migrate with `category = 'context'` (matches their semantic — they were always source-of-truth inputs).
- The four-category enum is fixed in code. Per-Workspace customization is deferred until two clients ask for a different set.
- Invariant (app-enforced on insert, same shape as `tasks.workspace_id`): if `initiative_id` is set, `initiatives.workspace_id` must equal `workspace_files.workspace_id`.

Storage:

- Single bucket `workspace-files`.
- Path convention `{workspace_id}/{initiative_id ?? "_root"}/{file_id}/{filename}`. The `_root` literal is a visual placeholder for Workspace-level Files; RLS still reads `storage.foldername(name)[1]::uuid` against `is_workspace_member`.

Module:

- Single module `src/lib/workspace-files/` with four operations: `uploadFile`, `listFiles`, `readFile`, `deleteFile`.
- `uploadFile({ workspaceId, initiativeId?, category, ... })` — `initiativeId` omitted ⇒ Workspace-level.
- `listFiles({ workspaceId, filter? })` where `filter` is `{ kind: "workspace_level_only" } | { kind: "initiative"; initiativeId }`. Default (no filter) returns every File in the Workspace with a LEFT JOIN of `initiatives(name, status)`. Catalog assembly consumes this default; the Workspace page uses `workspace_level_only`; the Initiative page uses `initiative`.
- `readFile` and `deleteFile` are scope-agnostic — the row carries its own location.

Catalog:

- The Catalog continues to be Workspace-wide (**ADR 0002 decision preserved**).
- Catalog query becomes one SELECT on `workspace_files` with LEFT JOIN to `initiatives` instead of two queries UNIONed.
- All Catalog entries have **uniform shape**: `{ file_id, name, mime_type, size_bytes, category, initiative: { name, status } | null }`. Entries with `initiative === null` are Workspace-level Files; entries with `initiative` set carry the recency-weighting metadata ADR 0002 introduced.

Tool catalog:

- Claude tool **renamed** `read_workspace_context_file` → `read_workspace_file`. Persisted `tool_use` blocks in legacy test conversations referencing the old name become inert, which is acceptable given pre-prod state (see Alternative D).

CONTEXT.md vocabulary:

- `Workspace File` becomes the canonical term.
- `Workspace Context File` and `Initiative File` are marked `_Deprecated — see "Workspace File"_` in the glossary; their bodies stay so historical conversations and old ADRs remain readable.
- Operational invariants referencing `workspace_context_files`, `initiative_files`, `workspace-context` bucket, `initiative-files` bucket are rewritten to point at the unified table + bucket.

## Alternatives considered

**(A) Keep two separate modules, share implementation behind an internal seam (the original "Option B/C" of the design grilling).** Rejected. This was the first proposal from the architecture review — it preserved the dual external naming and consolidated only the implementation. The implementer pushed back: the dual naming was misleading because the working mental model is single ("a file in a folder"), not dual. Sharing implementation while keeping two interfaces would have left the duplication in the *concept*, even after removing it from code. The deletion test passed for the implementation only; it failed for the domain.

**(B) Single table but keep two distinct upload entrypoints in the public API.** Rejected for the same reason — the API would lie about the underlying shape, and callers would still need to learn two functions to do one thing.

**(C) Make `category` optional, with `NULL` ⇒ "uncategorized (Workspace-level)".** Rejected. The four categories already apply cleanly to Workspace-level Files (existing-business-rules is `context`; a workspace-wide audit report is `output`; a sample CSV is `test-data`). Making the column optional creates two code paths (categorized / uncategorized) and asymmetric Catalog entries — worse than always requiring it.

**(D) Keep `read_workspace_context_file` tool name for backward compatibility with persisted messages.** Rejected. Pre-prod state means persisted test conversations are disposable. Carrying the old name forward would lock deprecated vocabulary into the tool catalog indefinitely. Conscious break.

**(E) Per-Workspace customizable category set.** Deferred. Today's four categories are sufficient. Trigger: two clients request different category sets, OR a single client asks for a fifth category and the four cannot stretch to fit.

## Token cost analysis

ADR 0002's analysis (Catalog size at 30 × 10 ⇒ ~7.5 KB, 80 × 15 ⇒ ~180 KB) carries over. The unification does **not** change Catalog volume — it changes the shape of each entry, not the count. The pgvector arrival trigger (~500 entries / ~80 KB) is unchanged.

## Consequences

- **Migration cost is real but bounded.** One SQL migration (new table + INSERT FROM legacy + RLS + indexes), one Storage script (copy blobs to new bucket; `psql`-side `storage.move` is not available, so the script uses the Storage Admin API), one cleanup migration (DROP old tables), manual bucket deletion. Single PR. Volume is low — pre-prod test data only.
- **Catalog query simplifies.** [src/app/api/tasks/[taskId]/messages/route.ts](src/app/api/tasks/[taskId]/messages/route.ts) drops from two queries (`bundle.contextFiles` + separate `initiative_files` join) to one (the bundle carries everything). One round-trip removed from the chat critical path.
- **RAG roadmap simplifies.** The deferred `workspace_content_chunks` table now references `file_id` against `workspace_files`, instead of needing a polymorphic reference or a discriminator column. The roadmap text in CONTEXT.md updates `context_file_id` → `file_id`.
- **Tool name break.** Conversations persisted before this PR reference `read_workspace_context_file`. Replaying them is broken. Acceptable per Alternative D.
- **UI affordance change.** Workspace-page upload form now exposes the category dropdown (previously Initiative-only). The default selection is `context`, matching legacy behavior — no extra clicks for the common case.
- **Workspace-page rendering of mixed Workspace + Initiative Files is out of scope.** The Workspace page continues to show only `initiative_id IS NULL` Files. Two roadmap options for richer presentation — grouped by Initiative on the same page, or a dedicated "All files" view — go to `backlog.md` for arrival-triggered decision.
- **ADR 0002 stays in the repo.** Status header changes to `Superseded by ADR 0005 — file-shape only; scope decision preserved`. Body remains intact so the historical reasoning and the token-cost table are recoverable.

## Reversibility

Reversing this decision would require:
1. Re-introducing two tables and two buckets (a migration that splits `workspace_files` by `initiative_id IS NULL`).
2. Re-introducing two modules.
3. Renaming the tool back.
4. Updating Catalog assembly to UNION again.

Mechanical and bounded. The cost is the same as doing the unification was — there is no data lost in either direction. The bigger risk is **conceptual reversion** (re-introducing the dual mental model), which would require re-grilling the question and producing a successor ADR; this ADR records the reasoning so that conversation has a starting point.
