import { Badge, type BadgeTone } from "@/components/ui/badge";

type Props = {
  status: string;
};

const LABEL: Record<string, string> = {
  open: "Aberta",
  in_progress: "Em andamento",
  done: "Concluída",
  archived: "Arquivada",
};

const TONE: Record<string, BadgeTone> = {
  open: "neutral",
  in_progress: "accent",
  done: "success",
  archived: "neutral",
};

export function TaskStatusBadge({ status }: Props) {
  return (
    <Badge tone={TONE[status] ?? "neutral"} dot={status === "in_progress"}>
      {LABEL[status] ?? status}
    </Badge>
  );
}
