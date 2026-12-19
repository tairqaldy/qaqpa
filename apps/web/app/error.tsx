"use client"; // Error boundaries must be Client Components

import { ErrorView } from "@/components/content/error-view";

/** Next 16 passes `retry` (re-fetch and re-render the segment); see node_modules/next/dist/docs/.../error.md. */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorView error={error} retry={retry} />;
}
