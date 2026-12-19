// Rates: National Bank of Kazakhstan USD/KZT and CoinGecko ZEC/USD, cached in the `rates` table. Owner: W-RATES.
// Spec: architecture.md §8.3, tz.md F-RATE-*.
import type { Db } from "./db.ts";
import type { Clock, Logger, RatesPort } from "./ports.ts";

export interface RatesOptions { db: Db; clock: Clock; log: Logger; fetch?: typeof fetch }

export function createRates(opts: RatesOptions): RatesPort { throw new Error("not implemented"); }

/** Parses the NBK get_rates.cfm XML; returns USD/KZT in micros and the date the XML states (DD.MM.YYYY → YYYY-MM-DD). */
export function parseNbkXml(xml: string): { usdKztMicros: number; date: string } | null { throw new Error("not implemented"); }
