// G17: ADMIN_TOKEN guards the dashboard and the admin API, so a guessable one is refused at start.
import { describe, expect, it } from "vitest";
import { adminTokenProblem, loadConfig } from "../src/config.ts";

const STRONG = "Vq3x9TzK-p7Lm2Rw_8nYc4Hb"; // 24 characters, 22 different
const collect = () => { const lines: string[] = []; return { lines, out: (l: string) => { lines.push(l); } }; };

describe("ADMIN_TOKEN outside demo mode", () => {
  it.each([
    ["", /empty/],
    ["change-me", /placeholder/],
    ["changeme", /placeholder/],
    ["CHANGE_ME", /placeholder/],
    ["admin", /placeholder/],
    ["secret", /placeholder/],
    ["test", /placeholder/],
    ["change-me-long-random", /placeholder/], // the example in docs/spec/architecture.md
    ["change-me-to-something-long-and-random", /placeholder/],
    ["k8Hq2xZp4Lw9Rt7Vn3Yc5Bm", /24 characters/], // 23 random characters
    ["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", /variety/],
    ["abababababababababababababababab", /variety/],
    ["abcdefghijklmnopqrstuvwxyz0123", /sequence/],
    ["Password123Password123Password123", /repeats/],
    ["adminadminadmin123456789", /repeats/],
    ["k8H-k8H-k8H-Zp4Lw9Rt7Vn3Yc5Bm", /repeats/],
  ])("refuses %j and names the variable", (token, why) => {
    expect(adminTokenProblem(token)).toMatch(why);
    expect(() => loadConfig({ ADMIN_TOKEN: token })).toThrow(/^ADMIN_TOKEN /);
  });

  it("the error never suggests demo mode (it seeds demo data and is not for a real bot)", () => {
    expect(() => loadConfig({ ADMIN_TOKEN: "change-me" })).toThrow(/openssl rand -base64 32`\)\.$/);
    expect(() => loadConfig({ ADMIN_TOKEN: "change-me" })).not.toThrow(/DEMO_MODE/);
  });

  it("random tokens from the usual generators pass, hex included", () => {
    expect(adminTokenProblem("3f9a0c7e1b5d2864af0e9c3b")).toBeNull(); // openssl rand -hex 12: 24 hex characters
    expect(adminTokenProblem("9c1f0a4e7b3d28e6f5a0c9b1d4e72a38")).toBeNull(); // openssl rand -hex 16
    expect(adminTokenProblem("q2Vb9xL0+Tz/Mk3Rw8nYc4Hb7pJs1aFeUd6Gh5Ki2Lo=")).toBeNull(); // openssl rand -base64 32
  });

  it("accepts 24+ random characters, kept as given", () => {
    expect(adminTokenProblem(STRONG)).toBeNull();
    expect(loadConfig({ ADMIN_TOKEN: STRONG }).ADMIN_TOKEN).toBe(STRONG);
    expect(loadConfig({ ADMIN_TOKEN: "a-long-admin-token-123456" }).ADMIN_TOKEN).toBe("a-long-admin-token-123456"); // config.test.ts's token
  });
});

describe("ADMIN_TOKEN in demo mode", () => {
  it("a missing or weak token is replaced by a generated one, printed once", () => {
    for (const given of [undefined, "", "change-me", "short"]) {
      const c = collect();
      const cfg = loadConfig({ DEMO_MODE: "1", ADMIN_TOKEN: given }, c.out);
      expect(adminTokenProblem(cfg.ADMIN_TOKEN)).toBeNull();
      expect(cfg.ADMIN_TOKEN).not.toBe(given);
      expect(c.lines).toHaveLength(1);
      expect(c.lines[0]).toContain("ADMIN_TOKEN");
      expect(c.lines[0]).toContain(cfg.ADMIN_TOKEN);
    }
    expect(loadConfig({ DEMO_MODE: "1" }, () => {}).ADMIN_TOKEN).not.toBe(loadConfig({ DEMO_MODE: "1" }, () => {}).ADMIN_TOKEN);
  });

  it("a strong token is kept and nothing is printed", () => {
    const c = collect();
    expect(loadConfig({ DEMO_MODE: "1", ADMIN_TOKEN: STRONG }, c.out).ADMIN_TOKEN).toBe(STRONG);
    expect(c.lines).toEqual([]);
  });
});
