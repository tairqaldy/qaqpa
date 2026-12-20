// Words of the Kepil deal's cards while Kepil holds the money (job D5, .loop/web/flow-spec.md §4.6, §4.7, §4.8, W43):
// the held cards (service), the hand-over cards (channel and username sales), the delivered cards, the problem cards,
// the deposit line under them, and the kit page /styleguide/flow/kit/deal-held.
// EN, RU and KK are complete, including the cells the spec leaves as "—" or "(Amina)": `ru` and `kk` are typed as the
// full English shape, so a missing key is a type error and nothing on a Kazakh screen falls back to Russian. A native
// proofread of the KK lines (Amina) is still welcome.
//
// Facts checked in packages/core/src/deals.ts (read only), where they make the copy differ from the spec's draft:
// - verifyDeals releases a channel sale only when the buyer owns the channel, the bot is still an admin, the @username
//   is unchanged and no admin is left but the buyer and the bot (G19, BOT-6: `otherAdmins`). So step 4 also names the
//   admins the seller added, and the buyer's card says Kepil waits until no other admin is left. The bot says the same
//   (texts.ts deal.remove_old_owner_hint, deal.other_admins_buyer).
// - At the deadline the deal is refunded when the seller still owns the channel (and the bot is an admin), otherwise
//   it goes to the operator, so the 2FA note says "the operator decides, or Kepil refunds the buyer".
// - toDisputed notes: the five of §4.8 plus "other admins remain at the deadline", mapped to a sentence here too.
// - A dispute is resolved by the operator in the dashboard (release or refund), and the bot tells both sides the
//   result (notifier: deal_released, deal_refunded). Nothing in the product has the operator write to a side, so the
//   problem cards say the bot tells both sides the result.
// - Telegram's own docs (core.telegram.org channels.editCreator): PASSWORD_MISSING, PASSWORD_TOO_FRESH (changed less
//   than 24 hours ago), SESSION_TOO_FRESH (session created less than 24 hours ago): the 2FA note.
//
// ZEC amounts arrive as nodes (Money, the network unit: TAZ on testnet); dates as nodes ("20 Dec, 20:00", Almaty).
// Product names stay Latin in every language: Kepil, Telegram, @atd_zcash_bot.

import { defineDict, type Strings } from "../core";

