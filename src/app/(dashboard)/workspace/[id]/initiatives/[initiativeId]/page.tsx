import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText, FolderOpen, X } from "lucide-react";
import { Panel } from "@/components/ui/panel";
import { buttonClasses } from "@/components/ui/button";
import { requireInitiativeMember } from "@/lib/auth/require-initiative-member";
import { getToolUses } from "@/lib/claude/message-blocks";
import { pairApprovalsWithMessages } from "@/lib/claude/write-approval-gate";
import { isInitiativeStatus, type InitiativeStatus } from "@/lib/initiatives/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  HUBSPOT_PORTAL_TYPE_LABELS,
  listHubspotPortals,
  type HubspotPortal,
} from "@/lib/workspace/hubspot-portals";
import {
  FILE_CATEGORIES,
  isFileCategory,
  type FileCategory,
} from "@/lib/workspace-files/types";
import { readFile } from "@/lib/workspace-files/read-file";
import { ChatClient } from "../../tasks/[taskId]/chat-client";
import { buildTaskKickoffMessage } from "@/lib/claude/task-kickoff";
import { IncompleteTurnBanner } from "../../tasks/[taskId]/incomplete-turn-banner";
import type { MessageRow } from "../../tasks/[taskId]/message-bubble";
import { TaskModelSelector } from "../../tasks/[taskId]/_components/task-model-selector";
import { TaskPortalSelector } from "../../tasks/[taskId]/_components/task-portal-selector";
import { TaskStatusSelector } from "../../tasks/[taskId]/_components/task-status-selector";
import { ActiveWorkspacePortalSync } from "../../_components/workspace-portal-strip";
import { InitiativeActions } from "./_components/initiative-actions";
import { UploadInitiativeFileForm } from "./_components/upload-initiative-file-form";
import { DeleteInitiativeFileButton } from "./_components/delete-initiative-file-button";

type Params = { id: string; initiativeId: string };
type SearchParams = { chat?: string; file?: string; category?: string; panel?: string };

// Side panel next to the chat. Hidden by default so the chat gets the full
// width; opened by "Arquivos do chat", "Visão geral" or picking a file/folder.
type SidePanel = "files" | "overview";

type TaskNode = {
  id: string;
  title: string;
  status: string;
  preferred_model: string | null;
  hubspot_connection_id: string | null;
  created_at: string;
};

type FileNode = {
  id: string;
  name: string;
  category: string;
  mime_type: string;
  size_bytes: number;
  uploaded_at: string;
};

const CATEGORY_LABEL: Record<FileCategory, string> = {
  context: "Contexto",
  discovery: "Discovery",
  output: "Entregáveis",
  "test-data": "Dados de teste",
};

const CATEGORY_HINT: Record<FileCategory, string> = {
  context: "Entradas e fontes de verdade recebidas do cliente.",
  discovery: "Raw data, findings e investigação produzida durante o trabalho.",
  output: "Entregas e artifacts finais gerados a partir da conversa.",
  "test-data": "Amostras usadas para validar importações, regras e hipóteses.",
};

