// Words of the pass page's guide parts (job P5, .loop/web/flow-spec.md §3.16, §3.17, D8): the coach marks of a pass
// opened from the guide (?from=start), the "What just happened" recap under the You're in card, "Delete my data"
// (the button, the tray, the refusal lines, the inline errors and the done state), and the kit page
// /styleguide/flow/kit/pass-guide.
// EN, RU and KK are complete, including the cells the spec leaves as "—", "(Amina)" or "KK follows": `ru` and `kk`
// are typed as the full English shape, so a missing key is a type error and nothing on a Kazakh screen falls back to
// Russian. KK follows the bot's words: «рұқсатнама» for a pass (D13), «экрандалған баланс» for a shielded balance.
// A native proofread (Amina) is welcome.
//
// {amount} is a <Money> element (digits and the network unit, TAZ on testnet), filled with fillTemplate() of
// lib/i18n/flow/pass-status.ts. ZEC amounts keep a dot decimal in every language (D6).
// Truth (docs/privacy.md, packages/core/src/passes.ts forgetPass): "the chain doesn't show who paid or how much" is
// said only with "paid from a shielded balance"; Delete my data unlinks the Telegram account, clears the memos and
// retires the link, and the creator's books keep each payment. The refusal lines follow FORGET_REFUSED_* in meaning;
// "confirming" says only what is true at every retry (a seen payment that confirms opens the pass, and then the
// "access" line applies), and "telegram" answers the 401 for a pass a Telegram account holds (AUTH-1).

import { defineDict, type Strings } from "../core";

