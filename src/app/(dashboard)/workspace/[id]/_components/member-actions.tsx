"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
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
        <span className="text-[11px] mb-1 block">Convidar por email</span>
        <input
          type="email"
          name="email"
          value={emailValue}
          onChange={(e) => setEmailValue(e.target.value)}
          required
          placeholder="colega@exemplo.com"
          className="w-full px-2 py-1 bg-bg border-2 border-t-border-dark border-l-border-dark border-r-border-light border-b-border-light outline outline-1 outline-border-darker"
        />
      </label>
      <Button type="submit" disabled={pending}>
        {pending ? "Enviando…" : "Convidar"}
      </Button>
      {state.ok && state.outcome && (
        <span className="basis-full text-[11px] text-text-secondary">
          {state.outcome.kind === "direct_add"
            ? `${state.outcome.email} adicionado(a) ao workspace.`
            : `Convite enviado para ${state.outcome.email}.`}
        </span>
      )}
      {!state.ok && state.error && (
        <span className="basis-full text-[11px] text-warning">{state.error}</span>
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
    <table className="w-full border border-border-darker text-[12px]">
      <thead className="bg-surface text-[11px]">
        <tr>
          <Th>Pessoa</Th>
          <Th>Email</Th>
          <Th className="w-32">Papel</Th>
          <Th className="w-32">Desde</Th>
          {isOwner && <Th className="w-24"></Th>}
        </tr>
      </thead>
      <tbody>
        {members.map((m) => (
          <tr key={m.user_id} className="border-t border-border-dark">
            <Td>{m.name ?? "—"}</Td>
            <Td className="font-mono text-[11px]">{m.email}</Td>
            <Td>
              {m.is_owner ? (
                <span className="text-accent font-bold">Owner</span>
              ) : (
                <span className="text-text-disabled">Member</span>
              )}
            </Td>
            <Td className="text-text-disabled">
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
    </table>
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
      <p className="text-[11px] text-text-disabled mb-1">
        Convites pendentes ({invitations.length})
      </p>
      <table className="w-full border border-border-darker text-[12px]">
        <thead className="bg-surface text-[11px]">
          <tr>
            <Th>Email</Th>
            <Th className="w-32">Enviado em</Th>
            {isOwner && <Th className="w-24"></Th>}
          </tr>
        </thead>
        <tbody>
          {invitations.map((inv) => (
            <tr key={inv.id} className="border-t border-border-dark">
              <Td className="font-mono text-[11px]">{inv.email}</Td>
              <Td className="text-text-disabled">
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
      </table>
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
        className="text-warning underline text-[11px] disabled:opacity-50"
      >
        {pending ? "Removendo…" : "remover"}
      </button>
      {!state.ok && state.error && (
        <span className="text-warning text-[11px] ml-2">{state.error}</span>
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
        className="text-warning underline text-[11px] disabled:opacity-50"
      >
        {pending ? "Revogando…" : "revogar"}
      </button>
      {!state.ok && state.error && (
        <span className="text-warning text-[11px] ml-2">{state.error}</span>
      )}
    </form>
  );
}

function Th({
  children,
  className = "",
}: {
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <th
      className={`text-left px-2 py-1 border-b border-border-darker font-bold ${className}`.trim()}
    >
      {children}
    </th>
  );
}

function Td({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <td className={`px-2 py-1 ${className}`.trim()}>{children}</td>;
}
