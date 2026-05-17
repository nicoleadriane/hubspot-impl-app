// Required OAuth scopes — kept in sync manually with
// hubspot/implementation-app/src/app/app-hsmeta.json (`auth.requiredScopes`).
// Changing this list requires re-uploading the app via `hs project upload`
// AND existing customers re-auth (HubSpot does not grant new scopes silently).
export const HUBSPOT_REQUIRED_SCOPES = [
  "oauth",
  "crm.objects.contacts.read",
  "crm.schemas.contacts.read",
  "crm.objects.owners.read",
  "crm.objects.deals.read",
  "crm.schemas.deals.read",
  "crm.objects.companies.read",
  "crm.schemas.companies.read",
  "crm.lists.read",
  "automation",
] as const;
