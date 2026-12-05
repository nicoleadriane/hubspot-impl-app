import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { decrypt } from "@/lib/crypto/token-cipher";
import { refreshHubspotToken } from "./refresh-token";

// Single entry point for HubSpot v3 API calls on behalf of a Workspace.
//
// Strategy (aligned with HubSpot's own guidance — see CONTEXT.md):
//   1. PROACTIVE REFRESH. Before each call, if expires_at < now + 5min, refresh.
//   2. CALL with Authorization: Bearer.
//   3. SAFETY NET. If the call still returns 401 (clock skew, just-revoked
//      token, race), force one more refresh and retry exactly once.
//   4. ERROR NORMALIZATION. Map 4xx/5xx and network failures into ApiError.
//
// Endpoint functions in this folder (sibling files) consume hubspotFetch with
// a single-object input. Each becomes a Claude tool with ~6 lines of wrapping
// when the task slice lands.

const HUBSPOT_BASE = "https://api.hubapi.com";
const REFRESH_BUFFER_MS = 5 * 60 * 1000;

export type ApiError =
  | { kind: "not_connected" }
  | { kind: "reconnect_required"; cause: "revoked" | "invalid_grant" }
  | { kind: "not_found" }
  | { kind: "rate_limited"; retryAfterSeconds: number | null }
  | { kind: "hubspot_error"; status: number; message: string; correlationId: string | null }
  | { kind: "network_error"; message: string };

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

// Per-process refresh lock: concurrent callers needing the same portal's
// token wait on one in-flight refresh instead of racing. Per-process only:
// on Vercel (ADR 0008) parallel function instances are normal, so a
// distributed lock is still needed — flagged in CONTEXT.md and docs/backlog.md.
const refreshLocks = new Map<string, Promise<void>>();

type EnsuredToken =
  | { ok: true; accessToken: string }
  | { ok: false; error: ApiError };

type HubspotConnectionRef = {
  workspaceId: string;
  hubspotConnectionId?: string | null;
};

type ConnectionTokenRow = {
  id: string;
  access_token: string;
  expires_at: string;
  revoked_at: string | null;
};

async function loadConnectionForToken(
  input: HubspotConnectionRef,
): Promise<
  | { ok: true; row: ConnectionTokenRow }
  | { ok: false; error: ApiError }
> {
  const supabase = createSupabaseAdminClient();

  if (input.hubspotConnectionId) {
    const { data, error } = await supabase
      .from("hubspot_connections")
      .select("id, access_token, expires_at, revoked_at")
      .eq("workspace_id", input.workspaceId)
      .eq("id", input.hubspotConnectionId)
      .maybeSingle();
    if (error) return { ok: false, error: { kind: "network_error", message: error.message } };
    if (!data) return { ok: false, error: { kind: "not_connected" } };
    return { ok: true, row: data };
  }

  const { data: defaultRow, error: defaultErr } = await supabase
    .from("hubspot_connections")
    .select("id, access_token, expires_at, revoked_at")
    .eq("workspace_id", input.workspaceId)
    .eq("is_default", true)
    .maybeSingle();
  if (defaultErr) {
    return { ok: false, error: { kind: "network_error", message: defaultErr.message } };
  }
  if (defaultRow) return { ok: true, row: defaultRow };

  const { data: firstRow, error: firstErr } = await supabase
    .from("hubspot_connections")
    .select("id, access_token, expires_at, revoked_at")
    .eq("workspace_id", input.workspaceId)
    .is("revoked_at", null)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (firstErr) return { ok: false, error: { kind: "network_error", message: firstErr.message } };
  if (!firstRow) return { ok: false, error: { kind: "not_connected" } };
  return { ok: true, row: firstRow };
}

