// Smoke test against the four real testnet zecd daemons (see .secrets/zecd.env). Never prints secrets.
// Run from the repo root:
//   node --env-file=.secrets/zecd.env --no-warnings=ExperimentalWarning --import tsx apps/server/scripts/zecd-smoke.ts
import { createZecdClient } from "../../../packages/core/src/zecd.ts";

const env = (k: string): string => { const v = process.env[k]; if (!v) throw new Error(`missing env ${k}`); return v; };
const mk = (p: string) => ({ url: env(`${p}URL`), user: env(`${p}RPC_USER`), password: env(`${p}RPC_PASSWORD`) });
const cfg = {
  watch: mk("ZECD_"), escrow: mk("ESCROW_ZECD_"), payer: mk("PAYER_ZECD_"), creator: mk("CREATOR_ZECD_"),
};
const clients = Object.fromEntries(
  Object.entries(cfg).map(([k, c]) => [k, createZecdClient({ ...c, account: 0, network: "testnet" })]),
) as Record<keyof typeof cfg, ReturnType<typeof createZecdClient>>;

/** Raw JSON-RPC, returns the whole body so error codes are visible. */
async function raw(name: keyof typeof cfg, method: string, params: unknown[] = []) {
  const c = cfg[name];
  const res = await fetch(c.url, {
    method: "POST",
    headers: { authorization: "Basic " + Buffer.from(`${c.user}:${c.password}`).toString("base64"), "content-type": "text/plain" },
    body: JSON.stringify({ jsonrpc: "1.0", id: 1, method, params }),
  });
  return { http: res.status, body: await res.json().catch(() => null) } as { http: number; body: { result?: unknown; error?: { code: number; message: string } | null } | null };
}
const show = (label: string, v: unknown) => console.log(`${label}: ${typeof v === "string" ? v : JSON.stringify(v)}`);

for (const k of ["creator", "watch", "escrow", "payer"] as const) show(`blockCount ${k}`, await clients[k].blockCount());

const w1001 = await clients.watch.addressAt(1001);
const c1001 = await clients.creator.addressAt(1001);
show("watch addressAt(1001)", w1001);
show("creator addressAt(1001)", c1001);
show("index-1001 addresses equal (UFVK import ok)", w1001 === c1001);
show("payer address @1 (index 0 is rejected by zecd, see notes) (faucet target)", await clients.payer.addressAt(1));
show("escrow address @1", await clients.escrow.addressAt(1));
show("validateAddress(utest1 addr)", await clients.watch.validateAddress(w1001));
show("validateAddress(garbage)", await clients.watch.validateAddress("not-an-address"));
show("spendableZat payer", await clients.payer.spendableZat());
show("spendableZat escrow", await clients.escrow.spendableZat());
show("watch listSinceBlock(null,1) receipts", (await clients.watch.listSinceBlock(null, 1)).receipts.length);

if (process.argv.includes("--probe")) {
  console.log("--- raw probes (shapes only)");
  const probes: [string, keyof typeof cfg, string, unknown[]][] = [
    ["z_validateaddress valid", "watch", "z_validateaddress", [w1001]],
    ["z_validateaddress garbage", "watch", "z_validateaddress", ["garbage"]],
    ["z_getaddressforaccount", "watch", "z_getaddressforaccount", [0, ["orchard"], 5]],
    ["listsinceblock", "watch", "listsinceblock", ["", 1]],
    ["getbalance", "payer", "getbalance", []],
    ["gettransaction unknown", "payer", "gettransaction", ["00".repeat(32)]],
    ["z_getoperationstatus unknown", "payer", "z_getoperationstatus", [["opid-00000000-0000-0000-0000-000000000000"]]],
  ];
  for (const [label, who, m, p] of probes) show(label, await raw(who, m, p));
  const from = (await raw("payer", "z_getaddressforaccount", [0, ["orchard"], 1])).body?.result as { address: string };
  show("z_sendmany 0 balance (current param order)", await raw("payer", "z_sendmany", [from.address, [{ address: w1001, amount: 0.0001 }], 1, null, "FullPrivacy"]));
}
