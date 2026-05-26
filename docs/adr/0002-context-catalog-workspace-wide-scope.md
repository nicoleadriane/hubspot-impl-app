# ADR 0002 — Context Catalog scope = Workspace-wide

**Status:** Superseded by [ADR 0005](0005-unify-workspace-files.md) on 2026-05-25 — on the *file-shape question only*. The scope decision below (Catalog is Workspace-wide, with `initiative_status` exposed for recency weighting) is preserved verbatim by ADR 0005. Only the "Workspace Context File vs Initiative File" framing is rewritten. Body kept for historical reasoning and the token-cost analysis.
**Originally accepted:** 2026-05-19
**Context:** Grilling session for the Initiative-level introduction (paired with ADR 0001).

## Context

ADR 0001 introduces the **Initiative** level between Workspace and Task, with **Initiative Files** scoped to each Initiative under four semantic categories (`context`, `discovery`, `output`, `test-data`).

This raises a separate question, distinct from where files are stored: **which files does Claude see in the Context Catalog of a given Task's conversation?**

The default assumption — Claude sees only the files of the Initiative the Task belongs to (plus the Workspace Context Files) — fits the structural model cleanly but breaks the user's stated working pattern. Real consulting work on a Client carries institutional memory across Initiatives: the implementer remembers that "we did this kind of upload last year" or "the custom card we built 8 months ago looked like X". When the same Client comes back with a related ask, the previous Initiative's deliverables become input for the new one.

## Decision

The **Context Catalog of every Task spans the union of all files in the Workspace**: Workspace Context Files plus every Initiative File of every Initiative in the Workspace, regardless of which Initiative owns the Task.

Each Catalog entry is tagged with metadata: `{initiative_name, initiative_status, category, file_name, file_description}`. Claude reads this list and decides which files to load via `read_initiative_file` (renamed/generalized from `read_workspace_context_file`).

Initiative status (`open` / `done` / `archived`) is exposed in the Catalog so Claude can weight recency and active context appropriately — recent work in an `open` Initiative is usually more relevant than archived history, but archived files remain visible because they often hold the "how did we solve this last time" reference.

## Alternatives considered

**(A) Isolated per-Initiative.** Catalog sees only the current Initiative's files + Workspace Context Files. Rejected because the implementer's working pattern explicitly relies on cross-Initiative recall ("upload de leads last year"; "custom card from 8 months ago"). Forcing the user to re-upload or re-explain past work defeats the purpose of using the app.

**(B) Default scoped to Initiative, with a search tool for cross-Initiative discovery (e.g. `search_workspace_files({ query })`).** Rejected because it transfers the discovery burden to Claude: the model has to remember to call the search tool, which smaller models often forget. Institutional memory must be **passive** — present in the Catalog from turn 1, not earned through a tool call.

**(C) Workspace-wide always.** Chosen.

## Token cost analysis

A Catalog entry is roughly `{initiative_name, status, category, file_name, description}` — about 150 characters. Realistic Workspace volumes:

| Initiatives | Files per Initiative | Total entries | Catalog size |
|---|---|---|---|
| 5 | 10 | 50 | ~7.5 KB |
| 30 | 10 | 300 | ~45 KB |
| 80 | 15 | 1,200 | ~180 KB |

The 30 × 10 case (a Client that has been active for ~1 year of consulting work) fits comfortably in the cached system prompt block M3 without noticeable cost impact. The 80 × 15 case (5+ years of active Client work) starts pressing on context budget and is the natural **arrival trigger for RAG** — pre-existing in the v1.5 roadmap (see CONTEXT.md "Roadmap"), implemented via `pgvector` over file names+descriptions, replacing the full list with semantic top-k.

The arrival trigger is concrete: when any single Workspace's Catalog crosses ~500 entries or ~80 KB, switch that Workspace to RAG-backed Catalog automatically.

## Consequences

- The system prompt builder reads files from a Workspace-scoped query (joining `initiatives` and `initiative_files`) rather than from a single-Initiative query. The `workspace_id` join key is already in `Workspace Bundle`.
- Catalog entries carry status + category metadata. UI may also surface these (e.g., grouping Initiative Files in the Catalog rendering).
- File-read tool generalizes: `read_initiative_file({ initiative_id, file_id })` instead of inferring scope. The Claude prompt instructs the model to look at category + status before deciding to read — old `output/` files from `done` Initiatives are reference-grade, not active.
- Reading a file from a `done` or `archived` Initiative is allowed without restriction; only the Catalog metadata hints at its lifecycle status.
- Workspace Context Files (Client-wide) and Initiative Files (Initiative-scoped) remain separate tables — the Catalog union happens at read time, not at storage time.

## Reversibility

Reversing to (A) Isolated is a refactor of the system prompt builder + the file-read tool — straightforward, no data migration. Reversing to (B) Default + search tool would also be a builder refactor plus adding the search tool — similar effort. The decision is reversible at any time without data loss; the cost is only the code/UX work.

The pgvector path (arrival-triggered RAG) is **additive** to this decision — it changes how the Catalog is computed, not what it covers. No conflict.
