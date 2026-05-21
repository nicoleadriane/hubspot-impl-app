"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import { requireInitiativeMember } from "@/lib/auth/require-initiative-member";
import { createInitiative } from "@/lib/initiatives/create-initiative";
import { updateInitiative } from "@/lib/initiatives/update-initiative";
import { deleteInitiative } from "@/lib/initiatives/delete-initiative";
import {
  isInitiativeStatus,
  type InitiativeError,
} from "@/lib/initiatives/types";
import {
  isProviderId,
  isModelValidForProvider,
} from "@/lib/claude/providers";
import { uploadInitiativeFile } from "@/lib/initiative-files/upload-initiative-file";
import { deleteInitiativeFile } from "@/lib/initiative-files/delete-initiative-file";
import {
  isInitiativeFileCategory,
  type InitiativeFileError,
} from "@/lib/initiative-files/types";

// =============================================================================
// Server actions scoped to a single Initiative — create, update (name/status),
// delete, plus Initiative File upload and delete. Workspace-level actions
// (Workspace Context Files, Hubspot connect) stay in the workspace/[id]/actions.ts.
// =============================================================================

// -----------------------------------------------------------------------------
// Initiative CRUD
// -----------------------------------------------------------------------------

export type CreateInitiativeState = { ok: boolean; error?: string };

export async function createInitiativeAction(
  _prev: CreateInitiativeState,
  formData: FormData,
): Promise<CreateInitiativeState> {
  const workspaceId = formData.get("workspaceId");
  const name = formData.get("name");
  const description = formData.get("description");
  const preferredProvider = formData.get("preferred_provider");
  const defaultModel = formData.get("default_model");

  if (typeof workspaceId !== "string" || !workspaceId) {
    return { ok: false, error: "Workspace inválido." };
  }
  if (typeof name !== "string" || !name.trim()) {
    return { ok: false, error: "Dê um nome à iniciativa." };
  }

  // Validate provider + model pair if either is set. Either both apply or
  // both fall back to the DB defaults.
  let providerToInsert: string | undefined;
  let defaultModelToInsert: string | null | undefined;
  if (typeof preferredProvider === "string" && preferredProvider) {
    if (!isProviderId(preferredProvider)) {
      return { ok: false, error: `Provider inválido: ${preferredProvider}` };
    }
    providerToInsert = preferredProvider;
    if (typeof defaultModel === "string" && defaultModel) {
      if (!isModelValidForProvider(preferredProvider, defaultModel)) {
        return {
          ok: false,
          error: `Modelo ${defaultModel} não pertence ao provider ${preferredProvider}.`,
        };
      }
      defaultModelToInsert = defaultModel;
    }
  }

  const access = await requireWorkspaceMember(workspaceId);
  if (!access.ok) {
    return { ok: false, error: "Sem permissão para este workspace." };
  }

  const result = await createInitiative({
    workspaceId,
    name,
    description: typeof description === "string" ? description : null,
    preferred_provider: providerToInsert,
    default_model: defaultModelToInsert,
  });
  if (!result.ok) {
    return { ok: false, error: friendlyInitiativeError(result.error) };
  }

  revalidatePath(`/workspace/${workspaceId}`);
  redirect(`/workspace/${workspaceId}/initiatives/${result.data.id}`);
}

export type UpdateInitiativeState = { ok: boolean; error?: string };

export async function updateInitiativeAction(
  _prev: UpdateInitiativeState,
  formData: FormData,
): Promise<UpdateInitiativeState> {
  const workspaceId = formData.get("workspaceId");
  const initiativeId = formData.get("initiativeId");
  const name = formData.get("name");
  const description = formData.get("description");
  const status = formData.get("status");

  if (typeof workspaceId !== "string" || typeof initiativeId !== "string") {
    return { ok: false, error: "Parâmetros faltando." };
  }

  const access = await requireInitiativeMember(initiativeId);
  if (!access.ok) {
    return { ok: false, error: "Sem permissão para esta iniciativa." };
  }

  const patch: Parameters<typeof updateInitiative>[0] = { initiativeId };
  if (typeof name === "string") patch.name = name;
  if (typeof description === "string") patch.description = description;
  if (typeof status === "string" && isInitiativeStatus(status)) patch.status = status;

  const preferredProvider = formData.get("preferred_provider");
  let patchedProvider: import("@/lib/claude/providers").ProviderId | undefined;
  if (typeof preferredProvider === "string" && preferredProvider) {
    if (!isProviderId(preferredProvider)) {
      return { ok: false, error: `Provider inválido: ${preferredProvider}` };
    }
    patch.preferred_provider = preferredProvider;
    patchedProvider = preferredProvider;
  }
  const defaultModel = formData.get("default_model");
  if (typeof defaultModel === "string") {
    // Empty string = clear the column. Specific value must match the provider
    // currently in patch (when set in this same call). When provider is not
    // patched here, accept the value loosely — the chat-loop resolution chain
    // catches invalid pairs at request time.
    if (defaultModel === "") {
      patch.default_model = null;
    } else {
      if (patchedProvider && !isModelValidForProvider(patchedProvider, defaultModel)) {
        return {
          ok: false,
          error: `Modelo ${defaultModel} não pertence ao provider ${patchedProvider}.`,
        };
      }
      patch.default_model = defaultModel;
    }
  }

  const result = await updateInitiative(patch);
  if (!result.ok) {
    return { ok: false, error: friendlyInitiativeError(result.error) };
  }

  revalidatePath(`/workspace/${workspaceId}`);
  revalidatePath(`/workspace/${workspaceId}/initiatives/${initiativeId}`);
  return { ok: true };
}

