// The server render path's loading state of the pass page (/p/[token]) (flow spec §7.1, job S2): the same
// skeleton the data shell shows through <Delayed>, inside the same shell, so the header never moves. Its shapes
// stay invisible for 200 ms (`delay`), so a quick answer never flashes them.
// `morph`: the skeleton's card carries the `pay-card` view-transition name and is there at once, so the tap on
// "Get a pass" (/join/[slug]) grows the plan card into it, and it grows into the real pay card when the page
// lands (§5.3, §1.5). Without it the plan card faded into grey bars that then snapped to the pay card.

import { PassSkeleton } from "@/components/flow/skeletons";
import { PublicShell } from "@/components/shell/public-shell";

export default function Loading() {
  return (
    <PublicShell>
      <PassSkeleton delay morph />
    </PublicShell>
  );
}
