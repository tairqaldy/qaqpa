// The preview harness (flow spec §1.6, D9, D14; job F6): the query, the frozen clock, the ?prev replay, the
// ?stored memory, ?rm, the label, the catalog of the /styleguide/flow index and its EN/RU/KK words.
// Node environment: React renders to a string (no effects run), and timers are faked for the replay.

import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { useReducedMotionConfig } from "motion/react";
import { PreviewFrame, SeedMemory, useNow, usePreview, useReplay, type PreviewFrameProps } from "@/components/preview/preview-frame";
import {
  PART_B_AREAS,
  PREVIEW_AREAS,
  PREVIEW_CATALOG,
  PREVIEW_COPY_TABLES,
  REPLAY_MS,
  browserStorage,
  dealMemoryKey,
  initialPhase,
  memoryEntry,
  parsePreviewQuery,
  passMemoryKey,
  previewHref,
  previewNow,
  seedStorage,
  startReplay,
  toMs,
} from "./preview";

const FIXTURE_NOW = "2026-12-20T15:00:00Z";

/** Renders `child` inside a PreviewFrame for pass/awaiting with the given query and props. */
function frame(query: PreviewFrameProps["query"], child: ReactNode, props: Partial<PreviewFrameProps> = {}): string {
  return renderToStaticMarkup(createElement(PreviewFrame, { area: "pass", fixture: "awaiting", query, now: FIXTURE_NOW, ...props }, child));
}

function Now() {
  return createElement("output", { id: "now" }, String(useNow()));
}
const nowIn = (html: string) => Number(/<output id="now">(\d+)<\/output>/.exec(html)?.[1]);

/** A Storage stand-in backed by a Map. */
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the query", () => {
  it("reads now, rm, prev, stored and from from an object or URLSearchParams", () => {
    const fromObject = parsePreviewQuery({ now: FIXTURE_NOW, rm: "1", prev: "seen", stored: ["grace", "seen"], from: "start", lang: "kk" });
    expect(fromObject).toEqual({
      now: Date.parse(FIXTURE_NOW),
      rm: true,
      prev: "seen",
      stored: "grace",
      from: "start",
      params: { now: FIXTURE_NOW, rm: "1", prev: "seen", stored: "grace", from: "start", lang: "kk" },
    });
    const fromUrl = parsePreviewQuery(new URLSearchParams("prev=releasing&stored=awaiting_payment&rm=0"));
    expect(fromUrl).toMatchObject({ now: null, rm: false, prev: "releasing", stored: "awaiting_payment", from: null });
  });

  it("ignores values that aren't a time or a status word", () => {
    const q = parsePreviewQuery({ now: "yesterday", prev: "<script>", stored: "Seen", from: "" });
    expect(q).toMatchObject({ now: null, prev: null, stored: null, from: null });
    expect(parsePreviewQuery(null)).toMatchObject({ now: null, rm: false, prev: null, stored: null, params: {} });
    expect(toMs("1766242800000")).toBe(1766242800000);
    expect(toMs(new Date(Number.NaN))).toBeNull();
  });
});

describe("?now freezes useNow()", () => {
  it("returns the fixture's now when the query has none", () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse("2030-01-01T00:00:00Z"));
    expect(nowIn(frame({}, createElement(Now)))).toBe(Date.parse(FIXTURE_NOW));
  });

  it("returns ?now over the fixture's now, and ignores a ?now that isn't a date", () => {
    expect(nowIn(frame({ now: "2026-12-21T09:30:00Z" }, createElement(Now)))).toBe(Date.parse("2026-12-21T09:30:00Z"));
    expect(nowIn(frame({ now: "soon" }, createElement(Now)))).toBe(Date.parse(FIXTURE_NOW));
    expect(previewNow({ now: null }, null)).toBeNull();
  });

  it("stays frozen while the wall clock moves", () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse("2026-12-19T10:00:00Z"));
    const first = nowIn(frame({ now: FIXTURE_NOW }, createElement(Now)));
    vi.setSystemTime(Date.parse("2026-12-19T11:00:00Z"));
    const later = nowIn(frame({ now: FIXTURE_NOW }, createElement(Now)));
    expect(first).toBe(Date.parse(FIXTURE_NOW));
    expect(later).toBe(first);
  });

  it("runs on the wall clock outside a preview", () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse("2026-12-19T10:00:00Z"));
    expect(nowIn(renderToStaticMarkup(createElement(Now)))).toBe(Date.parse("2026-12-19T10:00:00Z"));
  });
});

