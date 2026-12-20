// The "landing/finale" namespace: section 09, the last call to action (.loop/web/landing-spec.md §10.1).
// EN, RU and KK are complete. KK needs a native proofread (Amina, open item O6).
//
// The 100 ₸ in `lead` is the practice plan's price (/api/plans "practice", 100 ₸ for 1 day); keep it in step
// with that plan. A no-break space keeps the figure on the same line as ₸, as formatKzt does.
//
// `sceneLabel` and `stillLabel` name the gate coin. The spec's line ("Coins form a gate, and the gate opens")
// described the 24-coin form-gate scene, which the coin lab cut on 19 Dec; the section now shows one gate coin.
// The live coin's name says no more than that, since its doors are shut at rest and open only with scroll (the
// h2 already says "Open the gate."); the reduced-motion still never opens, so its name says the doors are closed.
//
// RU and KK name the practice pass and the test coins as /start does (the page the first button opens):
// «учебный пропуск», «тестовые монеты»; «оқу рұқсаты», «тестілік монеталар».
//
// RU strings keep a no-break space after one-letter words (в, и) so none hangs at a line end.

// The quiet links under the buttons are for a judge: the source, docs/verify.md ("Check our claims", README's own name
// for it) and the demo video, which shows only once lib/proof.ts DEMO_VIDEO_URL is set (no placeholder ships).

import { defineDict } from "../core";

export const finale = defineDict({
  en: {
    h2: "Open the gate.",
    lead: "Make your first shielded payment in three steps: a wallet, free test coins and a practice pass for 100\u00A0₸.",
    ctaStart: "Start with Zcash",
    ctaBot: "Open the bot",
    /** Accessible name of the row of quiet links. */
    linksAria: "Source and evidence",
    source: "Source on GitHub",
    claims: "Check our claims",
    video: "Demo video",
    /** Accessible name of the live coin. */
    sceneLabel: "The Qaqpa gate coin.",
    /** Accessible name of the still shown under reduced motion. */
    stillLabel: "The Qaqpa gate coin, its doors closed.",
  },
  ru: {
    h2: "Откройте ворота.",
    lead: "Сделайте первый экранированный платёж в\u00A0три шага: кошелёк, бесплатные тестовые монеты и\u00A0учебный пропуск за\u00A0100\u00A0₸.",
    ctaStart: "Начать с\u00A0Zcash",
    ctaBot: "Открыть бота",
    linksAria: "Код и\u00A0доказательства",
    source: "Код на GitHub",
    claims: "Проверить наши утверждения",
    video: "Демо-видео",
    sceneLabel: "Монета-ворота Qaqpa.",
    stillLabel: "Монета-ворота Qaqpa, створки закрыты.",
  },
  kk: {
    h2: "Қақпаны ашыңыз.",
    lead: "Алғашқы экрандалған төлемді үш қадамда жасаңыз: әмиян, тегін тестілік монеталар және 100\u00A0₸ оқу рұқсатнамасы.",
    ctaStart: "Zcash-пен бастау",
    ctaBot: "Ботты ашу",
    linksAria: "Код және дәлелдер",
    source: "GitHub-тағы код",
    claims: "Мәлімдемелерімізді тексеру",
    video: "Демо бейне",
    sceneLabel: "Qaqpa қақпа монетасы.",
    stillLabel: "Qaqpa қақпа монетасы, есіктері жабық.",
  },
});