const en = {
  /** The first line of every card here (§4.6): Lock 16 + text-amount, never gold. {amount} = "0.05 TAZ". */
  holds: "Kepil holds {amount}",
  /**
   * W43, under every card here when spendableInBlocks > 0. {blocks} is the plural word below. {confs}: 10, or 3 on the
   * demo server (lib/flow/deal-view.ts spendConfsOf); RU keeps the genitive plural, right for both.
   */
  deposit: {
    line: "Payouts wait until the deposit has {confs} confirmations: about {n} more {blocks}.",
    blocks: { one: "block", few: "blocks", many: "blocks", other: "blocks" },
  },
  /** §4.6 held, a service. */
  held: {
    buyer: {
      title: "The seller is working on it",
      body: "They deliver by {deliverBy}. When they mark it delivered, you have 48 hours to confirm or report a problem in the bot.",
    },
    seller: {
      title: "Deliver by {deliverBy}",
      body: "Kepil holds the buyer's money. Do the work by {deliverBy}.",
    },
  },
  /** §4.6 hand-over, a channel or username sale. {asset} is the @username. */
  handover: {
    seller: {
      title: "Hand over {asset}",
      titleNoRef: { channel: "Hand over the channel", username: "Hand over the username" },
      stepsLabel: "Hand-over steps",
      steps: {
        s1: "In Telegram, open {asset} → Edit → Administrators → Add Admin: add the buyer.",
        s2: "Open the buyer's admin rights → Transfer Channel Ownership. Telegram asks for your two-step verification password.",
        s3: "Keep {bot} as an admin and keep the username {asset}.",
        s3NoRef: "Keep {bot} as an admin and keep the channel's username.",
        s4: "Then remove yourself from the admins: leave the channel, or ask the buyer to dismiss you. Remove every admin you added too, bots included. Kepil pays you only after the bot sees the buyer as owner and no admins left but the buyer and the bot.",
      },
      twoFa:
        "Telegram allows the transfer only with two-step verification on, set more than 24 hours ago, and from a session older than 24 hours. If the username or the bot's admin rights change, or the deadline passes before the hand-over is done, Kepil doesn't pay out by itself: the operator decides, or Kepil refunds the buyer.",
      username: "Move the username {asset} to the buyer's account by {deliverBy}.",
    },
    buyer: {
      title: "The seller hands over {asset}",
      titleNoRef: { channel: "The seller hands over the channel", username: "The seller hands over the username" },
      body: "They do it by {deliverBy}. The bot checks every 10 seconds that you own the channel, the bot is still an admin, the username is unchanged and the seller has left the admins. Then Kepil pays the seller.",
      admins:
        "Kepil pays only when no one but you and {bot} is an admin, other bots included. If others remain, dismiss them in the channel's Administrators, and add your own admins back after the payout.",
      username: "The seller frees the username {asset} by {deliverBy}. Set it on your account right away and message the bot from that account: Kepil pays the seller once the bot sees it there.",
    },
    /** Placeholders when the DTO has no @username (an unexpected DTO still renders). */
    fallback: { channel: "the channel", username: "the username" },
    /**
     * The card's last line on the demo server (deal.demo), under the steps: its bot and channel are simulated, and {bot}
     * (the live bot) has no such deal. {button} is the demo control's label (dealBot demo.simulate.transfer), right
     * under the card.
     */
    demo: "Demo: no real channel or bot here. “{button}” below stands in for these steps. On the live server {bot} checks the channel itself.",
  },
  /** §4.7 */
  delivered: {
    buyer: {
      title: "The seller marked it delivered",
      noteLabel: "Note from the seller",
      clock: "If you do nothing, Kepil releases the money to the seller on {acceptBy} ({relative}).",
    },
    seller: {
      title: "Waiting for the buyer's answer",
      marked: "You marked it delivered {relative}.",
      markedNoTime: "You marked it delivered.",
      until: "The buyer has until {acceptBy} to confirm or report a problem. If they don't answer, Kepil releases the money to you then.",
    },
  },
  /** §4.8 */
  problem: {
    /** Not "Problem reported": the head's chip right above already says that. */
    title: "The operator decides",
    botTitle: "The bot couldn't confirm the hand-over",
    buyer: "You reported a problem {relative}.",
    buyerNoTime: "You reported a problem.",
    seller: "The buyer reported a problem.",
    noteLabel: "Note in the deal",
    botNoteLabel: "The bot's note",
    keeps:
      "Kepil keeps the money until the operator decides: a release to the seller or a refund to the buyer. The bot tells both sides the result.",
    /** The bot's `disputed` event notes (packages/core/src/deals.ts toDisputed), as sentences. */
    notes: {
      usernameChanged: "The channel's username changed, so the bot can't confirm it is the same channel.",
      botRemoved: "{bot} is no longer an admin, so it can't check the owner.",
      sellerAdmin: "At the deadline the seller was still an admin of the channel.",
      adminList: "At the deadline Telegram didn't return the channel's admin list.",
      ownership: "At the deadline the channel's owner wasn't clear.",
      otherAdmins: "At the deadline the channel still had admins besides the buyer and the bot.",
    },
  },
  /** /styleguide/flow/kit/deal-held */
  kit: {
    eyebrow: "Style guide · Flow kit",
    title: "While Kepil holds the money",
    lead: "The deal page's cards from the moment Kepil holds the money to the buyer's answer: the work or the hand-over, delivery, and a reported problem. Sample deals and a frozen clock (20 Dec, 14:00 Almaty). The addresses are placeholders, and this page sends nothing to the API.",
    back: "Style guide",
    dark: "Dark",
    light: "Light",
    motion: { full: "Motion: full", reduced: "Motion: reduced (?rm=1)" },
    held: {
      title: "Held by Kepil: a service",
      note: "Every card here starts with what Kepil holds, in the network unit and never gold. The seller's step is the bot's “Delivered” button; the buyer has nothing to press. The deposit line shows under the card while payouts still wait for confirmations.",
      buyer: "Buyer · service · 6 blocks to go",
      seller: "Seller · service · deposit ready",
    },
    handover: {
      title: "Held by Kepil: a channel sale",
      note: "The seller gets four steps in order, then the two-step verification rule. The bot checks the channel by itself every 10 seconds, so there is no button. The buyer's card names the four checks.",
      seller: "Seller · channel sale · 5 blocks to go",
      buyer: "Buyer · channel sale",
      username: "Seller · username sale",
    },
    delivered: {
      title: "Delivered",
      note: "The buyer answers in the bot. The clock line is information, not an action: under 2 hours it turns to full-contrast text, never red. The seller waits.",
      buyer: "Buyer · 47 hours left · with a note",
      last: "Buyer · 90 minutes left",
      seller: "Seller",
    },
    problem: {
      title: "Problem reported",
      note: "A service dispute comes from the buyer in the bot. For a channel sale the bot opens it, and its note becomes a sentence. A note the page doesn't know is shown as written.",
      buyer: "Buyer · service",
      seller: "Seller · service · with a note",
      bot: "Seller · channel sale · {note}",
      names: {
        usernameChanged: "the username changed",
        botRemoved: "the bot was removed",
        sellerAdmin: "the seller is still an admin",
        adminList: "no admin list",
        ownership: "the owner is unclear",
        otherAdmins: "other admins remain",
        unknown: "a note the page doesn't know",
      },
    },
    /** Sample notes, written in the page's language (on the live page they are the side's or the bot's own words). */
    sample: {
      deliveredNote: "Files sent in the bot chat: three logo options, SVG and PNG.",
      problemNote: "Only one of the three options was delivered.",
      unknownNote: "Checked by hand: the channel was transferred to another account.",
    },
    enter: {
      title: "When Kepil starts holding",
      note: "When the deal turns held while the page is open, the card's content rises after the vault closes: 180 ms, then 40 ms apart. With reduced motion it fades in.",
      replay: "Play again",
      case: "Seller · service",
    },
  },
};