async function ensureFreshToken(input: HubspotConnectionRef): Promise<EnsuredToken> {
  const lockKey = input.hubspotConnectionId ?? input.workspaceId;
  const existing = refreshLocks.get(lockKey);
  if (existing) {
    await existing;
  }

  const loaded = await loadConnectionForToken(input);
  if (!loaded.ok) return { ok: false, error: loaded.error };
  if (loaded.row.revoked_at) {
    return { ok: false, error: { kind: "reconnect_required", cause: "revoked" } };
  }

  const expiresAt = new Date(loaded.row.expires_at).getTime();
  if (expiresAt - REFRESH_BUFFER_MS > Date.now()) {
    return { ok: true, accessToken: decrypt(loaded.row.access_token) };
  }

  return forceRefresh({
    workspaceId: input.workspaceId,
    hubspotConnectionId: loaded.row.id,
  });
}

async function forceRefresh(input: {
  workspaceId: string;
  hubspotConnectionId: string;
}): Promise<EnsuredToken> {
  let resolveLock!: () => void;
  const lockPromise = new Promise<void>((resolve) => {
    resolveLock = resolve;
  });
  refreshLocks.set(input.hubspotConnectionId, lockPromise);

  try {
    const result = await refreshHubspotToken(input);
    if (result.ok) {
      return { ok: true, accessToken: result.accessToken };
    }
    switch (result.reason) {
      case "not_connected":
        return { ok: false, error: { kind: "not_connected" } };
      case "invalid_grant":
        return { ok: false, error: { kind: "reconnect_required", cause: "invalid_grant" } };
      case "network_error":
        return { ok: false, error: { kind: "network_error", message: result.message } };
      case "hubspot_error":
        return {
          ok: false,
          error: {
            kind: "hubspot_error",
            status: result.status,
            message: result.message,
            correlationId: null,
          },
        };
    }
  } finally {
    refreshLocks.delete(input.hubspotConnectionId);
    resolveLock();
  }
}

export async function hubspotFetch<T>(input: {
  workspaceId: string;
  hubspotConnectionId?: string | null;
  path: string;
  init?: RequestInit;
}): Promise<ApiResult<T>> {
  const fresh = await ensureFreshToken(input);
  if (!fresh.ok) return { ok: false, error: fresh.error };

  const first = await callOnce<T>(input.path, fresh.accessToken, input.init);
  const isStaleAuth =
    !first.ok && first.error.kind === "hubspot_error" && first.error.status === 401;
  if (!isStaleAuth) return first;

  const loaded = await loadConnectionForToken(input);
  if (!loaded.ok) return { ok: false, error: loaded.error };
  const retryToken = await forceRefresh({
    workspaceId: input.workspaceId,
    hubspotConnectionId: loaded.row.id,
  });
  if (!retryToken.ok) return { ok: false, error: retryToken.error };
  return callOnce<T>(input.path, retryToken.accessToken, input.init);
}

async function callOnce<T>(
  path: string,
  accessToken: string,
  init: RequestInit | undefined,
): Promise<ApiResult<T>> {
  const url = path.startsWith("http") ? path : `${HUBSPOT_BASE}${path}`;
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        ...init?.headers,
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    });
  } catch (err) {
    return {
      ok: false,
      error: {
        kind: "network_error",
        message: err instanceof Error ? err.message : String(err),
      },
    };
  }

  if (response.ok) {
    return { ok: true, data: (await response.json()) as T };
  }

  if (response.status === 404) {
    return { ok: false, error: { kind: "not_found" } };
  }
  if (response.status === 429) {
    const header = response.headers.get("Retry-After");
    const parsed = header ? Number(header) : NaN;
    return {
      ok: false,
      error: {
        kind: "rate_limited",
        retryAfterSeconds: Number.isFinite(parsed) ? parsed : null,
      },
    };
  }

  const text = await response.text();
  return {
    ok: false,
    error: {
      kind: "hubspot_error",
      status: response.status,
      message: text,
      correlationId: response.headers.get("x-hubspot-correlation-id"),
    },
  };
}
