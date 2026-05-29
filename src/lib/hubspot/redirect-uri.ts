function isLocalHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

export function getHubspotRedirectUri(requestOrigin: string): string {
  const requestRedirectUri = new URL("/api/hubspot/callback", requestOrigin).toString();
  const configuredRedirectUri = process.env.HUBSPOT_REDIRECT_URI?.trim();

  if (!configuredRedirectUri) return requestRedirectUri;

  try {
    const configuredUrl = new URL(configuredRedirectUri);
    if (isLocalHost(configuredUrl.hostname)) return requestRedirectUri;
  } catch {
    return requestRedirectUri;
  }

  return configuredRedirectUri;
}
