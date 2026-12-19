// Ledger, summary tiles and CSV for the dashboard. Owner: W-AI. Spec: tz.md F-DASH-*, architecture.md §5.5.
import type { Ctx } from "./ports.ts";
import type { LedgerRowDTO, SummaryDTO, HealthDTO } from "./dto.ts";

/** Income rows in [from, to] (YYYY-MM-DD, Almaty dates): pass receipts ≥ 1 conf, released deal fees, other income. */
export function ledgerRows(ctx: Ctx, from: string, to: string): LedgerRowDTO[] { throw new Error("not implemented"); }
export function summary(ctx: Ctx, month: string): SummaryDTO { throw new Error("not implemented"); }
export function ledgerCsv(ctx: Ctx, from: string, to: string): string { throw new Error("not implemented"); }
export async function health(ctx: Ctx): Promise<HealthDTO> { throw new Error("not implemented"); }
