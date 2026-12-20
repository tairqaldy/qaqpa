// Words of the pay body (flow spec §1.4 PayPanel, §3.4, §3.7, §2.2 b3; job P2): PayPanel, the pass pay card,
// the partial card and their kit page (/styleguide/flow/kit/pay). EN, RU and KK are complete, including the
// cells the spec leaves as "—" or "(Amina)": nothing here falls back to RU on a Kazakh screen. The KK word
// for "pass" is «рұқсатнама» (D13). ZEC amounts keep a dot decimal in every language (D6) and arrive as
// variables, as does the unit (TAZ on testnet, ZEC on mainnet).
// The price-hold words ("Price held · 29:41", "New price for the next 30 minutes") belong to RateHold and
// live in pay-kit.ts.

import { defineDict } from "../core";

export const passPay = defineDict({
  en: {
    pay: {
      title: "Pay for your pass",
      label: "Send exactly",
      button: "Pay {amount} {unit}",
      buttonNote: "Opens your Zcash wallet with the amount and address filled in.",
      orCopy: "or copy",
      address: "Address",
      addressNote: "Made only for this pass. No memo needed.",
      showQr: "Show QR for another device",
      openWallet: "Open in wallet",
      noWallet: "No wallet opened? Copy the address and amount below.",
      noWalletWide: "No wallet opened? Scan the QR, or copy the address and amount above.",
      lifetime: "lifetime",
      times: "{n} × {period}",
      period: "Period",
      qrTitle: "Scan with your wallet",
      qrLabel: "QR code: pay {amount} {unit}",
      nothingYet: "Nothing yet? Check that the wallet is on testnet, synced, and sending from its shielded balance.",
      nothingYetMainnet: "Nothing yet? Check that the wallet is synced and sending from its shielded balance.",
    },
    partial: {
      title: "Pay the rest of your pass",
      label: "Still to pay",
      button: "Pay the rest · {amount} {unit}",
      progress: "Paid {paid} of {total} {unit}",
      note: "Short payments are kept as credit in tenge. Pay the rest to start your pass.",
    },
    demo: {
      title: "Demo controls",
      line: "Demo only: no real payment is made. This server runs with an in-memory wallet, so the page can pretend to pay.",
      pay: "Simulate payment",
      under: "Simulate underpayment",
      done: "Sent",
    },
    /** A quote answered 409 (packages/core/src/passes.ts PLAN_PAUSED: the plan is off, or the channel changed hands). No retry. */
    paused: "This channel no longer sells passes.",
    noWallet: {
      line: "No testnet wallet yet? The guide sets up Zingo, Zkool or Vizor and the faucet",
      live: "A pass we paid on 19 Dec:",
    },
    kit: {
      label: "Style guide · pay",
      title: "The pay panel and the pass pay cards",
      lead: "The pay body the pass page, the partial card, the renew tray and the Kepil buyer card share. Sample data: the address is made up, so a wallet will refuse it, and no API is called.",
      back: "All flow previews",
      pay: {
        title: "Waiting for payment",
        note: "On a phone: period, amount, then the pay button, its note, the full address and the QR button. From 768 px the QR sits left of the amount.",
        quote: "Pick another period: a spinner shows by the amount until the new quote arrives, then the digits that changed roll.",
      },
      hint: {
        title: "No wallet opened?",
        note: "Tap the pay button. If this page is still visible 1.5 s later, the line under the button changes to the hint. Leaving the page (the wallet opened) cancels it.",
      },
      partial: {
        title: "Partly paid",
        note: "What is still to pay, how much arrived, and one button for the rest. The bar fills once, the first time it shows.",
      },
      single: {
        title: "A plan with one period",
        note: "The practice plan: one day, one period, so there is no period control.",
      },
      stacked: {
        title: "Inside a tray",
        note: "The phone order at every width. From 768 px the QR sits inline at 180 instead of the QR button.",
      },
      sample: {
        plan: "Insider KZ",
        practice: "Practice",
        requotes: "Quotes asked for: {n}",
      },
    },
  },
  ru: {
    pay: {
      title: "Оплата пропуска",
      label: "Отправьте ровно",
      button: "Оплатить {amount} {unit}",
      buttonNote: "Откроет кошелёк Zcash с уже заполненными суммой и адресом.",
      orCopy: "или скопируйте",
      address: "Адрес",
      addressNote: "Создан только для этого пропуска. Мемо не нужно.",
      showQr: "QR для другого устройства",
      openWallet: "Открыть в кошельке",
      noWallet: "Кошелёк не открылся? Скопируйте адрес и сумму ниже.",
      noWalletWide: "Кошелёк не открылся? Отсканируйте QR или скопируйте адрес и сумму выше.",
      lifetime: "навсегда",
      times: "{n} × {period}",
      period: "Срок",
      qrTitle: "Отсканируйте кошельком",
      qrLabel: "QR-код: оплатить {amount} {unit}",
      nothingYet: "Пока ничего? Проверьте, что кошелёк в тестовой сети, синхронизирован и платит с экранированного баланса.",
      nothingYetMainnet: "Пока ничего? Проверьте, что кошелёк синхронизирован и платит с экранированного баланса.",
    },
    partial: {
      title: "Доплата за пропуск",
      label: "Осталось оплатить",
      button: "Доплатить · {amount} {unit}",
      progress: "Оплачено {paid} из {total} {unit}",
      note: "Неполная оплата хранится как кредит в тенге. Доплатите, чтобы пропуск начал действовать.",
    },
    demo: {
      title: "Демо-управление",
      line: "Только демо: настоящий платёж не отправляется. Сервер работает с кошельком в памяти, поэтому страница может изобразить оплату.",
      pay: "Имитировать оплату",
      under: "Имитировать неполную оплату",
      done: "Отправлено",
    },
    paused: "Этот канал больше не продаёт пропуски.",
    noWallet: {
      line: "Ещё нет кошелька для тестовой сети? Гид поможет настроить Zingo, Zkool или Vizor и получить монеты в кране",
      live: "Пропуск, который мы оплатили 19 декабря:",
    },
    kit: {
      label: "Стайлгайд · оплата",
      title: "Панель оплаты и карточки оплаты пропуска",
      lead: "Общая часть оплаты для страницы пропуска, карточки доплаты, окна продления и карточки покупателя Kepil. Данные-примеры: адрес выдуман, кошелёк его не примет, к API запросов нет.",
      back: "Все превью",
      pay: {
        title: "Ждём оплату",
        note: "На телефоне: срок, сумма, затем кнопка оплаты, подпись к ней, полный адрес и кнопка QR. С 768 px QR стоит слева от суммы.",
        quote: "Выберите другой срок: рядом с суммой крутится индикатор, пока не придёт новая цена, затем изменившиеся цифры прокручиваются.",
      },
      hint: {
        title: "Кошелёк не открылся?",
        note: "Нажмите кнопку оплаты. Если через 1,5 с страница всё ещё на экране, строка под кнопкой меняется на подсказку. Если страница ушла с экрана (кошелёк открылся), подсказки не будет.",
      },
      partial: {
        title: "Оплачено частично",
        note: "Сколько осталось, сколько пришло и одна кнопка для остатка. Полоса заполняется один раз, при первом показе.",
      },
      single: {
        title: "Тариф с одним периодом",
        note: "Пробный тариф: один день, один период, поэтому выбора срока нет.",
      },
      stacked: {
        title: "Внутри окна",
        note: "Порядок как на телефоне, при любой ширине. С 768 px QR стоит прямо в окне, 180 px, вместо кнопки QR.",
      },
      sample: {
        plan: "Insider KZ",
        practice: "Пробный",
        requotes: "Запросов цены: {n}",
      },
    },
  },
  kk: {
    pay: {
      title: "Рұқсатнама төлемі",
      label: "Дәл осы соманы жіберіңіз",
      button: "{amount} {unit} төлеу",
      buttonNote: "Zcash әмияныңыз сомасы мен мекенжайы толтырылған күйде ашылады.",
      orCopy: "немесе көшіріңіз",
      address: "Мекенжай",
      addressNote: "Тек осы рұқсатнама үшін жасалған. Мемо қажет емес.",
      showQr: "Басқа құрылғыға QR көрсету",
      openWallet: "Әмиянда ашу",
      noWallet: "Әмиян ашылмады ма? Төмендегі мекенжай мен соманы көшіріңіз.",
      noWalletWide: "Әмиян ашылмады ма? QR-ды сканерлеңіз немесе жоғарыдағы мекенжай мен соманы көшіріңіз.",
      lifetime: "мерзімсіз",
      times: "{n} × {period}",
      period: "Мерзімі",
      qrTitle: "Әмиянмен сканерлеңіз",
      qrLabel: "QR коды: {amount} {unit} төлеу",
      nothingYet: "Әлі ештеңе жоқ па? Әмиянның тестілік желіде екенін, синхрондалғанын және экрандалған баланстан төлейтінін тексеріңіз.",
      nothingYetMainnet: "Әлі ештеңе жоқ па? Әмиянның синхрондалғанын және экрандалған баланстан төлейтінін тексеріңіз.",
    },
    partial: {
      title: "Рұқсатнаманың қалған төлемі",
      label: "Төлеу керек",
      button: "Қалғанын төлеу · {amount} {unit}",
      progress: "{total} {unit} ішінен {paid} төленді",
      note: "Толық емес төлем теңгемен есебіңізде сақталады. Рұқсатнама басталуы үшін қалғанын төлеңіз.",
    },
    demo: {
      title: "Демо басқару",
      line: "Тек демо: нақты төлем жіберілмейді. Сервер жадтағы әмиянмен жұмыс істейді, сондықтан бет төлемді симуляциялай алады.",
      pay: "Төлемді симуляциялау",
      under: "Толық емес төлемді симуляциялау",
      done: "Жіберілді",
    },
    paused: "Бұл арна енді рұқсатнама сатпайды.",
    noWallet: {
      line: "Тестілік желі әмияны әлі жоқ па? Нұсқаулық Zingo, Zkool немесе Vizor әмиянын және кранды баптауға көмектеседі",
      live: "Біз 19 желтоқсанда төлеген рұқсатнама:",
    },
    kit: {
      label: "Стиль нұсқаулығы · төлем",
      title: "Төлем панелі және рұқсатнама төлем карточкалары",
      lead: "Рұқсатнама беті, қосымша төлем карточкасы, ұзарту терезесі және Kepil сатып алушысының карточкасы ортақ қолданатын төлем бөлігі. Үлгі деректер: мекенжай ойдан алынған, әмиян оны қабылдамайды, API-ге сұраныс жоқ.",
      back: "Барлық алдын ала көріністер",
      pay: {
        title: "Төлем күтілуде",
        note: "Телефонда: мерзім, сома, содан кейін төлем батырмасы, оның түсіндірмесі, толық мекенжай және QR батырмасы. 768 px-ден бастап QR соманың сол жағында тұрады.",
        quote: "Басқа мерзімді таңдаңыз: жаңа баға келгенше соманың жанында индикатор айналады, содан кейін өзгерген цифрлар айналып ауысады.",
      },
      hint: {
        title: "Әмиян ашылмады ма?",
        note: "Төлем батырмасын басыңыз. 1,5 секундтан кейін бет әлі экранда болса, батырманың астындағы жол кеңеске ауысады. Бет экраннан кетсе (әмиян ашылса), кеңес шықпайды.",
      },
      partial: {
        title: "Жартылай төленді",
        note: "Қанша төлеу керек, қанша келді және қалғанына бір батырма. Жолақ бір рет, алғаш көрсетілгенде толады.",
      },
      single: {
        title: "Бір кезеңдік тариф",
        note: "Сынақ тарифі: бір күн, бір кезең, сондықтан мерзім таңдауы жоқ.",
      },
      stacked: {
        title: "Терезе ішінде",
        note: "Кез келген енде телефондағы рет сақталады. 768 px-ден бастап QR батырманың орнына терезеде 180 px болып тұрады.",
      },
      sample: {
        plan: "Insider KZ",
        practice: "Сынақ",
        requotes: "Баға сұраныстары: {n}",
      },
    },
  },
});
