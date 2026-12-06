// =============================================================================
// Task kickoff: when a Task (Entrega) is opened with an empty chat, its scope
// is sent automatically as the first user message so Claude starts the
// analysis/plan without the consultant pasting the scope again.
//
// Guarantees:
//   - Fires at most once per Task: the client only sends it when the chat has
//     zero messages, and the API rejects a kickoff (409) if any message exists.
//   - Read/plan only. HubSpot writes keep going through the approval gate
//     (dry-run + approval + audit log); the text also says so explicitly.
// =============================================================================

export const TASK_KICKOFF_SOURCE = "task_scope_kickoff";

export function buildTaskKickoffMessage(task: {
  title: string | null;
  description: string | null;
}): string | null {
  const scope = (task.description ?? "").trim() || (task.title ?? "").trim();
  if (!scope) return null;
  return [
    "Escopo desta entrega:",
    "",
    scope,
    "",
    "Analise o escopo, levante no portal o que precisar (somente leitura) e proponha um plano em etapas, com critérios de aceite e dúvidas em aberto.",
    "Não execute nenhuma escrita no HubSpot agora: qualquer alteração deve passar por dry-run e pela minha aprovação.",
  ].join("\n");
}

export function isTaskKickoff(metadata: Record<string, unknown> | null): boolean {
  return metadata?.source === TASK_KICKOFF_SOURCE;
}
