import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@clerk/nextjs/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createState, setCookieHeader } from "@/lib/hubspot/oauth-state";
import { HUBSPOT_REQUIRED_SCOPES } from "@/lib/hubspot/scopes";

const AUTHORIZE_URL = "https://app.hubspot.com/oauth/authorize";

export async function GET(req: NextRequest) {
  const workspaceId = req.nextUrl.searchParams.get("workspaceId");
  if (!workspaceId) {
    return NextResponse.redirect(new URL("/clients?error=missing_workspace", req.url));
  }

  const user = await currentUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const supabase = await createSupabaseServerClient();
  const { data: workspace } = await supabase
    .from("workspaces")
    .select("id, created_by")
    .eq("id", workspaceId)
    .maybeSingle();

  if (!workspace || workspace.created_by !== user.id) {
    return NextResponse.redirect(new URL("/clients?error=forbidden", req.url));
  }

  const { cookieValue, nonce } = createState(workspaceId);

  const params = new URLSearchParams({
    client_id: process.env.HUBSPOT_CLIENT_ID!,
    redirect_uri: process.env.HUBSPOT_REDIRECT_URI!,
    scope: HUBSPOT_REQUIRED_SCOPES.join(" "),
    state: nonce,
  });

  const response = NextResponse.redirect(`${AUTHORIZE_URL}?${params.toString()}`);
  response.headers.append("Set-Cookie", setCookieHeader(cookieValue));
  return response;
}
