// loadConfig: the checks that stop a server from starting with an unsafe setup.
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.ts";

const ADMIN = { ADMIN_TOKEN: "a-long-admin-token-123456" };

describe("loadConfig", () => {
  it("refuses Kepil escrow on mainnet (custodial, testnet only)", () => {
    expect(() => loadConfig({ ...ADMIN, NETWORK: "mainnet", ESCROW_ENABLED: "1" })).toThrow(/ESCROW_ENABLED=1 is refused with NETWORK=mainnet/);
    expect(() => loadConfig({ ...ADMIN, NETWORK: "mainnet", ESCROW_ENABLED: "true", DEMO_MODE: "1" })).toThrow(/testnet only/);
  });

  it("accepts escrow on testnet, and mainnet with escrow off", () => {
    expect(loadConfig({ ...ADMIN, NETWORK: "testnet", ESCROW_ENABLED: "1" })).toMatchObject({ NETWORK: "testnet", ESCROW_ENABLED: true });
    expect(loadConfig({ ...ADMIN, ESCROW_ENABLED: "1" }).NETWORK).toBe("testnet"); // the default network
    expect(loadConfig({ ...ADMIN, NETWORK: "mainnet", ESCROW_ENABLED: "0" })).toMatchObject({ NETWORK: "mainnet", ESCROW_ENABLED: false });
    expect(loadConfig({ ...ADMIN, NETWORK: "mainnet" }).ESCROW_ENABLED).toBe(false);
  });

  it("still requires a long ADMIN_TOKEN outside demo mode", () => {
    expect(() => loadConfig({ ADMIN_TOKEN: "short" })).toThrow(/ADMIN_TOKEN/);
    expect(loadConfig({ DEMO_MODE: "1" }).DEMO_MODE).toBe(true);
  });

  it("ESCROW_PAY_WINDOW_SEC is at least 30 minutes, the shortest pay window acceptance allows", () => {
    expect(() => loadConfig({ ...ADMIN, ESCROW_PAY_WINDOW_SEC: "600" })).toThrow(/ESCROW_PAY_WINDOW_SEC/);
    expect(loadConfig({ ...ADMIN, ESCROW_PAY_WINDOW_SEC: "1800" }).ESCROW_PAY_WINDOW_SEC).toBe(1800);
    expect(loadConfig(ADMIN).ESCROW_PAY_WINDOW_SEC).toBe(3600);
  });

  it("AI_MAX_CENTS_PER_HOUR defaults to 100 and can be set", () => {
    expect(loadConfig(ADMIN).AI_MAX_CENTS_PER_HOUR).toBe(100);
    expect(loadConfig({ ...ADMIN, AI_MAX_CENTS_PER_HOUR: "250" }).AI_MAX_CENTS_PER_HOUR).toBe(250);
  });
});
