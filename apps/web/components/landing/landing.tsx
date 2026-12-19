import Link from "next/link";
import { ArrowRight, FileText, Handshake, KeyRound } from "lucide-react";
import { Gate } from "@/components/pass/gate";
import { GlassCard } from "@/components/primitives/glass-card";
import { Logo } from "@/components/primitives/logo";
import { FlagBanners } from "@/components/primitives/banners";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { USE_MOCKS } from "@/lib/config";

/** spec/architecture.md §6 and deals.md §11, condensed for people. */
const WHO_SEES = [
  { who: "The blockchain", sees: "That a shielded transaction happened, and its fee. A payment from a transparent address also shows that address and the amount", never: "Receiver and memo. Sender and amount too, when you pay from a shielded balance" },
  { who: "Telegram", sees: "Channel membership and the bot's messages: amounts, the pass address, payout transaction ids", never: "Your wallet or its balance, when you pay from a shielded balance" },
  { who: "The creator", sees: "Who is in the channel; pass numbers, amounts and dates; totals in ZEC and ₸", never: "Your wallet, balance or other payments, when you pay from a shielded balance" },
  { who: "The AI accountant (Overpay and its model)", sees: "Dates, plan names, amounts and totals for the chosen period; the text you type for a deal", never: "Addresses, txids, Telegram ids, memos, pass numbers" },
  { who: "Each side of a deal", sees: "The other side's Telegram account and the deal's terms", never: "The other side's wallet or payout address" },
  { who: "Kepil, while a deal is open", sees: "Terms, amounts, both Telegram accounts, payout and refund addresses, txids", never: "Either side's balance or wallet history" },
];

const PARTS = [
  {
    icon: KeyRound,
    title: "Passes",
    lead: "Paid access to a private channel.",
    body: "Ask to join, pay one QR code in ZEC from a shielded wallet, and the bot lets you in. No card, no sign-up. Renew from the same page.",
    href: "/p/demo",
    cta: "Try the checkout",
  },
  {
    icon: Handshake,
    title: "Kepil deals",
    lead: "Safe deals between two people.",
    body: "Selling a channel or a service? The buyer pays into the deal, Kepil holds the money, and the bot checks the channel really changed hands before the seller is paid.",
    href: "/d/demo-buyer",
    cta: "Walk through a deal",
  },
  {
    icon: FileText,
    title: "Esep",
    lead: "An AI accountant for shielded income.",
    body: "Your income turned into a tenge ledger, a monthly report and a tax draft for your accountant. You see exactly what the AI sees. It runs through Overpay, paid for with Overpay credits.",
    href: "/dashboard/esep",
    cta: "Open a report",
  },
];

const FAQ = [
  ["Is this anonymous?", "Not fully. When you pay from a shielded balance, the chain doesn't show who paid whom or how much; a payment from a transparent address shows the sender and the amount. Telegram knows who is in the channel and sees the bot's messages, the server keeps your Telegram account while your pass runs, and the creator can prove their income."],
  ["Do I need an account?", "No Qaqpa account: you need Telegram and a Zcash wallet. You get a link from the bot. That link is your pass; bookmark it to renew."],
  ["Who holds the money in a deal?", "The operator's Kepil escrow wallet holds it until the handover is confirmed, the deadline passes or the operator settles a dispute. We say it plainly: it's custody, not a smart contract."],
  ["Is the tax part official?", "No. Esep gives a draft for your accountant, with the regime rules it used and the sources of every rate. There is no official guidance yet on crypto income in Kazakhstan."],
  ["Is this real money?", "This demo runs on Zcash testnet. Test coins have no value."],
];

