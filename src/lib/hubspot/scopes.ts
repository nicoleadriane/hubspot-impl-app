// Required OAuth scopes — kept in sync manually with
// hubspot/implementation-app/src/app/app-hsmeta.json (`auth.requiredScopes`).
// Changing this list requires re-uploading the app via `hs project upload`
// AND existing customers re-auth (HubSpot does not grant new scopes silently).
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
  "automation",
] as const;
