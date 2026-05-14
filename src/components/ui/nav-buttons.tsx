"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function BackButton() {
  const router = useRouter();
  return (
    <Button type="button" onClick={() => router.back()} aria-label="Back">
      ← Back
    </Button>
  );
}

export function ForwardButton() {
  const router = useRouter();
  return (
    <Button type="button" onClick={() => router.forward()} aria-label="Forward">
      Forward →
    </Button>
  );
}
