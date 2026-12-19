// The server render path's loading state of the Kepil deal page (/d/[token]) (flow spec §7.1, job S2): the same
// skeleton the data shell shows through <Delayed>, inside the same shell, so the header never moves. It
// stays invisible for 200 ms (`delay`), so a quick answer never flashes it.

import { DealSkeleton } from "@/components/flow/skeletons";
import { PublicShell } from "@/components/shell/public-shell";

export default function Loading() {
  return (
    <PublicShell>
      <DealSkeleton delay />
    </PublicShell>
  );
}