const en = {
  /** §3.16 coach marks: one at a time between the head and the state card. */
  coach: {
    label: "Guide tip",
    /** Phones: the Pay button is the main action and no QR is on screen. Two lines at 390 px, so Pay stays above
     *  580 px on a pass from the guide; "No memo needed" is the address note right below. */
    awaiting: "Tap Pay: your wallet opens with the amount and address filled in.",
    /** From 768 px, where the QR sits beside the amount. */
    awaitingWide: "Scan the QR in your wallet, or copy the address and amount. No memo needed: this address is only for this pass.",
    seen: "Your wallet sent it. The network sees it but hasn't put it in a block yet. Usually within 2 minutes.",
    in: "One confirmation, and Qaqpa opens the pass. Your wallet shows the payment as sent. Paid from a shielded balance, the chain shows only that a shielded transaction happened and its fee.",
  },
  /** §3.16 "What just happened", under the You're in card after the moment. No block number: the PassDTO has none. */
  happened: {
    title: "What just happened",
    sent: "You sent {amount} from your wallet to an address made only for this pass.",
    block:
      "The network put it in a block. The chain shows that a shielded transaction happened and its fee; paid from a shielded balance, it doesn't show who paid or how much.",
    watch: "Qaqpa's watch-only wallet saw it, and the server opened the pass. That wallet can see payments to this address; it cannot spend them.",
    back: "Back to the guide",
    whoSees: "Who sees what",
  },
  /** §3.17 Delete my data. */
  forget: {
    button: "Delete my data",
    title: "Delete my data?",
    body: "Qaqpa unlinks your Telegram account from this pass, erases the payment memos and retires this link: it stops working here and in the bot. The creator's books keep each payment's amount, date and rate under the pass number, without your Telegram account. Payments on the chain stay there.",
    /** The tray body for a pass no Telegram account holds (bought on the web, never opened in the bot): no account to unlink. */
    bodyWeb: "Qaqpa erases the payment memos and retires this link: it stops working here. The creator's books keep each payment's amount, date and rate under the pass number. Payments on the chain stay there.",
    after: "Don't send anything to this address afterwards: it would be recorded and open nothing.",
    partial: "You've paid {amount} toward this pass. Once the link is gone, that amount can't be used.",
    delete: "Delete",
    deleted: "Deleted",
    cancel: "Cancel",
    /** In place of "Cancel" once only the bot can delete the pass (after a 401): there is nothing to cancel. */
    close: "Close",
    /** Under the telegram line: the bot, where /forget deletes the pass. */
    openBot: "Open the bot",
    newTab: "opens in a new tab",
    /**
     * Shown in place of the button (and inline after a 409 or 401). access, lifetime and telegram = the server's
     * FORGET_REFUSED_* texts, for a pass a Telegram account holds; accessWeb and lifetimeWeb say the same for a pass
     * no Telegram account holds (bought here and never opened in the bot), which has no account to forget.
     */
    refused: {
      access: "This pass still gives access to the channel. When access ends, Qaqpa forgets your Telegram account on its own.",
      lifetime: "A lifetime pass has no end date, so Qaqpa keeps the Telegram account linked to it.",
      telegram: "This pass is linked to your Telegram account. Delete it from the bot: send /forget.",
      confirming: "Delete my data isn't available while a payment to this pass confirms.",
      accessWeb: "This pass still gives access to the channel. You can delete your data here once access ends.",
      lifetimeWeb: "A lifetime pass has no end date, so Delete my data isn't available for it.",
    },
    error: {
      notFound: "This link no longer opens a pass, so there is nothing to delete here.",
      failed: "Couldn't delete right now. Nothing changed; try again in a moment.",
    },
    /** The page after a 204. */
    done: {
      title: "Done",
      body: "This link no longer opens anything, and no Telegram account is linked to the pass.",
      home: "Home",
    },
  },
  /** /styleguide/flow/kit/pass-guide */
  kit: {
    eyebrow: "Style guide · Flow kit",
    title: "Guide tips, the recap and Delete my data",
    lead: "The parts of the pass page that explain what happens: the tips for a pass opened from the guide, the recap after You're in, and Delete my data with what the server keeps. Sample data; nothing on this page calls the API.",
    back: "Style guide",
    dark: "Dark",
    light: "Light",
    motion: { full: "Motion: full", reduced: "Motion: reduced (?rm=1)" },
    coach: {
      title: "Coach marks",
      note: "Only on a pass opened from the guide (?from=start). One tip at a time, between the head and the state card. No arrow, no overlay: the page stays usable. A new tip crossfades in 180 ms while the box takes its new height. The first tip names the Pay button on phones and the QR from 768 px.",
      state: "Pass state",
      awaiting: "Waiting for payment",
      seen: "Payment seen",
      in: "You're in",
      next: "Next tip",
    },
    happened: {
      title: "What just happened",
      note: "From the guide only: it unfolds under the You're in card once the moment has played. Row 2 says what the chain shows. There is no block number, because the pass has none.",
      play: "Play the unfold",
    },
    forget: {
      title: "Delete my data",
      note: "The button shows only where the server accepts it: waiting with nothing seen, partly paid, and expired, when no Telegram account holds the pass. The tray says what Qaqpa clears and what the creator's books keep. Delete commits on click.",
      expired: "Expired pass #{n}",
      partial: "Partly paid pass #{n}",
      answer: "The server answers",
      answers: { ok: "204 · deleted", conflict: "409 · refused", telegram: "401 · held by Telegram", offline: "No connection" },
      memory: "Memory on this device for pass #{n}: {state}",
      stored: "kept",
      removed: "removed",
      reset: "Reset",
      refusedTitle: "Not allowed: a line in place of the button",
      reasons: { access: "Active or grace, held by Telegram", lifetime: "Lifetime, held by Telegram", telegram: "Linked to a Telegram account", confirming: "Payment still confirming", accessWeb: "Active or grace, bought on the web", lifetimeWeb: "Lifetime, bought on the web" },
      doneTitle: "Done",
      doneNote: "After a 204 the page crossfades to this and stops polling. Focus moves to the title.",
    },
  },
};

