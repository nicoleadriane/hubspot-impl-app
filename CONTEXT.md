# hubspot-impl-app

SaaS workspace for HubSpot implementers. One **Workspace** per **Client**; each task inside a workspace is a focused Claude conversation with persistent context.

## Language

**Client**:
A HubSpot customer account that an implementer is configuring. Has exactly one connected HubSpot portal.
_Avoid_: Account, customer, tenant

**Workspace**:
The container for all implementation work on a Client. Holds tasks, files, generated documents, and audit context. Exactly one per Client.
_Avoid_: Project, board

**Workspace Owner**:
The user who created the Workspace (`workspaces.created_by`). Always implicitly a Workspace Member. Has exclusive rights to update/delete the Workspace and manage its Members.
_Avoid_: Admin, manager

**Workspace Member**:
A user who can read and contribute to a Workspace. The Owner is always a Member, plus anyone listed in `workspace_members`. Defined in code by `is_workspace_member(_workspace_id)`.
_Avoid_: Collaborator, participant

**Task**:
A unit of implementation work inside a Workspace. Backed by one Claude conversation with full history.
_Avoid_: Ticket, item, job

**Task Member**:
A user who is a Workspace Member of the Workspace that owns the Task. Defined in code by `is_task_member(_task_id)`. Used to gate read/write on `messages`.
_Avoid_: Task participant, task viewer

**Message**:
One turn (user / assistant / system) inside a Task's Claude conversation. Immutable after insert.
_Avoid_: Chat entry, conversation item

**Portal**:
The HubSpot side of a Client — identified by `hubspot_portal_id`. Connected via OAuth (not yet implemented). One Portal per Client.
_Avoid_: HubSpot account, instance

## Relationships

- A **Client** has exactly one **Workspace**.
- A **Workspace** has one **Workspace Owner** and zero-or-more additional **Workspace Members**.
- A **Workspace** has many **Tasks**.
- A **Task** has many **Messages**.
- **Workspace Member** ⊇ **Workspace Owner**: ownership implies membership; the policy helper `is_workspace_member()` returns true for both.
- **Task Member** is derived: `is_task_member(t)` ≡ `is_workspace_member(t.workspace_id)`.

## Authorization predicates (SQL)

These are the only places membership/ownership is computed. App code and RLS policies both go through them; no inline `EXISTS` over `workspaces` / `workspace_members` / `tasks` should be added.

- `current_clerk_user_id()` → the Clerk `sub` claim of the calling user.
- `is_workspace_owner(_workspace_id)` → caller created this Workspace.
- `is_workspace_member(_workspace_id)` → caller is in `workspace_members` OR is the Owner.
- `is_task_member(_task_id)` → caller is a Workspace Member of the Task's Workspace.

## Example dialogue

> **Dev:** "Can a **Workspace Member** delete a **Task** someone else created?"
> **Domain expert:** "No — only the **Task** creator can delete or update it. Members can read all Tasks and post **Messages** to them, but Task ownership is per-row, not inherited from Workspace Owner."

> **Dev:** "What about the **Workspace Owner** — they manage everything, right?"
> **Domain expert:** "The Owner manages the Workspace itself and its Members. They don't automatically own other people's Tasks inside it. Owner ≠ superuser."

## Flagged ambiguities

- "creator" was used loosely for both **Workspace Owner** and **Task** creator. Resolved: **Workspace Owner** is a named role with policy implications; "Task creator" is just the value of `tasks.created_by` with no separate predicate.
- "member" historically meant only rows in `workspace_members`. Resolved: **Workspace Member** is the union with **Workspace Owner**; if you need to mean "explicitly added, not the owner", say "added member" or query `workspace_members` directly.
