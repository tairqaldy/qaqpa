// ZIP-321 payment URI, one payment per URI. Tested against the ZIP's own memo examples
// (research/zcash-payment-stack.md §5 in the context repo).
import { zatToZec } from "./money.ts";

export const b64url = (s: string) => Buffer.from(s, "utf8").toString("base64url");

export function zip321(p: { address: string; zat: number; memo?: string; label?: string; message?: string }): string {
  if (p.memo && Buffer.byteLength(p.memo, "utf8") > 512) throw new Error("memo > 512 bytes");
  const q = [`amount=${zatToZec(p.zat)}`];
  if (p.memo) q.push(`memo=${b64url(p.memo)}`);
  if (p.label) q.push(`label=${encodeURIComponent(p.label)}`);
  if (p.message) q.push(`message=${encodeURIComponent(p.message)}`);
  return `zcash:${p.address}?${q.join("&")}`;
}
