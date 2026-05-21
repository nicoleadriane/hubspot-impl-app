import type { NextRequest } from "next/server";
import { Webhook } from "svix";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// =============================================================================
// POST /api/clerk-webhooks
//
// Receives Clerk events (configured in the Clerk dashboard). We listen to
// `user.created` to reconcile Workspace invitations: when an invited email
// completes signup, Clerk fires this event, we look up any pending
// workspace_invitations rows matching the email, and add the user to
// workspace_members for each one.
//
// Signature verification via svix (Clerk uses Svix under the hood). The
// signing secret comes from CLERK_WEBHOOK_SIGNING_SECRET — set this from the
// Clerk dashboard → Webhooks → [your endpoint] → Signing Secret.
// =============================================================================

export const runtime = "nodejs";

type ClerkUserCreatedEvent = {
  type: "user.created";
  data: {
    id: string;
    email_addresses: { id: string; email_address: string }[];
    primary_email_address_id: string | null;
    first_name?: string | null;
    last_name?: string | null;
    image_url?: string | null;
    public_metadata?: Record<string, unknown>;
  };
};

type ClerkWebhookEvent = ClerkUserCreatedEvent | { type: string; data: unknown };

export async function POST(req: NextRequest): Promise<Response> {
  const secret = process.env.CLERK_WEBHOOK_SIGNING_SECRET;
  if (!secret) {
    console.error("[clerk-webhook] CLERK_WEBHOOK_SIGNING_SECRET not set");
    return new Response("Webhook not configured", { status: 500 });
  }

  const svixId = req.headers.get("svix-id");
  const svixTimestamp = req.headers.get("svix-timestamp");
  const svixSignature = req.headers.get("svix-signature");
  if (!svixId || !svixTimestamp || !svixSignature) {
    return new Response("Missing svix signature headers", { status: 400 });
  }

  const payload = await req.text();
  let event: ClerkWebhookEvent;
  try {
    const wh = new Webhook(secret);
    event = wh.verify(payload, {
      "svix-id": svixId,
      "svix-timestamp": svixTimestamp,
      "svix-signature": svixSignature,
    }) as ClerkWebhookEvent;
  } catch (err) {
    console.error(
      "[clerk-webhook] signature verification failed:",
      err instanceof Error ? err.message : String(err),
    );
    return new Response("Invalid signature", { status: 401 });
  }

  if (event.type === "user.created") {
    await handleUserCreated(event as ClerkUserCreatedEvent);
    return new Response("ok", { status: 200 });
  }

  // Unhandled event types are not errors — Clerk may send things we don't
  // listen to. Return 200 so it doesn't retry.
  return new Response("ignored", { status: 200 });
}

async function handleUserCreated(event: ClerkUserCreatedEvent): Promise<void> {
  const user = event.data;
  const primaryEmail = user.email_addresses.find((e) => e.id === user.primary_email_address_id)
    ?.email_address;
  if (!primaryEmail) {
    console.error("[clerk-webhook] user.created without primary email", user.id);
    return;
  }

  const admin = createSupabaseAdminClient();

  // Upsert the user row so FKs resolve. requireUser does this on first hit
  // too, but doing it eagerly here means the workspace_members insert below
  // can reference the user id immediately.
  const fullName = [user.first_name, user.last_name].filter(Boolean).join(" ") || null;
  const { error: upsertErr } = await admin.from("users").upsert({
    id: user.id,
    email: primaryEmail,
    name: fullName,
    avatar_url: user.image_url ?? null,
  });
  if (upsertErr) {
    console.error("[clerk-webhook] users upsert failed:", upsertErr.message);
    // Continue — invitation reconciliation may still be useful.
  }

  // Find pending invitations matching this email. Multiple workspaces may
  // have invited the same person; one signup accepts all of them.
  const { data: pendingInvites, error: lookupErr } = await admin
    .from("workspace_invitations")
    .select("id, workspace_id")
    .ilike("email", primaryEmail)
    .is("revoked_at", null)
    .is("accepted_at", null);

  if (lookupErr) {
    console.error("[clerk-webhook] invitations lookup failed:", lookupErr.message);
    return;
  }
  if (!pendingInvites || pendingInvites.length === 0) {
    // Normal: regular signup that wasn't via a workspace invite.
    return;
  }

  for (const invite of pendingInvites) {
    const { error: memberErr } = await admin
      .from("workspace_members")
      .insert({ workspace_id: invite.workspace_id, user_id: user.id });
    if (memberErr) {
      console.error(
        "[clerk-webhook] workspace_members insert failed for invite",
        invite.id,
        memberErr.message,
      );
      continue;
    }

    const { error: markErr } = await admin
      .from("workspace_invitations")
      .update({
        accepted_at: new Date().toISOString(),
        accepted_user_id: user.id,
      })
      .eq("id", invite.id);
    if (markErr) {
      console.error(
        "[clerk-webhook] invitation accept-mark failed:",
        invite.id,
        markErr.message,
      );
    }
  }
}