const ru: Strings<typeof en> = {
  holds: "У Kepil {amount}",
  deposit: {
    line: "Выплата возможна после {confs} подтверждений депозита: ещё около {n} {blocks}.",
    blocks: { one: "блока", few: "блоков", many: "блоков", other: "блока" },
  },
  held: {
    buyer: {
      title: "Продавец выполняет работу",
      body: "Срок — {deliverBy}. Когда продавец отметит передачу, у вас будет 48 часов, чтобы подтвердить или сообщить о проблеме в боте.",
    },
    seller: {
      title: "Передайте до {deliverBy}",
      body: "Деньги покупателя у Kepil. Выполните работу до {deliverBy}.",
    },
  },
  handover: {
    seller: {
      title: "Передайте {asset}",
      titleNoRef: { channel: "Передайте канал", username: "Передайте юзернейм" },
      stepsLabel: "Шаги передачи",
      steps: {
        s1: "В Telegram откройте {asset} → Изменить → Администраторы → Добавить администратора: добавьте покупателя.",
        s2: "Откройте права покупателя → «Передать права на канал». Telegram попросит пароль двухэтапной проверки.",
        s3: "Оставьте {bot} администратором и не меняйте юзернейм {asset}.",
        s3NoRef: "Оставьте {bot} администратором и не меняйте юзернейм канала.",
        s4: "Затем удалите себя из администраторов: выйдите из канала или попросите покупателя снять вас. Снимите и всех администраторов, которых вы добавляли, включая ботов. Kepil заплатит вам, только когда бот увидит покупателя владельцем, а администраторов, кроме покупателя и бота, не останется.",
      },
      twoFa:
        "Telegram разрешает передачу только с двухэтапной проверкой, включённой больше 24 часов назад, и с сеанса старше 24 часов. Если изменится юзернейм или права бота или срок пройдёт до конца передачи, Kepil сам не заплатит: решит оператор или Kepil вернёт деньги покупателю.",
      username: "Передайте юзернейм {asset} на аккаунт покупателя до {deliverBy}.",
    },
    buyer: {
      title: "Продавец передаёт {asset}",
      titleNoRef: { channel: "Продавец передаёт канал", username: "Продавец передаёт юзернейм" },
      body: "Срок — {deliverBy}. Бот каждые 10 секунд проверяет, что канал ваш, бот остаётся администратором, юзернейм не изменился, а продавец вышел из администраторов. Затем Kepil заплатит продавцу.",
      admins:
        "Kepil заплатит, только когда администраторов, кроме вас и {bot}, не останется, включая других ботов. Если они есть, снимите их в разделе «Администраторы» канала, а своих администраторов добавьте обратно после выплаты.",
      username: "Продавец освобождает юзернейм {asset} до {deliverBy}. Сразу поставьте его на свой аккаунт и напишите боту с этого аккаунта: Kepil заплатит продавцу, когда бот увидит его у вас.",
    },
    fallback: { channel: "канал", username: "юзернейм" },
    demo: "Демо: здесь нет ни настоящего канала, ни бота. Кнопка «{button}» ниже заменяет эти шаги. На рабочем сервере {bot} сам проверяет канал.",
  },
  delivered: {
    buyer: {
      title: "Продавец отметил передачу",
      noteLabel: "Комментарий продавца",
      clock: "Если вы ничего не сделаете, Kepil выплатит деньги продавцу {acceptBy} ({relative}).",
    },
    seller: {
      title: "Ждём ответа покупателя",
      marked: "Вы отметили передачу {relative}.",
      markedNoTime: "Вы отметили передачу.",
      until: "У покупателя есть время до {acceptBy}, чтобы подтвердить или сообщить о проблеме. Если он не ответит, Kepil выплатит деньги вам.",
    },
  },
  problem: {
    title: "Решает оператор",
    botTitle: "Бот не смог подтвердить передачу",
    buyer: "Вы сообщили о проблеме {relative}.",
    buyerNoTime: "Вы сообщили о проблеме.",
    seller: "Покупатель сообщил о проблеме.",
    noteLabel: "Примечание в сделке",
    botNoteLabel: "Примечание бота",
    keeps:
      "Деньги у Kepil до решения оператора: выплата продавцу или возврат покупателю. Бот сообщит итог обеим сторонам.",
    notes: {
      usernameChanged: "Юзернейм канала изменился, и бот не может подтвердить, что это тот же канал.",
      botRemoved: "{bot} больше не администратор и не может проверить владельца.",
      sellerAdmin: "К сроку продавец всё ещё был администратором канала.",
      adminList: "К сроку Telegram не вернул список администраторов канала.",
      ownership: "К сроку владелец канала был неясен.",
      otherAdmins: "К сроку в канале оставались администраторы, кроме покупателя и бота.",
    },
  },
  kit: {
    eyebrow: "Стайлгайд · Компоненты сценариев",
    title: "Пока деньги у Kepil",
    lead: "Карточки страницы сделки с момента, когда деньги у Kepil, до ответа покупателя: работа или передача, отметка о передаче и сообщение о проблеме. Примерные сделки и остановленные часы (20 дек., 14:00 по Алматы). Адреса — заглушки, страница ничего не отправляет в API.",
    back: "Стайлгайд",
    dark: "Тёмная",
    light: "Светлая",
    motion: { full: "Анимация: полная", reduced: "Анимация: сокращённая (?rm=1)" },
    held: {
      title: "Деньги у Kepil: услуга",
      note: "Каждая карточка начинается с того, что держит Kepil, в единице сети и никогда не золотом. Шаг продавца — кнопка бота «Передано»; покупателю нажимать нечего. Строка о депозите видна под карточкой, пока выплата ждёт подтверждений.",
      buyer: "Покупатель · услуга · ещё 6 блоков",
      seller: "Продавец · услуга · депозит готов",
    },
    handover: {
      title: "Деньги у Kepil: продажа канала",
      note: "Продавец видит четыре шага по порядку, затем правило двухэтапной проверки. Бот сам проверяет канал каждые 10 секунд, поэтому кнопки нет. Карточка покупателя называет четыре проверки.",
      seller: "Продавец · продажа канала · ещё 5 блоков",
      buyer: "Покупатель · продажа канала",
      username: "Продавец · продажа юзернейма",
    },
    delivered: {
      title: "Передано",
      note: "Покупатель отвечает в боте. Строка с часами — информация, а не действие: меньше чем за 2 часа она становится контрастной, но никогда не красной. Продавец ждёт.",
      buyer: "Покупатель · осталось 47 часов · с комментарием",
      last: "Покупатель · осталось 90 минут",
      seller: "Продавец",
    },
    problem: {
      title: "Есть проблема",
      note: "В услуге проблему открывает покупатель в боте. В продаже канала её открывает бот, и его примечание становится предложением. Незнакомое странице примечание показывается как есть.",
      buyer: "Покупатель · услуга",
      seller: "Продавец · услуга · с примечанием",
      bot: "Продавец · продажа канала · {note}",
      names: {
        usernameChanged: "юзернейм изменился",
        botRemoved: "бот удалён",
        sellerAdmin: "продавец всё ещё администратор",
        adminList: "нет списка администраторов",
        ownership: "владелец неясен",
        otherAdmins: "остались другие администраторы",
        unknown: "примечание, которого страница не знает",
      },
    },
    sample: {
      deliveredNote: "Файлы отправлены в чат бота: три варианта логотипа, SVG и PNG.",
      problemNote: "Передан только один вариант из трёх.",
      unknownNote: "Проверено вручную: канал передан другому аккаунту.",
    },
    enter: {
      title: "Когда Kepil начинает держать деньги",
      note: "Если сделка переходит в «Деньги у Kepil», пока страница открыта, содержимое карточки поднимается после того, как закрылось хранилище: через 180 мс, затем с шагом 40 мс. При сокращённой анимации оно просто проявляется.",
      replay: "Показать снова",
      case: "Продавец · услуга",
    },
  },
};

