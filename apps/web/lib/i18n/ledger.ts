// The "ledger" namespace: the wallet check on the Esep page (G11b), the pool column and the transparent-payment mark in
// the ledger table (G11c, G24), and the auditor export (G11d). EN, RU and KK complete (KK needs a native proofread).
// Facts behind the copy: packages/core/src/reconcile.ts (wallet vs ledger, output by output), ledger.ts auditorCsv
// (txid, block height, pool, amount, date; no Telegram ids, memos or pass numbers), receipts.ts checkTransparentInputs.

import { defineDict } from "./core";

export const ledger = defineDict({
  en: {
    reconcile: {
      label: "Wallet check",
      checking: "Checking the wallet…",
      match: "Matches the wallet",
      mismatch: "{n} not matching",
      unknown: "Not checked",
      pending: "Waiting for new payments",
      matchHint: "Every pass and other payment in this period's ledger is in your watch-only wallet, and the wallet received no others in the period. Kepil fees are not part of this check: they stay in the escrow wallet. Payments: {n}; the totals agree to the zatoshi.",
      mismatchHint: "{missing} in the wallet but not in the ledger, {extra} in the ledger but not in the wallet.",
      waitingHint: "{n} of them wait for the next wallet poll or the day's tenge rate and join the ledger on their own.",
      pendingHint: "The only difference: {n} new payments in the wallet wait for the next wallet poll or the day's tenge rate and join the ledger on their own. Check again in a few minutes.",
      zecdHint: "The wallet did not answer. Try again in a minute.",
      simulatedHint: "This period holds simulated demo payments, which no wallet has, so there is nothing to compare.",
      errorHint: "The wallet check is not available here.",
      recheck: "Check again",
    },
    table: {
      pool: "Pool",
      transparent: "t-addr",
      transparentHint: "Paid from a transparent address: the sender's address and the amount it moved are public on the chain. The payment still counts.",
    },
    export: {
      menu: "Export",
      csv: "Ledger CSV",
      auditor: "Auditor CSV (with txids)…",
      failed: "Export failed. Try again.",
      auditorTitle: "Download the auditor CSV?",
      auditorBody: "It lists each payment your wallet received in this period with its transaction id, block height, pool, amount and date, so your accountant can match the ledger against the chain with your viewing key. No Telegram ids, memos or pass numbers. The txids link these rows to the chain: share the file only with the person who checks your books.",
      auditorConfirm: "Download",
      cancel: "Cancel",
    },
  },
  ru: {
    reconcile: {
      label: "Сверка с кошельком",
      checking: "Сверяем с кошельком…",
      match: "Совпадает с кошельком",
      mismatch: "Не совпадает: {n}",
      unknown: "Не проверено",
      pending: "Ждём новые платежи",
      matchHint: "Каждый пропуск и другой платёж из реестра за этот период есть в вашем кошельке только для просмотра, и других поступлений за период в кошельке нет. Комиссии Kepil в эту сверку не входят: они остаются в кошельке эскроу. Платежей: {n}; суммы совпадают до затоши.",
      mismatchHint: "В кошельке, но не в реестре: {missing}. В реестре, но не в кошельке: {extra}.",
      waitingHint: "Из них ждут следующего опроса кошелька или курса тенге за день: {n}. Они попадут в реестр сами.",
      pendingHint: "Разница только в новых платежах: {n} в кошельке ждут следующего опроса кошелька или курса тенге за день и попадут в реестр сами. Проверьте снова через несколько минут.",
      zecdHint: "Кошелёк не ответил. Попробуйте через минуту.",
      simulatedHint: "В этом периоде есть симулированные демо-платежи, которых нет ни в одном кошельке, поэтому сравнивать не с чем.",
      errorHint: "Сверка с кошельком здесь недоступна.",
      recheck: "Проверить снова",
    },
    table: {
      pool: "Пул",
      transparent: "t-адрес",
      transparentHint: "Оплачено с прозрачного адреса: адрес отправителя и переведённая сумма видны в блокчейне. Платёж всё равно засчитан.",
    },
    export: {
      menu: "Экспорт",
      csv: "CSV реестра",
      auditor: "CSV для аудитора (с txid)…",
      failed: "Не удалось выгрузить. Попробуйте снова.",
      auditorTitle: "Скачать CSV для аудитора?",
      auditorBody: "В файле каждый платёж, полученный кошельком за период: id транзакции, высота блока, пул, сумма и дата. По нему бухгалтер сверит реестр с блокчейном с помощью вашего ключа просмотра. Без Telegram id, мемо и номеров пропусков. Txid связывают строки с блокчейном: передавайте файл только тому, кто проверяет вашу бухгалтерию.",
      auditorConfirm: "Скачать",
      cancel: "Отмена",
    },
  },
  kk: {
    reconcile: {
      label: "Әмиянмен салыстыру",
      checking: "Әмиянмен салыстырып жатырмыз…",
      match: "Әмиянмен сәйкес",
      mismatch: "Сәйкес емес: {n}",
      unknown: "Тексерілмеді",
      pending: "Жаңа төлемдер күтілуде",
      matchHint: "Осы кезеңдегі тізілімнің әр рұқсаты мен басқа төлемі тек көруге арналған әмияныңызда бар, ал әмиянға бұл кезеңде басқа түсім келмеген. Kepil комиссиялары бұл салыстыруға кірмейді: олар эскроу әмиянында қалады. Төлемдер: {n}; сомалар затошиге дейін сәйкес.",
      mismatchHint: "Әмиянда бар, тізілімде жоқ: {missing}. Тізілімде бар, әмиянда жоқ: {extra}.",
      waitingHint: "Олардың {n} төлемі әмиянның келесі тексерісін немесе күндік теңге бағамын күтуде және тізілімге өздігінен қосылады.",
      pendingHint: "Айырмашылық тек жаңа төлемдерде: әмияндағы {n} төлем әмиянның келесі тексерісін немесе күндік теңге бағамын күтуде және тізілімге өздігінен қосылады. Бірнеше минуттан кейін қайта тексеріңіз.",
      zecdHint: "Әмиян жауап бермеді. Бір минуттан кейін қайталап көріңіз.",
      simulatedHint: "Бұл кезеңде ешбір әмиянда жоқ симуляцияланған демо төлемдер бар, сондықтан салыстыратын ештеңе жоқ.",
      errorHint: "Мұнда әмиянмен салыстыру қолжетімсіз.",
      recheck: "Қайта тексеру",
    },
    table: {
      pool: "Пул",
      transparent: "t-мекенжай",
      transparentHint: "Ашық (transparent) мекенжайдан төленген: жіберушінің мекенжайы мен аударған сомасы блокчейнде көрінеді. Төлем бәрібір есептелді.",
    },
    export: {
      menu: "Экспорт",
      csv: "Тізілім CSV",
      auditor: "Аудиторға CSV (txid-пен)…",
      failed: "Жүктеу сәтсіз. Қайталап көріңіз.",
      auditorTitle: "Аудиторға арналған CSV жүктелсін бе?",
      auditorBody: "Файлда әмиян осы кезеңде алған әр төлем бар: транзакция id-і, блок биіктігі, пул, сома және күні. Бухгалтер ол арқылы тізілімді қарау кілтіңізбен блокчейнмен салыстырады. Telegram id, мемо және рұқсат нөмірлері жоқ. Txid жолдарды блокчейнмен байланыстырады: файлды тек бухгалтерияңызды тексеретін адамға беріңіз.",
      auditorConfirm: "Жүктеу",
      cancel: "Болдырмау",
    },
  },
});
