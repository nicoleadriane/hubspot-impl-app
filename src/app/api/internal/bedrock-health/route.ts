import type { NextRequest } from "next/server";
import {
  parseBedrockHealthModel,
  runBedrockHealthCheck,
  verifyBedrockHealthAuth,
} from "@/lib/claude/providers/bedrock-health";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: NextRequest): Promise<Response> {
  const auth = verifyBedrockHealthAuth({
    authorizationHeader: req.headers.get("authorization"),
    env: process.env,
  });
  if (!auth.ok) {
    const message =
      auth.code === "not_configured"
        ? "Bedrock health check não configurado."
        : "Não autorizado.";
    return Response.json({ ok: false, code: auth.code, message }, { status: auth.status });
  }

  const model = parseBedrockHealthModel(req.nextUrl.searchParams.get("model"));
  if (!model) {
    return Response.json(
      {
        ok: false,
        code: "invalid_model",
        message: "Use model=haiku ou model=sonnet.",
      },
      { status: 400 },
    );
  }

  const result = await runBedrockHealthCheck({ model });
  return Response.json(result, { status: result.ok ? 200 : result.status });
}
