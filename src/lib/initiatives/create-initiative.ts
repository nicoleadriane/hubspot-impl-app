import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/require-user";
import { getDefaultHubspotPortal } from "@/lib/workspace/hubspot-portals";
import type { Initiative, InitiativeResult } from "./types";

// Creates an Initiative inside a Workspace. RLS at the table level enforces
// that the caller is a Workspace Member; we still grab the user id explicitly
// to populate `created_by` (the Initiative Owner per CONTEXT.md).

export async function createInitiative(input: {
  workspaceId: string;
  name: string;
  description?: string | null;
  hubspotConnectionId?: string | null;
  preferred_provider?: string;
  default_model?: string | null;
}): Promise<InitiativeResult<Initiative>> {
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    return { ok: false, error: { kind: "validation", message: "Name cannot be empty." } };
  }

  const userResult = await requireUser();
  if (!userResult.ok) {
    return { ok: false, error: { kind: "not_signed_in" } };
  }

  const supabase = await createSupabaseServerClient();
  const defaultPortal =
    input.hubspotConnectionId === undefined
      ? await getDefaultHubspotPortal(input.workspaceId)
      : null;
  const hubspotConnectionId =
    input.hubspotConnectionId === undefined
      ? defaultPortal?.id ?? null
      : input.hubspotConnectionId;
  if (!hubspotConnectionId) {
    return {
      ok: false,
      error: {
        kind: "validation",
        message: "Conecte um portal HubSpot a este cliente antes de criar uma iniciativa.",
      },
    };
  }
  const insertRow: {
    workspace_id: string;
    hubspot_connection_id: string;
    name: string;
    description: string | null;
    created_by: string;
    preferred_provider?: string;
    default_model?: string | null;
  } = {
    workspace_id: input.workspaceId,
    hubspot_connection_id: hubspotConnectionId,
    name: trimmedName,
    description: input.description?.trim() || null,
    created_by: userResult.user.id,
  };
  if (input.preferred_provider) insertRow.preferred_provider = input.preferred_provider;
  if (input.default_model !== undefined) insertRow.default_model = input.default_model;

  const { data, error } = await supabase
    .from("initiatives")
    .insert(insertRow)
    .select("*")
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: { kind: "db_error", message: error?.message ?? "insert returned no row" },
    };
  }

  return { ok: true, data };
}
