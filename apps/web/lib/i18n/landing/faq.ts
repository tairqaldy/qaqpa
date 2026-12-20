// The "landing/faq" namespace: section 08, questions grouped by who asks (.loop/web/landing-spec.md §9.1).
// EN and RU are complete. KK is complete; its answers are a draft until Amina proofreads
// them (open item O6).
//
// Facts checked on 19 Dec 2026 against the code, not the spec's first draft:
// - grace: /api/plans gives the 30-day plan graceDays 2 (the 1-day practice plan has 0), so "monthly passes".
// - Kepil fee: 100 basis points, at least ESCROW_MIN_FEE_ZAT 10 000 zat = 0.0001, taken from the payout.
// - Kepil is custodial: the operator's escrow wallet holds the money; per-deal and total caps (docs/privacy.md).
// - No outside audit: README "No outside review" and docs/security.md; Kepil is testnet only (the server refuses
//   ESCROW_ENABLED=1 on mainnet).
// - the chain hides sender and amount only when the payer pays from a shielded balance (docs/privacy.md).
// - Telegram sees channel membership and the bot's messages, amounts included, never the wallet.
// - test coins: Zingo, Zkool or Vizor; /start shows each wallet's test-network setup.
// - reminders: REMINDER_OFFSETS_SEC (3 days, 1 day) fire only when shorter than the plan's period, so monthly passes.
// - Kepil: after "Delivered" the buyer has ESCROW_ACCEPT_WINDOW_SEC 172 800 s = 2 days, then silence releases the
//   money (auto_accepted); a channel sale past its deadline is refunded only if the seller still owns the channel
//   and the bot is still admin, otherwise it goes to the operator as a dispute (packages/core/src/deals.ts).
// - links: a pass or deal-side link shows that pass or side; since 10512aa it can't act for a side a Telegram
//   account holds (docs/security.md), so the copy promises only that the page opens.
// - lawKz is README §7 "Who can use this lawfully today" and "Telegram's payment rule": ZEC is not a lawful means of
//   payment in Kazakhstan (Law No. 193-VII "On digital assets", Art. 12-1(2)); mainnet would need tenge settlement
//   through a licensed provider or the National Bank's regulatory sandbox; Kepil may need a licence; Telegram asks bots
//   to take Stars for digital goods, so it could block the in-chat payment message (the web pass page takes the same
//   payment). It links /terms ({terms}), whose Kazakhstan summary cites the sources.
// Tokens in braces are filled by the section: {min} is <Money zec="0.0001">; {start} links to /start with
// common nav.start, {deals} to #faq-deals with g.deals, {seeWho} to #privacy.

import { defineDict } from "../core";