describe("?prev mounts the previous status, then swaps after 600 ms", () => {
  function Status() {
    const p = usePreview();
    const status = useReplay<string>(p?.prev ?? null, "active");
    return createElement("output", { id: "status", "data-phase": p?.phase }, status);
  }

  it("mounts with the ?prev status", () => {
    const html = frame({ prev: "seen" }, createElement(Status));
    expect(html).toContain('<output id="status" data-phase="prev">seen</output>');
  });

  it("mounts with the fixture when there is no ?prev, and outside a preview", () => {
    expect(frame({}, createElement(Status))).toContain('<output id="status" data-phase="fixture">active</output>');
    expect(renderToStaticMarkup(createElement(Status))).toContain(">active</output>");
    expect(initialPhase(null)).toBe("fixture");
    expect(initialPhase("awaiting")).toBe("prev");
  });

  it("swaps exactly once, 600 ms after mount", () => {
    vi.useFakeTimers();
    const onSwap = vi.fn();
    startReplay(onSwap);
    expect(REPLAY_MS).toBe(600);
    vi.advanceTimersByTime(599);
    expect(onSwap).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onSwap).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(onSwap).toHaveBeenCalledTimes(1);
  });

  it("doesn't swap once cancelled (unmount, or a new ?prev)", () => {
    vi.useFakeTimers();
    const onSwap = vi.fn();
    const cancel = startReplay(onSwap);
    vi.advanceTimersByTime(300);
    cancel();
    vi.advanceTimersByTime(1000);
    expect(onSwap).not.toHaveBeenCalled();
  });
});

describe("?stored writes the device memory before the children mount", () => {
  it("builds the pass entry of D14: { last, exp: null, gate: 0 } under qaqpa:pass:<n>", () => {
    expect(memoryEntry({ kind: "pass", number: 42 }, "seen")).toEqual({
      key: "qaqpa:pass:42",
      value: JSON.stringify({ last: "seen", exp: null, gate: 0 }),
    });
    expect(passMemoryKey(42)).toBe("qaqpa:pass:42");
  });

  it("keeps the exp a renewal fixture remembers", () => {
    const exp = "2026-11-20T15:00:00.000Z";
    expect(JSON.parse(memoryEntry({ kind: "pass", number: 7, exp }, "grace")!.value)).toEqual({ last: "grace", exp, gate: 0 });
  });

  it("builds the deal entry of §4.1 under qaqpa:deal:<id>:<role>", () => {
    expect(memoryEntry({ kind: "deal", id: 3, role: "buyer" }, "awaiting_payment")).toEqual({
      key: dealMemoryKey(3, "buyer"),
      value: JSON.stringify({ last: "awaiting_payment" }),
    });
    expect(dealMemoryKey(3, "buyer")).toBe("qaqpa:deal:3:buyer");
  });

  it("writes nothing for a status of the other kind or no status", () => {
    expect(memoryEntry({ kind: "deal", id: 3, role: "seller" }, "seen")).toBeNull();
    expect(memoryEntry({ kind: "pass", number: 1 }, "awaiting_payment")).toBeNull();
    expect(memoryEntry({ kind: "pass", number: 1 }, null)).toBeNull();
  });

  it("writes before the first child renders", () => {
    const storage = memoryStorage();
    vi.stubGlobal("localStorage", storage);
    expect(browserStorage()).toBe(storage);
    const entry = memoryEntry({ kind: "pass", number: 42 }, "seen")!;
    const seenByChild: (string | null)[] = [];
    function Child() {
      seenByChild.push(localStorage.getItem("qaqpa:pass:42"));
      return createElement("output", { id: "child" }, "mounted");
    }
    const html = renderToStaticMarkup(createElement(SeedMemory, { entry }, createElement(Child)));
    expect(html).toContain("mounted");
    expect(seenByChild).toEqual([JSON.stringify({ last: "seen", exp: null, gate: 0 })]);
  });

  it("keeps the children out of the server HTML, so their first render can read the memory", () => {
    const html = frame({ stored: "seen" }, createElement("output", { id: "child" }, "mounted"), { memory: { kind: "pass", number: 42 } });
    expect(html).not.toContain("mounted");
    expect(html).toContain('data-preview="pass/awaiting"');
    // without ?stored the children render on the server as usual
    expect(frame({}, createElement("output", { id: "child" }, "mounted"), { memory: { kind: "pass", number: 42 } })).toContain("mounted");
  });

  it("doesn't throw when storage refuses (private mode)", () => {
    const refusing = { setItem: () => { throw new Error("QuotaExceededError"); } };
    expect(seedStorage(refusing, { key: "k", value: "v" })).toBe(false);
    expect(seedStorage(null, { key: "k", value: "v" })).toBe(false);
    vi.stubGlobal("localStorage", undefined);
    expect(browserStorage()).toBeNull();
  });
});

