const ACCOUNT_DETAILS_URL = "https://api.hubapi.com/account-info/2026-03/details";

export type HubspotAccountType =
  | "APP_DEVELOPER"
  | "DEVELOPER_TEST"
  | "SANDBOX"
  | "STANDARD";

export type HubspotPortalType =
  | "production"
  | "sandbox"
  | "developer_test"
  | "app_developer"
  | "unknown";

export type HubspotAccountDetails = {
  accountType: HubspotAccountType;
  additionalCurrencies: string[];
  companyCurrency: string;
  dataHostingLocation: string;
  portalId: number;
  timeZone: string;
  uiDomain: string;
  utcOffset: string;
  utcOffsetMilliseconds: number;
};

export function normalizeHubspotPortalType(
  accountType: string | null | undefined,
): HubspotPortalType {
  switch (accountType) {
    case "STANDARD":
      return "production";
    case "SANDBOX":
      return "sandbox";
    case "DEVELOPER_TEST":
      return "developer_test";
    case "APP_DEVELOPER":
      return "app_developer";
    default:
      return "unknown";
  }
}

export async function getHubspotAccountDetails(
  accessToken: string,
): Promise<HubspotAccountDetails> {
  const res = await fetch(ACCOUNT_DETAILS_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HubSpot account details lookup failed (${res.status}): ${text}`);
  }
  return (await res.json()) as HubspotAccountDetails;
}
