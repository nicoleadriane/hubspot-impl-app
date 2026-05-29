import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { listFiles } from "@/lib/workspace-files/list-files";
import { listHubspotPortals, type HubspotPortal } from "./hubspot-portals";
import type { WorkspaceFileWithInitiative } from "@/lib/workspace-files/types";
import type { Database } from "@/lib/supabase/types";
import type { AuthUser } from "@/lib/auth/require-user";

// =============================================================================
// Workspace Bundle — the "implementer's view of a Client" per CONTEXT.md.
//
// Auth-gated and partial-by-design:
//   - The loader goes through requireWorkspaceMember; the auth seam stays
//     intact. Callers that need only auth (no bundle data) keep using the
//     `require*` helpers directly.
//   - Missing pieces are legitimate states, not errors: a Workspace without a
//     HubSpot Connection just hasn't connected yet; an empty Context Catalog
//     just hasn't received uploads. Internal SELECT errors log to console
//     but do not fail the bundle — callers can defensively check fields if
//     they need fail-loud semantics (rare).
//
// hubspot is collapsed to "Active Connection or null": revoked and missing
// are both null, intentionally. UI state callers (workspace home) still
// reach for getHubspotConnectionStatus when they need the rich enum.
//
// files carries every Workspace File in the Workspace (Workspace-level +
// every Initiative-level File) with the Initiative join — per ADR 0005, the
// Catalog assembly in the chat route uses this single source instead of two
// queries. Workspace-page renderers filter `f.initiative === null` when they
// only want Workspace-level Files.
// =============================================================================

export type Workspace = Database["public"]["Tables"]["workspaces"]["Row"];
export type Client = Database["public"]["Tables"]["clients"]["Row"];

export type ActiveHubspotConnection = {
  id: string;
  hub_id: string;
  hub_domain: string | null;
};

export type WorkspaceBundle = {
  workspace: Workspace;
  client: Client | null;
  hubspot: ActiveHubspotConnection | null;
  hubspotPortals: HubspotPortal[];
  files: WorkspaceFileWithInitiative[];
};

export type LoadWorkspaceBundleResult =
  | { ok: true; user: AuthUser; bundle: WorkspaceBundle }
  | { ok: false; reason: "not_signed_in" | "user_sync_failed" | "forbidden" | "not_found"; message?: string };

export async function loadWorkspaceBundle({
  workspaceId,
}: {
  workspaceId: string;
}): Promise<LoadWorkspaceBundleResult> {
  const access = await requireWorkspaceMember(workspaceId);
  if (!access.ok) {
    // Map auth-seam failures into the bundle's narrower union.
    if (access.reason === "user_sync_failed") {
      return { ok: false, reason: "user_sync_failed", message: access.message };
    }
    if (access.reason === "not_signed_in") return { ok: false, reason: "not_signed_in" };
    if (access.reason === "forbidden") return { ok: false, reason: "forbidden" };
    return { ok: false, reason: "not_found" };
  }

  const supabase = await createSupabaseServerClient();
  const [clientResult, hubspotPortalsResult, filesResult] = await Promise.all([
    supabase
      .from("clients")
      .select("*")
      .eq("id", access.workspace.client_id)
      .maybeSingle(),
    listHubspotPortals(workspaceId),
    listFiles({ workspaceId }),
  ]);

  if (clientResult.error) {
    console.error("[workspace-bundle] client load:", clientResult.error.message);
  }
  if (!filesResult.ok) {
    console.error("[workspace-bundle] files load:", filesResult.error);
  }

  const activePortals = hubspotPortalsResult.filter((portal) => !portal.revokedAt);
  const defaultPortal = activePortals.find((portal) => portal.isDefault) ?? activePortals[0] ?? null;
  const hubspot: ActiveHubspotConnection | null = defaultPortal
    ? {
        id: defaultPortal.id,
        hub_id: defaultPortal.hubId,
        hub_domain: defaultPortal.hubDomain,
      }
    : null;

  return {
    ok: true,
    user: access.user,
    bundle: {
      workspace: access.workspace,
      client: clientResult.data ?? null,
      hubspot,
      hubspotPortals: hubspotPortalsResult,
      files: filesResult.ok ? filesResult.data : [],
    },
  };
}
