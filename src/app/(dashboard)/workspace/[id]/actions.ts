"use server";

import { revalidatePath } from "next/cache";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import { uploadFile } from "@/lib/workspace-files/upload-file";
import { deleteFile } from "@/lib/workspace-files/delete-file";
import { isFileCategory, type FileCategory, type FileError } from "@/lib/workspace-files/types";
import { inviteMemberToWorkspace } from "@/lib/workspace-members/invite-member";
import { removeWorkspaceMember } from "@/lib/workspace-members/remove-member";
import { revokeWorkspaceInvitation } from "@/lib/workspace-members/revoke-invitation";
import type { MemberError, InviteOutcome } from "@/lib/workspace-members/types";

export type UploadContextState = { ok: boolean; error?: string };

export async function uploadContextAction(
  _prev: UploadContextState,
  formData: FormData,
): Promise<UploadContextState> {
  const workspaceId = formData.get("workspaceId");
  if (typeof workspaceId !== "string" || !workspaceId) {
    return { ok: false, error: "Workspace inválido" };
  }

  // Category defaults to 'context' for Workspace-level uploads (matches the
  // legacy semantics of Workspace Context Files per ADR 0005). Form may
  // override to another of the four categories.
  const rawCategory = formData.get("category");
  const category: FileCategory =
    typeof rawCategory === "string" && isFileCategory(rawCategory) ? rawCategory : "context";

  const files = formData
    .getAll("file")
    .filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) {
    return { ok: false, error: "Selecione um ou mais arquivos" };
  }

  const access = await requireWorkspaceMember(workspaceId);
  if (!access.ok) {
    return { ok: false, error: "Sem permissão para este workspace" };
  }

  const settled = await Promise.all(
    files.map(async (file) => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const result = await uploadFile({
        workspaceId,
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

  revalidatePath(`/workspace/${workspaceId}`);

  const failures = settled.filter((s) => !s.ok);
  if (failures.length === 0) return { ok: true };

  const successful = settled.length - failures.length;
  const summary = failures
    .map((f) => (f.ok ? "" : `${f.name}: ${friendlyError(f.error)}`))
    .filter(Boolean)
    .join(" · ");
  return {
    ok: false,
    error: `${successful} de ${settled.length} enviado(s). Falhas: ${summary}`,
  };
}

export type DeleteContextState = { ok: boolean; error?: string };

export async function deleteContextAction(
  _prev: DeleteContextState,
  formData: FormData,
): Promise<DeleteContextState> {
  const workspaceId = formData.get("workspaceId");
  const contextFileId = formData.get("contextFileId");

  if (typeof workspaceId !== "string" || typeof contextFileId !== "string") {
    return { ok: false, error: "Parâmetros faltando" };
  }

  const access = await requireWorkspaceMember(workspaceId);
  if (!access.ok) {
    return { ok: false, error: "Sem permissão para este workspace" };
  }

  const result = await deleteFile({ fileId: contextFileId });
  if (!result.ok) {
    return { ok: false, error: friendlyError(result.error) };
  }

  revalidatePath(`/workspace/${workspaceId}`);
  return { ok: true };
}

export type DeleteWorkspaceInitiativeFileState = { ok: boolean; error?: string };

export async function deleteWorkspaceInitiativeFileAction(
  _prev: DeleteWorkspaceInitiativeFileState,
  formData: FormData,
): Promise<DeleteWorkspaceInitiativeFileState> {
  const workspaceId = formData.get("workspaceId");
  const fileId = formData.get("fileId");

  if (typeof workspaceId !== "string" || typeof fileId !== "string") {
    return { ok: false, error: "Parâmetros faltando" };
  }

  const access = await requireWorkspaceMember(workspaceId);
  if (!access.ok) {
    return { ok: false, error: "Sem permissão para este workspace" };
  }

  const result = await deleteFile({ fileId });
  if (!result.ok) {
    return { ok: false, error: friendlyError(result.error) };
  }

  revalidatePath(`/workspace/${workspaceId}`);
  return { ok: true };
}

// -----------------------------------------------------------------------------
// Members + Invitations
// -----------------------------------------------------------------------------

export type InviteMemberState =
  | { ok: true; outcome?: InviteOutcome }
  | { ok: false; error?: string };

export async function inviteMemberAction(
  _prev: InviteMemberState,
  formData: FormData,
): Promise<InviteMemberState> {
  const workspaceId = formData.get("workspaceId");
  const email = formData.get("email");

  if (typeof workspaceId !== "string" || !workspaceId) {
    return { ok: false, error: "Workspace inválido." };
  }
  if (typeof email !== "string" || !email.trim()) {
    return { ok: false, error: "Informe um email." };
  }

  const result = await inviteMemberToWorkspace({ workspaceId, email });
  if (!result.ok) {
    return { ok: false, error: friendlyMemberError(result.error) };
  }

  revalidatePath(`/workspace/${workspaceId}`);
  return { ok: true, outcome: result.data };
}

export type RemoveMemberState = { ok: boolean; error?: string };

export async function removeMemberAction(
  _prev: RemoveMemberState,
  formData: FormData,
): Promise<RemoveMemberState> {
  const workspaceId = formData.get("workspaceId");
  const userId = formData.get("userId");

  if (typeof workspaceId !== "string" || typeof userId !== "string") {
    return { ok: false, error: "Parâmetros faltando." };
  }

  const result = await removeWorkspaceMember({ workspaceId, userId });
  if (!result.ok) {
    return { ok: false, error: friendlyMemberError(result.error) };
  }

  revalidatePath(`/workspace/${workspaceId}`);
  return { ok: true };
}

export type RevokeInvitationState = { ok: boolean; error?: string };

export async function revokeInvitationAction(
  _prev: RevokeInvitationState,
  formData: FormData,
): Promise<RevokeInvitationState> {
  const workspaceId = formData.get("workspaceId");
  const invitationId = formData.get("invitationId");

  if (typeof workspaceId !== "string" || typeof invitationId !== "string") {
    return { ok: false, error: "Parâmetros faltando." };
  }

  const result = await revokeWorkspaceInvitation({ workspaceId, invitationId });
  if (!result.ok) {
    return { ok: false, error: friendlyMemberError(result.error) };
  }

  revalidatePath(`/workspace/${workspaceId}`);
  return { ok: true };
}

function friendlyMemberError(e: MemberError): string {
  switch (e.kind) {
    case "not_signed_in":
      return "Faça login.";
    case "forbidden":
      return "Sem permissão. Só o Owner gerencia membros.";
    case "not_found":
      return "Não encontrado.";
    case "validation":
      return e.message;
    case "already_member":
      return `${e.email} já é membro deste workspace.`;
    case "already_invited":
      return `${e.email} já tem um convite pendente.`;
    case "clerk_error":
      return `Erro no Clerk: ${e.message}`;
    case "db_error":
      return `Erro no banco: ${e.message}`;
  }
}

function friendlyError(error: FileError): string {
  switch (error.kind) {
    case "unsupported_mime":
      return `Tipo de arquivo não suportado: ${error.received}`;
    case "too_large": {
      const mb = (bytes: number) => Math.round((bytes / 1024 / 1024) * 10) / 10;
      return `Arquivo muito grande (${mb(error.sizeBytes)} MB · limite ${mb(error.maxBytes)} MB)`;
    }
    case "invalid_category":
      return `Categoria inválida: ${error.received}`;
    case "storage_error":
      return `Erro de storage: ${error.message}`;
    case "metadata_error":
      return `Erro no banco: ${error.message}`;
    case "not_found":
      return "Arquivo não encontrado";
    case "not_signed_in":
      return "Faça login";
    case "forbidden":
      return "Sem permissão";
  }
}
