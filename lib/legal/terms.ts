import type { LegalDoc, LegalLanguage } from "@/lib/legal/types";

/** Change together with the text below. */
export const TERMS_UPDATED = "2026-12-22";

export const TERMS: Record<LegalLanguage, LegalDoc> = {
  bg: {
    intro:
      "Тези условия описват как може да ползвате {product} и какво можете да очаквате от нас. Написани са възможно най-просто.",
    sections: [
      {
        heading: "За услугата",
        blocks: [
          {
            p: "{product} е безплатно уеб приложение, което помага да планирате пътуване с кола из Европа: маршрут, граници, винетки, гориво, времето, почивки и нощувки. Предоставя го {operator}, {address}, {email}.",
          },
        ],
      },
      {
        heading: "Приемане",
        blocks: [
          {
            p: "Като ползвате приложението, приемате тези условия и политиката за поверителност. Ако не сте съгласни, не го ползвайте. Профил може да създаде човек над 16 години.",
          },
        ],
      },
      {
        heading: "Данните са ориентировъчни",
        blocks: [
          {
            list: [
              "Маршрутите, времето за пътуване, чакането на границите, цените, очакваните разходи, прогнозата за времето и текстовете с изкуствен интелект са оценки. Може да са непълни, остарели или грешни.",
              "Винаги спазвайте пътните знаци, закона и указанията на полицията и граничните служители.",
              "Проверявайте винетките, пътните такси и условията за влизане на официалните сайтове. Ние само даваме връзки към тях и не продаваме винетки.",
              "Текстовете, написани с изкуствен интелект, може да съдържат грешки. Проверете хотела, работното време и цените, преди да резервирате.",
            ],
          },
        ],
      },
      {
        heading: "Безопасност на пътя",
        blocks: [
          {
            list: [
              "Не пишете в приложението и не го настройвайте, докато шофирате. Оставете това на спътник или спрете на безопасно място.",
              "Камерите за скорост са само точки на картата, без предупреждения. В участъците с контрол на средна скорост показваме средната ви скорост по GPS: тя е приблизителна и не е доказателство, а списъкът на участъците може да е непълен или остарял. В някои държави уредите за предупреждение за камери са забранени (например Германия, Австрия, Франция, Швейцария). Спазвайте местните правила.",
            ],
          },
        ],
      },
      {
        heading: "Профил",
        blocks: [
          {
            p: "Пазете паролата си. Може да изтриете профила по всяко време от „Настройки“. Може да спрем профил при злоупотреба: спам, фалшиви сигнали, обиди или опит за пробив.",
          },
        ],
      },
      {
        heading: "Сигнали и коментари",
        blocks: [
          {
            list: [
              "Пускайте само верни сигнали за неща, които сте видели сами.",
              "Без лични данни на други хора (имена, телефони, регистрационни номера, лица), без обиди, реклама и незаконно съдържание.",
              "Сигналът се вижда от всички шофьори. Давате ни безплатно и неизключително право да го показваме в приложението, докато е активен.",
              "Може да скрием или изтрием сигнал, който нарушава тези правила или е докладван от други шофьори.",
            ],
          },
        ],
      },
      {
        heading: "Чужди данни и връзки",
        blocks: [
          {
            p: "Картата и местата са от OpenStreetMap (© сътрудниците на OpenStreetMap, лиценз ODbL). Чакането на границите е от Nakordoni.eu и от шофьорите, а цените са от публични източници; при всеки източник пише откъде е. Връзките към Google Maps, Apple Maps, Booking.com, Airbnb, Tripadvisor и официалните портали водят към чужди сайтове с техни условия.",
          },
        ],
      },
      {
        heading: "Наличност и промени",
        blocks: [
          {
            p: "Услугата е безплатна и се предоставя такава, каквато е. Може да има прекъсвания. Може да променяме или спираме функции.",
          },
        ],
      },
      {
        heading: "Отговорност",
        blocks: [
          {
            p: "Доколкото законът позволява, не отговаряме за вреди от разчитане на ориентировъчните данни, от решенията ви по пътя или от прекъсване на услугата. Това не ограничава отговорността ни при умисъл или груба небрежност, нито правата ви като потребител, които законът не позволява да се ограничават.",
          },
        ],
      },
      {
        heading: "Промени в условията",
        blocks: [
          {
            p: "Ако променим условията, ще обновим датата горе. За съществени промени ще ви кажем в приложението.",
          },
        ],
      },
      {
        heading: "Приложимо право и връзка",
        blocks: [
          {
            p: "Прилага се българското право. Това не ви лишава от защитата на задължителните правила в държавата, в която живеете. Въпроси и сигнали: {email}.",
          },
        ],
      },
    ],
  },
  en: {
    intro:
      "These terms describe how you may use {product} and what you can expect from us. We kept them as simple as we could.",
    sections: [
      {
        heading: "About the service",
        blocks: [
          {
            p: "{product} is a free web app that helps you plan a car trip across Europe: route, borders, vignettes, fuel, weather, breaks and overnight stops. It is provided by {operator}, {address}, {email}.",
          },
        ],
      },
      {
        heading: "Acceptance",
        blocks: [
          {
            p: "By using the app you accept these terms and the privacy policy. If you do not agree, please do not use it. You must be over 16 to create an account.",
          },
        ],
      },
      {
        heading: "The data is indicative",
        blocks: [
          {
            list: [
              "Routes, travel times, border waits, prices, expected costs, weather forecasts and AI texts are estimates. They may be incomplete, out of date or wrong.",
              "Always follow road signs, the law and the instructions of police and border officers.",
              "Check vignettes, road tolls and entry rules on the official websites. We only link to them and do not sell vignettes.",
              "Texts written with AI may contain mistakes. Check the hotel, opening hours and prices before you book.",
            ],
          },
        ],
      },
      {
        heading: "Safety on the road",
        blocks: [
          {
            list: [
              "Do not type in or set up the app while driving. Leave it to a passenger or stop somewhere safe.",
              "Speed cameras are only points on the map, with no warnings. In average speed control sections we show your average speed from GPS: it is approximate and no evidence, and the list of sections may be incomplete or out of date. Some countries ban camera warning devices (for example Germany, Austria, France and Switzerland). Follow the local rules.",
            ],
          },
        ],
      },
      {
        heading: "Account",
        blocks: [
          {
            p: "Keep your password safe. You can delete your account at any time in Settings. We may suspend an account for abuse: spam, false reports, insults or attempts to break in.",
          },
        ],
      },
      {
        heading: "Reports and comments",
        blocks: [
          {
            list: [
              "Post only true reports about things you saw yourself.",
              "No personal data of other people (names, phone numbers, licence plates, faces), no insults, advertising or unlawful content.",
              "A report is visible to all drivers. You give us a free, non-exclusive right to show it in the app while it is active.",
              "We may hide or delete a report that breaks these rules or is flagged by other drivers.",
            ],
          },
        ],
      },
      {
        heading: "Outside data and links",
        blocks: [
          {
            p: "The map and places come from OpenStreetMap (© OpenStreetMap contributors, ODbL). Border waits come from Nakordoni.eu and from drivers, and prices from public sources; each source is named where it is shown. Links to Google Maps, Apple Maps, Booking.com, Airbnb, Tripadvisor and official portals lead to other websites with their own terms.",
          },
        ],
      },
      {
        heading: "Availability and changes",
        blocks: [
          {
            p: "The service is free and provided as it is. There may be interruptions. We may change or stop features.",
          },
        ],
      },
      {
        heading: "Liability",
        blocks: [
          {
            p: "As far as the law allows, we are not liable for damage caused by relying on indicative data, by your decisions on the road or by interruptions of the service. This does not limit our liability for intent or gross negligence, nor your consumer rights that the law does not allow to be limited.",
          },
        ],
      },
      {
        heading: "Changes to these terms",
        blocks: [
          { p: "If we change these terms we update the date above. For significant changes we will tell you in the app." },
        ],
      },
      {
        heading: "Governing law and contact",
        blocks: [
          {
            p: "Bulgarian law applies. This does not take away the protection of the mandatory rules of the country where you live. Questions and reports: {email}.",
          },
        ],
      },
    ],
  },
};
