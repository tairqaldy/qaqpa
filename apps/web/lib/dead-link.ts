// A dead pass, deal or plan link (flow spec §7.3, §7.4). proxy.ts rewrites a link of the wrong shape to a path no
// route serves, so Next answers a real 404 with the root not-found page (app/not-found.tsx); this request header
// tells that page which link it was, so it shows the same 404 as the route's own (NotFoundView kind, the pay shell).

export const DEAD_HEADER = "x-qaqpa-dead";

export type DeadKind = "pass" | "deal" | "plan";

export function isDeadKind(v: unknown): v is DeadKind {
  return v === "pass" || v === "deal" || v === "plan";
}