const ru: Strings<typeof en> = {
  coach: {
    label: "Подсказка гида",
    awaiting: "Нажмите «Оплатить»: кошелёк откроется с суммой и адресом.",
    awaitingWide: "Отсканируйте QR в кошельке или скопируйте адрес и сумму. Мемо не нужно: этот адрес только для этого пропуска.",
    seen: "Кошелёк отправил платёж. Сеть его видит, но ещё не включила в блок. Обычно это занимает до 2 минут.",
    in: "Одно подтверждение — и Qaqpa открывает пропуск. Кошелёк показывает платёж как отправленный. При оплате с экранированного баланса блокчейн показывает только, что была экранированная транзакция, и её комиссию.",
  },
  happened: {
    title: "Что сейчас произошло",
    sent: "Вы отправили {amount} на адрес, созданный только для этого пропуска.",
    block:
      "Сеть включила его в блок. В блокчейне видно, что была экранированная транзакция, и её комиссию; при оплате с экранированного баланса не видно, кто заплатил и сколько.",
    watch: "Кошелёк Qaqpa только для просмотра увидел платёж, и сервер открыл пропуск. Этот кошелёк видит платежи на этот адрес, но не может их потратить.",
    back: "Вернуться к гиду",
    whoSees: "Кто что видит",
  },
  forget: {
    button: "Удалить мои данные",
    title: "Удалить мои данные?",
    body: "Qaqpa отвяжет ваш Telegram от этого пропуска, сотрёт мемо платежей и отключит ссылку: она перестанет работать здесь и в боте. В учёте автора останутся сумма, дата и курс каждого платежа под номером пропуска, без вашего Telegram. Платежи в блокчейне останутся там.",
    bodyWeb: "Qaqpa сотрёт мемо платежей и отключит ссылку: здесь она перестанет работать. В учёте автора останутся сумма, дата и курс каждого платежа под номером пропуска. Платежи в блокчейне останутся там.",
    after: "Не отправляйте больше на этот адрес: платёж будет учтён, но ничего не откроет.",
    partial: "По этому пропуску оплачено {amount}. Без ссылки этой суммой воспользоваться будет нельзя.",
    delete: "Удалить",
    deleted: "Удалено",
    cancel: "Отмена",
    close: "Закрыть",
    openBot: "Открыть бот",
    newTab: "откроется в новой вкладке",
    refused: {
      access: "Пропуск ещё даёт доступ к каналу. Когда доступ закончится, Qaqpa сам забудет ваш Telegram-аккаунт.",
      lifetime: "У пропуска навсегда нет даты окончания, поэтому Qaqpa хранит привязанный к нему Telegram-аккаунт.",
      telegram: "Этот пропуск привязан к вашему аккаунту Telegram. Удалите его в боте: отправьте /forget.",
      confirming: "Удаление недоступно, пока платёж по этому пропуску подтверждается.",
      accessWeb: "Пропуск ещё даёт доступ к каналу. Удалить данные здесь можно, когда доступ закончится.",
      lifetimeWeb: "У пропуска навсегда нет даты окончания, поэтому удалить данные по нему нельзя.",
    },
    error: {
      notFound: "Эта ссылка больше не открывает пропуск, поэтому удалять здесь нечего.",
      failed: "Не получилось удалить. Ничего не изменилось; попробуйте чуть позже.",
    },
    done: {
      title: "Готово",
      body: "Ссылка больше ничего не открывает, и к пропуску не привязан ни один Telegram-аккаунт.",
      home: "На главную",
    },
  },
  kit: {
    eyebrow: "Стайлгайд · Компоненты потока",
    title: "Подсказки гида, разбор и удаление данных",
    lead: "Части страницы пропуска, которые объясняют происходящее: подсказки для пропуска из гида, разбор после «Доступ открыт» и «Удалить мои данные» с тем, что сервер хранит. Пример данных; эта страница не обращается к API.",
    back: "Стайлгайд",
    dark: "Тёмная",
    light: "Светлая",
    motion: { full: "Анимация: полная", reduced: "Анимация: уменьшена (?rm=1)" },
    coach: {
      title: "Подсказки",
      note: "Только на пропуске, открытом из гида (?from=start). Одна подсказка за раз, между заголовком и карточкой состояния. Без стрелок и затемнения: страницей можно пользоваться. Новая подсказка проявляется за 180 мс, а блок плавно меняет высоту. Первая подсказка на телефоне называет кнопку оплаты, а от 768 px — QR.",
      state: "Состояние пропуска",
      awaiting: "Ждём оплату",
      seen: "Платёж виден",
      in: "Доступ открыт",
      next: "Следующая подсказка",
    },
    happened: {
      title: "Что сейчас произошло",
      note: "Только из гида: блок раскрывается под карточкой «Доступ открыт», когда момент отыгран. Вторая строка говорит, что показывает блокчейн. Номера блока нет: у пропуска его нет.",
      play: "Показать раскрытие",
    },
    forget: {
      title: "Удалить мои данные",
      note: "Кнопка есть только там, где сервер это примет: ожидание без видимого платежа, частичная оплата и истёкший пропуск, если пропуск не привязан к Telegram. Окно говорит, что Qaqpa стирает и что остаётся в учёте автора. «Удалить» срабатывает по нажатию.",
      expired: "Истёкший пропуск №{n}",
      partial: "Частично оплаченный пропуск №{n}",
      answer: "Ответ сервера",
      answers: { ok: "204 · удалено", conflict: "409 · отказ", telegram: "401 · привязан к Telegram", offline: "Нет связи" },
      memory: "Память этого устройства о пропуске №{n}: {state}",
      stored: "хранится",
      removed: "удалена",
      reset: "Сбросить",
      refusedTitle: "Нельзя: строка вместо кнопки",
      reasons: { access: "Активен или льготный период, через Telegram", lifetime: "Навсегда, через Telegram", telegram: "Привязан к Telegram", confirming: "Платёж ещё подтверждается", accessWeb: "Активен или льготный период, куплен на сайте", lifetimeWeb: "Навсегда, куплен на сайте" },
      doneTitle: "Готово",
      doneNote: "После ответа 204 страница плавно сменяется этим видом и перестаёт опрашивать сервер. Фокус переходит на заголовок.",
    },
  },
};

