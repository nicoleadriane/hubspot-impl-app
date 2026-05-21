import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import {
  isInitiativeStatus,
  type Initiative,
  type InitiativeResult,
  type InitiativeStatus,
} from "./types";

type InitiativeUpdate = Database["public"]["Tables"]["initiatives"]["Update"];

// Updates name / description / status / provider / default_model of an
// Initiative. All fields optional. Status transitions are permissive —
// `archived` can re-open back to `open`. Provider switch is allowed without
// touching child Tasks — their preferred_model is lazily ignored at chat-loop
// resolution time if it doesn't match the new provider (see ADR 0003).
export async function updateInitiative(input: {
  initiativeId: string;
  name?: string;
  description?: string | null;
  status?: InitiativeStatus;
  preferred_provider?: string;
  default_model?: string | null;
}): Promise<InitiativeResult<Initiative>> {
  const patch: InitiativeUpdate = {};

  if (input.name !== undefined) {
    const trimmed = input.name.trim();
    if (!trimmed) {
      return { ok: false, error: { kind: "validation", message: "Name cannot be empty." } };
    }
    patch.name = trimmed;
  }

  if (input.description !== undefined) {
    patch.description = input.description?.trim() || null;
  }

  if (input.status !== undefined) {
    if (!isInitiativeStatus(input.status)) {
      return {
        ok: false,
        error: { kind: "validation", message: `Invalid status: ${input.status}` },
      };
    }
    patch.status = input.status;
  }

  if (input.preferred_provider !== undefined) {
    patch.preferred_provider = input.preferred_provider;
  }
  if (input.default_model !== undefined) {
    patch.default_model = input.default_model;
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, error: { kind: "validation", message: "No fields to update." } };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("initiatives")
    .update(patch)
    .eq("id", input.initiativeId)
    .select("*")
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: { kind: "db_error", message: error?.message ?? "update returned no row" },
    };
  }

  return { ok: true, data };
}
