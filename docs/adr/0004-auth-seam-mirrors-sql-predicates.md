# ADR 0004 — Auth seam mirrors SQL predicates 1:1

**Status:** Accepted — 2026-05-24
**Context:** `improve-codebase-architecture` review on 2026-05-23. Triggered by the addition of `requireTaskMember` (which closed the gap where the SQL predicate `is_task_member` had no TS counterpart).

## Context

The authorization seam in `src/lib/auth/` exposes one `require*` helper per SQL membership/ownership predicate defined in `0002_rls_helpers.sql`:

| SQL predicate          | TS helper                | Returns       |
|------------------------|--------------------------|---------------|
| `current_clerk_user_id`| `requireUser`            | `{user}`      |
| `is_workspace_owner`   | `requireWorkspaceOwner`  | `{user, workspace}` |
| `is_workspace_member`  | `requireWorkspaceMember` | `{user, workspace}` |
| `is_initiative_member` | `requireInitiativeMember`| `{user, initiative}` |
| `is_task_member`       | `requireTaskMember`      | `{user, task}` |

A surface-level reading of these four `require*` files suggests they are shallow modules — the upper skeleton (`requireUser` → Supabase select → tagged result) is ~70% identical across files, and the natural "deepen by parameterizing" refactor would collapse them into one generator:

```ts
requireAccess({ table: "workspaces", check: "owner", id: workspaceId })
```

This ADR records the decision **not to do that**, and to keep one TS helper per SQL predicate, named to mirror the SQL identifier.

## Decision

**For every membership/ownership SQL predicate defined in `0002_rls_helpers.sql` (or successor migrations), maintain exactly one TS helper in `src/lib/auth/` with the same scope, the same name, and a 1-argument signature.**

When a new SQL predicate is added — e.g. a future `is_initiative_owner` for v1.5+ per-Initiative policy — the matching `requireInitiativeOwner` is created alongside the migration. Do not parameterize the existing helpers to cover the new case.

## Alternatives considered

**(A) Parameterized generator** — one `requireAccess({ table, check, id })` covering all gates. Rejected. Three reasons:

1. **Variance in policy is load-bearing, not accidental.** Each gate makes a distinct decision the surface signature hides:
   - `requireWorkspaceOwner` computes ownership in **TS** (`workspace.created_by !== user.id`) because RLS lets Members see the row — RLS alone cannot gate Owner-only actions. It keeps `not_found` and `forbidden` distinct so destructive actions (delete workspace, manage members) can return 404 vs 403 honestly.
   - `requireWorkspaceMember` relies on **RLS** (membership-aware select returns null for non-members) and includes a **one-shot retry through `reconcilePendingInvitations`** to defuse the Clerk webhook race on post-signup redirects to `/workspace/{id}`.
   - `requireInitiativeMember` relies on RLS and **collapses `not_found` into `forbidden`** to avoid leaking ID existence to outsiders probing the URL space. No reconciliation retry (no Clerk redirect points at `/initiatives/{id}` post-signup).
   - `requireTaskMember` follows `requireInitiativeMember`'s pattern — RLS-gated, collapsed reasons, no retry.

   A generator would have to accept all of (predicate-in-TS-vs-RLS, collapse-not-found-y/n, reconcile-y/n) as parameters. Each callsite would then pass config that just renames itself — `requireAccess({table:"workspaces",check:"owner",keepNotFound:true})` is strictly worse than `requireWorkspaceOwner(id)`.

2. **The seam is consumed asymmetrically by ~30 callsites.** A grep for `case "forbidden"` / `case "not_found"` across `src/app` shows ~30 distinct pattern-matches on the tagged reasons, each with a different UX response (PT-BR messages, HTTP code, redirect target). Collapsing reason-distinction into a parameter would push the per-call configuration onto every consumer.

3. **CONTEXT.md already defines this seam as "the only places membership/ownership is computed."** Mirroring SQL predicates 1:1 in TS reinforces that there is a finite, enumerable set of gates that match a finite, enumerable set of database predicates. Any code that needs a new policy first needs a new SQL predicate. Generator parameterization would let new TS gates spawn without the corresponding SQL contract, breaking the invariant.

**(B) Keep all four files but extract a shared `withAuthAndSelect(table, id, mapResult)` helper.** Rejected. The shared core is ~6 lines (Supabase `from(table).select("*").eq("id", id).maybeSingle()`); extracting it adds an indirection layer that does not earn its keep. Each gate is short enough that inlining the select clarifies what's happening — and the `requireWorkspaceMember` reconciliation retry would still have to live outside the helper anyway.

## Consequences

- Each future SQL predicate added in a migration must be paired with its TS gate in the same PR. The PR description references this ADR.
- The cost of a new gate is one file (~45 lines), one entry in `src/lib/auth/` exports if applicable, and one row added to the table above.
- The auth seam folder grows linearly with the predicate count, not the call count. For v1.0 this is 5 files; v1.5+ Initiative Owner policy would make it 6.
- Static call-site pattern matching on `result.reason` remains the tagged-union shape readers expect. No callsite needs config to interpret a gate's result.

## Reversibility

Collapsing into a generator at any future point is straightforward (introduce `requireAccess`, gradually migrate callsites, delete the per-predicate files). Cost scales with the number of callsites at that time. The opposite direction — splitting a generator back into named gates after policy variance reappears — is the harder migration, which is part of why we are starting from the named-gates side.

## Implementation lesson

The "shallow module" deletion test (per `improve-codebase-architecture`'s LANGUAGE.md) is necessary but not sufficient: if you deleted these four files, the same ~200 lines would reappear at the call sites only if those call sites still wanted the same policy variance. A generator that *changes* the variance (e.g., always collapses `not_found`) does not satisfy the deletion test — it has different semantics, not just different packaging. The relevant question is "would the same behavior reappear", not "would the same line count reappear".