export default async function InitiativeWorkbenchPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<SearchParams>;
}) {
  const { id: workspaceId, initiativeId } = await params;
  const query = await searchParams;

  const access = await requireInitiativeMember(initiativeId);
  if (!access.ok) notFound();
  if (access.initiative.workspace_id !== workspaceId) notFound();
  const initiative = access.initiative;
  const status: InitiativeStatus = isInitiativeStatus(initiative.status)
    ? initiative.status
    : "open";

  const supabase = await createSupabaseServerClient();
  const [tasksResult, filesResult, workspaceFilesResult, portals] = await Promise.all([
    supabase
      .from("tasks")
      .select("id, title, description, status, preferred_model, hubspot_connection_id, created_at")
      .eq("initiative_id", initiativeId)
      .order("created_at", { ascending: false }),
    supabase
      .from("workspace_files")
      .select("id, name, category, mime_type, size_bytes, uploaded_at")
      .eq("initiative_id", initiativeId)
      .order("uploaded_at", { ascending: false }),
    supabase
      .from("workspace_files")
      .select("id, name, mime_type")
      .eq("workspace_id", workspaceId)
      .is("initiative_id", null)
      .order("uploaded_at", { ascending: false }),
    listHubspotPortals(workspaceId),
  ]);

  const tasks = tasksResult.data ?? [];
  const files = filesResult.data ?? [];
  const activeTask = tasks.find((task) => task.id === query.chat) ?? tasks[0] ?? null;
  const activeFile = files.find((file) => file.id === query.file) ?? null;
  const activePortals = portals.filter((portal) => !portal.revokedAt);
  const initiativePortal =
    portals.find((portal) => portal.id === initiative.hubspot_connection_id) ?? null;
  const activeTaskPortal =
    activeTask && activeTask.hubspot_connection_id
      ? (activePortals.find((portal) => portal.id === activeTask.hubspot_connection_id) ?? null)
      : null;
  const portalOptions = activePortals.map((portal) => ({
    id: portal.id,
    label: portal.displayName ?? portal.hubDomain ?? `Hub ID ${portal.hubId}`,
    typeLabel: HUBSPOT_PORTAL_TYPE_LABELS[portal.portalType] ?? portal.portalType,
    hubId: portal.hubId,
  }));
  const portalForStrip = activeTask ? activeTaskPortal : initiativePortal;
  const activeStripPortal = portalForStrip
    ? {
        label: portalForStrip.displayName ?? portalForStrip.hubDomain ?? `Hub ID ${portalForStrip.hubId}`,
        typeLabel:
          HUBSPOT_PORTAL_TYPE_LABELS[portalForStrip.portalType] ?? portalForStrip.portalType,
        hubId: portalForStrip.hubId,
      }
    : null;
  const selectedCategory = activeFile
    ? asCategory(activeFile.category)
    : isFileCategory(query.category ?? "")
      ? (query.category as FileCategory)
      : null;

  const sidePanel: SidePanel | null =
    query.panel === "files" || query.panel === "overview" ? query.panel : null;
  // Without a task there is no chat to widen: keep the overview visible.
  const showSide = Boolean(activeFile || selectedCategory || sidePanel || !activeTask);
  const base = `/workspace/${workspaceId}/initiatives/${initiativeId}`;
  const closeSideHref = withQuery(base, { chat: activeTask?.id ?? null });
  const filesPanelHref =
    sidePanel === "files" ? closeSideHref : withQuery(base, { chat: activeTask?.id ?? null, panel: "files" });

  const chatData = activeTask
    ? await loadChatData({
        supabase,
        workspaceId,
        taskId: activeTask.id,
        hubspotConnectionId: activeTaskPortal?.id ?? null,
      })
    : null;
  const filePreview = activeFile ? await loadFilePreview(activeFile.id) : null;

  return (
    <>
      <ActiveWorkspacePortalSync portal={activeStripPortal} />
      <div
        className={`grid h-[calc(100vh-104px)] min-h-[640px] gap-4 ${
          showSide
            ? "min-w-[1180px] grid-cols-[280px_minmax(460px,1fr)_minmax(360px,480px)]"
            : "min-w-[900px] grid-cols-[280px_minmax(560px,1fr)]"
        }`}
      >
      <ExplorerPane
        workspaceId={workspaceId}
        initiativeId={initiativeId}
        initiativeName={initiative.name}
        status={status}
        tasks={tasks}
        files={files}
        activeTaskId={activeTask?.id ?? null}
        activeFileId={activeFile?.id ?? null}
        selectedCategory={selectedCategory}
        overviewOpen={sidePanel === "overview" || (!activeFile && !selectedCategory && !activeTask)}
      />

      <section className="min-w-0 overflow-hidden">
        {activeTask && chatData ? (
          <div className="flex h-full min-h-0 flex-col gap-3">
            <div className="rounded-xl border border-border bg-surface px-5 py-3.5">
              <div className="flex items-start justify-between gap-2 text-[13px]">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-3">
                    <h1 className="truncate text-base font-semibold" title={activeTask.title}>
                      {activeTask.title}
                    </h1>
                    <Link
                      href={filesPanelHref}
                      aria-pressed={sidePanel === "files"}
                      className={buttonClasses({
                        size: "sm",
                        variant: sidePanel === "files" ? "primary" : "secondary",
                        className: "shrink-0",
                      })}
                    >
                      <FolderOpen size={15} aria-hidden />
                      Arquivos do chat
                      <span className="text-xs opacity-75">{files.length}</span>
                    </Link>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <TaskStatusSelector
                      workspaceId={workspaceId}
                      taskId={activeTask.id}
                      currentStatus={activeTask.status}
                    />
                    <TaskModelSelector
                      workspaceId={workspaceId}
                      taskId={activeTask.id}
                      initiativeProvider={initiative.preferred_provider}
                      currentModel={activeTask.preferred_model}
                      initiativeDefaultModel={initiative.default_model}
                    />
                    <TaskPortalSelector
                      workspaceId={workspaceId}
                      taskId={activeTask.id}
                      currentHubspotConnectionId={activeTask.hubspot_connection_id}
                      portals={portalOptions}
                    />
                  </div>
                </div>
              </div>
            </div>
            {chatData.incompleteTurn && <IncompleteTurnBanner />}
            <ChatClient
              key={activeTask.id}
              workspaceId={workspaceId}
              taskId={activeTask.id}
              messages={chatData.messages}
              approvalsByToolUseId={chatData.approvalsByToolUseId}
              kickoffMessage={
                chatData.messages.length === 0 ? buildTaskKickoffMessage(activeTask) : null
              }
              contextFiles={workspaceFilesResult.data ?? []}
              approvalTargetPortal={
                activeTaskPortal
                    ? {
                      label:
                        activeTaskPortal.displayName ??
                        activeTaskPortal.hubDomain ??
                        `Hub ID ${activeTaskPortal.hubId}`,
                      typeLabel:
                        HUBSPOT_PORTAL_TYPE_LABELS[activeTaskPortal.portalType] ??
                        activeTaskPortal.portalType,
                      hubId: activeTaskPortal.hubId,
                      multiplePortals: activePortals.length > 1,
                    }
                  : null
              }
            />
          </div>
        ) : (
          <Panel title="Chat">
            <p className="mb-3 text-sm text-text-muted">
              Crie uma task para abrir uma conversa de entrega neste painel.
            </p>
            <Link
              href={`/workspace/${workspaceId}/initiatives/${initiativeId}/tasks/new`}
              className="text-[13px] text-accent font-medium hover:underline"
            >
              + Nova task
            </Link>
          </Panel>
        )}
      </section>

      {showSide && (
      <section className="relative min-w-0 overflow-auto [&_h2]:pr-8">
        {activeTask && (
          <Link
            href={closeSideHref}
            aria-label="Fechar painel"
            title="Fechar painel"
            className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-surface-raised hover:text-text-primary"
          >
            <X size={16} aria-hidden />
          </Link>
        )}
        {activeFile ? (
          <FilePane
            workspaceId={workspaceId}
            initiativeId={initiativeId}
            file={activeFile}
            preview={filePreview}
          />
        ) : selectedCategory ? (
          <CategoryPane
            workspaceId={workspaceId}
            initiativeId={initiativeId}
            activeTaskId={activeTask?.id ?? null}
            category={selectedCategory}
            files={files.filter((file) => file.category === selectedCategory)}
          />
        ) : sidePanel === "files" ? (
          <FilesPane
            workspaceId={workspaceId}
            initiativeId={initiativeId}
            activeTaskId={activeTask?.id ?? null}
            files={files}
          />
        ) : (
          <OverviewPane
            workspaceId={workspaceId}
            initiativeId={initiativeId}
            status={status}
            description={initiative.description}
            portal={initiativePortal}
            preferredProvider={initiative.preferred_provider}
            defaultModel={initiative.default_model}
          />
        )}
      </section>
      )}
      </div>
    </>
  );
}

