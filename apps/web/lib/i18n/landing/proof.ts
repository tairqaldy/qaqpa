// The "landing/proof" namespace: section 02, the proof strip (.loop/web/landing-spec.md §3.2).
// EN, RU and KK are complete. KK needs a native proofread (Amina), the `kepil` and `note` lines first.
// Fillers: {number}, {sec}, {id}, {order} and {cost} come from lib/proof.ts; {amount} and {fee} are <Money unit="TAZ">, {n} the
// live block height (grouped, rolled by DigitRoll), {short} a txid's first and last 4 characters, {newTab} from
// landing/shared. Keep the facts in step with README §6 through lib/proof.ts, never by editing numbers here.
// Pass numbers read "no. 1001" / "№1001" as on the rest of the landing (in KK a bare number before a noun is
// a count). A no-break space keeps "12 s" and "0.77 ¢" whole. The pass fact is README's "the pass went active
// about 12 s after the send"; the Esep fact is README's order №1, "0.77 ¢ in one attempt, totals checked by hand". Each tx aria label starts with its link's visible
// words (WCAG 2.5.3); the log labels contain theirs. `note` answers the explorer page the two links open: it
// shows no amount or address, and its "0.0001 TAZ from/to shielded pool" line is the fee (README §3: no
// transparent inputs or outputs, a 10,000 zat fee). `pool` is README §3: the seven transactions in our two wallets on
// 19 Dec are version 6, Ironwood bundle, no transparent inputs or outputs, checked on testnet.zcashexplorer.app and
// CipherScan; `pnpm verify` re-checks them (docs/verify.md). {count} comes from lib/proof.ts.

import { defineDict } from "../core";

export const proof = defineDict({
  en: {
    label: "Verified on Zcash testnet, 19 Dec",
    pass: "Pass no. {number} paid, active about {sec}\u00A0s after the send",
    passLink: "View transaction",
    kepil: "Kepil no. {id} paid out {amount}",
    kepilLink: "View payout",
    esep: "Esep order no. {order}: totals checked by hand, AI cost {cost}\u00A0¢",
    esepLink: "Order log",
    block: "Watching block {n}",
    txAria: "View transaction {short} on a block explorer ({newTab})",
    payoutAria: "View payout {short} on a block explorer ({newTab})",
    logAria: "Esep order log on GitHub ({newTab})",
    note: "Both transactions are shielded: the explorer shows no amount or address; the {fee} it lists is the fee.",
    pool: "All {count} transactions in our two wallets on 19 Dec are version 6, in the Ironwood shielded pool (NU6.3), with no transparent inputs or outputs. Checked on two explorers; pnpm verify checks them again.",
    poolLink: "Check our claims",
    poolAria: "Check our claims: docs/verify.md on GitHub ({newTab})",
  },
  ru: {
    label: "Проверено в тестовой сети Zcash, 19 дек.",
    pass: "Пропуск №{number} оплачен, открыт примерно через {sec}\u00A0с после отправки",
    passLink: "Транзакция",
    kepil: "Kepil №{id} выплатил {amount}",
    kepilLink: "Выплата",
    esep: "Заказ Esep №{order}: итоги сверены вручную, ИИ стоил {cost}\u00A0¢",
    esepLink: "Журнал заказа",
    block: "Следим за блоком {n}",
    txAria: "Транзакция {short} в обозревателе блоков ({newTab})",
    payoutAria: "Выплата {short} в обозревателе блоков ({newTab})",
    logAria: "Журнал заказа Esep на GitHub ({newTab})",
    note: "Обе транзакции экранированы: обозреватель не показывает ни сумму, ни адреса; {fee} там — это комиссия.",
    pool: "Все {count} транзакций в\u00A0наших двух кошельках за 19\u00A0дек. — версии 6, в\u00A0экранированном пуле Ironwood (NU6.3), без прозрачных входов и\u00A0выходов. Проверено в\u00A0двух обозревателях; pnpm verify проверяет их заново.",
    poolLink: "Проверить наши утверждения",
    poolAria: "Проверить наши утверждения: docs/verify.md на GitHub ({newTab})",
  },
  kk: {
    label: "Zcash тестілік желісінде тексерілді, 19 жел.",
    pass: "№{number} рұқсатнама төленді, жіберілгеннен кейін шамамен {sec}\u00A0с ішінде ашылды",
    passLink: "Транзакция",
    kepil: "Kepil №{id} мәмілесі: {amount} төленді",
    kepilLink: "Төлем",
    esep: "Esep №{order} тапсырысы: қорытынды қолмен тексерілді, ЖИ құны {cost}\u00A0¢",
    esepLink: "Тапсырыс журналы",
    block: "{n} блогын бақылап отырмыз",
    txAria: "Транзакция {short} блок шолушысында ({newTab})",
    payoutAria: "Төлем {short} блок шолушысында ({newTab})",
    logAria: "GitHub-тағы Esep тапсырысының журналы ({newTab})",
    note: "Екі транзакция да экрандалған: шолушы соманы да, мекенжайды да көрсетпейді; ондағы {fee} — комиссия.",
    pool: "19 желтоқсандағы екі әмиянымыздағы {count} транзакцияның бәрі 6-нұсқада, Ironwood экрандалған пулында (NU6.3), ашық кірістері мен шығыстарынсыз. Екі шолушыда тексерілді; pnpm verify оларды қайта тексереді.",
    poolLink: "Мәлімдемелерімізді тексеру",
    poolAria: "Мәлімдемелерімізді тексеру: GitHub-тағы docs/verify.md ({newTab})",
  },
});