describe("?rm=1, the label and noindex", () => {
  function Reduced() {
    return createElement("output", { id: "rm" }, String(useReducedMotionConfig() === true));
  }

  it("sets MotionConfig reducedMotion to always and adds the reduced-motion CSS", () => {
    const html = frame({ rm: "1" }, createElement(Reduced));
    expect(html).toContain('<output id="rm">true</output>');
    expect(html).toContain("animation-iteration-count:1!important");
  });

  it("leaves motion to the reader's setting without ?rm", () => {
    const html = frame({}, createElement(Reduced));
    expect(html).toContain('<output id="rm">false</output>');
    expect(html).not.toContain("animation-iteration-count");
  });

  it("labels every preview 'Preview · {area}/{fixture}' and asks robots not to index it", () => {
    const html = frame({}, null, { area: "deal", fixture: "released-seller" });
    expect(html).toContain('data-preview="deal/released-seller"');
    expect(html).toContain("Preview · deal/released-seller");
    expect(html).toMatch(/<meta name="robots" content="noindex, nofollow"\/?>/);
  });
});

describe("the index catalog", () => {
  it("lists every fixture and kit name of the spec, grouped by area", () => {
    const counts = Object.fromEntries(PREVIEW_AREAS.map((a) => [a, PREVIEW_CATALOG[a].length]));
    // §3.18, §4.14, §5.6, §7.3–§7.4, §7.1, §13 kit pages, §6.9 dashboard, §6.9 Esep
    expect(counts).toEqual({ pass: 23, deal: 30, join: 5, states: 6, skeleton: 7, kit: 15, dash: 13, esep: 6 });
    for (const a of PREVIEW_AREAS) {
      const names = PREVIEW_CATALOG[a].map((e) => e.name);
      expect(new Set(names).size, a).toBe(names.length);
      for (const n of names) expect(n, `${a}/${n}`).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
    expect(PART_B_AREAS).toEqual(["dash", "esep"]);
  });

  it("carries each fixture's own query, and ?rm and ?now from the index", () => {
    const youreIn = PREVIEW_CATALOG.pass.find((e) => e.name === "youre-in")!;
    expect(previewHref("pass", youreIn)).toBe("/styleguide/flow/pass/youre-in?prev=seen");
    expect(previewHref("pass", youreIn, { rm: true, now: FIXTURE_NOW })).toBe(
      "/styleguide/flow/pass/youre-in?prev=seen&now=2026-12-20T15%3A00%3A00Z&rm=1",
    );
    expect(previewHref("kit", { name: "status" })).toBe("/styleguide/flow/kit/status");
    expect(PREVIEW_CATALOG.deal.find((e) => e.name === "held-return")?.query).toBe("stored=awaiting_payment");
    expect(PREVIEW_CATALOG.pass.find((e) => e.name === "youre-in-return")?.query).toBe("stored=seen");
  });

  it("has a description of every preview in EN, RU and KK, and every other word in all three", () => {
    const { en, ru, kk } = PREVIEW_COPY_TABLES;
    const fx = { en: en.fx, ru: ru.fx, kk: kk.fx } as Record<"en" | "ru" | "kk", Record<string, Record<string, string>>>;
    for (const a of PREVIEW_AREAS) {
      for (const { name } of PREVIEW_CATALOG[a]) {
        for (const lang of ["en", "ru", "kk"] as const) expect(fx[lang][a]?.[name], `${lang} fx.${a}.${name}`).toBeTruthy();
      }
      // nothing described that the catalog doesn't list
      expect(Object.keys(fx.en[a]).sort()).toEqual(PREVIEW_CATALOG[a].map((e) => e.name).sort());
    }
    const leaves = (o: unknown, p = ""): [string, string][] =>
      typeof o === "string" ? [[p, o]] : Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => leaves(v, p ? `${p}.${k}` : k));
    const ruMap = new Map(leaves(ru));
    const kkMap = new Map(leaves(kk));
    for (const [key, text] of leaves(en)) {
      expect(ruMap.get(key), `ru ${key}`).toBeTruthy();
      expect(kkMap.get(key), `kk ${key}`).toBeTruthy();
      // a KK or RU string that equals the English one was never translated
      expect(kkMap.get(key), `kk ${key}`).not.toBe(text);
      expect(ruMap.get(key), `ru ${key}`).not.toBe(text);
    }
  });

  it("uses no word the copy rules forbid", () => {
    const all = JSON.stringify(PREVIEW_COPY_TABLES);
    expect(all).not.toMatch(/anonymous|untraceable|trustless|guaranteed|seamless|анонимн|гарантир|no KYC|no account/i);
  });
});
