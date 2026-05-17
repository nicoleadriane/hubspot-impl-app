"use server";

import { revalidatePath } from "next/cache";
import { requireWorkspaceMember } from "@/lib/auth/require-workspace-member";
import { uploadContextFile } from "@/lib/workspace-context/upload-context-file";
import { deleteContextFile } from "@/lib/workspace-context/delete-context-file";
import type { ContextError } from "@/lib/workspace-context/types";

export type UploadContextState = { ok: boolean; error?: string };

export async function uploadContextAction(
  _prev: UploadContextState,
  formData: FormData,
): Promise<UploadContextState> {
  const workspaceId = formData.get("workspaceId");
  if (typeof workspaceId !== "string" || !workspaceId) {
    return { ok: false, error: "Workspace inválido" };
  }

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
      const result = await uploadContextFile({
        workspaceId,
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

  const result = await deleteContextFile({ contextFileId });
  if (!result.ok) {
    return { ok: false, error: friendlyError(result.error) };
  }

  revalidatePath(`/workspace/${workspaceId}`);
  return { ok: true };
}

function friendlyError(error: ContextError): string {
  switch (error.kind) {
    case "unsupported_mime":
      return `Tipo de arquivo não suportado: ${error.received}`;
    case "too_large": {
      const mb = (bytes: number) => Math.round((bytes / 1024 / 1024) * 10) / 10;
      return `Arquivo muito grande (${mb(error.sizeBytes)} MB · limite ${mb(error.maxBytes)} MB)`;
    }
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
