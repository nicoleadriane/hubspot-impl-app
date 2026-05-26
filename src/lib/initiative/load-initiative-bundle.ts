import { requireInitiativeMember } from "@/lib/auth/require-initiative-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { listFiles } from "@/lib/workspace-files/list-files";
import type { WorkspaceFileWithInitiative } from "@/lib/workspace-files/types";
import type { Database } from "@/lib/supabase/types";
import type { AuthUser } from "@/lib/auth/require-user";

// =============================================================================
// Initiative Bundle — the "implementer's view of one Initiative" parallel to
// Workspace Bundle. Auth-gated and partial-by-design:
//   - Goes through requireInitiativeMember.
//   - Files / tasks default to empty arrays; not errors.
//   - Internal SELECT errors log to console but do not fail the bundle.
//
// The Initiative Bundle does NOT include Workspace-level Files or files from
// other Initiatives — only the Files of this specific Initiative. Callers
// that need the Workspace-wide Catalog use loadWorkspaceBundle.files instead.
// =============================================================================

export type Initiative = Database["public"]["Tables"]["initiatives"]["Row"];

export type TaskRow = {
  id: string;
  title: string;
  status: string;
  created_at: string;
  created_by: string;
};

export type InitiativeBundle = {
  initiative: Initiative;
  files: WorkspaceFileWithInitiative[];
  tasks: TaskRow[];
};

export type LoadInitiativeBundleResult =
  | { ok: true; user: AuthUser; bundle: InitiativeBundle }
  | {
      ok: false;
      reason: "not_signed_in" | "user_sync_failed" | "forbidden" | "not_found";
      message?: string;
    };

export async function loadInitiativeBundle({
  initiativeId,
}: {
  initiativeId: string;
}): Promise<LoadInitiativeBundleResult> {
  const access = await requireInitiativeMember(initiativeId);
  if (!access.ok) {
    if (access.reason === "user_sync_failed") {
      return { ok: false, reason: "user_sync_failed", message: access.message };
    }
    if (access.reason === "not_signed_in") return { ok: false, reason: "not_signed_in" };
    if (access.reason === "forbidden") return { ok: false, reason: "forbidden" };
    return { ok: false, reason: "not_found" };
  }

  const supabase = await createSupabaseServerClient();

  const [filesResult, tasksResult] = await Promise.all([
    listFiles({
      workspaceId: access.initiative.workspace_id,
      filter: { kind: "initiative", initiativeId },
    }),
    supabase
      .from("tasks")
      .select("id, title, status, created_at, created_by")
      .eq("initiative_id", initiativeId)
      .order("created_at", { ascending: true }),
  ]);

  if (!filesResult.ok) {
    console.error("[initiative-bundle] files load:", filesResult.error);
  }
  if (tasksResult.error) {
    console.error("[initiative-bundle] tasks load:", tasksResult.error.message);
  }

  return {
    ok: true,
    user: access.user,
    bundle: {
      initiative: access.initiative,
      files: filesResult.ok ? filesResult.data : [],
      tasks: tasksResult.data ?? [],
    },
  };
}
