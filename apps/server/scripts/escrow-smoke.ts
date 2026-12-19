// Escrow send smoke test (issue #14): sends a small amount FROM the Kepil escrow wallet back to the test
// payer through the app's own zecd client (createZecdClient.sendMany), the same path a deal payout takes.
// Testnet only. Never prints secrets. Run from the repo root:
//   node --env-file=.secrets/zecd.env --no-warnings=ExperimentalWarning --import tsx apps/server/scripts/escrow-smoke.ts [zat]
import { createZecdClient } from "../../../packages/core/src/zecd.ts";

const env = (k: string): string => { const v = process.env[k]; if (!v) throw new Error(`missing env ${k}`); return v; };
const mk = (p: string) => createZecdClient({ url: env(`${p}URL`), user: env(`${p}RPC_USER`), password: env(`${p}RPC_PASSWORD`), account: 0, network: "testnet" });
const escrow = mk("ESCROW_ZECD_"), payer = mk("PAYER_ZECD_");
const zat = Number(process.argv[2] ?? 1_000_000); // 0.01 TAZ
const memo = `Kepil smoke ${new Date().toISOString().slice(0, 16)}`;

const to = await payer.addressAt(1);
console.log(`escrow spendable before: ${await escrow.spendableZat()} zat`);
const t0 = Date.now();
const { opid } = await escrow.sendMany([{ address: to, zat, memo }]);
console.log(`sendMany -> ${opid}`);
let r = await escrow.operationResult(opid);
for (let i = 0; i < 60 && (r.status === "queued" || r.status === "executing"); i++) {
  await new Promise((ok) => setTimeout(ok, 1000));
  r = await escrow.operationResult(opid);
}
console.log(`operation: ${r.status} txid=${r.txid ?? "-"} error=${r.error ?? "-"} after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (r.status !== "success" || !r.txid) process.exit(1);
console.log(`sentTxWithMemo finds it: ${(await escrow.sentTxWithMemo(memo)) === r.txid}`);
console.log(`txConfirmations now: ${await escrow.txConfirmations(r.txid)}`);
