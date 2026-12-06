// Status pill for Initiatives. Parallel to TaskStatusBadge.
// Initiative status set is smaller than Task's: open / done / archived.
import { Badge, type BadgeTone } from "@/components/ui/badge";

type Props = {
  status: string;
};

const LABEL: Record<string, string> = {
  open: "Aberta",
  done: "Concluída",
  archived: "Arquivada",
};

const TONE: Record<string, BadgeTone> = {
  open: "accent",
  done: "success",
  archived: "neutral",
};

export function InitiativeStatusBadge({ status }: Props) {
  return <Badge tone={TONE[status] ?? "accent"}>{LABEL[status] ?? status}</Badge>;
}
