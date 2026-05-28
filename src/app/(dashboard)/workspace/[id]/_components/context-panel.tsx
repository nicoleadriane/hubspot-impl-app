import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// =============================================================================
// Read-only render of `workspaces.context` (the per-client memory Claude
// curates via the `update_client_context` tool). Shows:
//   - last update timestamp + link to the originating Task (if available)
//   - markdown body
//   - an empty-state note when context_updated_at is null (the workspace
//     still has only the seeded PT-BR template from the trigger)
//
// Manual editing is deferred to v1.5+ per plan D5e. Edits flow through Claude.
// =============================================================================

type Props = {
  workspaceId: string;
  context: string | null;
  contextUpdatedAt: string | null;
  originatingTask: { id: string; title: string; initiativeId: string } | null;
};

export function ContextPanel({
  workspaceId,
  context,
  contextUpdatedAt,
  originatingTask,
}: Props) {
  const body = context ?? "";
  const stale = !contextUpdatedAt;

  return (
    <div className="space-y-2">
      {stale ? (
        <p className="text-text-disabled text-[11px]">
          Conforme você conversa, Claude vai anotar fatos duráveis do cliente aqui.
          Por enquanto este é só o template inicial.
        </p>
      ) : (
        <p className="text-text-disabled text-[11px]">
          Atualizado em {formatDateTime(contextUpdatedAt)}
          {originatingTask && (
            <>
              {" · via task "}
              <Link
                href={`/workspace/${workspaceId}/initiatives/${originatingTask.initiativeId}?chat=${originatingTask.id}`}
                className="text-accent underline"
              >
                {originatingTask.title}
              </Link>
            </>
          )}
        </p>
      )}

      <div className="px-3 py-2 bg-bg border-2 border-t-border-dark border-l-border-dark border-r-border-light border-b-border-light outline outline-1 outline-border-darker max-h-[420px] overflow-y-auto">
        {body.trim().length === 0 ? (
          <p className="text-text-disabled text-[11px]">(vazio)</p>
        ) : (
          <div className="prose-chat text-[12px] leading-snug">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{body}</ReactMarkdown>
          </div>
        )}
      </div>
    </div>
  );
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}
