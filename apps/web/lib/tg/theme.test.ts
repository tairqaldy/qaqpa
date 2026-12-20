import { describe, expect, it } from "vitest";
import type { TgWebApp } from "./bridge";
import { applyScheme, applyViewportVars, mainButtonColors, paintChrome, schemeOf, viewportVars } from "./theme";

/** Just enough of an <html> element for applyScheme and applyViewportVars. */
function fakeRoot() {
  const classes = new Set<string>(["dark", "font"]);
  const props = new Map<string, string>();
  const style = {
    colorScheme: "",
    setProperty: (k: string, v: string) => void props.set(k, v),
  };
  const classList = {
    contains: (c: string) => classes.has(c),
    add: (c: string) => void classes.add(c),
    remove: (c: string) => void classes.delete(c),
  };
  return { el: { classList, style } as unknown as HTMLElement, classes, props, style };
}

describe("schemeOf", () => {
  it("follows Telegram's colorScheme, else the fallback", () => {
    expect(schemeOf({ colorScheme: "light" })).toBe("light");
    expect(schemeOf({ colorScheme: "dark" }, "light")).toBe("dark");
    expect(schemeOf(null, "light")).toBe("light");
    expect(schemeOf({ colorScheme: "sepia" as never })).toBe("dark");
  });
});

describe("applyScheme", () => {
  it("swaps the class and colour-scheme, keeps other classes, and reports a change once", () => {
    const r = fakeRoot();
    expect(applyScheme(r.el, "light")).toBe(true);
    expect([...r.classes].sort()).toEqual(["font", "light"]);
    expect(r.style.colorScheme).toBe("light");
    expect(applyScheme(r.el, "light")).toBe(false);
    expect(applyScheme(r.el, "dark")).toBe(true);
    expect(r.classes.has("light")).toBe(false);
  });
});

describe("mainButtonColors", () => {
  it("inverts the page in each scheme, and is red-on-black when destructive", () => {
    expect(mainButtonColors("dark")).toEqual({ color: "#f5f5f4", textColor: "#0a0a0a" });
    expect(mainButtonColors("light")).toEqual({ color: "#0a0a0a", textColor: "#fafaf9" });
    expect(mainButtonColors("light", true)).toEqual({ color: "#f87171", textColor: "#0a0a0a" });
  });
});

describe("viewportVars", () => {
  it("uses the stable height and adds the content safe area on top", () => {
    const vars = viewportVars({
      viewportStableHeight: 700.4,
      safeAreaInset: { top: 47, bottom: 34, left: 0, right: 0 },
      contentSafeAreaInset: { top: 46, bottom: 0, left: 0, right: 0 },
    });
    expect(vars).toEqual({ "--tg-vh": "700px", "--tg-inset-top": "93px", "--tg-inset-bottom": "34px", "--tg-inset-left": "0px", "--tg-inset-right": "0px" });
  });

  it("does not trust a stable height under half the window (Android, a sheet still opening)", () => {
    const app = { viewportStableHeight: 120, safeAreaInset: undefined, contentSafeAreaInset: undefined } as unknown as Pick<TgWebApp, "viewportStableHeight" | "safeAreaInset" | "contentSafeAreaInset">;
    expect(viewportVars(app, 780)["--tg-vh"]).toBe("100dvh");
    expect(viewportVars({ ...app, viewportStableHeight: 700 }, 780)["--tg-vh"]).toBe("700px");
    expect(viewportVars(app)["--tg-vh"]).toBe("120px");
  });

  it("falls back to 100dvh and zero insets on old clients", () => {
    const vars = viewportVars({ viewportStableHeight: 0 } as Pick<TgWebApp, "viewportStableHeight" | "safeAreaInset" | "contentSafeAreaInset">);
    expect(vars["--tg-vh"]).toBe("100dvh");
    expect(vars["--tg-inset-top"]).toBe("0px");
    const r = fakeRoot();
    applyViewportVars(r.el, vars);
    expect(r.props.get("--tg-vh")).toBe("100dvh");
  });
});

describe("paintChrome", () => {
  const calls: string[] = [];
  const app = (version: string) =>
    ({
      version,
      isVersionAtLeast: (v: string) => {
        const [a, b] = version.split(".").map(Number);
        const [c, d] = v.split(".").map(Number);
        return a > c || (a === c && b >= (d ?? 0));
      },
      setHeaderColor: (c: string) => calls.push(`header:${c}`),
      setBackgroundColor: (c: string) => calls.push(`bg:${c}`),
      setBottomBarColor: (c: string) => calls.push(`bar:${c}`),
    }) as unknown as TgWebApp;

  it("paints header, background and bottom bar in the page colour on new clients", () => {
    calls.length = 0;
    paintChrome(app("8.0"), "light");
    expect(calls).toEqual(["header:#fafaf9", "bg:#fafaf9", "bar:#fafaf9"]);
  });

  it("uses the bg_color keyword before 6.9 and skips the bottom bar before 7.10", () => {
    calls.length = 0;
    paintChrome(app("6.2"), "dark");
    expect(calls).toEqual(["header:bg_color", "bg:#0a0a0a"]);
  });
});
