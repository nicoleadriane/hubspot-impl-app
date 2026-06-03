import type Anthropic from "@anthropic-ai/sdk";
import type { ToolPolicy } from "./tools/policy";

// =============================================================================
// Wire format for the SSE stream from POST /api/tasks/[taskId]/messages.
//
// Lives in its own module (not in chat.ts) so the client-side stream consumer
// can import the type without pulling node-only chat-loop code into the
// browser bundle. The server emits these; the `useChat` hook narrows on them.
// =============================================================================

export type ChatEvent =
  | Anthropic.Messages.RawMessageStreamEvent // pass-through SDK events
  | {
      type: "tool_executed";
      tool_use_id: string;
      name: string;
      input: unknown;
      assistantMessageId?: string;
      result: unknown;
      is_error: boolean;
      durationMs: number;
      toolPolicy?: ToolPolicy;
      // Set when this execution was a forced dry-run that left a
      // pending_write_approvals row. UI uses it to render the
      // [Aprovar]/[Rejeitar] card immediately.
      pendingApproval?: { expiresAt: string };
    }
  | { type: "turn_persisted"; messageId: string; role: "user" | "assistant"; synthetic: boolean }
  | { type: "error"; code: string; message: string }
  | { type: "done"; rounds: number };
