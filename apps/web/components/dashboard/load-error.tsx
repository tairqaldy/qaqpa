import { RotateCcw } from "lucide-react";
import type { ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";

export function LoadError({ error, retry }: { error: ApiError; retry: () => void | Promise<void> }) {
  return (
    <div className="grid justify-items-start gap-3 rounded-[18px] border border-dashed border-stroke-strong p-6">
      <p className="font-medium">Couldn&apos;t load this page</p>
      <p className="text-sm text-ink-2">{error.message}</p>
      <Button variant="outline" size="sm" onClick={() => void retry()}>
        <RotateCcw aria-hidden /> Try again
      </Button>
    </div>
  );
}
