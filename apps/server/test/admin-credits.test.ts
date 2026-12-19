import { describe, it, expect } from "vitest";
import { makeTestKit } from "@qaqpa/core/testing";
import { run } from "@qaqpa/core/db";
import { createApp } from "../src/http/app.ts";

const AUTH = { Authorization: "Bearer test-admin-token-123456" };

describe("http: admin credits and per-deal AI cost", () => {
  it("GET /api/admin/credits needs the admin token", async () => {
    const app = createApp(makeTestKit().ctx);
    expect((await app.request("/api/admin/credits")).status).toBe(401);
    expect((await app.request("/api/admin/credits", { headers: { Authorization: "Bearer wrong" } })).status).toBe(401);
  });

  it("GET /api/admin/credits answers the credits DTO (simulated without an Overpay token)", async () => {
    const app = createApp(makeTestKit().ctx);
    const r = await app.request("/api/admin/credits", { headers: AUTH });
    expect(r.status).toBe(200);
    const body = (await r.json()) as Record<string, unknown>;
    expect(body.simulated).toBe(true);
    expect(body.network).toBe("mainnet");
    expect(body).toHaveProperty("balanceCents");
    expect(body).toHaveProperty("fetchedAt");
  });

  it("GET /api/admin/deals gives every deal its AI cost: linked none and 0 cents when no AI run drafted it", async () => {
    const kit = makeTestKit();
    const app = createApp(kit.ctx);
    run(kit.ctx.db, "INSERT INTO deals(id, seller_token, buyer_token, invite_code, kind, terms_json, price_zat, fee_zat, created_by, seller_tg_id, addr_index, address, status, created_at, updated_at) VALUES (1, 'seller-token-1-xxxxxxxx', 'buyer-token-1-xxxxxxxxx', 'invite-code-1-xxxxxxxxx', 'service', '{}', 5000000, 50000, 'seller', '1001', 2001, 'utest1d', 'released', 1, 1)");
    const list = (await (await app.request("/api/admin/deals", { headers: AUTH })).json()) as { id: number; ai: { dealId: number; linked: string; runs: number; costCents: number; feeZat: number } | null }[];
    expect(list).toHaveLength(1);
    expect(list[0]!.ai).toMatchObject({ dealId: 1, linked: "none", runs: 0, costCents: 0, feeZat: 50000 });
  });
});
