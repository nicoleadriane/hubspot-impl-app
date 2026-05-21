import Anthropic from "@anthropic-ai/sdk";

// =============================================================================
// Raw Anthropic SDK client. Most call sites go through the ChatProvider seam
// (`./providers`); this export remains for the few tool paths that need
// Anthropic-specific APIs the seam intentionally does not expose (e.g.,
// Files API uploads in `tools/read-workspace-context-file.ts`). Those paths
// are gated by capability checks; non-Anthropic providers won't reach them.
//
// The constructor does not throw if the key is missing; the first API call
// does. That deferral keeps module load safe in environments that haven't
// configured the key yet (tests, build steps).
// =============================================================================

export const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});
