import { describe, expect, it } from "vitest";
import { canAdvance, clampStep, miniAppSrc, parsePrice } from "./creator-setup/logic";

describe("parsePrice", () => {
  it("accepts whole tenge from 100 to 1 000 000", () => {
    expect(parsePrice("100")).toBe(100);
    expect(parsePrice("3500")).toBe(3500);
    expect(parsePrice("1 000 000")).toBe(1_000_000);
    expect(parsePrice("2\u202f000")).toBe(2000);
  });
  it("rejects the rest", () => {
    for (const bad of ["", "99", "1000001", "12.5", "12,5", "-300", "abc", "3500 ₸", "00000000"]) expect(parsePrice(bad)).toBeNull();
  });
});

describe("steps", () => {
  it("clamps to 0..4", () => {
    expect(clampStep(-3)).toBe(0);
    expect(clampStep(9)).toBe(4);
    expect(clampStep(2.7)).toBe(2);
    expect(clampStep(Number.NaN)).toBe(0);
  });
  it("blocks Next on the price step while the price is invalid, and after the last step", () => {
    expect(canAdvance(2, false)).toBe(false);
    expect(canAdvance(2, true)).toBe(true);
    expect(canAdvance(0, false)).toBe(true);
    expect(canAdvance(4, true)).toBe(false);
  });
});

describe("miniAppSrc", () => {
  it("follows the Mini App URL contract", () => {
    expect(miniAppSrc(3500, "lifetime", "dark")).toBe("/tg?mock=newcreator&screen=creator&frame=1&price=3500&period=lifetime&theme=dark");
  });
});
