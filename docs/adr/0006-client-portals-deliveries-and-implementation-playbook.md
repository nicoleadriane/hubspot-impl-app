# ADR 0006 — Client portals, deliveries, and implementation playbook

**Status:** Accepted — 2026-05-29
**Context:** Product/domain grilling on 2026-05-29 while planning the next slice after multiportal base support. The current app still has legacy labels such as `Workspace`, `Client`, `Portal`, `Initiative`, and `Task` that were useful in the prototype, but the SaaS product needs a clearer separation between the HubSpot partner using the platform, that partner's end clients, and each end client's HubSpot portals.

## Context

The target customer is a HubSpot partner or implementation operator buying access to this SaaS. That customer works with multiple end clients. Each end client can have one or more HubSpot portals connected to the app, including production portals, sandboxes, developer test accounts, legacy portals, or other environment-specific portals.

HubSpot treats each portal connection separately. If the partner connects the app to a production portal and also wants to use a sandbox, the app must be installed/authorized again for the sandbox. The app therefore cannot treat "HubSpot connection" as the same concept as "Client".

The product also needs to support implementation work that naturally moves across environments. A single delivery may start in a sandbox, read production for comparison, then later apply approved changes in production. The app must support this flow without assuming production silently.

## Decision

Use this domain model as the product target:

```text
Partner Workspace
  -> Client
    -> HubSpot Portals
       -> Production
       -> Sandbox
       -> Developer test
       -> Legacy/other
    -> Initiatives
      -> Deliveries
        -> Chat
        -> Files
        -> HubSpot actions
```

### Client

A **Client** is the end-client company that the HubSpot partner is serving. It is independent of any single HubSpot portal.

A Client can exist without a HubSpot portal, but cannot have Initiatives or Deliveries until at least one portal is connected. This lets the partner create the Client record early, but prevents operational work from becoming detached from an actual HubSpot environment.

### HubSpot Portal

A **HubSpot Portal** is one OAuth connection to one HubSpot account under a Client. Adding a portal must happen from inside the Client page, not from the top-level Clients list.

On connection, the app should call HubSpot's Account Information API and classify the portal from `accountType`:

- `STANDARD` -> production
- `SANDBOX` -> sandbox
- `DEVELOPER_TEST` -> developer test
- `APP_DEVELOPER` -> app/developer account

The user may still need to provide a display name or correct metadata, but the initial environment type should come from HubSpot where available.

### Initiative

An **Initiative** belongs to a Client, not to a single portal. It should have an initial/default portal for context and convenience, but this default does not restrict the Deliveries under it.

### Delivery

The user-facing replacement for "Task" is **Delivery** (`Entrega` in pt-BR). Internally the database can continue using `tasks` until a later naming migration is worth the churn.

A Delivery inherits the Initiative's default portal as its initial target portal, but it can operate against any portal that belongs to the same Client.

Changing a Delivery's target portal should happen through chat with confirmation and a clear UI preview, not as a silent model decision:

```text
Current portal: Sandbox
New portal: Production
Client: Example Client
Risk: high
Action: Confirm change / Cancel
```

The change is persistent on the Delivery and should be recorded in the chat/audit history.

### Read vs write rules

HubSpot reads may consult multiple portals from the same Client without strong approval, as long as the tool call display shows which portals were read.

HubSpot writes must target exactly one portal per action.

If a Client has more than one connected portal, any HubSpot write requires strong confirmation of the target portal. Production must never be assumed silently when a sandbox or other portal exists.

Sandbox-to-production rollout is not a "copy everything" operation. It should be represented as a plan:

1. Read sandbox.
2. Read production.
3. Compute a diff.
4. Group proposed actions.
5. Ask for strong approval.
6. Execute approved groups.
7. Record audit history.

Recommended action groups:

- Properties
- Lists
- Workflows
- Pipelines/stages
- Imports/bulk data
- Cleanup/deletions

Deletions and bulk data actions should always require separate confirmation.

## Context model

Context exists in five levels that should be loaded as layers, not silos:

```text
1. Workspace / partner
2. Client
3. HubSpot Portal
4. Initiative
5. Delivery
```

Durable facts discovered in a Delivery should be promoted to the appropriate level.

If the user clearly signals memory intent, the agent may save automatically and then state where it saved the fact. Examples:

- "lembre disso sempre"
- "para esse cliente, considere que..."
- "meu cliente prefere..."
- "esse portal usa..."
- "nessa iniciativa..."

If the agent only infers a durable fact without explicit user intent, it should not silently promote it as permanent context. It may suggest saving or leave it in Delivery history.

The agent may choose the context level automatically when the user gives clear memory intent, but must report the chosen level in the chat.

## Cross-client isolation

Client data is isolated. A Delivery must not read another Client's context, files, portals, deliveries, or decisions by default.

Within the same Client, the agent may search older Initiatives, Deliveries, context, and files automatically when useful, and should cite when it uses prior work.

Cross-client reuse is allowed only for generalized Workspace knowledge in the Implementation Playbook.

## Implementation Playbook

The Workspace owns an **Implementation Playbook**: reusable technical and operational knowledge that can apply across Clients without exposing Client data.

Examples:

- How to create a workflow with five delayed emails.
- Best practices for creating HubSpot properties through the API.
- How to ensure a property can appear in forms.
- How to compare sandbox and production without relying on HubSpot object IDs.
- Import QA patterns that avoid duplicate contacts.

The Playbook is semi-structured:

```text
ImplementationPlaybookItem
  - workspace_id
  - title
  - category
  - tags
  - content
  - source_type
  - source_delivery_id
  - created_by
  - created_at
  - updated_at
```

Recommended categories:

- CRM objects
- Properties
- Workflows
- Imports
- Lists
- Forms
- Reporting
- Sandboxes
- QA
- API

The agent may use the Implementation Playbook automatically in any Delivery within the Workspace. When a recommendation comes from the Playbook, the agent should cite the playbook item.

Playbook creation should begin with explicit user language:

- "salve isso como playbook"
- "lembre isso para futuras implementacoes"
- "isso e uma boa pratica"

The agent may also propose saving a playbook item after a successful Delivery, but should not auto-extract every conversation silently.

## Consequences

- The current multiportal base is only a stepping stone. The next schema slice should introduce or clarify Client as the parent of HubSpot portals and Initiatives.
- Initiative creation should be blocked until the Client has at least one connected portal.
- Initiative creation should choose an initial/default portal.
- Delivery UI should replace "Task" labels with "Entrega"/"Delivery" while internal table names can remain unchanged for now.
- Tool context must eventually carry both `client_id` and one or more allowed `hubspot_connection_id`s.
- Write tools need policy enforcement outside the prompt: exactly one target portal, same Client, strong confirmation when the Client has multiple portals.
- Audit records should include Client and target portal.
- RAG should respect Client isolation while allowing Workspace-level Playbook retrieval.

## Reversibility

The naming choice from Task to Delivery is reversible at the UI level while the database still uses `tasks`. The deeper hierarchy decision is more expensive to reverse because it changes schema ownership and security predicates. Reversal would require a successor ADR.
