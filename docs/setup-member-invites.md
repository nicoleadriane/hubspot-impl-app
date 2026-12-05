# Member invite setup

How to wire the Clerk side of the member-management feature. Both env vars
below need to be present in `.env.local` (dev) AND Vercel project settings (prod) for invites
to work end-to-end. Without them, the Owner-only invite form will fail with
a clear error message — local-user adds (when invitee already has an account)
will still work, only the email-invite path needs Clerk.

## 1. Clerk dashboard — enable invitations

1. Open the Clerk dashboard for the project (today: `hubspot-impl-app` on personal Gmail; see memory `clerk-app.md`).
2. Go to **User & Authentication → Restrictions**.
3. Find **Sign-up modes** and ensure "Restricted" or "Restricted with invitations" is selected, so users created via Invitation API are allowed even with sign-up otherwise locked down.
4. (Optional) Customize the invitation email template at **Customization → Emails → Invitation**.

## 2. Register the webhook endpoint

Clerk needs to fire `user.created` at our app so we can reconcile pending invitations.

### For local dev (ngrok)

```bash
# Install ngrok once
brew install ngrok

# Run your dev server on :3000 (npm run dev), then in a separate terminal:
ngrok http 3000

# Copy the https://*.ngrok.io URL from ngrok output. That's your webhook URL.
```

### Register the webhook in Clerk

1. Clerk dashboard → **Webhooks** → **Add Endpoint**.
2. Endpoint URL: `<your-app-url>/api/clerk-webhooks` (use the ngrok URL for dev, the Vercel URL for prod).
3. Subscribe to event: **`user.created`** only. Other events are ignored by the handler but subscribing to them just wastes traffic.
4. After saving, click into the endpoint → copy the **Signing Secret** (starts with `whsec_`).
5. Paste the signing secret into `CLERK_WEBHOOK_SIGNING_SECRET` env var.

## 3. Set `NEXT_PUBLIC_APP_URL`

When an invitation email is sent, Clerk's email contains a sign-up link. After the user signs up, they need to land somewhere meaningful — the `redirectUrl` we pass to `clerk.invitations.createInvitation()` becomes that landing page. We use `${NEXT_PUBLIC_APP_URL}/workspace/${workspaceId}` so the new user lands on the Workspace they were invited to.

- Dev: `NEXT_PUBLIC_APP_URL=http://localhost:3000`
- Prod (Vercel): `https://hubspot-impl-app.vercel.app`, no trailing slash.

## 4. Smoke test

1. As the Owner of a Workspace, open the Workspace page.
2. In the **Membros** panel, enter a new email (one that doesn't have a Clerk account yet).
3. Submit. Form shows "Convite enviado para X."
4. The invitee receives an email from Clerk titled "Você foi convidado…" (or similar — depends on template).
5. Invitee clicks the link → lands on Clerk sign-up → creates account.
6. Clerk fires `user.created` → `/api/clerk-webhooks` handles it → creates `users` row + `workspace_members` row + marks invitation accepted.
7. Invitee is redirected to `/workspace/{workspaceId}` and sees the Workspace. The Owner refreshes the Members panel and the pending invitation is gone, the new member appears in the Members table.

For the **existing-user** path (invitee already has a Clerk account in this Clerk instance), the form should report "X adicionado(a) ao workspace" instead of sending an email. The invitee sees the Workspace on their next page load — no signup involved.

## 5. Revoking invites

The Owner can click **revogar** next to any pending invitation. This calls `clerk.invitations.revokeInvitation()` (so the email link becomes invalid) and sets `revoked_at` locally (so the invite drops off the panel). Already-accepted invitations don't appear in the list and can't be revoked — to remove an accepted Member, use the **remover** button next to their row in the Members table.

## Failure modes

| Symptom | Cause | Fix |
|---|---|---|
| Form submit shows "Erro no Clerk: …" | `CLERK_SECRET_KEY` missing or invalid | Re-grab from Clerk dashboard, paste into env, restart dev server |
| Webhook signature verification fails (401 logged server-side) | `CLERK_WEBHOOK_SIGNING_SECRET` wrong, OR webhook endpoint registered for a different env | Confirm the signing secret matches the endpoint Clerk is sending to; ngrok URLs change every restart unless paid plan |
| Invite accepted but invitee not added to workspace_members | Webhook not being received (e.g. ngrok died, or Vercel URL not configured in Clerk) | Replay the webhook from Clerk dashboard → Webhooks → [endpoint] → Messages → click failed delivery → Replay |
| "Sign-up is restricted" page in Clerk | Sign-up mode locked without invitations allowed | Clerk → User & Auth → Restrictions → allow invitations |