export function Landing() {
  const demo = (href: string) => (USE_MOCKS ? href : "#how");
  return (
    <div className="min-h-dvh">
      <FlagBanners testnet />
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <Logo />
        <nav aria-label="Main" className="flex items-center gap-1 text-sm">
          <a href="#how" className="hidden rounded-lg px-3 py-2 text-ink-2 hover:text-ink sm:inline">How it works</a>
          <a href="#privacy" className="hidden rounded-lg px-3 py-2 text-ink-2 hover:text-ink sm:inline">Who sees what</a>
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard">For creators</Link>
          </Button>
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pt-8 pb-16 sm:px-6 md:grid-cols-[1.1fr_1fr] md:pt-16 md:pb-24">
          <div className="grid gap-5">
            <p className="eyebrow">Access · Deals · Esep</p>
            <h1 className="font-serif text-[52px] leading-[0.95] tracking-tight sm:text-[72px]">
              Private access.
              <br />
              <span className="text-ink-2 italic">Provable income.</span>
            </h1>
            <p className="max-w-[46ch] text-[17px] text-ink-2">
              Qaqpa (қақпа, &ldquo;the gate&rdquo;) runs Telegram commerce on shielded Zcash: paid channels, safe deals between people, and an AI accountant that turns it all into tenge.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild size="xl">
                <Link href={demo("/p/demo")}>
                  See a payment <ArrowRight aria-hidden />
                </Link>
              </Button>
              <Button asChild size="xl" variant="outline">
                <Link href="/dashboard">Creator dashboard</Link>
              </Button>
            </div>
          </div>
          <Gate className="h-[260px] sm:h-[340px]" />
        </section>

        <section id="how" className="mx-auto grid max-w-6xl gap-6 px-4 pb-20 sm:px-6">
          <div className="grid gap-2">
            <p className="eyebrow">How it works</p>
            <h2 className="font-serif text-4xl leading-none sm:text-5xl">Request → Pay → You&apos;re in</h2>
          </div>
          <div className="grid gap-3.5 md:grid-cols-3">
            {PARTS.map(({ icon: Icon, title, lead, body, href, cta }) => (
              <GlassCard key={title} as="article" className="grid content-start gap-3 p-5">
                <span className="grid size-10 place-items-center rounded-xl border border-stroke-strong bg-glass-strong">
                  <Icon className="size-5" aria-hidden />
                </span>
                <h3 className="font-serif text-3xl leading-none">{title}</h3>
                <p className="font-medium">{lead}</p>
                <p className="text-sm text-ink-2">{body}</p>
                {USE_MOCKS && (
                  <Link href={href} className="mt-1 inline-flex items-center gap-1 text-sm underline underline-offset-4">
                    {cta} <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                )}
              </GlassCard>
            ))}
          </div>
        </section>

        <section id="privacy" className="mx-auto grid max-w-6xl gap-6 px-4 pb-20 sm:px-6">
          <div className="grid gap-2">
            <p className="eyebrow">Who sees what</p>
            <h2 className="font-serif text-4xl leading-none sm:text-5xl">What stays private, and what doesn&apos;t</h2>
          </div>
          <div className="grid gap-2">
            <div className="hidden grid-cols-[1fr_1.4fr_1.4fr] gap-4 px-5 font-mono text-[11px] tracking-[0.08em] text-ink-3 uppercase md:grid">
              <span>Who</span><span>Sees</span><span>Never sees</span>
            </div>
            {WHO_SEES.map((r) => (
              <GlassCard key={r.who} className="grid gap-1.5 px-5 py-4 md:grid-cols-[1fr_1.4fr_1.4fr] md:gap-4" spotlight={false}>
                <span className="font-medium">{r.who}</span>
                <span className="text-sm text-ink-2"><span className="text-ink-3 md:hidden">Sees: </span>{r.sees}</span>
                <span className="text-sm text-ink-2"><span className="text-ink-3 md:hidden">Never: </span>{r.never}</span>
              </GlassCard>
            ))}
          </div>
        </section>

        <section className="mx-auto grid max-w-3xl gap-4 px-4 pb-20 sm:px-6">
          <h2 className="font-serif text-4xl leading-none">Questions</h2>
          <Accordion type="single" collapsible className="border-t border-stroke">
            {FAQ.map(([q, a]) => (
              <AccordionItem key={q} value={q}>
                <AccordionTrigger className="text-base">{q}</AccordionTrigger>
                <AccordionContent className="text-sm text-ink-2">{a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      </main>

      <footer className="border-t border-stroke">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-ink-3 sm:px-6">
          <Logo />
          <span>Built on Zcash testnet · Zcash Build Weekend 2026</span>
        </div>
      </footer>
    </div>
  );
}
