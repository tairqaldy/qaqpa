// Writes real API responses from the demo world (fixed rates, fixed clock) to docs/api-examples/,
// so the web app's mocks match the server exactly. Run: pnpm --filter @qaqpa/server examples
import { mkdirSync, writeFileSync } from "node:fs";
import { makeTestKit } from "@qaqpa/core/testing";
import { createFakeOverpay } from "@qaqpa/core/overpay";
import { createApp } from "../src/http/app.ts";
import { seedDemo } from "../src/demo.ts";
import { jobList } from "../src/jobs/scheduler.ts";

const out = new URL("../../../docs/api-examples/", import.meta.url);
mkdirSync(out, { recursive: true });

const kit = makeTestKit();
kit.ctx.ai = createFakeOverpay(); // the demo AI, so Esep shows a real report instead of the fallback
await seedDemo(kit.ctx);
const app = createApp(kit.ctx);
const jobs = jobList(kit.ctx);
const run = async (n = 1) => { for (let i = 0; i < n; i++) for (const j of jobs) await j.run(); };
const admin = { authorization: `Bearer ${kit.ctx.cfg.ADMIN_TOKEN}` };

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await app.request(path, {
    method,
    headers: { ...headers, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  try { return JSON.parse(text); } catch { return text; }
}
function save(name: string, data: unknown) {
  writeFileSync(new URL(name, out), typeof data === "string" ? data : JSON.stringify(data, null, 2) + "\n");
  console.log("wrote", name);
}

save("plans.json", await call("GET", "/api/plans"));
save("health.json", await call("GET", "/api/health")); // public: ok flags only
save("admin-health.json", await call("GET", "/api/admin/health", undefined, admin)); // balances and Overpay credit

// A pass through every state the checkout page shows.
const { token } = await call("POST", "/api/passes", { planSlug: "insider" });
save("pass-awaiting.json", await call("GET", `/api/passes/${token}`));
save("quote-3-periods.json", await call("POST", `/api/passes/${token}/quote`, { periods: 3 }));
await call("POST", "/api/passes/" + token + "/quote", { periods: 1 });
await call("POST", "/api/demo/simulate", { token, zec: "0.003" });
await run();
save("pass-seen.json", await call("GET", `/api/passes/${token}`));
kit.clock.advance(6); await run();
save("pass-partial.json", await call("GET", `/api/passes/${token}`));
await call("POST", "/api/demo/simulate", { token });
kit.clock.advance(6); await run();
save("pass-active.json", await call("GET", `/api/passes/${token}`));

// A deal from both sides, from payment to payout.
const d = await call("POST", "/api/demo/deals", {});
save("deal-buyer-awaiting-payment.json", await call("GET", `/api/deals/${d.buyerToken}`));
await call("POST", `/api/demo/deals/${d.buyerToken}/simulate`, { step: "payment" });
kit.clock.advance(6); await run();
save("deal-seller-awaiting-transfer.json", await call("GET", `/api/deals/${d.sellerToken}`));
await call("POST", `/api/demo/deals/${d.sellerToken}/simulate`, { step: "transfer" });
for (let i = 0; i < 4; i++) { kit.clock.advance(6); await run(); }
save("deal-seller-released.json", await call("GET", `/api/deals/${d.sellerToken}`));
save("deal-buyer-released.json", await call("GET", `/api/deals/${d.buyerToken}`));

// Dashboard.
const month = "2026-12"; // the demo clock starts on 19 Dec 2026
save("admin-summary.json", await call("GET", `/api/admin/summary?month=${month}`, undefined, admin));
save("admin-ledger.json", await call("GET", `/api/admin/ledger?from=${month}-01&to=${month}-31`, undefined, admin));
save("admin-esep-report.json", await call("POST", "/api/admin/esep/report", { from: `${month}-01`, to: `${month}-31`, regime: "simplified", lang: "ru" }, admin));
save("admin-deals.json", await call("GET", "/api/admin/deals", undefined, admin));
save("admin-export.csv", await call("GET", `/api/admin/export.csv?from=${month}-01&to=${month}-31`, undefined, admin));
save("error-not-found.json", await call("GET", "/api/passes/AAAAAAAAAAAAAAAAAAAAAA"));

// The same pass a month later: grace, then expired.
kit.clock.advance(30 * 86400 + 60); await run();
save("pass-grace.json", await call("GET", `/api/passes/${token}`));
kit.clock.advance(3 * 86400); await run();
save("pass-expired.json", await call("GET", `/api/passes/${token}`));

