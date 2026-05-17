import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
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
// =============================================================================

export type Workspace = Database["public"]["Tables"]["workspaces"]["Row"];
export type Client = Database["public"]["Tables"]["clients"]["Row"];
export type WorkspaceContextFileRow = {
  id: string;
  name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_at: string;
};

export type ActiveHubspotConnection = {
  hub_id: string;
  hub_domain: string | null;
};

export type WorkspaceBundle = {
  workspace: Workspace;
  client: Client | null;
  hubspot: ActiveHubspotConnection | null;
  contextFiles: WorkspaceContextFileRow[];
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
  const admin = createSupabaseAdminClient();

  const [clientResult, hubspotResult, filesResult] = await Promise.all([
    supabase
      .from("clients")
      .select("*")
      .eq("id", access.workspace.client_id)
      .maybeSingle(),
    admin
      .from("hubspot_connections")
      .select("hub_id, hub_domain, revoked_at")
      .eq("workspace_id", workspaceId)
      .maybeSingle(),
    supabase
      .from("workspace_context_files")
      .select("id, name, mime_type, size_bytes, uploaded_at")
      .eq("workspace_id", workspaceId)
      .order("uploaded_at", { ascending: false }),
  ]);

  if (clientResult.error) {
    console.error("[workspace-bundle] client load:", clientResult.error.message);
  }
  if (hubspotResult.error) {
    console.error("[workspace-bundle] hubspot load:", hubspotResult.error.message);
  }
  if (filesResult.error) {
    console.error("[workspace-bundle] files load:", filesResult.error.message);
  }

  const hubspotRaw = hubspotResult.data;
  const hubspot: ActiveHubspotConnection | null =
    hubspotRaw && !hubspotRaw.revoked_at
      ? { hub_id: hubspotRaw.hub_id, hub_domain: hubspotRaw.hub_domain }
      : null;

  return {
    ok: true,
    user: access.user,
    bundle: {
      workspace: access.workspace,
      client: clientResult.data ?? null,
      hubspot,
      contextFiles: filesResult.data ?? [],
    },
  };
}
