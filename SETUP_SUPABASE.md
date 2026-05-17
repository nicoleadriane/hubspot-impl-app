# Supabase setup

Steps to take **once** when configuring this project (or a new environment).
Code-side (`@supabase/supabase-js` client, schema SQL, TypeScript types) is
already in place — these steps connect the app to a real Supabase project.

Expected time: **5–10 minutes**.

---

## 1. Create the Supabase project

### Option A — supabase.com (recommended for first setup)

1. Go to <https://supabase.com> and sign in (Google/GitHub OK).
2. **New Project** → pick an organization → name it (e.g. `hubspot-impl-app`).
3. Choose a region close to you (`sa-east-1` São Paulo, or `us-east-1`).
4. Set a strong database password (Supabase will show it once — save in 1Password / a password manager).
5. Wait ~2 min for provisioning.

### Option B — Vercel Marketplace

If the project is linked to Vercel:

1. Vercel Dashboard → your project → **Storage** → **Create Database** → **Supabase**.
2. Pick region + plan (Free tier is fine).
3. Vercel auto-injects `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   and `SUPABASE_SERVICE_ROLE_KEY` into the project's environment variables.

---

## 2. Configure Third Party Auth (Clerk → Supabase)

This is what makes Clerk-issued JWTs accepted by Supabase RLS.

1. In **Supabase Dashboard** → **Authentication** → **Sign In / Up** → scroll to **Third Party Auth**.
2. Click **Add provider** → **Clerk**.
3. Paste your **Clerk Frontend API URL**. To find it:
   - Clerk Dashboard → your app → **API Keys**
   - Copy the **Frontend API URL** (looks like `https://<your-app>.clerk.accounts.dev` in dev,
     or `https://clerk.<yourdomain>.com` in production).
4. Save. Supabase fetches Clerk's JWKS automatically.

After this, any signed-in Clerk session produces a JWT that Supabase verifies
and parses into `auth.jwt()` — RLS policies use `auth.jwt() ->> 'sub'` to get the
Clerk user id.

---

## 3. Run the migration

1. **Supabase Dashboard** → **SQL Editor** → **New query**.
2. Open [supabase/migrations/0001_init.sql](supabase/migrations/0001_init.sql), copy the entire file.
3. Paste into the SQL Editor → **Run**.
4. Verify in **Database** → **Tables**:
   - 6 tables: `users`, `clients`, `workspaces`, `workspace_members`, `tasks`, `messages`
   - RLS shows as **Enabled** on each
   - **Database** → **Functions** lists: `set_updated_at`, `current_clerk_user_id`,
     `is_workspace_member`

---

## 4. Copy the keys into `.env.local`

The dashboard navigation changed in 2026. Keys now live under **Settings → API Keys**
(not the old **Settings → API** path). There are two tabs:

- **API Keys** (default tab): the new format `sb_publishable_…` / `sb_secret_…`.
  These are the recommended path going forward but we are not using them yet.
- **Legacy anon, service_role API keys**: the keys we currently consume.
  These still work until end of 2026.

Use the **Legacy** tab for now:

| Variable | Where to find it |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | **Settings → API** → "Project URL" |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Settings → API Keys → Legacy** tab → `anon` `public` |
| `SUPABASE_SERVICE_ROLE_KEY` | **Settings → API Keys → Legacy** tab → `service_role` (⚠️ secret, bypasses RLS) |

Copy them into [.env.local](.env.local) (create if missing — based on
[.env.example](.env.example)).

> ⚠️ The `service_role` secret bypasses Row Level Security entirely. If you ever
> commit it or leak it in a screenshot, **rotate immediately** via the "Reset"
> button on the same dashboard page. Future migration to the new `sb_secret_…`
> format is tracked in [CONTEXT.md](CONTEXT.md) → "Deferred to prod hardening".

---

## 5. Verify end-to-end

```bash
npm run dev
```

1. Open <http://localhost:3000>, sign in via Clerk.
2. Go to **/clients**. Expected: empty table, no error banner. If the banner
   shows `Supabase not configured` you're missing the env vars (step 4).
3. DevTools → Network → look for a request to `<project>.supabase.co/rest/v1/clients`.
   Inspect the request headers — `Authorization: Bearer eyJ...` should be present
   (that's the Clerk-issued JWT).

---

## Troubleshooting

**Empty array even when you inserted a row via the SQL Editor**
RLS is doing its job — rows inserted by `service_role` in the SQL Editor have
`created_by` = whatever you set; if your `auth.jwt()->>'sub'` doesn't match
(or you weren't a `workspace_member`), the policy hides the row. Test by
inserting with `created_by = '<your_clerk_user_id>'`.

**`relation "public.users" does not exist`**
You haven't run the migration yet. Re-run step 3.

**`new row violates row-level security policy for table "clients"`**
The `created_by` column must equal the current Clerk user's id (the `sub`
claim). Make sure inserts pass `created_by`. The app's server clients do this
automatically once we wire up the create flow — for ad-hoc SQL Editor inserts,
pass it explicitly.

**Clerk JWT verification fails in Supabase**
Double-check the Frontend API URL in Supabase Third Party Auth matches what
Clerk shows under API Keys. Dev keys have a different URL than production keys.
