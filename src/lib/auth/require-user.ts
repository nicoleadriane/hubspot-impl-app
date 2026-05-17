import { currentUser } from "@clerk/nextjs/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AuthUser = {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
};

export type RequireUserResult =
  | { ok: true; user: AuthUser }
  | { ok: false; reason: "not_signed_in" }
  | { ok: false; reason: "user_sync_failed"; message: string };

// Resolves the current Clerk user and ensures the matching `users` row exists.
// Every server-side authorization path must flow through this function so the
// Clerk → Supabase row reconciliation happens in exactly one place.
//
// The upsert is intentional: it keeps email/name/avatar fresh if the user
// updates them in Clerk, and creates the row on first contact for users who
// arrive via a workspace invite before ever creating a Client themselves.
export async function requireUser(): Promise<RequireUserResult> {
  const clerkUser = await currentUser();
  if (!clerkUser) return { ok: false, reason: "not_signed_in" };

  const user: AuthUser = {
    id: clerkUser.id,
    email: clerkUser.primaryEmailAddress?.emailAddress ?? "",
    name: clerkUser.fullName ?? clerkUser.firstName ?? null,
    avatarUrl: clerkUser.imageUrl ?? null,
  };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("users").upsert({
    id: user.id,
    email: user.email,
    name: user.name,
    avatar_url: user.avatarUrl,
  });
  if (error) return { ok: false, reason: "user_sync_failed", message: error.message };

  return { ok: true, user };
}
