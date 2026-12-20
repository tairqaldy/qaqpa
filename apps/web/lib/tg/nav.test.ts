import { describe, expect, it } from "vitest";
import { canGoBack, initialNav, navReducer, parseMockScreen, parseStartParam, screenKey, topScreen, type NavState } from "./nav";

const home: NavState = { stack: [{ kind: "home" }], sheet: null, dir: 1 };

describe("navReducer", () => {
  it("pushes, pops and never pops the last screen", () => {
    const a = navReducer(home, { type: "push", screen: { kind: "pass", number: 1042 } });
    expect(screenKey(topScreen(a))).toBe("pass-1042");
    expect(a.dir).toBe(1);
    expect(canGoBack(a)).toBe(true);
    const b = navReducer(a, { type: "pop" });
    expect(b.stack).toEqual([{ kind: "home" }]);
    expect(b.dir).toBe(-1);
    expect(navReducer(b, { type: "pop" })).toBe(b);
    expect(canGoBack(b)).toBe(false);
  });

  it("does not push the screen that is already on top", () => {
    const a = navReducer(home, { type: "push", screen: { kind: "deal", id: 7 } });
    expect(navReducer(a, { type: "push", screen: { kind: "deal", id: 7 } })).toBe(a);
  });

  it("Back closes an open sheet before it pops", () => {
    const deal = navReducer(home, { type: "push", screen: { kind: "deal", id: 8 } });
    const sheet = navReducer(deal, { type: "openSheet", sheet: { kind: "problem", dealId: 8 } });
    expect(canGoBack(navReducer(home, { type: "openSheet", sheet: { kind: "settings" } }))).toBe(true);
    const closed = navReducer(sheet, { type: "back" });
    expect(closed.sheet).toBeNull();
    expect(screenKey(topScreen(closed))).toBe("deal-8");
    expect(screenKey(topScreen(navReducer(closed, { type: "back" })))).toBe("home");
  });

  it("replace swaps the intro for home, so Back never returns to it", () => {
    const intro: NavState = { stack: [{ kind: "intro" }], sheet: null, dir: 1 };
    const next = navReducer(intro, { type: "replace", screen: { kind: "home" } });
    expect(next.stack).toEqual([{ kind: "home" }]);
    expect(canGoBack(next)).toBe(false);
  });

  it("reset never leaves an empty stack", () => {
    expect(navReducer(home, { type: "reset", stack: [] }).stack).toEqual([{ kind: "home" }]);
  });
});

describe("parseStartParam", () => {
  it("reads passes, deals and the creator screen", () => {
    expect(parseStartParam("p_1042")).toEqual({ kind: "pass", number: 1042 });
    expect(parseStartParam("d_7")).toEqual({ kind: "deal", id: 7 });
    expect(parseStartParam("creator")).toEqual({ kind: "creator" });
    expect(parseStartParam("start")).toEqual({ kind: "start" });
    expect(initialNav({ open: "start", introSeen: false }).stack).toEqual([{ kind: "home" }, { kind: "start" }]);
  });

  it("refuses anything else", () => {
    for (const v of [null, undefined, "", "p_", "p_0", "p_-1", "x_1", "p_1042&x", "P_1", "p_1234567890123", "creator2", " d_7"]) {
      expect(parseStartParam(v)).toBeNull();
    }
  });
});

describe("initialNav", () => {
  it("opens the target above home", () => {
    expect(initialNav({ startParam: "d_9", introSeen: false }).stack).toEqual([{ kind: "home" }, { kind: "deal", id: 9 }]);
    expect(initialNav({ open: "p_1057", introSeen: true }).stack).toEqual([{ kind: "home" }, { kind: "pass", number: 1057 }]);
  });

  it("shows the intro once", () => {
    expect(initialNav({ introSeen: false }).stack).toEqual([{ kind: "intro" }]);
    expect(initialNav({ introSeen: true }).stack).toEqual([{ kind: "home" }]);
  });
});

describe("parseMockScreen", () => {
  it("maps screens, sheets and forced states", () => {
    expect(parseMockScreen("creator")?.nav.stack.map(screenKey)).toEqual(["home", "creator"]);
    expect(parseMockScreen("settings")?.nav.sheet).toEqual({ kind: "settings" });
    expect(parseMockScreen("problem-8")?.nav).toMatchObject({ sheet: { kind: "problem", dealId: 8 } });
    expect(parseMockScreen("received-8")?.nav).toMatchObject({ sheet: { kind: "received", dealId: 8 } });
    expect(parseMockScreen("decline-10")?.nav.stack.map(screenKey)).toEqual(["home", "deal-10"]);
    expect(parseMockScreen("pass-1061")?.nav.stack.map(screenKey)).toEqual(["home", "pass-1061"]);
    expect(parseMockScreen("expired")?.force).toBe("expired");
    expect(parseMockScreen("bad-sign-in")?.force).toBe("badSignIn");
    expect(parseMockScreen("not-found")?.nav.stack.map(screenKey)).toEqual(["home", "pass-9999"]);
  });

  it("ignores unknown values", () => {
    expect(parseMockScreen(null)).toBeNull();
    expect(parseMockScreen("deal-x")).toBeNull();
    expect(parseMockScreen("<script>")).toBeNull();
  });
});
