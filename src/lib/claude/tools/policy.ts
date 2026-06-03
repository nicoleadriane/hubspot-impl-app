// =============================================================================
// Tool policy registry.
//
// This is the single source of truth for what a tool is allowed to do and
// what safety path it must take. The model can ask for a tool; this registry
// decides whether the server treats it as HubSpot-bound, write-gated, bulk,
// destructive, or direct.
// =============================================================================

export type ToolRiskLevel = "low" | "medium" | "high";

export type ToolTarget = "workspace" | "hubspot" | "external_web";

export type ToolActionType =
  | "workspace_read"
  | "workspace_file_write"
  | "client_context_update"
  | "hubspot_read"
  | "hubspot_write"
  | "hubspot_bulk_write"
  | "external_read";

export type ToolApprovalRequirement = "none" | "review" | "simple" | "strong";

export type ToolPolicy = {
  target: ToolTarget;
  actionType: ToolActionType;
  riskLevel: ToolRiskLevel;
  approval: ToolApprovalRequirement;
  requiresHubspotConnection: boolean;
  routesThroughWriteGate: boolean;
  scopeApprovalToHubspotConnection: boolean;
  isBulk: boolean;
  isDestructive: boolean;
  writesHubspot: boolean;
  labels: {
    target: string;
    action: string;
    risk: string;
    approval: string;
  };
};

export type ToolPolicyAuditSnapshot = Omit<ToolPolicy, "labels"> & {
  labels: ToolPolicy["labels"];
};

const RISK_LABELS: Record<ToolRiskLevel, string> = {
  low: "Baixo",
  medium: "Médio",
  high: "Alto",
};

const APPROVAL_LABELS: Record<ToolApprovalRequirement, string> = {
  none: "Sem aprovação",
  review: "Revisão obrigatória",
  simple: "Aprovação obrigatória",
  strong: "Aprovação forte",
};

function policy(input: Omit<ToolPolicy, "labels"> & { actionLabel: string; targetLabel: string }) {
  const { actionLabel, targetLabel, ...rest } = input;
  return {
    ...rest,
    labels: {
      target: targetLabel,
      action: actionLabel,
      risk: RISK_LABELS[input.riskLevel],
      approval: APPROVAL_LABELS[input.approval],
    },
  } satisfies ToolPolicy;
}

const WORKSPACE_READ = policy({
  target: "workspace",
  targetLabel: "Workspace",
  actionType: "workspace_read",
  actionLabel: "Leitura local",
  riskLevel: "low",
  approval: "none",
  requiresHubspotConnection: false,
  routesThroughWriteGate: false,
  scopeApprovalToHubspotConnection: false,
  isBulk: false,
  isDestructive: false,
  writesHubspot: false,
});

const HUBSPOT_READ = policy({
  target: "hubspot",
  targetLabel: "HubSpot",
  actionType: "hubspot_read",
  actionLabel: "Leitura HubSpot",
  riskLevel: "medium",
  approval: "none",
  requiresHubspotConnection: true,
  routesThroughWriteGate: false,
  scopeApprovalToHubspotConnection: false,
  isBulk: false,
  isDestructive: false,
  writesHubspot: false,
});

