// The 404 of the plan link page (/join/[slug]) (flow spec §7.3; job S1): what notFound() in this segment renders. The
// pay shell stays (header, testnet banner, footer), the same one the segment's loading.tsx draws, so a broken link
// doesn't swap the header after the skeleton; the copy names the link type. No metadata here (only the root
// not-found may export it); the segment's own page title stays.

import { NotFoundView } from "@/components/content/not-found-view";
import { PublicShell } from "@/components/shell/public-shell";

export default function NotFound() {
  return (
    <PublicShell>
      <NotFoundView kind="plan" />
    </PublicShell>
  );
}
