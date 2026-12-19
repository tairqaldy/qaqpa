/** `NEXT_PUBLIC_USE_MOCKS=1` makes lib/api.ts answer from apps/web/mocks instead of /api (issue A1). */
export const USE_MOCKS = process.env.NEXT_PUBLIC_USE_MOCKS === "1";

/** How often pages poll while a status can still change (api-contract §4). */
export const POLL_MS = 3000;
