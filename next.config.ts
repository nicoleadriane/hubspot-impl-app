import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Per-file cap is 25MB (MAX_FILE_BYTES in workspace-context/types.ts).
      // 100MB lets a Workspace Member batch up to ~4 max-size files in one
      // submit. The hard limit on Supabase Storage payloads is much higher
      // (500MB) and on Anthropic Files API also 500MB; this is the Next.js
      // server-action body cap only.
      bodySizeLimit: "100mb",
    },
  },
};

export default nextConfig;
