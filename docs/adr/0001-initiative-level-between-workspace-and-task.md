# ADR 0001 — Introduce Initiative level between Workspace and Task

**Status:** Accepted — 2026-05-19
**Context:** Grilling session preparing the workspace-deepening PR (post-PR 14, pre-PR 15).

## Context

The current hierarchy is two levels: `Workspace` (one per Client) → `Task` (one Claude conversation). Workspace Context Files are a flat list shared by every Task in the Workspace.

This shape models the operational pattern of "open a Workspace per Client, then run focused Claude conversations". It does not model the way real consulting work is structured for a Client. Looking at the implementer's existing pre-app workflow (the ZOOP folder structure documented in `STRUCTURE.md` from her external consulting repo), a single Client simultaneously hosts:

- A large multi-week implementation (e.g. `reavaliacao-de-proposta/`) with three phases (discovery → impact → plan), separated input/investigation/output folders, and many sub-tasks numbered inside.
- A weekly task pack (e.g. `zoop-weekly-2026-05-13/`) extracted from one meeting, containing many small numbered tasks.
- One-off scripts (e.g. `upload_leads/`).

All of these coexist under one Client. None of them fit cleanly into "one Task" (too big, multiple conversations, distinct phases), and none of them are big enough to be "one Workspace" (the Client owns multiple in parallel).

## Decision

Introduce a new domain concept **Initiative** between Workspace and Task.

- A Workspace has many Initiatives.
- An Initiative has one-or-more Tasks.
- An Initiative is **size-neutral**: it may host a single quick Task (replacing what would have been a top-level Task in the old model) or many Tasks spread across phases over weeks.

Code identifier: `Initiative` (table `initiatives`, predicate `is_initiative_member`, route segment `/initiatives/`).
UI label in pt-BR: "Iniciativa".

## Alternatives considered

**(A) Keep flat — give Task sub-structure (phases, sub-folders).** Rejected: forces Task to mean both "a short focused conversation" and "a multi-week project". Conflicts with the glossary entry for Task ("a unit of implementation work … one Claude conversation"). Single conversation across three phases degrades cache effectiveness and pollutes context.

**(B) Introduce Initiative.** Chosen.

**(C) Keep flat, use Tags/Labels on Tasks.** Rejected: loses the semantic separation between input (`context/`), investigation (`discovery/`), and output (`output/`) that is central to the ZOOP method. Free-text grouping scales poorly — `discovery/raw/` becomes noise when mixed with deliverables.

## Naming trade-off

Considered: `Project`, `Initiative`, `Frente`, `Demanda`, `Engagement`, `Workstream`, `Trabalho`.

- `Project` was rejected because the existing `Workspace` glossary entry already lists it as `_Avoid_`, and because the user prefers a term that fits both small one-off work and large multi-week work — `Project` connotes the latter only.
- `Initiative` was chosen for size-neutrality (matches OKR usage where Initiatives can be any size) and zero collision with the existing glossary.
- `Frente` (consulting-flavored pt-BR) was the runner-up; if the label feels off in production usage, swapping the visual string is trivial since UI labels are decoupled from the code identifier.

## Consequences

- New table `initiatives` and migration. Tasks gain `initiative_id FK` and lose direct `workspace_id` (derived through Initiative).
- New RLS predicate `is_initiative_member(_initiative_id)` mirroring the chain `is_workspace_member(initiative.workspace_id)`.
- `Workspace Bundle` shape stays unchanged at the Workspace level; a new `Initiative Bundle` may emerge to carry per-Initiative scope.
- Existing Workspaces in development will need a backfill: every existing Task gets a default Initiative inside its Workspace. Production has no users yet, so this is a development-time concern only.
- The hierarchy now mirrors a deliverable-based WBS (PMBOK 7): Workspace = Portfolio of work for one Client, Initiative ≈ Project, Task ≈ Work Package.

## Reversibility

Cheap to undo at this moment (no production data, no Initiative code yet). Cost of reversal scales linearly with code that lands on top of this decision. After the migration ships and real Initiatives exist in production, reversal becomes a destructive data migration — treat this as load-bearing from PR onwards.

Renaming `Initiative` → another code identifier later is a moderate refactor (rename migration + global find/replace). Renaming the UI label "Iniciativa" → another pt-BR term is trivial since labels are isolated from the code identifier.

## Implementation lesson (applying 0011)

The migration plan called for `TRUNCATE messages CASCADE; TRUNCATE tasks CASCADE` to reset smoke-test data. The blast radius was incorrectly assumed to be bounded by `ON DELETE` clauses on inbound FKs. **It is not.** Postgres `TRUNCATE … CASCADE` truncates any table holding an inbound FK to the target, regardless of `ON DELETE SET NULL` / `NO ACTION`. The `workspaces.context_updated_by_message_id REFERENCES messages` FK (introduced in `0008_task_slice.sql`) chained the truncate through `workspaces` and from there into every Workspace-child table — `workspace_members`, `hubspot_connections`, `workspace_context_files`, `workspace_rate_limits`, and back into `tasks`.

Outcome: smoke-test HubSpot Connections (OAuth tokens) and Workspace Context Files metadata were lost. Storage blobs survived (TRUNCATE does not touch object storage) and required a cleanup script for orphans.

Captured as an invariant in CONTEXT.md ("Operational invariants" section). Future migrations that reset specific tables should either map all inbound FKs explicitly before using TRUNCATE, or use `DELETE FROM …` (which honors `ON DELETE` clauses).