export const faq = defineDict({
  en: {
    label: "Questions",
    h2: "Questions, by who’s asking",
    /** Accessible name of the group nav. */
    navLabel: "Question groups",
    ask: "Still unsure? Ask the bot.",
    ctaBot: "Open the bot",
    g: {
      paying: "Paying",
      creators: "Creators",
      deals: "Deals",
      privacy: "Privacy",
    },
    q: {
      realMoney: {
        q: "Is this real money?",
        a: "Not yet. Qaqpa runs on Zcash testnet, where coins (TAZ) are free from a faucet and have no value. Tenge figures use the mainnet price for illustration.",
      },
      lawKz: {
        q: "Can I use this for real in Kazakhstan today?",
        a: "Not with real money. Today Qaqpa runs on testnet only. In Kazakhstan, unbacked digital assets such as ZEC are not recognised as a means of payment (Law “On digital assets”, Art. 12-1), so taking real ZEC for access would be outside the law. Mainnet use here would need settlement in tenge through a licensed provider, or a project in the National Bank’s regulatory sandbox, and Kepil may need a licence. Telegram also asks bots to take Stars for digital goods, so it could block the bot’s in-chat payment message; the web pass page takes the same payment. Not legal advice: see {terms}.",
        terms: "Terms and the law",
      },
      wallet: {
        q: "Which wallet do I need?",
        a: "A Zcash wallet that can pay from a shielded balance. For test coins use Zingo, Zkool or Vizor; the {start} page shows how to set each one up. The pass page shows a QR code and a payment link with the exact amount.",
      },
      speed: {
        q: "How fast do I get in?",
        a: "The bot checks for payments every 10 seconds, so it sees yours almost at once, and lets you in after one block. Zcash aims for a block every 75 seconds.",
      },
      short: {
        q: "What if I send too little?",
        a: "The pass page shows what’s left, with a new payment link for the rest. What you sent still counts.",
      },
      ends: {
        q: "What happens when my pass ends?",
        a: "The bot reminds you before a monthly pass ends, and you then get 2 days of grace to renew. After that the bot removes you from the channel; paying again lets you back in.",
      },
      spend: {
        q: "Can Qaqpa spend my money?",
        a: "No. Your server watches your wallet with a viewing key only: it sees payments arrive and can’t spend them. Pass payments go straight to your wallet. Kepil deals work differently: the operator’s escrow wallet holds that money until the deal ends; see {deals}.",
      },
      run: {
        q: "What do I need to run it?",
        a: "A wallet account used only for this channel, your own Telegram bot as an admin of your channel, and one Qaqpa server. One server serves one creator.",
      },
      esep: {
        q: "Is Esep tax advice?",
        a: "No. Esep makes a draft for you and your accountant. Kazakhstan has no official guidance yet on recording crypto income, and every draft says so.",
      },
      custody: {
        q: "Is Kepil a smart contract?",
        a: "No. Kepil is custodial: the operator’s escrow wallet holds the money until the deal ends. That’s why each deal and the total are capped, and why it runs on testnet only. Nobody outside the team has audited it.",
      },
      noDelivery: {
        q: "What if the seller doesn’t deliver?",
        a: "If the deadline passes first, the buyer gets the money back minus the network fee. Once the seller marks a service delivered, the buyer has 2 days to confirm or report a problem; silence counts as a yes. The operator settles problems, and channel sales the bot can’t verify, by releasing or refunding.",
      },
      fee: {
        q: "What does Kepil cost?",
        a: "1% of the price, at least {min}, taken from the seller’s payout. Passes have no Qaqpa fee.",
      },
      whoKnows: {
        q: "Does anyone know I paid?",
        a: "When you pay from a shielded balance, the chain doesn’t show who paid, whom or how much; a payment from a transparent address shows the sender and the amount. Telegram sees channel membership and the bot’s messages, amounts included, and the creator’s server knows your Telegram account while your pass lasts. {seeWho}",
        seeWho: "See who sees what.",
      },
      links: {
        q: "What does a link give away?",
        a: "Pass and deal links work like keys: anyone with the link can open that page and see that pass or that side of the deal. Don’t post them.",
      },
    },
  },
  ru: {
    label: "Вопросы",
    h2: "Вопросы по темам",
    navLabel: "Группы вопросов",
    ask: "Остались вопросы? Спросите бота.",
    ctaBot: "Открыть бота",
    g: {
      paying: "Оплата",
      creators: "Авторам",
      deals: "Сделки",
      privacy: "Приватность",
    },
    q: {
      realMoney: {
        q: "Это настоящие деньги?",
        a: "Пока нет. Qaqpa работает в тестовой сети Zcash: монеты (TAZ) бесплатно выдаёт кран, и они ничего не стоят. Суммы в тенге посчитаны по цене основной сети для наглядности.",
      },
      lawKz: {
        q: "Можно ли пользоваться этим всерьёз в\u00A0Казахстане уже сегодня?",
        a: "Не с\u00A0настоящими деньгами. Сегодня Qaqpa работает только в\u00A0тестовой сети. В\u00A0Казахстане необеспеченные цифровые активы, такие как ZEC, не признаются средством платежа (Закон «О\u00A0цифровых активах», ст.\u00A012-1), поэтому брать настоящие ZEC за доступ было бы вне закона. Для основной сети здесь нужны расчёты в\u00A0тенге через лицензированного провайдера или проект в\u00A0регуляторной песочнице Нацбанка, а\u00A0Kepil может понадобиться лицензия. Ещё Telegram требует от ботов принимать за цифровые товары Stars и\u00A0может заблокировать оплату прямо в\u00A0чате; тот же платёж принимает веб-страница пропуска. Это не юридическая консультация: см. {terms}.",
        terms: "Условия и\u00A0закон",
      },
      wallet: {
        q: "Какой нужен кошелёк?",
        a: "Кошелёк Zcash, который платит с экранированного баланса. Для тестовых монет подойдут Zingo, Zkool или Vizor; как настроить каждый, показано на странице «{start}». На странице пропуска есть QR-код и платёжная ссылка с точной суммой.",
      },
      speed: {
        q: "Как быстро я попаду в канал?",
        a: "Бот проверяет платежи каждые 10 секунд, поэтому видит ваш почти сразу, и впускает после одного блока. Сеть Zcash выпускает блок примерно раз в 75 секунд.",
      },
      short: {
        q: "Что если я отправлю меньше?",
        a: "Страница пропуска покажет остаток и новую платёжную ссылку на доплату. Отправленное засчитывается.",
      },
      ends: {
        q: "Что будет, когда пропуск закончится?",
        a: "Бот напомнит, когда месячный пропуск будет подходить к концу, а после окончания у вас будет 2 дня, чтобы его продлить. Потом бот удалит вас из канала; вернуться можно, оплатив снова.",
      },
      spend: {
        q: "Может ли Qaqpa потратить мои деньги?",
        a: "Нет. Ваш сервер следит за кошельком только через ключ просмотра: видит поступления, но потратить их не может. Платежи за пропуска приходят прямо в ваш кошелёк. Со сделками Kepil иначе: до конца сделки деньги лежат в эскроу-кошельке оператора, см. «{deals}».",
      },
      run: {
        q: "Что нужно для запуска?",
        a: "Счёт в кошельке только для этого канала, свой Telegram-бот с правами администратора в вашем канале и один сервер Qaqpa. Один сервер обслуживает одного автора.",
      },
      esep: {
        q: "Esep — это налоговая консультация?",
        a: "Нет. Esep готовит черновик для вас и вашего бухгалтера. Официальных разъяснений, как учитывать доход в криптовалюте, в Казахстане пока нет, и каждый черновик об этом говорит.",
      },
      custody: {
        q: "Kepil — это смарт-контракт?",
        a: "Нет. Kepil — кастодиальный: до конца сделки деньги лежат в эскроу-кошельке оператора. Поэтому сумма сделки и общий объём ограничены, а\u00A0Kepil работает только в\u00A0тестовой сети. Внешнего аудита не было.",
      },
      noDelivery: {
        q: "Что если продавец не передаст?",
        a: "Если срок выйдет раньше, покупатель получит деньги обратно за вычетом сетевой комиссии. Когда продавец отметит услугу выполненной, у покупателя есть 2 дня, чтобы подтвердить или сообщить о проблеме; молчание считается согласием. Проблемы и продажи каналов, которые бот не может проверить, решает оператор: выплатить или вернуть.",
      },
      fee: {
        q: "Сколько стоит Kepil?",
        a: "1% от цены, минимум {min}, удерживается из выплаты продавцу. За пропуска Qaqpa комиссию не берёт.",
      },
      whoKnows: {
        q: "Кто-то узнает, что я заплатил?",
        a: "Если платить с экранированного баланса, блокчейн не показывает, кто, кому и сколько заплатил; платёж с прозрачного адреса показывает отправителя и сумму. Telegram видит участников канала и сообщения бота, в том числе суммы, а сервер автора знает ваш Telegram-аккаунт, пока действует пропуск. {seeWho}",
        seeWho: "Подробнее в разделе «Кто что видит».",
      },
      links: {
        q: "Что даёт ссылка?",
        a: "Ссылки на пропуск и сделку работают как ключи: кто получил ссылку, тот откроет страницу и увидит пропуск или эту сторону сделки. Не публикуйте их.",
      },
    },
  },
  kk: {
    label: "Сұрақтар",
    h2: "Жиі қойылатын сұрақтар",
    navLabel: "Сұрақ топтары",
    ask: "Сұрағыңыз қалды ма? Боттан сұраңыз.",
    ctaBot: "Ботты ашу",
    g: {
      paying: "Төлем",
      creators: "Авторларға",
      deals: "Мәмілелер",
      privacy: "Құпиялылық",
    },
    q: {
      realMoney: {
        q: "Бұл нақты ақша ма?",
        a: "Әзірге жоқ. Qaqpa Zcash тестілік желісінде жұмыс істейді: ондағы монеталарды (TAZ) кран тегін береді, олардың құны жоқ. Теңгедегі сомалар көрнекілік үшін негізгі желі бағасымен есептелген.",
      },
      lawKz: {
        q: "Мұны бүгін Қазақстанда шын ақшамен қолдануға бола ма?",
        a: "Шын ақшамен болмайды. Бүгін Qaqpa тек тестілік желіде жұмыс істейді. Қазақстанда ZEC сияқты қамтамасыз етілмеген цифрлық активтер төлем құралы деп танылмайды («Цифрлық активтер туралы» Заң, 12-1-бап), сондықтан кіру үшін нақты ZEC алу заңға қайшы болар еді. Негізгі желіде жұмыс істеу үшін мұнда лицензиясы бар провайдер арқылы теңгемен есеп айырысу немесе Ұлттық Банктің реттеушілік құмсалғышындағы жоба керек, ал Kepil-ге лицензия қажет болуы мүмкін. Оның үстіне Telegram боттардан цифрлық тауарлар үшін Stars қабылдауды талап етеді, сондықтан боттың чаттағы төлем хабарын бұғаттауы мүмкін; дәл сол төлемді рұқсатнаманың веб-беті де қабылдайды. Бұл заң кеңесі емес, қараңыз: {terms}.",
        terms: "Шарттар мен заң",
      },
      wallet: {
        q: "Қандай әмиян керек?",
        a: "Экрандалған баланстан төлей алатын Zcash әмияны. Тестілік монеталар үшін Zingo, Zkool немесе Vizor қолданыңыз; әрқайсысын қалай баптау керегі «{start}» бетінде көрсетілген. Рұқсатнама бетінде QR-код және дәл сомасы бар төлем сілтемесі бар.",
      },
      speed: {
        q: "Арнаға қаншалықты тез кіремін?",
        a: "Бот төлемдерді әр 10 секунд сайын тексереді, сондықтан төлеміңізді бірден дерлік көреді және бір блоктан кейін кіргізеді. Zcash желісінде блок шамамен 75 секунд сайын шығады.",
      },
      short: {
        q: "Аз жіберсем ше?",
        a: "Рұқсатнама беті қалған соманы және соған арналған жаңа төлем сілтемесін көрсетеді. Жіберген ақшаңыз есепке алынады.",
      },
      ends: {
        q: "Рұқсатнама біткенде не болады?",
        a: "Айлық рұқсатнама бітер алдында бот еске салады, ал біткен соң оны ұзартуға 2 күн қосымша мерзім беріледі. Содан кейін бот сізді арнадан шығарады; қайта төлесеңіз, қайта кіресіз.",
      },
      spend: {
        q: "Qaqpa ақшамды жұмсай ала ма?",
        a: "Жоқ. Серверіңіз әмияныңызды тек көру кілтімен бақылайды: түскен төлемдерді көреді, бірақ жұмсай алмайды. Рұқсатнама төлемдері тікелей әмияныңызға түседі. Kepil мәмілелері басқаша: мәміле аяқталғанша ол ақшаны оператордың эскроу әмияны ұстайды, қараңыз: {deals}.",
      },
      run: {
        q: "Іске қосу үшін не керек?",
        a: "Тек осы арнаға арналған әмиян шоты, арнаңызда әкімші болатын өз Telegram ботыңыз және бір Qaqpa сервері. Бір сервер бір авторға қызмет етеді.",
      },
      esep: {
        q: "Esep салық кеңесі ме?",
        a: "Жоқ. Esep сізге және бухгалтеріңізге арналған жоба жасайды. Криптовалютадан түскен табысты есепке алу туралы Қазақстанда әзірге ресми түсіндірме жоқ, бұл әр жобада жазылған.",
      },
      custody: {
        q: "Kepil смарт-келісімшарт па?",
        a: "Жоқ. Kepil кастодиалды: мәміле аяқталғанша ақшаны оператордың эскроу әмияны ұстайды. Сондықтан әр мәміленің сомасы да, жалпы сома да шектелген және Kepil тек тестілік желіде жұмыс істейді. Командадан тыс ешкім оған аудит жүргізген жоқ.",
      },
      noDelivery: {
        q: "Сатушы тапсырмаса ше?",
        a: "Мерзім бұрын өтіп кетсе, сатып алушы ақшасын желі комиссиясын шегеріп қайтарып алады. Сатушы қызметті тапсырылды деп белгілегеннен кейін сатып алушыға растауға немесе мәселе туралы хабарлауға 2 күн беріледі; үндемесе, келіскені деп саналады. Мәселелерді және бот тексере алмайтын арна сатылымдарын оператор шешеді: ақшаны сатушыға төлейді немесе сатып алушыға қайтарады.",
      },
      fee: {
        q: "Kepil қанша тұрады?",
        a: "Бағаның 1%-ы, ең азы {min}, сатушыға төленетін сомадан ұсталады. Рұқсатнамаға Qaqpa комиссия алмайды.",
      },
      whoKnows: {
        q: "Төлегенімді біреу біле ме?",
        a: "Экрандалған баланстан төлесеңіз, блокчейн кімнің кімге қанша төлегенін көрсетпейді; ашық мекенжайдан жасалған төлем жіберуші мен соманы көрсетеді. Telegram арна мүшелерін және боттың хабарларын, соның ішінде сомаларды көреді, ал автордың сервері рұқсатнамаңыз жарамды кезде Telegram аккаунтыңызды біледі. {seeWho}",
        seeWho: "Кім не көретінін қараңыз.",
      },
      links: {
        q: "Сілтеме нені ашады?",
        a: "Рұқсатнама мен мәміле сілтемелері кілт сияқты: сілтемесі бар кез келген адам сол бетті ашып, рұқсатнаманы немесе мәміленің сол тарабын көре алады. Оларды жарияламаңыз.",
      },
    },
  },
});
