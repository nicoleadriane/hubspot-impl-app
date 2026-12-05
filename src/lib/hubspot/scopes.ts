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
