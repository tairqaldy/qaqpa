import { afterEach, describe, expect, it, vi } from "vitest";
import type { PassDTO } from "@/lib/dto";
import passActive from "@/mocks/pass-active.json";
import {
  forgetPassMemory,
  markGatePlayed,
  memoryOf,
  parsePassMemory,
  passMemoryKey,
  readPassMemory,
  writePassMemory,
  type MemoryStorage,
} from "./pass-memory";
import { memoryEntry, passMemoryKey as previewKey } from "./preview";

const active = passActive as unknown as PassDTO;
const N = active.number;
const pass = (o: Partial<PassDTO>): PassDTO => ({ ...active, ...o });

function memoryStorage(): MemoryStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
  };
}

/** Private mode / blocked storage: every call throws. */
const throwing: MemoryStorage = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
  removeItem: () => {
    throw new Error("SecurityError");
  },
};

// Node 25 defines its own localStorage; put back whatever was there after each test.
const nativeStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
afterEach(() => {
  vi.unstubAllGlobals();
  if (nativeStorage) Object.defineProperty(globalThis, "localStorage", nativeStorage);
  else delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe("the key", () => {
  it("is qaqpa:pass:<number>, the same key ?stored writes (lib/flow/preview.ts)", () => {
    expect(passMemoryKey(1042)).toBe("qaqpa:pass:1042");
    expect(passMemoryKey(7)).toBe(previewKey(7));
  });

  it("reads back what ?stored writes", () => {
    const s = memoryStorage();
    const entry = memoryEntry({ kind: "pass", number: 42, exp: "2026-11-20T15:00:00.000Z" }, "grace")!;
    s.setItem(entry.key, entry.value);
    expect(readPassMemory(42, s)).toEqual({ last: "grace", exp: "2026-11-20T15:00:00.000Z", gate: 0 });
  });
});

describe("parsePassMemory", () => {
  it("accepts a full entry", () => {
    expect(parsePassMemory('{"last":"seen","exp":null,"gate":1}')).toEqual({ last: "seen", exp: null, gate: 1 });
  });

  it("gives null for absent, broken or foreign values", () => {
    for (const raw of [null, undefined, "", "not json", "null", "42", '"seen"', "[]", '{"last":"awaiting_payment"}', '{"last":"toString"}', '{"exp":null}']) {
      expect(parsePassMemory(raw as string | null)).toBeNull();
    }
  });

  it("reads a missing or odd gate as 0 and a missing or odd exp as null", () => {
    expect(parsePassMemory('{"last":"active"}')).toEqual({ last: "active", exp: null, gate: 0 });
    expect(parsePassMemory('{"last":"active","exp":5,"gate":"1"}')).toEqual({ last: "active", exp: null, gate: 0 });
  });
});

describe("read, write, mark, forget", () => {
  it("writes last = status and exp = expiresAt, nothing else (no token, address or amount)", () => {
    const s = memoryStorage();
    writePassMemory(active, {}, s);
    const raw = s.map.get("qaqpa:pass:1042")!;
    expect(JSON.parse(raw)).toEqual({ last: "active", exp: "2027-01-18T11:31:00Z", gate: 0 });
    expect(Object.keys(JSON.parse(raw))).toEqual(["last", "exp", "gate"]);
    expect(raw).not.toContain(active.address);
    expect(raw).not.toContain(active.quote.zec);
    expect(raw).not.toContain("t.me");
  });

  it("gives null when nothing is stored", () => {
    expect(readPassMemory(N, memoryStorage())).toBeNull();
  });

  it("keeps the gate while the status stays the same", () => {
    const s = memoryStorage();
    writePassMemory(active, {}, s);
    markGatePlayed(N, s);
    writePassMemory(pass({ expiresAt: "2027-02-17T11:31:00Z" }), {}, s);
    expect(readPassMemory(N, s)).toEqual({ last: "active", exp: "2027-02-17T11:31:00Z", gate: 1 });
  });

  it("starts the gate at 0 when the status changes", () => {
    const s = memoryStorage();
    writePassMemory(active, { gate: 1 }, s);
    writePassMemory(pass({ status: "grace" }), {}, s);
    expect(readPassMemory(N, s)).toEqual({ last: "grace", exp: active.expiresAt, gate: 0 });
  });

  it("applies a patch on top", () => {
    const s = memoryStorage();
    writePassMemory(active, { gate: 1 }, s);
    expect(readPassMemory(N, s)?.gate).toBe(1);
    writePassMemory(active, { gate: 0, exp: null }, s);
    expect(readPassMemory(N, s)).toEqual({ last: "active", exp: null, gate: 0 });
  });

  it("markGatePlayed sets gate 1 and keeps the rest; with nothing stored it writes nothing", () => {
    const s = memoryStorage();
    markGatePlayed(N, s);
    expect(s.map.size).toBe(0);
    s.setItem(passMemoryKey(N), JSON.stringify({ last: "seen", exp: null, gate: 0 }));
    markGatePlayed(N, s);
    expect(readPassMemory(N, s)).toEqual({ last: "seen", exp: null, gate: 1 });
  });

  it("forgetPassMemory removes the key and only that key", () => {
    const s = memoryStorage();
    writePassMemory(active, {}, s);
    writePassMemory(pass({ number: 7 }), {}, s);
    forgetPassMemory(N, s);
    expect(readPassMemory(N, s)).toBeNull();
    expect(readPassMemory(7, s)).not.toBeNull();
  });

  it("memoryOf is what a first fetch writes", () => {
    expect(memoryOf(active)).toEqual({ last: "active", exp: active.expiresAt, gate: 0 });
    expect(memoryOf(pass({ status: "seen", expiresAt: null }), 1)).toEqual({ last: "seen", exp: null, gate: 1 });
  });
});

describe("window.localStorage by default", () => {
  it("uses the global storage when none is passed", () => {
    const s = memoryStorage();
    vi.stubGlobal("localStorage", s);
    writePassMemory(active);
    expect(readPassMemory(N)).toEqual({ last: "active", exp: active.expiresAt, gate: 0 });
    markGatePlayed(N);
    expect(readPassMemory(N)?.gate).toBe(1);
    forgetPassMemory(N);
    expect(s.map.size).toBe(0);
  });

  it("on the server (no localStorage) reads null and writes nothing", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(readPassMemory(N)).toBeNull();
    expect(() => {
      writePassMemory(active);
      markGatePlayed(N);
      forgetPassMemory(N);
    }).not.toThrow();
  });

  it("never throws when reading localStorage itself throws (storage blocked)", () => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new Error("SecurityError");
      },
    });
    expect(readPassMemory(N)).toBeNull();
    expect(() => {
      writePassMemory(active);
      markGatePlayed(N);
      forgetPassMemory(N);
    }).not.toThrow();
  });

  it("never throws when every storage call throws (private mode, full quota)", () => {
    expect(readPassMemory(N, throwing)).toBeNull();
    expect(() => {
      writePassMemory(active, {}, throwing);
      markGatePlayed(N, throwing);
      forgetPassMemory(N, throwing);
    }).not.toThrow();
  });
});
