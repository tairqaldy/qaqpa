// Plan link page fixtures (.loop/web/flow-spec.md §5.6, §1.6, D9; job J1). Plain data: no React, no network.
// The preview route app/(public)/styleguide/flow/join/[fixture]/page.tsx renders JoinScreen from these.
//
// Each plan starts from mocks/plans.json (never edited) and takes the slug, title and numbers of the live
// testnet plans where the spec names them (§5.6: `monthly` is qaqpa-insider-test, 2 000 ₸ for 30 days, 2 days
// of grace, up to 12 periods). Join links stay the mocks' placeholders.
//   monthly    the period control (1, 3, 12 months), the grace row, the Telegram line
//   practice   one period of 1 day, no grace, the guide line
//   lifetime   periodDays null: "once, for lifetime", no period control
//   error-429  monthly with the rate-limit error under the button (a tap answers 429 again)
//   plan-404   no plan: the plan 404 of §7.3 (NotFoundView kind "plan")
// A tap on "Get a pass" in a preview makes no pass: it waits as long as a create would, then opens the pass
// preview at `next` with the same `pay-card` morph the live page runs.

import type { JoinError } from "@/components/join/join-page";
import type { PlanDTO } from "@/lib/dto";
import plans from "@/mocks/plans.json";

export const JOIN_FIXTURE_NAMES = ["monthly", "practice", "lifetime", "error-429", "plan-404"] as const;
export type JoinFixtureName = (typeof JOIN_FIXTURE_NAMES)[number];

export function isJoinFixtureName(name: string): name is JoinFixtureName {
  return (JOIN_FIXTURE_NAMES as readonly string[]).includes(name);
}

export interface JoinFixture {
  /** null: the plan isn't on sale (renders the plan 404). */
  plan: PlanDTO | null;
  /** The inline error shown from the first render. */
  error?: JoinError;
  /** How a tap answers: "ok" opens `next`; otherwise it rejects with that error. */
  tap: "ok" | JoinError;
  /** The pass preview a successful tap opens (with ?from=join, the morph target). */
  next: string;
}

const MOCK_PLANS = plans as PlanDTO[];
function mockPlan(slug: string): PlanDTO {
  const p = MOCK_PLANS.find((x) => x.slug === slug);
  if (!p) throw new Error(`mocks/plans.json has no plan "${slug}"`);
  return structuredClone(p);
}

/** qaqpa-insider-test as /api/plans serves it, from the mock "insider" plan. */
const MONTHLY: PlanDTO = { ...mockPlan("insider"), slug: "qaqpa-insider-test", title: "Qaqpa Insider (test)" };
const PRACTICE: PlanDTO = mockPlan("practice");
const LIFETIME: PlanDTO = { ...mockPlan("forever"), slug: "qaqpa-insider-lifetime", title: "Qaqpa Insider · lifetime" };

const PASS_PREVIEW = "/styleguide/flow/pass/awaiting?from=join";

export const JOIN_FIXTURES: Record<JoinFixtureName, JoinFixture> = {
  monthly: { plan: MONTHLY, tap: "ok", next: PASS_PREVIEW },
  practice: { plan: PRACTICE, tap: "ok", next: PASS_PREVIEW },
  lifetime: { plan: LIFETIME, tap: "ok", next: "/styleguide/flow/pass/lifetime?from=join" },
  "error-429": { plan: MONTHLY, error: "rateLimited", tap: "rateLimited", next: PASS_PREVIEW },
  "plan-404": { plan: null, tap: "gone", next: PASS_PREVIEW },
};
