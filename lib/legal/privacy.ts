import type { LegalDoc, LegalLanguage } from "@/lib/legal/types";

/** Change together with the text below. */
export const PRIVACY_UPDATED = "2026-12-28";

/**
 * Written from what the app really stores and sends (see AGENTS.md and the
 * drizzle/*.sql tables). Update it when a provider or a stored field changes.
 */
export const PRIVACY: Record<LegalLanguage, LegalDoc> = {
  bg: {
    intro:
      "Тук обясняваме простичко какви данни минават през {product}, защо, колко дълго ги пазим и как да ги изтеглите или изтриете.",
    sections: [
      {
        heading: "Кой отговаря за данните",
        blocks: [
          {
            p: "Администратор на личните данни е {operator}, {address}. Връзка: {email}.",
          },
          {
            p: "{product} е безплатно уеб приложение за планиране на пътувания с кола из Европа: маршрут, граници, винетки, гориво, времето, почивки и нощувки.",
          },
        ],
      },
      {
        heading: "Накратко",
        blocks: [
          {
            list: [
              "Може да ползвате приложението и без профил.",
              "Не пазим следа от движението ви и не записваме местоположението ви на сървъра.",
              "Не продаваме данни, нямаме реклами и нямаме бисквитки за анализ или реклама.",
              "С профил пазим само това, което сами запазите, и може да го изтеглите или изтриете по всяко време от „Настройки“.",
            ],
          },
        ],
      },
      {
        heading: "Без профил",
        blocks: [
          {
            list: [
              "Търсения и маршрути: адресите и точките, които въвеждате, и точки по маршрута отиват до нашия сървър и до услугите за маршрути, адреси, времето, гориво и хотели, за да получите отговор. Не ги свързваме с вас. Някои отговори пазим кратко в общ кеш по район, без данни за човека, който е питал.",
              "Местоположение: само ако го разрешите в браузъра. Ползваме го на устройството ви: за картата, режима „Пътуване“ и измерването на чакането на границата. Когато потърсите нещо „около мен“, координатите се пращат еднократно за този отговор. За имената на до пет непланирани спирки в отчета за пътуването координатите им се пращат еднократно. Не ги записваме.",
              "Технически данни: при всяка заявка сървърът вижда IP адреса и вида на браузъра. Ползваме ги за защита от злоупотреби (брояч на заявките в паметта за няколко минути); те остават и в техническите журнали на хостинга за кратко.",
              "Данни на устройството: тема, език, последният маршрут и план, последните търсени места (20), последните създадени маршрути (20), започнатото пътуване (до 12 часа), изтеглените офлайн карти, закачените гранични пунктове и отметките в чек листа и отчетите за пътуванията (часове, километри, спирки; без линията на пътя) стоят в паметта на браузъра ви и в бисквитка за езика. Не се пращат на сървъра. Изтривате ги от „Настройки“ → „Изчисти данните на това устройство“.",
            ],
          },
        ],
      },
      {
        heading: "С профил",
        blocks: [
          {
            list: [
              "Профил: имейл, име и парола (пазим само криптиран отпечатък) или вход с Google или Apple. За входа пазим сесия с IP адреса и вида на браузъра.",
              "Това, което сами запазите: предпочитания за пътуване, автомобили и разход, любими места и маршрути, чек листове и равносметка на пътуването (километраж и разходи), история на маршрутите (последните 30, само въведеното и кратко резюме).",
              "Сигнали и коментари от общността: вид, място (и край на отсечката при лош път), текст, час и кой ги е пуснал. Другите шофьори виждат сигнала без имейла ви.",
              "Време на границата: само граничният пункт, минутите и часовете, никога маршрутът.",
            ],
          },
        ],
      },
      {
        heading: "Известия и изкуствен интелект",
        blocks: [
          {
            list: [
              "Известия: ако ги разрешите, пазим адреса за известия на браузъра и насрочените известия за текущото пътуване (текст и час). Те минават през услугата за известия на браузъра (Google, Apple, Mozilla или Microsoft). Изпратените се изтриват след кратко време.",
              "Изкуствен интелект: само когато отворите „План с ИИ“, „Интересни места“ или търсене на разход на автомобил, фактите за пътуването (места по пътя, часове, предпочитания, без име и имейл) се пращат към {ai}, за да се напише текстът. Данни от Nakordoni не се пращат към ИИ.",
            ],
          },
        ],
      },
      {
        heading: "На какво основание",
        blocks: [
          {
            list: [
              "Договор (чл. 6, пар. 1, буква „б“ от ОРЗД): профилът, запазените от вас данни и известията, които сте поискали.",
              "Легитимен интерес (буква „е“): сигурност, защита от злоупотреби, работа на услугата и обобщени времена на границите.",
              "Съгласие (буква „а“): местоположение и известия. Давате го в браузъра и може да го оттеглите там по всяко време.",
            ],
          },
        ],
      },
      {
        heading: "Кой още обработва данни",
        blocks: [
          {
            list: [
              "Vercel: хостинг на приложението.",
              "Neon: база данни, сървъри във Франкфурт, Германия.",
              "Resend: изпращане на имейли за профила (потвърждение на адреса, нова парола, съобщения); получава имейл адреса, името и текста на писмото.",
              "Oracle Cloud: нашите сървъри за маршрути, адреси и места по пътя.",
              "CARTO и OpenFreeMap: картата. Браузърът ви я тегли директно от тях, затова виждат IP адреса и района на картата.",
              "Amazon Web Services: височините за релефа на картата, само ако сте го включили. Браузърът ги тегли директно, затова се виждат IP адресът и районът.",
              "TomTom и HERE: пътни събития. Слоят „Интензивност на трафика“ се тегли директно от TomTom.",
              "OpenStreetMap (Nominatim, Overpass, OSRM): резервни услуги за адреси, места и маршрути.",
              "Open-Meteo: прогноза за времето по точки от маршрута.",
              "OpenChargeMap, Tankerkönig, E-Control, Fuelo и Европейската комисия: зарядни станции и цени на горивата, по район, без данни за вас.",
              "Tripadvisor и RouteStack: хотели около мястото за нощувка; пращаме само координатите на мястото.",
              "{aiProcessors}",
              "fueleconomy.gov (Агенцията за околна среда на САЩ): разход на модел автомобил, когато го търсите.",
              "Google и Apple: само ако изберете вход с техния профил.",
            ],
          },
          {
            p: "Когато отворите маршрута в Google Maps или Apple Maps, или хотел в Booking.com, Airbnb или Tripadvisor, напускате приложението и важат техните правила.",
          },
          {
            p: "Някои доставчици са извън ЕС, например в САЩ. Тогава предаването става въз основа на решение на Европейската комисия за адекватна защита (EU-U.S. Data Privacy Framework) или на стандартни договорни клаузи.",
          },
        ],
      },
      {
        heading: "Колко дълго пазим данните",
        blocks: [
          {
            list: [
              "Профил и запазени данни: докато не ги изтриете или не изтриете профила.",
              "История на маршрутите: последните 30; по-старите се изтриват сами.",
              "Сигнали: задръстване, катастрофа, опашка и полиция изчезват след няколко часа, ремонт след 3 дни, лош път след 30 дни; места (хотел, почивка, пряк път) остават, докато някой не ги премахне. При изтриване на профила остават без автор, освен ако изберете да се изтрият и те.",
              "Времена на границата от шофьори: показваме тези от последния час.",
              "Адрес за известия: докато не спрете известията или браузърът не го откаже.",
              "Сесии за вход: до изход или до изтичането им.",
              "Технически журнали на хостинга: кратко, според настройките на доставчика.",
            ],
          },
        ],
      },
      {
        heading: "Вашите права",
        blocks: [
          {
            p: "Имате право на достъп, поправка, изтриване, ограничаване, преносимост и възражение.",
          },
          {
            list: [
              "Изтегляне на всичко за вас: „Настройки“ → „Профил и данни“ → „Изтегли моите данни (JSON)“.",
              "Изтриване на профила: „Настройки“ → „Изтриване на профила“, с избор дали да изтриете и сигналите си.",
              "Поправка: от страницата „Профил“.",
              "За всичко друго пишете на {email}.",
            ],
          },
          {
            p: "Имате право на жалба до Комисията за защита на личните данни (www.cpdp.bg) или до органа по защита на данните в държавата, в която живеете.",
          },
        ],
      },
      {
        heading: "Бисквитки и памет на браузъра",
        blocks: [
          {
            p: "Ползваме само необходими бисквитки: за входа и за езика. Нямаме бисквитки за анализ или реклама, затова не питаме за съгласие. Настройките на приложението стоят в паметта на браузъра само на вашето устройство.",
          },
        ],
      },
      {
        heading: "Деца",
        blocks: [
          {
            p: "Приложението е за шофьори и спътници. Профил може да създаде човек над 16 години.",
          },
        ],
      },
      {
        heading: "Сигурност",
        blocks: [
          {
            p: "Връзката е криптирана (HTTPS), паролите се пазят само като криптиран отпечатък, достъпът до базата е ограничен, а ключовете към външните услуги стоят само на сървъра.",
          },
        ],
      },
      {
        heading: "Промени",
        blocks: [
          {
            p: "Ако променим политиката, ще обновим датата горе. За съществени промени ще ви кажем в приложението.",
          },
        ],
      },
    ],
  },
  en: {
    intro:
      "This page explains in plain words what data passes through {product}, why, how long we keep it and how to download or delete it.",
    sections: [
      {
        heading: "Who is responsible",
        blocks: [
          { p: "The controller of personal data is {operator}, {address}. Contact: {email}." },
          {
            p: "{product} is a free web app for planning car trips across Europe: route, borders, vignettes, fuel, weather, breaks and overnight stops.",
          },
        ],
      },
      {
        heading: "In short",
        blocks: [
          {
            list: [
              "You can use the app without an account.",
              "We keep no trail of your movements and never store your location on the server.",
              "We do not sell data, show no ads and use no analytics or advertising cookies.",
              "With an account we keep only what you save yourself, and you can download or delete it at any time in Settings.",
            ],
          },
        ],
      },
      {
        heading: "Without an account",
        blocks: [
          {
            list: [
              "Searches and routes: the addresses and points you enter, and points along the route, go to our server and to the services for routing, addresses, weather, fuel and hotels so you get an answer. We do not link them to you. Some answers are kept briefly in a shared cache per area, with nothing about who asked.",
              "Location: only if you allow it in the browser. It is used on your device: for the map, trip mode and measuring the wait at a border. When you search for something near you, the coordinates are sent once for that answer. To name up to five unplanned stops in a trip report, their coordinates are sent once. We do not store them.",
              "Technical data: with every request the server sees your IP address and browser type. We use them against abuse (a request counter kept in memory for a few minutes); they also stay in the hosting provider's technical logs for a short time.",
              "Data on your device: theme, language, the last route and plan, the last places searched for (20), the last routes created (20), a trip under way (up to 12 hours), downloaded offline maps, pinned border crossings, checklist ticks and trip reports (times, kilometres, stops; not the line you drove) stay in your browser's storage and in a language cookie. They are not sent to the server. You can clear them in Settings → Clear data on this device.",
            ],
          },
        ],
      },
      {
        heading: "With an account",
        blocks: [
          {
            list: [
              "Account: email, name and password (we keep only an encrypted fingerprint), or sign-in with Google or Apple. For signing in we keep a session with the IP address and browser type.",
              "What you save yourself: trip preferences, cars and consumption, favourite places and routes, checklists and the trip balance (odometer and expenses), route history (the newest 30, only what you entered and a short summary).",
              "Community reports and comments: kind, place (and the end of the stretch for a bad road), text, time and who posted them. Other drivers see a report without your email.",
              "Border waits: only the crossing, minutes and times, never the route.",
            ],
          },
        ],
      },
      {
        heading: "Notifications and AI",
        blocks: [
          {
            list: [
              "Notifications: if you allow them, we keep your browser's notification address and the scheduled notices for the current trip (text and time). They pass through the browser's push service (Google, Apple, Mozilla or Microsoft). Sent notices are deleted after a short time.",
              "Artificial intelligence: to write the text, and only when you open the AI plan, interesting places or a car consumption lookup, the trip facts (places along the road, times, preferences, never your name or email) are sent to {ai}. Nakordoni data is never sent to the AI.",
            ],
          },
        ],
      },
      {
        heading: "Legal basis",
        blocks: [
          {
            list: [
              "Contract (Art. 6(1)(b) GDPR): your account, the data you save and the notifications you ask for.",
              "Legitimate interest (Art. 6(1)(f)): security, abuse protection, running the service and combined border waits.",
              "Consent (Art. 6(1)(a)): location and notifications. You give it in the browser and can withdraw it there at any time.",
            ],
          },
        ],
      },
      {
        heading: "Who else processes data",
        blocks: [
          {
            list: [
              "Vercel: hosting of the app.",
              "Neon: database, servers in Frankfurt, Germany.",
              "Resend: sending account e-mails (address confirmation, new password, notices); it receives the e-mail address, the name and the text of the message.",
              "Oracle Cloud: our servers for routing, addresses and places along the road.",
              "CARTO and OpenFreeMap: the map. Your browser loads it from them directly, so they see your IP address and the map area.",
              "Amazon Web Services: heights for the map relief, only if you switched it on. Your browser loads them directly, so it sees your IP address and the area.",
              "TomTom and HERE: road incidents. The traffic intensity layer loads directly from TomTom.",
              "OpenStreetMap (Nominatim, Overpass, OSRM): fallback services for addresses, places and routing.",
              "Open-Meteo: weather forecast for points along the route.",
              "OpenChargeMap, Tankerkönig, E-Control, Fuelo and the European Commission: chargers and fuel prices, per area, with nothing about you.",
              "Tripadvisor and RouteStack: hotels around an overnight stop; we send only the coordinates of the stop.",
              "{aiProcessors}",
              "fueleconomy.gov (US Environmental Protection Agency): consumption of a car model when you look it up.",
              "Google and Apple: only if you choose to sign in with their account.",
            ],
          },
          {
            p: "When you open the route in Google Maps or Apple Maps, or a hotel on Booking.com, Airbnb or Tripadvisor, you leave the app and their rules apply.",
          },
          {
            p: "Some providers are outside the EU, for example in the USA. Such transfers rely on a European Commission adequacy decision (EU-U.S. Data Privacy Framework) or on standard contractual clauses.",
          },
        ],
      },
      {
        heading: "How long we keep data",
        blocks: [
          {
            list: [
              "Account and saved data: until you delete them or your account.",
              "Route history: the newest 30; older entries are removed automatically.",
              "Reports: traffic jams, crashes, queues and police disappear after a few hours, road works after 3 days, bad roads after 30 days; places (hotel, rest stop, shortcut) stay until someone removes them. When you delete your account they stay without an author, unless you choose to delete them too.",
              "Border waits from drivers: we show those from the last hour.",
              "Notification address: until you stop notifications or the browser revokes it.",
              "Sign-in sessions: until you sign out or they expire.",
              "Hosting technical logs: a short time, as set by the provider.",
            ],
          },
        ],
      },
      {
        heading: "Your rights",
        blocks: [
          { p: "You have the right of access, rectification, erasure, restriction, portability and objection." },
          {
            list: [
              "Download everything about you: Settings → Account and data → Download my data (JSON).",
              "Delete your account: Settings → Delete account, with a choice to delete your reports too.",
              "Correct your details: on the Profile page.",
              "For anything else write to {email}.",
            ],
          },
          {
            p: "You may complain to the Bulgarian Commission for Personal Data Protection (www.cpdp.bg) or to the data protection authority of the country where you live.",
          },
        ],
      },
      {
        heading: "Cookies and browser storage",
        blocks: [
          {
            p: "We use only necessary cookies: for signing in and for the language. There are no analytics or advertising cookies, so we do not ask for consent. The app's settings stay in your browser's storage on your device only.",
          },
        ],
      },
      {
        heading: "Children",
        blocks: [{ p: "The app is for drivers and passengers. You must be over 16 to create an account." }],
      },
      {
        heading: "Security",
        blocks: [
          {
            p: "The connection is encrypted (HTTPS), passwords are kept only as an encrypted fingerprint, access to the database is restricted, and the keys for outside services stay on the server.",
          },
        ],
      },
      {
        heading: "Changes",
        blocks: [
          { p: "If we change this policy we update the date above. For significant changes we will tell you in the app." },
        ],
      },
    ],
  },
};