const kk: Strings<typeof en> = {
  coach: {
    label: "Нұсқаулық кеңесі",
    awaiting: "«Төлеу» батырмасын басыңыз: әмиян сома мен мекенжаймен ашылады.",
    awaitingWide: "Әмияныңызда QR кодты сканерлеңіз немесе мекенжай мен соманы көшіріңіз. Мемо керек емес: бұл мекенжай тек осы рұқсатнамаға арналған.",
    seen: "Әмияныңыз төлемді жіберді. Желі оны көріп тұр, бірақ әлі блокқа қосқан жоқ. Әдетте бұл 2 минутқа дейін созылады.",
    in: "Бір растау — және Qaqpa рұқсатнаманы ашады. Әмияныңыз төлемді жіберілген деп көрсетеді. Экрандалған баланстан төленсе, блокчейн тек экрандалған транзакция болғанын және оның комиссиясын көрсетеді.",
  },
  happened: {
    title: "Не болды",
    sent: "Сіз әмияныңыздан {amount} тек осы рұқсатнама үшін жасалған мекенжайға жібердіңіз.",
    block:
      "Желі оны блокқа қосты. Блокчейнде экрандалған транзакция болғаны және оның комиссиясы көрінеді; экрандалған баланстан төленсе, кім және қанша төлегені көрінбейді.",
    watch: "Qaqpa-ның тек көруге арналған әмияны төлемді көрді, ал сервер рұқсатнаманы ашты. Бұл әмиян осы мекенжайға түскен төлемдерді көре алады, бірақ оларды жұмсай алмайды.",
    back: "Нұсқаулыққа оралу",
    whoSees: "Кім нені көреді",
  },
  forget: {
    button: "Деректерімді жою",
    title: "Деректеріңізді жоясыз ба?",
    body: "Qaqpa Telegram аккаунтыңызды осы рұқсатнамадан ажыратады, төлем мемоларын өшіреді және бұл сілтемені жабады: ол осында да, ботта да жұмыс істемейді. Автордың есебінде әр төлемнің сомасы, күні мен бағамы рұқсатнама нөмірімен, Telegram аккаунтыңызсыз сақталады. Блокчейндегі төлемдер сонда қалады.",
    // KK: proofread
    bodyWeb: "Qaqpa төлем мемоларын өшіреді және бұл сілтемені жабады: ол осында жұмыс істемейді. Автордың есебінде әр төлемнің сомасы, күні мен бағамы рұқсатнама нөмірімен сақталады. Блокчейндегі төлемдер сонда қалады.",
    after: "Бұдан кейін бұл мекенжайға ештеңе жібермеңіз: төлем есепке алынады, бірақ ештеңе ашпайды.",
    partial: "Бұл рұқсатнамаға {amount} төленді. Сілтеме жойылғаннан кейін бұл соманы пайдалану мүмкін болмайды.",
    delete: "Жою",
    deleted: "Жойылды",
    cancel: "Бас тарту",
    close: "Жабу",
    openBot: "Ботты ашу",
    newTab: "жаңа бетте ашылады",
    // KK proofread: telegram, accessWeb, lifetimeWeb (Dec 20).
    refused: {
      access: "Рұқсатнама әлі арнаға кіруге мүмкіндік береді. Қолжетімділік аяқталғанда Qaqpa Telegram аккаунтыңызды өзі ұмытады.",
      lifetime: "Мерзімсіз рұқсатнаманың аяқталу күні жоқ, сондықтан Qaqpa оған байланған Telegram аккаунтын сақтайды.",
      telegram: "Бұл рұқсатнама сіздің Telegram аккаунтыңызға байланысты. Оны ботта жойыңыз: /forget жіберіңіз.",
      confirming: "Бұл рұқсатнамаға төлем расталып жатқанда деректерді жою қолжетімсіз.",
      accessWeb: "Рұқсатнама әлі арнаға кіруге мүмкіндік береді. Қолжетімділік аяқталғанда деректерді осында жоюға болады.",
      lifetimeWeb: "Мерзімсіз рұқсатнаманың аяқталу күні жоқ, сондықтан оның деректерін жою мүмкін емес.",
    },
    error: {
      notFound: "Бұл сілтеме енді рұқсатнаманы ашпайды, сондықтан мұнда жоятын ештеңе жоқ.",
      failed: "Қазір жою мүмкін болмады. Ештеңе өзгерген жоқ; сәлден соң қайталап көріңіз.",
    },
    done: {
      title: "Дайын",
      body: "Сілтеме енді ештеңе ашпайды, ал рұқсатнамаға ешбір Telegram аккаунты байланбаған.",
      home: "Басты бет",
    },
  },
  kit: {
    eyebrow: "Стиль нұсқаулығы · Ағын компоненттері",
    title: "Нұсқаулық кеңестері, түсіндірме және деректерді жою",
    lead: "Рұқсатнама бетінің не болып жатқанын түсіндіретін бөліктері: нұсқаулықтан ашылған рұқсатнамаға арналған кеңестер, «Қосылдыңыз» сәтінен кейінгі түсіндірме және сервер нені сақтайтынын айтатын «Деректерімді жою». Үлгі деректер; бұл бет API-ге сұрау жібермейді.",
    back: "Стиль нұсқаулығы",
    dark: "Қараңғы",
    light: "Жарық",
    motion: { full: "Анимация: толық", reduced: "Анимация: азайтылған (?rm=1)" },
    coach: {
      title: "Кеңестер",
      note: "Тек нұсқаулықтан ашылған рұқсатнамада (?from=start). Бір мезетте бір кеңес, тақырып пен күй карточкасының арасында. Көрсеткі мен күңгірттеу жоқ: бетті пайдалана беруге болады. Жаңа кеңес 180 мс ішінде пайда болады, ал блок биіктігін біртіндеп өзгертеді. Телефонда бірінші кеңес төлеу батырмасын, ал 768 px-тен бастап QR кодты атайды.",
      state: "Рұқсатнама күйі",
      awaiting: "Төлем күтілуде",
      seen: "Төлем табылды",
      in: "Қосылдыңыз",
      next: "Келесі кеңес",
    },
    happened: {
      title: "Не болды",
      note: "Тек нұсқаулықтан: сәт аяқталған соң «Қосылдыңыз» карточкасының астында ашылады. Екінші жол блокчейнде не көрінетінін айтады. Блок нөмірі жоқ, себебі рұқсатнамада ол жоқ.",
      play: "Ашылуын көрсету",
    },
    forget: {
      title: "Деректерімді жою",
      note: "Батырма сервер қабылдайтын жерде ғана шығады: төлем әлі көрінбеген күту, жартылай төленген және мерзімі өткен рұқсатнама, егер ол Telegram аккаунтына байланбаса. Терезе Qaqpa нені өшіретінін және автордың есебінде не қалатынын айтады. «Жою» басқан сәтте орындалады.",
      expired: "Мерзімі өткен рұқсатнама №{n}",
      partial: "Жартылай төленген рұқсатнама №{n}",
      answer: "Сервер жауабы",
      answers: { ok: "204 · жойылды", conflict: "409 · бас тартылды", telegram: "401 · Telegram-ға байланған", offline: "Байланыс жоқ" },
      memory: "Осы құрылғының №{n} рұқсатнама туралы жады: {state}",
      stored: "сақтаулы",
      removed: "өшірілді",
      reset: "Қалпына келтіру",
      refusedTitle: "Болмайды: батырманың орнында жол",
      reasons: { access: "Белсенді немесе жеңілдік кезеңі, Telegram арқылы", lifetime: "Мерзімсіз, Telegram арқылы", telegram: "Telegram аккаунтына байланған", confirming: "Төлем әлі расталуда", accessWeb: "Белсенді, сайтта сатып алынған", lifetimeWeb: "Мерзімсіз, сайтта сатып алынған" },
      doneTitle: "Дайын",
      doneNote: "204 жауабынан кейін бет осы көрініске біртіндеп ауысады және серверге сұрау жіберуді тоқтатады. Фокус тақырыпқа өтеді.",
    },
  },
};

export const passGuide = defineDict({ en, ru, kk });

/** The raw tables, for a completeness test (every key in every language). */
export const PASS_GUIDE_TABLES = { en, ru, kk } as const;
