"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, THead, Th, Td } from "@/components/ui/table";
import {
  inviteMemberAction,
  removeMemberAction,
  revokeInvitationAction,
  type InviteMemberState,
  type RemoveMemberState,
  type RevokeInvitationState,
} from "../actions";
import type {
  MemberWithUser,
  WorkspaceInvitationRow,
} from "@/lib/workspace-members/types";

const INITIAL_INVITE: InviteMemberState = { ok: true };
const INITIAL_REMOVE: RemoveMemberState = { ok: true };
const INITIAL_REVOKE: RevokeInvitationState = { ok: true };

// Composite client component for the Members panel. Owns three concerns:
//   1. The invite-by-email form (Owner-only)
//   2. The members table with optional "remove" button (Owner-only)
//   3. The pending invitations table with optional "revoke" button (Owner-only)
//
// All three flow through server actions exported from the workspace actions
// file. Non-Owner viewers see the same data but without the action affordances
// — the server still gates ownership server-side via requireWorkspaceOwner.
export function MemberActions({
  workspaceId,
  members,
  invitations,
  isOwner,
}: {
  workspaceId: string;
  members: MemberWithUser[];
  invitations: WorkspaceInvitationRow[];
  isOwner: boolean;
}) {
  return (
    <div className="space-y-4">
      {isOwner && <InviteForm workspaceId={workspaceId} />}

      <MembersTable
        workspaceId={workspaceId}
        members={members}
        isOwner={isOwner}
      />

      {invitations.length > 0 && (
        <InvitationsTable
          workspaceId={workspaceId}
          invitations={invitations}
          isOwner={isOwner}
        />
      )}
    </div>
  );
}

function InviteForm({ workspaceId }: { workspaceId: string }) {
  const [state, formAction, pending] = useActionState(inviteMemberAction, INITIAL_INVITE);
  const [emailValue, setEmailValue] = useState("");

  // Clear the email field after a successful submission.
  const hasSucceeded = state.ok && "outcome" in state && state.outcome != null;
  if (hasSucceeded && emailValue !== "") {
    queueMicrotask(() => setEmailValue(""));
  }

  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <label className="block flex-1 min-w-[200px]">
        <span className="text-[13px] mb-1 block">Convidar por email</span>
        <input
          type="email"
          name="email"
          value={emailValue}
          onChange={(e) => setEmailValue(e.target.value)}
          required
          placeholder="colega@exemplo.com"
          className="w-full px-2 py-1 bg-bg border border-border "
        />
      </label>
      <Button type="submit" disabled={pending}>
        {pending ? "Enviando…" : "Convidar"}
      </Button>
      {state.ok && state.outcome && (
        <span className="basis-full text-[13px] text-text-secondary">
          {state.outcome.kind === "direct_add"
            ? `${state.outcome.email} adicionado(a) ao workspace.`
            : `Convite enviado para ${state.outcome.email}.`}
        </span>
      )}
      {!state.ok && state.error && (
        <span className="basis-full text-[13px] text-warning">{state.error}</span>
      )}
    </form>
  );
}

function MembersTable({
  workspaceId,
  members,
  isOwner,
}: {
  workspaceId: string;
  members: MemberWithUser[];
  isOwner: boolean;
}) {
  return (
    <Table>
      <THead>
        <tr>
          <Th>Pessoa</Th>
          <Th>Email</Th>
          <Th className="w-32">Papel</Th>
          <Th className="w-32">Desde</Th>
          {isOwner && <Th className="w-24"></Th>}
        </tr>
      </THead>
      <tbody>
        {members.map((m) => (
          <tr key={m.user_id} className="border-b border-border last:border-b-0 hover:bg-surface-raised/40">
            <Td>{m.name ?? "—"}</Td>
            <Td className="text-text-muted">{m.email}</Td>
            <Td>
              {m.is_owner ? (
                <Badge tone="accent">Dono</Badge>
              ) : (
                <Badge>Membro</Badge>
              )}
            </Td>
            <Td className="text-text-muted">
              {new Date(m.added_at).toLocaleDateString("pt-BR")}
            </Td>
            {isOwner && (
              <Td>
                {m.is_owner ? null : (
                  <RemoveButton workspaceId={workspaceId} userId={m.user_id} />
                )}
              </Td>
            )}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

function InvitationsTable({
  workspaceId,
  invitations,
  isOwner,
}: {
  workspaceId: string;
  invitations: WorkspaceInvitationRow[];
  isOwner: boolean;
}) {
  return (
    <div>
      <p className="text-[13px] text-text-muted mb-1">
        Convites pendentes ({invitations.length})
      </p>
      <Table>
        <THead>
          <tr>
            <Th>Email</Th>
            <Th className="w-32">Enviado em</Th>
            {isOwner && <Th className="w-24"></Th>}
          </tr>
        </THead>
        <tbody>
          {invitations.map((inv) => (
            <tr key={inv.id} className="border-b border-border last:border-b-0 hover:bg-surface-raised/40">
              <Td className="text-text-muted">{inv.email}</Td>
              <Td className="text-text-muted">
                {new Date(inv.created_at).toLocaleDateString("pt-BR")}
              </Td>
              {isOwner && (
                <Td>
                  <RevokeButton workspaceId={workspaceId} invitationId={inv.id} />
                </Td>
              )}
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

function RemoveButton({
  workspaceId,
  userId,
}: {
  workspaceId: string;
  userId: string;
}) {
  const [state, formAction, pending] = useActionState(removeMemberAction, INITIAL_REMOVE);
  return (
    <form action={formAction} className="inline">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="userId" value={userId} />
      <button
        type="submit"
        disabled={pending}
        className="text-warning underline text-[13px] disabled:opacity-50"
      >
        {pending ? "Removendo…" : "remover"}
      </button>
      {!state.ok && state.error && (
        <span className="text-warning text-[13px] ml-2">{state.error}</span>
      )}
    </form>
  );
}

function RevokeButton({
  workspaceId,
  invitationId,
}: {
  workspaceId: string;
  invitationId: string;
}) {
  const [state, formAction, pending] = useActionState(
    revokeInvitationAction,
    INITIAL_REVOKE,
  );
  return (
    <form action={formAction} className="inline">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="invitationId" value={invitationId} />
      <button
        type="submit"
        disabled={pending}
        className="text-warning underline text-[13px] disabled:opacity-50"
      >
        {pending ? "Revogando…" : "revogar"}
      </button>
      {!state.ok && state.error && (
        <span className="text-warning text-[13px] ml-2">{state.error}</span>
      )}
    </form>
  );
}


