// OAuth scopes — kept in sync manually with
// hubspot/implementation-app/src/app/app-hsmeta.json (`auth.requiredScopes`
// and `auth.optionalScopes`). scopes.test.ts fails if the two drift.
// Changing these lists requires re-uploading the app via `hs project upload`
// AND existing customers re-auth (HubSpot does not grant new scopes silently).
//
// Order is irrelevant to HubSpot; app-hsmeta.json keeps the order HubSpot's
// scope-migration tool generated, this file groups by object for readability.

// Required: the install fails if the Portal can't grant any of these.
export const HUBSPOT_REQUIRED_SCOPES = [
  "oauth",
  "crm.objects.contacts.read",
  "crm.objects.contacts.write",
  "crm.schemas.contacts.read",
  "crm.schemas.contacts.write",
  "crm.objects.owners.read",
  "crm.objects.deals.read",
  "crm.objects.deals.write",
  "crm.schemas.deals.read",
  "crm.schemas.deals.write",
  "crm.objects.companies.read",
  "crm.objects.companies.write",
  "crm.schemas.companies.read",
  "crm.schemas.companies.write",
  "crm.objects.tickets.read",
  "crm.objects.tickets.write",
  "crm.schemas.tickets.read",
  "crm.schemas.tickets.write",
  "crm.lists.read",
  "crm.lists.write",
] as const;

// Optional scopes registered on the HubSpot app (replaced the legacy
// `automation` scope in the Dec/2026 scope migration). Workflows only exist
// on Professional/Enterprise Portals, so they cannot be required: a Starter
// Portal would fail to install. The install URL sends all of them via
// `optional_scope`, mirroring the app config exactly (HubSpot rejects install
// URLs whose scopes don't match the app); HubSpot drops the ones a Portal
// can't grant. Only read is used today (list/get_hubspot_workflow).
export const HUBSPOT_OPTIONAL_SCOPES = [
  "workflows.all.delete",
  "workflows.all.publish",
  "workflows.all.write",
  "workflows.all.read",
  "workflows.all.trigger",
] as const;

// Scope that older connections received before the Dec/2026 migration
// replaced it with the optional `workflows.all.*` scopes.
const LEGACY_WORKFLOW_SCOPE = "automation";

// Returns which scopes a saved connection is missing compared to what the app
// asks for today. `scopes` is the space-separated string stored in
// hubspot_connections.scopes (from token introspection at connect time).
//
// - Required scopes: any one missing means the Portal must reconnect.
// - Optional scopes: we can't know if a Portal's plan supports workflows, so
//   they are only flagged when the connection still carries the legacy
//   `automation` scope (proof the Portal had workflow access before) but has
//   none of the new `workflows.all.*` scopes.
export function getMissingHubspotScopes(scopes: string | null | undefined): string[] {
  const granted = new Set((scopes ?? "").split(/\s+/).filter(Boolean));
  const missing: string[] = HUBSPOT_REQUIRED_SCOPES.filter((s) => !granted.has(s));
  const hasAnyOptional = HUBSPOT_OPTIONAL_SCOPES.some((s) => granted.has(s));
  if (granted.has(LEGACY_WORKFLOW_SCOPE) && !hasAnyOptional) {
    missing.push(...HUBSPOT_OPTIONAL_SCOPES);
  }
  return missing;
}
