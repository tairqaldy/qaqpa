import type { Metadata } from "next";
import { NotFoundView } from "@/components/content/not-found-view";
import { PublicShell } from "@/components/shell/public-shell";

export const metadata: Metadata = {
  title: "Page not found",
  description: "This link doesn't lead anywhere. Pass and deal links are long, so check you copied all of it.",
};

export default function NotFound() {
  return (
    <PublicShell width="wide">
      <NotFoundView />
    </PublicShell>
  );
}