export const TOOL_POLICIES = {
  read_workspace_file: WORKSPACE_READ,
  search_hubspot_objects: HUBSPOT_READ,
  get_hubspot_object: HUBSPOT_READ,
  list_hubspot_properties: HUBSPOT_READ,
  list_hubspot_owners: HUBSPOT_READ,
  search_hubspot_lists: HUBSPOT_READ,
  get_hubspot_list: HUBSPOT_READ,
  list_hubspot_workflows: HUBSPOT_READ,
  get_hubspot_workflow: HUBSPOT_READ,
  update_client_context: policy({
    target: "workspace",
    targetLabel: "Contexto do cliente",
    actionType: "client_context_update",
    actionLabel: "Atualização de contexto",
    riskLevel: "medium",
    approval: "review",
    requiresHubspotConnection: false,
    routesThroughWriteGate: true,
    scopeApprovalToHubspotConnection: false,
    isBulk: false,
    isDestructive: false,
    writesHubspot: false,
  }),
  create_workspace_file: policy({
    target: "workspace",
    targetLabel: "Arquivos",
    actionType: "workspace_file_write",
    actionLabel: "Criação local",
    riskLevel: "low",
    approval: "none",
    requiresHubspotConnection: false,
    routesThroughWriteGate: false,
    scopeApprovalToHubspotConnection: false,
    isBulk: false,
    isDestructive: false,
    writesHubspot: false,
  }),
  create_hubspot_object: policy({
    target: "hubspot",
    targetLabel: "HubSpot",
    actionType: "hubspot_write",
    actionLabel: "Escrita HubSpot",
    riskLevel: "high",
    approval: "simple",
    requiresHubspotConnection: true,
    routesThroughWriteGate: true,
    scopeApprovalToHubspotConnection: true,
    isBulk: false,
    isDestructive: false,
    writesHubspot: true,
  }),
  update_hubspot_object: policy({
    target: "hubspot",
    targetLabel: "HubSpot",
    actionType: "hubspot_write",
    actionLabel: "Escrita HubSpot",
    riskLevel: "high",
    approval: "simple",
    requiresHubspotConnection: true,
    routesThroughWriteGate: true,
    scopeApprovalToHubspotConnection: true,
    isBulk: false,
    isDestructive: false,
    writesHubspot: true,
  }),
  bulk_upsert_hubspot_objects: policy({
    target: "hubspot",
    targetLabel: "HubSpot",
    actionType: "hubspot_bulk_write",
    actionLabel: "Bulk HubSpot",
    riskLevel: "high",
    approval: "strong",
    requiresHubspotConnection: true,
    routesThroughWriteGate: true,
    scopeApprovalToHubspotConnection: true,
    isBulk: true,
    isDestructive: false,
    writesHubspot: true,
  }),
  create_hubspot_property: policy({
    target: "hubspot",
    targetLabel: "HubSpot",
    actionType: "hubspot_write",
    actionLabel: "Alteração de schema",
    riskLevel: "high",
    approval: "simple",
    requiresHubspotConnection: true,
    routesThroughWriteGate: true,
    scopeApprovalToHubspotConnection: true,
    isBulk: false,
    isDestructive: false,
    writesHubspot: true,
  }),
  bulk_create_hubspot_properties: policy({
    target: "hubspot",
    targetLabel: "HubSpot",
    actionType: "hubspot_bulk_write",
    actionLabel: "Bulk de schema",
    riskLevel: "high",
    approval: "strong",
    requiresHubspotConnection: true,
    routesThroughWriteGate: true,
    scopeApprovalToHubspotConnection: true,
    isBulk: true,
    isDestructive: false,
    writesHubspot: true,
  }),
  web_search: policy({
    target: "external_web",
    targetLabel: "Web",
    actionType: "external_read",
    actionLabel: "Busca externa",
    riskLevel: "medium",
    approval: "none",
    requiresHubspotConnection: false,
    routesThroughWriteGate: false,
    scopeApprovalToHubspotConnection: false,
    isBulk: false,
    isDestructive: false,
    writesHubspot: false,
  }),
  web_search_20250305: policy({
    target: "external_web",
    targetLabel: "Web",
    actionType: "external_read",
    actionLabel: "Busca externa",
    riskLevel: "medium",
    approval: "none",
    requiresHubspotConnection: false,
    routesThroughWriteGate: false,
    scopeApprovalToHubspotConnection: false,
    isBulk: false,
    isDestructive: false,
    writesHubspot: false,
  }),
} satisfies Record<string, ToolPolicy>;

export type KnownToolName = keyof typeof TOOL_POLICIES;

export function getToolPolicy(toolName: string): ToolPolicy | null {
  return (TOOL_POLICIES as Record<string, ToolPolicy | undefined>)[toolName] ?? null;
}

export function getToolPolicyForAudit(toolName: string): ToolPolicyAuditSnapshot | null {
  const policy = getToolPolicy(toolName);
  return policy ? { ...policy, labels: { ...policy.labels } } : null;
}

export function requiresHubspotConnection(toolName: string): boolean {
  return getToolPolicy(toolName)?.requiresHubspotConnection ?? false;
}

export function routesThroughWriteGate(toolName: string): boolean {
  return getToolPolicy(toolName)?.routesThroughWriteGate ?? false;
}

export function scopeApprovalToHubspotConnection(toolName: string): boolean {
  return getToolPolicy(toolName)?.scopeApprovalToHubspotConnection ?? false;
}