function ExplorerPane({
  workspaceId,
  initiativeId,
  initiativeName,
  status,
  tasks,
  files,
  activeTaskId,
  activeFileId,
  selectedCategory,
  overviewOpen,
}: {
  workspaceId: string;
  initiativeId: string;
  initiativeName: string;
  status: InitiativeStatus;
  tasks: TaskNode[];
  files: FileNode[];
  activeTaskId: string | null;
  activeFileId: string | null;
  selectedCategory: FileCategory | null;
  overviewOpen: boolean;
}) {
  const base = `/workspace/${workspaceId}/initiatives/${initiativeId}`;
  const filesByCategory = new Map<FileCategory, FileNode[]>();
  for (const category of FILE_CATEGORIES) filesByCategory.set(category, []);
  for (const file of files) {
    const category = asCategory(file.category);
    if (!category) continue;
    filesByCategory.get(category)?.push(file);
  }

  return (
    <aside className="flex min-h-0 flex-col rounded-xl border border-border bg-surface">
      <div className="border-b border-border px-4 py-3">
        <Link href={`/workspace/${workspaceId}`} className="text-[13px] text-accent font-medium hover:underline">
          ← Workspace
        </Link>
        <p className="mt-2 truncate text-sm font-semibold" title={initiativeName}>
          {initiativeName}
        </p>
        <span className="mt-1 inline-flex rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium text-accent-soft-text">
          {statusLabel(status)}
        </span>
      </div>

      <nav className="min-h-0 flex-1 overflow-auto p-3 text-sm">
        <ExplorerHeading>Projeto</ExplorerHeading>
        <WorkbenchLink href={withQuery(base, { chat: activeTaskId, panel: "overview" })} active={overviewOpen}>
          Visão geral
        </WorkbenchLink>

        <ExplorerHeading>Entregas</ExplorerHeading>
        <div>
          <WorkbenchLink
            href={`/workspace/${workspaceId}/initiatives/${initiativeId}/tasks/new`}
            active={false}
          >
            <span className="font-medium text-accent">+ Nova entrega</span>
          </WorkbenchLink>
          {tasks.length === 0 ? (
            <p className="px-2 py-1 text-[13px] text-text-muted">Nenhum chat</p>
          ) : (
            tasks.map((task) => (
              <WorkbenchLink
                key={task.id}
                href={withQuery(base, { chat: task.id, file: activeFileId })}
                active={task.id === activeTaskId}
                title={task.title}
              >
                                {task.title}
              </WorkbenchLink>
            ))
          )}
        </div>

        <ExplorerHeading>Arquivos</ExplorerHeading>
        {FILE_CATEGORIES.map((category) => {
          const categoryFiles = filesByCategory.get(category) ?? [];
          return (
            <div key={category} className="mb-1">
              <WorkbenchLink
                href={withQuery(base, { chat: activeTaskId, category })}
                active={selectedCategory === category && !activeFileId}
              >
                {CATEGORY_LABEL[category]}
                <span className="ml-auto text-xs opacity-70">{categoryFiles.length}</span>
              </WorkbenchLink>
              {categoryFiles.length > 0 && (
                <div className="ml-3 border-l border-border pl-1">
                  {categoryFiles.map((file) => (
                    <WorkbenchLink
                      key={file.id}
                      href={withQuery(base, { chat: activeTaskId, file: file.id })}
                      active={file.id === activeFileId}
                      title={`${file.name} (${file.mime_type})`}
                    >
                                            {file.name}
                    </WorkbenchLink>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </aside>
  );
}

function WorkbenchLink({
  href,
  active,
  children,
  title,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
  title?: string;
}) {
  return (
    <Link
      href={href}
      title={title}
      className={`flex min-w-0 items-center gap-1 truncate rounded-lg border px-2.5 py-1.5 ${
        active
          ? "border-transparent bg-accent-soft font-semibold text-accent-soft-text"
          : "border-transparent hover:bg-surface-raised"
      }`}
    >
      <span className="min-w-0 truncate">{children}</span>
    </Link>
  );
}

function ExplorerHeading({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-4 px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-text-muted first:mt-0">
      {children}
    </div>
  );
}

function OverviewPane({
  workspaceId,
  initiativeId,
  status,
  description,
  portal,
  preferredProvider,
  defaultModel,
}: {
  workspaceId: string;
  initiativeId: string;
  status: InitiativeStatus;
  description: string | null;
  portal: HubspotPortal | null;
  preferredProvider: string;
  defaultModel: string | null;
}) {
  return (
    <Panel title="Visão geral">
      {description ? (
        <p className="mb-3 whitespace-pre-wrap text-sm text-text-muted">
          {description}
        </p>
      ) : (
        <p className="mb-3 text-sm text-text-muted">
          Use esta iniciativa como um projeto: cada chat é uma entrega específica, e os
          arquivos registram entradas, discovery, outputs e dados de teste.
        </p>
      )}
      <div className="mb-3 grid grid-cols-[96px_1fr] gap-x-2 gap-y-1 border-y border-border py-2 text-[13px]">
        <span className="text-text-muted">Portal inicial</span>
        {portal ? (
          <span>
            <span className="font-semibold">
              {portal.displayName ?? portal.hubDomain ?? `Hub ID ${portal.hubId}`}
            </span>{" "}
            <span className="text-text-muted">
              ({HUBSPOT_PORTAL_TYPE_LABELS[portal.portalType] ?? portal.portalType})
            </span>
          </span>
        ) : (
          <span className="text-warning">portal não encontrado</span>
        )}
      </div>
      <InitiativeActions
        workspaceId={workspaceId}
        initiativeId={initiativeId}
        status={status}
        preferredProvider={preferredProvider}
        defaultModel={defaultModel}
      />
    </Panel>
  );
}

function FilesPane({
  workspaceId,
  initiativeId,
  activeTaskId,
  files,
}: {
  workspaceId: string;
  initiativeId: string;
  activeTaskId: string | null;
  files: FileNode[];
}) {
  const base = `/workspace/${workspaceId}/initiatives/${initiativeId}`;
  return (
    <Panel
      title="Arquivos do chat"
      description="Arquivos desta iniciativa que o Claude pode ler nas entregas."
    >
      {files.length === 0 ? (
        <p className="text-sm text-text-muted">
          Nenhum arquivo ainda. Envie pelas pastas na lateral (Contexto, Discovery, Entregáveis,
          Dados de teste).
        </p>
      ) : (
        <div className="space-y-5">
          {FILE_CATEGORIES.map((category) => {
            const categoryFiles = files.filter((file) => file.category === category);
            if (categoryFiles.length === 0) return null;
            return (
              <div key={category}>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                    {CATEGORY_LABEL[category]}
                  </span>
                  <Link
                    href={withQuery(base, { chat: activeTaskId, category })}
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    Ver pasta
                  </Link>
                </div>
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {categoryFiles.map((file) => (
                    <li key={file.id}>
                      <Link
                        href={withQuery(base, { chat: activeTaskId, file: file.id })}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-[13px] hover:bg-surface-raised/50"
                        title={file.name}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <FileText size={15} aria-hidden className="shrink-0 text-text-muted" />
                          <span className="truncate">{file.name}</span>
                        </span>
                        <span className="shrink-0 text-xs text-text-muted">
                          {formatBytes(file.size_bytes)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}

function CategoryPane({
  workspaceId,
  initiativeId,
  activeTaskId,
  category,
  files,
}: {
  workspaceId: string;
  initiativeId: string;
  activeTaskId: string | null;
  category: FileCategory;
  files: FileNode[];
}) {
  const base = `/workspace/${workspaceId}/initiatives/${initiativeId}`;
  return (
    <Panel title={CATEGORY_LABEL[category]}>
      <p className="mb-3 text-[13px] text-text-muted">{CATEGORY_HINT[category]}</p>
      <div className="mb-3 border-b border-b-border pb-3">
        <UploadInitiativeFileForm
          workspaceId={workspaceId}
          initiativeId={initiativeId}
          category={category}
        />
      </div>
      {files.length === 0 ? (
        <p className="text-sm text-text-muted">Nenhum arquivo nesta pasta.</p>
      ) : (
        <div className="space-y-1">
          {files.map((file) => (
            <div
              key={file.id}
              className="grid grid-cols-[1fr_72px_86px] items-center gap-2 rounded-lg border border-border px-3 py-2 text-[13px] hover:bg-surface-raised"
            >
              <Link
                href={withQuery(base, { chat: activeTaskId, file: file.id })}
                className="truncate text-accent font-medium hover:underline"
                title={file.name}
              >
                {file.name}
              </Link>
              <span className="font-mono text-text-muted">{formatBytes(file.size_bytes)}</span>
              <DeleteInitiativeFileButton
                workspaceId={workspaceId}
                initiativeId={initiativeId}
                fileId={file.id}
              />
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

function FilePane({
  workspaceId,
  initiativeId,
  file,
  preview,
}: {
  workspaceId: string;
  initiativeId: string;
  file: FileNode;
  preview: FilePreview | null;
}) {
  return (
    <Panel title={file.name}>
      <div className="mb-3 grid grid-cols-[80px_1fr] gap-x-2 gap-y-1 border-b border-b-border pb-3 text-[13px]">
        <span className="text-text-muted">Tipo</span>
        <span className="font-mono">{file.mime_type}</span>
        <span className="text-text-muted">Pasta</span>
        <span>{file.category}</span>
        <span className="text-text-muted">Tamanho</span>
        <span>{formatBytes(file.size_bytes)}</span>
        <span className="text-text-muted">Enviado</span>
        <span>{new Date(file.uploaded_at).toLocaleString("pt-BR")}</span>
        <span className="text-text-muted">Ações</span>
        <span>
          <DeleteInitiativeFileButton
            workspaceId={workspaceId}
            initiativeId={initiativeId}
            fileId={file.id}
          />
        </span>
      </div>

      {preview?.kind === "text" ? (
        <pre className="max-h-[calc(100vh-320px)] overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-bg p-3 font-mono text-[13px] leading-snug">
          {preview.text}
        </pre>
      ) : (
        <div className="rounded-lg border border-border bg-surface-raised p-3 text-sm text-text-muted">
          Preview inline ainda não disponível para este tipo de arquivo. Claude pode ler
          o arquivo pelo catálogo quando você pedir no chat.
        </div>
      )}
    </Panel>
  );
}

type FilePreview = { kind: "text"; text: string } | { kind: "unsupported" };

async function loadFilePreview(fileId: string): Promise<FilePreview> {
  const result = await readFile({ fileId });
  if (!result.ok) return { kind: "unsupported" };
  const mime = result.data.metadata.mime_type;
  if (!isTextPreviewMime(mime)) return { kind: "unsupported" };
  const text = new TextDecoder("utf-8").decode(result.data.bytes.slice(0, 200_000));
  return { kind: "text", text };
}

async function loadChatData({
  supabase,
  workspaceId,
  taskId,
  hubspotConnectionId,
}: {
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  workspaceId: string;
  taskId: string;
  hubspotConnectionId: string | null;
}) {
  const { data: messagesData } = await supabase
    .from("messages")
    .select("id, role, content, synthetic, created_at")
    .eq("task_id", taskId)
    .order("created_at", { ascending: true });

  const rows = messagesData ?? [];
  const assistantMessageIds = rows
    .filter((m) => m.role === "assistant")
    .map((m) => m.id);
  const usageResult =
    assistantMessageIds.length > 0
      ? await supabase
          .from("claude_usage_metrics")
          .select("message_id, cost_micro_usd")
          .in("message_id", assistantMessageIds)
      : { data: [] };

  const costByMessageId = new Map<string, number>();
  for (const row of usageResult.data ?? []) {
    if (!row.message_id) continue;
    const previous = costByMessageId.get(row.message_id) ?? 0;
    costByMessageId.set(row.message_id, previous + Number(row.cost_micro_usd ?? 0));
  }

  const messages: MessageRow[] = rows.map((m) => ({
    id: m.id,
    role: m.role as MessageRow["role"],
    content: m.content,
    synthetic: m.synthetic,
    created_at: m.created_at,
    costMicroUsd: costByMessageId.get(m.id),
  }));

  const approvalsByToolUseId = await pairApprovalsWithMessages({
    workspaceId,
    hubspotConnectionId,
    messages,
  });

  return {
    messages,
    approvalsByToolUseId,
    incompleteTurn: isLastTurnIncomplete(messages),
  };
}

function isLastTurnIncomplete(messages: MessageRow[]): boolean {
  const last = messages[messages.length - 1];
  if (!last || last.role !== "assistant") return false;
  return getToolUses(last.content).length > 0;
}

function withQuery(
  base: string,
  values: {
    chat?: string | null;
    file?: string | null;
    category?: string | null;
    panel?: SidePanel | null;
  },
) {
  const params = new URLSearchParams();
  if (values.chat) params.set("chat", values.chat);
  if (values.file) params.set("file", values.file);
  if (values.category && !values.file) params.set("category", values.category);
  if (values.panel && !values.file && !values.category) params.set("panel", values.panel);
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

function asCategory(value: string): FileCategory | null {
  return isFileCategory(value) ? value : null;
}

function isTextPreviewMime(mime: string) {
  return (
    mime.startsWith("text/") ||
    mime === "application/json" ||
    mime === "text/csv" ||
    mime === "text/markdown"
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function statusLabel(status: string) {
  if (status === "done") return "Concluída";
  if (status === "in_progress") return "Em andamento";
  if (status === "archived") return "Arquivada";
  return "Aberta";
}