const kk: Strings<typeof en> = {
  holds: "Kepil-де {amount}",
  deposit: {
    line: "Төлем депозит {confs} растау алғаннан кейін ғана жүреді: тағы шамамен {n} {blocks}.",
    blocks: { one: "блок", few: "блок", many: "блок", other: "блок" },
  },
  held: {
    buyer: {
      title: "Сатушы жұмысты орындап жатыр",
      body: "Тапсыру мерзімі — {deliverBy}. Сатушы тапсырылды деп белгілегенде, ботта растауға немесе мәселе туралы хабарлауға 48 сағатыңыз болады.",
    },
    seller: {
      title: "Тапсыру мерзімі: {deliverBy}",
      body: "Сатып алушының ақшасы Kepil-де. Жұмысты мерзімге ({deliverBy}) дейін орындаңыз.",
    },
  },
  handover: {
    seller: {
      title: "{asset} беріңіз",
      titleNoRef: { channel: "Арнаны беріңіз", username: "Юзернеймді беріңіз" },
      stepsLabel: "Беру қадамдары",
      steps: {
        s1: "Telegram-да {asset} арнасын ашыңыз → Өзгерту → Әкімшілер → Әкімші қосу: сатып алушыны қосыңыз.",
        s2: "Сатып алушының әкімші құқықтарын ашыңыз → «Арна иелігін беру». Telegram екі қадамды растау құпиясөзіңізді сұрайды.",
        s3: "{bot} әкімші болып қалсын, ал {asset} юзернеймін өзгертпеңіз.",
        s3NoRef: "{bot} әкімші болып қалсын, ал арнаның юзернеймін өзгертпеңіз.",
        s4: "Содан кейін өзіңізді әкімшілерден алып тастаңыз: арнадан шығыңыз немесе сатып алушыдан сізді әкімшіліктен алуын сұраңыз. Өзіңіз қосқан әкімшілердің бәрін де, боттарды қоса, алып тастаңыз. Бот сатып алушыны ие ретінде көріп, сатып алушы мен боттан басқа әкімші қалмағанда ғана Kepil сізге төлейді.",
      },
      twoFa:
        "Telegram иелікті беруге екі қадамды растау кемінде 24 сағат бұрын қосылған болса және сеанс 24 сағаттан ескі болса ғана рұқсат береді. Юзернейм немесе боттың құқықтары өзгерсе не беру аяқталмай мерзім өтіп кетсе, Kepil өзі төлемейді: оператор шешеді немесе Kepil ақшаны сатып алушыға қайтарады.",
      username: "{asset} юзернеймін мерзімге ({deliverBy}) дейін сатып алушының аккаунтына өткізіңіз.",
    },
    buyer: {
      title: "Сатушы {asset} береді",
      titleNoRef: { channel: "Сатушы арнаны береді", username: "Сатушы юзернеймді береді" },
      body: "Мерзімі — {deliverBy}. Бот әр 10 секунд сайын арна сіздікі екенін, бот әлі әкімші екенін, юзернейм өзгермегенін және сатушы әкімшілерден шыққанын тексереді. Содан кейін Kepil сатушыға төлейді.",
      admins:
        "Сіз бен {bot} ботынан басқа әкімші, басқа боттарды қоса, қалмағанда ғана Kepil төлейді. Басқалары қалса, оларды арнаның «Әкімшілер» бөлімінен алып тастаңыз, ал өз әкімшілеріңізді төлемнен кейін қайта қосыңыз.",
      username: "Сатушы {asset} юзернеймін {deliverBy} дейін босатады. Оны бірден өз аккаунтыңызға қойып, сол аккаунттан ботқа жазыңыз: бот оны сізден көргенде, Kepil сатушыға төлейді.",
    },
    fallback: { channel: "арна", username: "юзернейм" },
    // KK: proofread
    demo: "Демо: мұнда нақты арна да, бот та жоқ. Төмендегі «{button}» батырмасы осы қадамдарды алмастырады. Жұмыс серверінде арнаны {bot} өзі тексереді.",
  },
  delivered: {
    buyer: {
      title: "Сатушы тапсырылды деп белгіледі",
      noteLabel: "Сатушының түсініктемесі",
      clock: "Ештеңе істемесеңіз, Kepil ақшаны сатушыға {acceptBy} ({relative}) төлейді.",
    },
    seller: {
      title: "Сатып алушының жауабын күтеміз",
      marked: "Сіз {relative} тапсырылды деп белгіледіңіз.",
      markedNoTime: "Сіз тапсырылды деп белгіледіңіз.",
      until: "Сатып алушының растауға немесе мәселе туралы хабарлауға {acceptBy} дейін уақыты бар. Жауап бермесе, Kepil ақшаны сол кезде сізге төлейді.",
    },
  },
  problem: {
    title: "Шешімді оператор қабылдайды",
    botTitle: "Бот беруді растай алмады",
    buyer: "Сіз {relative} мәселе туралы хабарладыңыз.",
    buyerNoTime: "Сіз мәселе туралы хабарладыңыз.",
    seller: "Сатып алушы мәселе туралы хабарлады.",
    noteLabel: "Мәміледегі ескертпе",
    botNoteLabel: "Боттың ескертпесі",
    keeps:
      "Оператор шешкенше ақша Kepil-де қалады: сатушыға төлеу немесе сатып алушыға қайтару. Нәтижесін бот екі тарапқа да хабарлайды.",
    notes: {
      usernameChanged: "Арнаның юзернеймі өзгерді, сондықтан бот бұл сол арна екенін растай алмайды.",
      botRemoved: "{bot} енді әкімші емес, сондықтан иесін тексере алмайды.",
      sellerAdmin: "Мерзім біткенде сатушы арнаның әкімшісі болып қала берді.",
      adminList: "Мерзім біткенде Telegram арна әкімшілерінің тізімін қайтармады.",
      ownership: "Мерзім біткенде арнаның иесі анық болмады.",
      otherAdmins: "Мерзім біткенде арнада сатып алушы мен боттан басқа әкімшілер қалды.",
    },
  },
  kit: {
    eyebrow: "Стиль нұсқаулығы · Ағын компоненттері",
    title: "Ақша Kepil-де тұрғанда",
    lead: "Ақша Kepil-ге түскен сәттен сатып алушының жауабына дейінгі мәміле бетінің карточкалары: жұмыс немесе беру, тапсыру белгісі және мәселе туралы хабар. Үлгі мәмілелер және тоқтатылған сағат (20 жел., Алматы уақытымен 14:00). Мекенжайлар ойдан алынған, бұл бет API-ге ештеңе жібермейді.",
    back: "Стиль нұсқаулығы",
    dark: "Қараңғы",
    light: "Ашық",
    motion: { full: "Анимация: толық", reduced: "Анимация: қысқартылған (?rm=1)" },
    held: {
      title: "Ақша Kepil-де: қызмет",
      note: "Мұндағы әр карточка Kepil-де не тұрғанынан басталады, желі бірлігімен және ешқашан алтын түспен емес. Сатушының қадамы — боттағы «Тапсырылды» батырмасы; сатып алушыға басатын ештеңе жоқ. Төлем әлі растауларды күтіп тұрғанда, депозит туралы жол карточканың астында көрінеді.",
      buyer: "Сатып алушы · қызмет · тағы 6 блок",
      seller: "Сатушы · қызмет · депозит дайын",
    },
    handover: {
      title: "Ақша Kepil-де: арна сату",
      note: "Сатушы төрт қадамды ретімен, содан кейін екі қадамды растау ережесін көреді. Бот арнаны әр 10 секунд сайын өзі тексереді, сондықтан батырма жоқ. Сатып алушының карточкасы төрт тексерісті атайды.",
      seller: "Сатушы · арна сату · тағы 5 блок",
      buyer: "Сатып алушы · арна сату",
      username: "Сатушы · юзернейм сату",
    },
    delivered: {
      title: "Тапсырылды",
      note: "Сатып алушы ботта жауап береді. Сағат жолы — әрекет емес, ақпарат: 2 сағаттан аз қалғанда ол толық контрастты болады, бірақ ешқашан қызыл емес. Сатушы күтеді.",
      buyer: "Сатып алушы · 47 сағат қалды · түсініктемемен",
      last: "Сатып алушы · 90 минут қалды",
      seller: "Сатушы",
    },
    problem: {
      title: "Мәселе бар",
      note: "Қызметте мәселені сатып алушы ботта ашады. Арна сатуда оны бот ашады, ал оның ескертпесі сөйлемге айналады. Бет білмейтін ескертпе жазылғандай көрсетіледі.",
      buyer: "Сатып алушы · қызмет",
      seller: "Сатушы · қызмет · ескертпемен",
      bot: "Сатушы · арна сату · {note}",
      names: {
        usernameChanged: "юзернейм өзгерді",
        botRemoved: "бот алынып тасталды",
        sellerAdmin: "сатушы әлі әкімші",
        adminList: "әкімшілер тізімі жоқ",
        ownership: "иесі анық емес",
        otherAdmins: "басқа әкімшілер қалды",
        unknown: "бет білмейтін ескертпе",
      },
    },
    sample: {
      deliveredNote: "Файлдар бот чатына жіберілді: логотиптің үш нұсқасы, SVG және PNG.",
      problemNote: "Үш нұсқаның тек біреуі ғана тапсырылды.",
      unknownNote: "Қолмен тексерілді: арна басқа аккаунтқа берілген.",
    },
    enter: {
      title: "Kepil ақшаны сақтай бастағанда",
      note: "Бет ашық тұрғанда мәміле «Ақша Kepil-де» күйіне өтсе, сейф жабылғаннан кейін карточканың мазмұны көтеріледі: 180 мс-тан кейін, содан соң 40 мс аралықпен. Қысқартылған анимацияда ол жай ғана пайда болады.",
      replay: "Қайта көрсету",
      case: "Сатушы · қызмет",
    },
  },
};

export const dealHeld = defineDict({ en, ru, kk });

/** The three tables as written, for tests that compare keys across languages. */
export const DEAL_HELD_TABLES = { en, ru, kk } as const;
