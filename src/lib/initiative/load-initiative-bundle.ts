import { requireInitiativeMember } from "@/lib/auth/require-initiative-member";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import type { AuthUser } from "@/lib/auth/require-user";

// =============================================================================
// Initiative Bundle — the "implementer's view of one Initiative" parallel to
// Workspace Bundle. Auth-gated and partial-by-design:
//   - Goes through requireInitiativeMember.
//   - Files / tasks default to empty arrays; not errors.
//   - Internal SELECT errors log to console but do not fail the bundle.
//
// The Initiative Bundle does NOT include Workspace Context Files or files
// from other Initiatives — for that, callers compose Workspace Bundle +
// Initiative Bundle (or, in PR 15, build the Workspace-wide Catalog directly).
// =============================================================================

export type Initiative = Database["public"]["Tables"]["initiatives"]["Row"];

export type InitiativeFileRow = {
  id: string;
  name: string;
  category: string;
  mime_type: string;
  size_bytes: number;
  description: string | null;
  uploaded_at: string;
};

export type TaskRow = {
  id: string;
  title: string;
  status: string;
  created_at: string;
  created_by: string;
};

export type InitiativeBundle = {
  initiative: Initiative;
  files: InitiativeFileRow[];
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
    supabase
      .from("initiative_files")
      .select("id, name, category, mime_type, size_bytes, description, uploaded_at")
      .eq("initiative_id", initiativeId)
      .order("uploaded_at", { ascending: false }),
    supabase
      .from("tasks")
      .select("id, title, status, created_at, created_by")
      .eq("initiative_id", initiativeId)
      .order("created_at", { ascending: true }),
  ]);

  if (filesResult.error) {
    console.error("[initiative-bundle] files load:", filesResult.error.message);
  }
  if (tasksResult.error) {
    console.error("[initiative-bundle] tasks load:", tasksResult.error.message);
  }

  return {
    ok: true,
    user: access.user,
    bundle: {
      initiative: access.initiative,
      files: filesResult.data ?? [],
      tasks: tasksResult.data ?? [],
    },
  };
}
