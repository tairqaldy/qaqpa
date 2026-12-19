import { describe, expect, it } from "vitest";
import { applyProfile, COMMANDS, profileFor } from "../src/bot/profile.ts";

describe("bot profile", () => {
  it("fits Telegram's limits in every language", () => {
    for (const lang of ["ru", "en", "kk"] as const) {
      const p = profileFor(lang);
      expect(p.short.length).toBeLessThanOrEqual(120);
      expect(p.description.length).toBeLessThanOrEqual(512);
      expect(p.commands.map((c) => c.command)).toEqual([...COMMANDS]);
      for (const c of p.commands) {
        expect(c.command).toMatch(/^[a-z0-9_]{1,32}$/);
        expect(c.description.length).toBeGreaterThan(0);
        expect(c.description.length).toBeLessThanOrEqual(256);
      }
      expect(p.description).not.toMatch(/anonymous|untraceable|trustless|guaranteed|анонимн|гарантир/i);
    }
  });

  it("sets the default, Russian and Kazakh profiles and survives a failing call", async () => {
    const calls: string[] = [];
    const warns: string[] = [];
    const ctx = { log: { warn: (m: string) => warns.push(m) } } as never;
    const api = {
      setMyCommands: async (_c: unknown, o: { language_code?: string }) => { calls.push(`cmd:${o.language_code ?? ""}`); return true; },
      setMyDescription: async (_d: string, o: { language_code?: string }) => {
        if (o.language_code === "kk") throw new Error("Too Many Requests");
        calls.push(`desc:${o.language_code ?? ""}`); return true;
      },
      setMyShortDescription: async (_d: string, o: { language_code?: string }) => { calls.push(`short:${o.language_code ?? ""}`); return true; },
    } as never;
    await applyProfile(ctx, api);
    expect(calls).toEqual(["cmd:", "desc:", "short:", "cmd:ru", "desc:ru", "short:ru", "cmd:kk"]);
    expect(warns).toEqual(["bot profile not set"]);
  });
});