export type DeleteInitiativeState = { ok: boolean; error?: string };

export async function deleteInitiativeAction(
  _prev: DeleteInitiativeState,
  formData: FormData,
): Promise<DeleteInitiativeState> {
  const workspaceId = formData.get("workspaceId");
  const initiativeId = formData.get("initiativeId");

  if (typeof workspaceId !== "string" || typeof initiativeId !== "string") {
    return { ok: false, error: "Parâmetros faltando." };
  }

  const access = await requireInitiativeMember(initiativeId);
  if (!access.ok) {
    return { ok: false, error: "Sem permissão para esta iniciativa." };
  }

  const result = await deleteInitiative({ initiativeId });
  if (!result.ok) {
    return { ok: false, error: friendlyInitiativeError(result.error) };
  }

  revalidatePath(`/workspace/${workspaceId}`);
  redirect(`/workspace/${workspaceId}`);
}

// -----------------------------------------------------------------------------
// Initiative File upload + delete
// -----------------------------------------------------------------------------

export type UploadInitiativeFileState = { ok: boolean; error?: string };

export async function uploadInitiativeFileAction(
  _prev: UploadInitiativeFileState,
  formData: FormData,
): Promise<UploadInitiativeFileState> {
  const workspaceId = formData.get("workspaceId");
  const initiativeId = formData.get("initiativeId");
  const category = formData.get("category");

  if (
    typeof workspaceId !== "string" ||
    typeof initiativeId !== "string" ||
    typeof category !== "string"
  ) {
    return { ok: false, error: "Parâmetros faltando." };
  }
  if (!isInitiativeFileCategory(category)) {
    return { ok: false, error: `Categoria inválida: ${category}` };
  }

  const files = formData
    .getAll("file")
    .filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) {
    return { ok: false, error: "Selecione um ou mais arquivos." };
  }

  const access = await requireInitiativeMember(initiativeId);
  if (!access.ok) {
    return { ok: false, error: "Sem permissão para esta iniciativa." };
  }

  const settled = await Promise.all(
    files.map(async (file) => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const result = await uploadInitiativeFile({
        initiativeId,
        category,
        name: file.name,
        mimeType: file.type,
        bytes,
      });
      return result.ok
        ? ({ name: file.name, ok: true as const })
        : ({ name: file.name, ok: false as const, error: result.error });
    }),
  );

  revalidatePath(`/workspace/${workspaceId}/initiatives/${initiativeId}`);

  const failures = settled.filter((s): s is { name: string; ok: false; error: InitiativeFileError } => !s.ok);
  if (failures.length === 0) return { ok: true };

  const successful = settled.length - failures.length;
  const summary = failures
    .map((f) => `${f.name}: ${friendlyInitiativeFileError(f.error)}`)
    .join(" · ");
  return {
    ok: false,
    error: `${successful} de ${settled.length} enviado(s). Falhas: ${summary}`,
  };
}

export type DeleteInitiativeFileState = { ok: boolean; error?: string };

export async function deleteInitiativeFileAction(
  _prev: DeleteInitiativeFileState,
  formData: FormData,
): Promise<DeleteInitiativeFileState> {
  const workspaceId = formData.get("workspaceId");
  const initiativeId = formData.get("initiativeId");
  const fileId = formData.get("fileId");

  if (
    typeof workspaceId !== "string" ||
    typeof initiativeId !== "string" ||
    typeof fileId !== "string"
  ) {
    return { ok: false, error: "Parâmetros faltando." };
  }

  const access = await requireInitiativeMember(initiativeId);
  if (!access.ok) {
    return { ok: false, error: "Sem permissão para esta iniciativa." };
  }

  const result = await deleteInitiativeFile({ fileId });
  if (!result.ok) {
    return { ok: false, error: friendlyInitiativeFileError(result.error) };
  }

  revalidatePath(`/workspace/${workspaceId}/initiatives/${initiativeId}`);
  return { ok: true };
}

// -----------------------------------------------------------------------------
// Friendly error mappers
// -----------------------------------------------------------------------------

function friendlyInitiativeError(e: InitiativeError): string {
  switch (e.kind) {
    case "not_signed_in":
      return "Faça login.";
    case "forbidden":
      return "Sem permissão.";
    case "not_found":
      return "Iniciativa não encontrada.";
    case "validation":
      return e.message;
    case "db_error":
      return `Erro no banco: ${e.message}`;
  }
}

function friendlyInitiativeFileError(e: InitiativeFileError): string {
  switch (e.kind) {
    case "not_signed_in":
      return "Faça login.";
    case "forbidden":
      return "Sem permissão.";
    case "not_found":
      return "Arquivo não encontrado.";
    case "unsupported_mime":
      return `Tipo de arquivo não suportado: ${e.received}`;
    case "too_large": {
      const mb = (b: number) => Math.round((b / 1024 / 1024) * 10) / 10;
      return `Arquivo muito grande (${mb(e.sizeBytes)} MB · limite ${mb(e.maxBytes)} MB)`;
    }
    case "invalid_category":
      return `Categoria inválida: ${e.received}`;
    case "storage_error":
      return `Erro de storage: ${e.message}`;
    case "metadata_error":
      return `Erro no banco: ${e.message}`;
  }
}
