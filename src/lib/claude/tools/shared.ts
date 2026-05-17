import type { ApiError } from "@/lib/hubspot/api";

// Shared helpers for HubSpot tools: the canonical object_type enum and the
// error translator. Kept here so each tool stays focused on its endpoint
// without duplicating these bits.

export const HUBSPOT_OBJECT_TYPES = ["contacts", "companies", "deals", "tickets"] as const;
export type HubspotObjectType = (typeof HUBSPOT_OBJECT_TYPES)[number];

export function isHubspotObjectType(value: unknown): value is HubspotObjectType {
  return (
    typeof value === "string" &&
    (HUBSPOT_OBJECT_TYPES as readonly string[]).includes(value)
  );
}

export function explainApiError(err: ApiError): string {
  switch (err.kind) {
    case "not_connected":
      return "O HubSpot não está conectado neste workspace. Peça ao usuário para conectar antes de tentar de novo.";
    case "reconnect_required":
      return err.cause === "invalid_grant"
        ? "A autorização HubSpot foi revogada ou expirou. Peça ao usuário para reconectar o portal."
        : "A conexão HubSpot foi revogada. Peça ao usuário para reconectar o portal.";
    case "not_found":
      return "Recurso não encontrado no HubSpot (404). Verifique o ID ou o tipo de objeto.";
    case "rate_limited":
      return err.retryAfterSeconds
        ? `Rate limit do HubSpot atingido. Aguarde ${err.retryAfterSeconds}s antes de tentar de novo.`
        : "Rate limit do HubSpot atingido. Aguarde alguns segundos antes de tentar de novo.";
    case "hubspot_error":
      return `HubSpot retornou erro ${err.status}: ${err.message}${err.correlationId ? ` (correlation id: ${err.correlationId})` : ""}.`;
    case "network_error":
      return `Erro de rede ao falar com o HubSpot: ${err.message}.`;
  }
}
