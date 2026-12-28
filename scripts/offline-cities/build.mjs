/**
 * Builds lib/data/offline-cities.json: the towns that can be downloaded for
 * offline use and the main roads between them. The roads come from our own
 * routing (OpenStreetMap, ODbL), one request per pair, slower than its limit.
 *
 *   node scripts/offline-cities/build.mjs [https://priberi.me]
 */
import { writeFileSync } from "node:fs";

const BASE = process.argv[2] ?? "https://priberi.me";
const OUT = new URL("../../lib/data/offline-cities.json", import.meta.url);
const PAUSE_MS = 2_600;
/** Points closer than this to the simplified line are left out. */
const TOLERANCE_KM = 0.25;

// id, country, local name, Bulgarian name, lng, lat, radius in km kept in full.
const CITIES = [
  ["istanbul", "TR", "İstanbul", "Истанбул", 28.977, 41.023, 26],
  ["ankara", "TR", "Ankara", "Анкара", 32.854, 39.92, 18],
  ["izmir", "TR", "İzmir", "Измир", 27.143, 38.42, 16],
  ["bursa", "TR", "Bursa", "Бурса", 29.06, 40.195, 13],
  ["antalya", "TR", "Antalya", "Анталия", 30.708, 36.888, 15],
  ["adana", "TR", "Adana", "Адана", 35.32, 36.995, 12],
  ["konya", "TR", "Konya", "Коня", 32.493, 37.872, 12],
  ["gaziantep", "TR", "Gaziantep", "Газиантеп", 37.38, 37.063, 11],
  ["mersin", "TR", "Mersin", "Мерсин", 34.627, 36.8, 12],
  ["kayseri", "TR", "Kayseri", "Кайсери", 35.485, 38.722, 11],
  ["eskisehir", "TR", "Eskişehir", "Ескишехир", 30.52, 39.776, 10],
  ["samsun", "TR", "Samsun", "Самсун", 36.335, 41.287, 11],
  ["denizli", "TR", "Denizli", "Денизли", 29.087, 37.783, 11],
  ["izmit", "TR", "İzmit", "Измит", 29.94, 40.766, 12],
  ["sakarya", "TR", "Adapazarı", "Адапазаръ", 30.403, 40.777, 9],
  ["balikesir", "TR", "Balıkesir", "Балъкесир", 27.886, 39.648, 8],
  ["edirne", "TR", "Edirne", "Одрин", 26.555, 41.677, 9],
  ["tekirdag", "TR", "Tekirdağ", "Текирдаг", 27.511, 40.978, 9],
  ["corlu", "TR", "Çorlu", "Чорлу", 27.8, 41.159, 8],
  ["canakkale", "TR", "Çanakkale", "Чанаккале", 26.408, 40.15, 9],
  ["kusadasi", "TR", "Kuşadası", "Кушадасъ", 27.26, 37.86, 10],
  ["bodrum", "TR", "Bodrum", "Бодрум", 27.43, 37.035, 14],
  ["marmaris", "TR", "Marmaris", "Мармарис", 28.274, 36.855, 9],
  ["fethiye", "TR", "Fethiye", "Фетхие", 29.126, 36.655, 10],
  ["alanya", "TR", "Alanya", "Алания", 32.0, 36.544, 12],
  ["trabzon", "TR", "Trabzon", "Трабзон", 39.72, 41.0, 10],
  ["sivas", "TR", "Sivas", "Сивас", 37.016, 39.75, 8],
  ["erzurum", "TR", "Erzurum", "Ерзурум", 41.27, 39.905, 8],
  ["malatya", "TR", "Malatya", "Малатия", 38.317, 38.355, 9],
  ["diyarbakir", "TR", "Diyarbakır", "Диарбекир", 40.21, 37.915, 10],
  ["sanliurfa", "TR", "Şanlıurfa", "Шанлъурфа", 38.795, 37.16, 10],
  ["van", "TR", "Van", "Ван", 43.38, 38.5, 9],
  ["beograd", "RS", "Beograd", "Белград", 20.46, 44.81, 17],
  ["novi-sad", "RS", "Novi Sad", "Нови Сад", 19.84, 45.255, 11],
  ["nis", "RS", "Niš", "Ниш", 21.896, 43.32, 11],
  ["kragujevac", "RS", "Kragujevac", "Крагуевац", 20.917, 44.012, 9],
  ["subotica", "RS", "Subotica", "Суботица", 19.665, 46.1, 9],
  ["leskovac", "RS", "Leskovac", "Лесковац", 21.946, 42.998, 8],
  ["vranje", "RS", "Vranje", "Враня", 21.9, 42.552, 7],
  ["pirot", "RS", "Pirot", "Пирот", 22.587, 43.155, 7],
  ["zajecar", "RS", "Zaječar", "Зайчар", 22.285, 43.904, 7],
  ["cacak", "RS", "Čačak", "Чачак", 20.35, 43.891, 8],
  ["uzice", "RS", "Užice", "Ужице", 19.843, 43.856, 7],
  ["novi-pazar", "RS", "Novi Pazar", "Нови Пазар", 20.517, 43.14, 7],
  ["skopje", "MK", "Скопје", "Скопие", 21.431, 41.996, 13],
  ["kumanovo", "MK", "Куманово", "Куманово", 21.715, 42.132, 7],
  ["tetovo", "MK", "Тетово", "Тетово", 20.971, 42.007, 8],
  ["ohrid", "MK", "Охрид", "Охрид", 20.802, 41.115, 10],
  ["bitola", "MK", "Битола", "Битоля", 21.334, 41.03, 8],
  ["prilep", "MK", "Прилеп", "Прилеп", 21.555, 41.345, 7],
  ["stip", "MK", "Штип", "Щип", 22.19, 41.74, 7],
  ["strumica", "MK", "Струмица", "Струмица", 22.643, 41.437, 8],
  ["gevgelija", "MK", "Гевгелија", "Гевгели", 22.503, 41.14, 6],
  ["prishtina", "XK", "Prishtinë", "Прищина", 21.165, 42.663, 11],
  ["prizren", "XK", "Prizren", "Призрен", 20.74, 42.213, 8],
  ["peja", "XK", "Pejë", "Печ", 20.289, 42.659, 8],
  ["ferizaj", "XK", "Ferizaj", "Феризай", 21.155, 42.37, 7],
  ["gjilan", "XK", "Gjilan", "Гнилане", 21.469, 42.463, 7],
  ["mitrovica", "XK", "Mitrovicë", "Митровица", 20.867, 42.89, 7],
  ["tirana", "AL", "Tiranë", "Тирана", 19.819, 41.328, 13],
  ["durres", "AL", "Durrës", "Дуръс", 19.45, 41.32, 10],
  ["vlore", "AL", "Vlorë", "Вльора", 19.489, 40.466, 11],
  ["shkoder", "AL", "Shkodër", "Шкодра", 19.513, 42.068, 9],
  ["elbasan", "AL", "Elbasan", "Елбасан", 20.082, 41.113, 7],
  ["fier", "AL", "Fier", "Фиер", 19.556, 40.724, 7],
  ["korce", "AL", "Korçë", "Корча", 20.777, 40.618, 8],
  ["sarande", "AL", "Sarandë", "Саранда", 20.006, 39.875, 11],
  ["kukes", "AL", "Kukës", "Кукъс", 20.416, 42.077, 6],
];

// The first town on the other side of the border: a way out, no package.
const EXITS = [
  ["svilengrad", "BG", "Свиленград", "Свиленград", 26.2, 41.767],
  ["malko-tarnovo", "BG", "Малко Търново", "Малко Търново", 27.526, 41.98],
  ["elhovo", "BG", "Елхово", "Елхово", 26.568, 42.171],
  ["dragoman", "BG", "Драгоман", "Драгоман", 22.932, 42.921],
  ["vidin", "BG", "Видин", "Видин", 22.875, 43.99],
  ["kyustendil", "BG", "Кюстендил", "Кюстендил", 22.692, 42.283],
  ["petrich", "BG", "Петрич", "Петрич", 23.207, 41.398],
  ["blagoevgrad", "BG", "Благоевград", "Благоевград", 23.095, 42.02],
  ["alexandroupoli", "GR", "Αλεξανδρούπολη", "Александруполис", 25.876, 40.849],
  ["polykastro", "GR", "Πολύκαστρο", "Поликастро", 22.572, 40.996],
  ["florina", "GR", "Φλώρινα", "Лерин", 21.41, 40.782],
  ["ioannina", "GR", "Ιωάννινα", "Янина", 20.853, 39.665],
  ["szeged", "HU", "Szeged", "Сегед", 20.148, 46.253],
  ["zupanja", "HR", "Županja", "Жупаня", 18.697, 45.073],
  ["podgorica", "ME", "Podgorica", "Подгорица", 19.263, 42.441],
];

const PAIRS = `
svilengrad edirne|elhovo edirne|malko-tarnovo corlu|alexandroupoli tekirdag|alexandroupoli canakkale
edirne corlu|corlu istanbul|corlu tekirdag|tekirdag istanbul|tekirdag canakkale|canakkale balikesir|canakkale izmir
istanbul izmit|izmit sakarya|izmit bursa|istanbul bursa|sakarya ankara|sakarya eskisehir|bursa balikesir|bursa eskisehir
balikesir izmir|eskisehir ankara|eskisehir konya|izmir kusadasi|kusadasi bodrum|izmir denizli|kusadasi denizli
denizli antalya|denizli marmaris|bodrum marmaris|marmaris fethiye|fethiye antalya|antalya alanya|alanya mersin|antalya konya
konya ankara|konya adana|mersin adana|adana gaziantep|gaziantep sanliurfa|sanliurfa diyarbakir|diyarbakir malatya|diyarbakir van
ankara kayseri|ankara samsun|kayseri sivas|kayseri adana|kayseri malatya|sivas malatya|sivas erzurum|sivas samsun
samsun trabzon|trabzon erzurum|erzurum van|gaziantep malatya
szeged subotica|subotica novi-sad|novi-sad beograd|zupanja beograd|zupanja novi-sad|beograd kragujevac|beograd nis|beograd cacak
kragujevac nis|kragujevac cacak|cacak uzice|cacak novi-pazar|uzice novi-pazar|nis pirot|pirot dragoman|nis zajecar|zajecar vidin
nis leskovac|leskovac vranje|vranje kumanovo|novi-pazar mitrovica|nis prishtina|leskovac prishtina|vranje gjilan
kumanovo skopje|kumanovo kyustendil|kumanovo stip|skopje tetovo|skopje stip|skopje ferizaj|skopje prilep|tetovo ohrid
ohrid bitola|bitola prilep|bitola florina|prilep gevgelija|stip strumica|stip blagoevgrad|strumica petrich|strumica gevgelija
gevgelija polykastro|skopje gevgelija|ohrid elbasan|ohrid korce|tetovo prizren
prishtina mitrovica|prishtina ferizaj|prishtina peja|prishtina prizren|prishtina gjilan|ferizaj prizren|ferizaj gjilan|prizren peja|peja mitrovica|prizren kukes
kukes tirana|tirana durres|tirana elbasan|tirana shkoder|durres shkoder|durres fier|fier vlore|elbasan fier|elbasan korce|vlore sarande|fier sarande
sarande ioannina|korce florina|shkoder podgorica
`
  .split(/[|\n]/)
  .map((row) => row.trim())
  .filter(Boolean)
  .map((row) => row.split(" "));

const nodes = new Map([...CITIES, ...EXITS].map((row) => [row[0], { lng: row[4], lat: row[5] }]));

/** Douglas-Peucker on kilometres. */
function simplify(points, tolerance) {
  const kx = 111.32 * Math.cos((points[0][1] * Math.PI) / 180);
  const xy = points.map(([lng, lat]) => [lng * kx, lat * 110.57]);
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = xy[a];
    const dx = xy[b][0] - ax;
    const dy = xy[b][1] - ay;
    const len = dx * dx + dy * dy || 1;
    let worst = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const t = Math.max(0, Math.min(1, ((xy[i][0] - ax) * dx + (xy[i][1] - ay) * dy) / len));
      const off = Math.hypot(ax + dx * t - xy[i][0], ay + dy * t - xy[i][1]);
      if (off > worst) [worst, at] = [off, i];
    }
    if (worst > tolerance) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function road(a, b) {
  const point = (id) => ({ id, label: id, source: "user", coords: nodes.get(id) });
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetch(`${BASE}/api/route`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locale: "en", points: [point(a), point(b)] }),
    });
    if (response.ok) {
      const route = await response.json();
      if (route.routing_source !== "estimate") return route;
    }
    await sleep(20_000);
  }
  throw new Error(`no road ${a} - ${b}`);
}

const links = [];
for (const [a, b] of PAIRS) {
  if (!nodes.has(a) || !nodes.has(b)) throw new Error(`unknown ${a} ${b}`);
  const route = await road(a, b);
  const line = simplify(route.geometry.coordinates, TOLERANCE_KM).map(([lng, lat]) => [
    Math.round(lng * 1e4) / 1e4,
    Math.round(lat * 1e4) / 1e4,
  ]);
  links.push({ a, b, km: Math.round(route.distance_km), line });
  console.log(a, b, route.distance_km, route.routing_source, line.length);
  await sleep(PAUSE_MS);
}

/** For readers of the other languages, where the local name has other letters. */
const LATIN = {
  skopje: "Skopje", kumanovo: "Kumanovo", tetovo: "Tetovo", ohrid: "Ohrid", bitola: "Bitola", prilep: "Prilep",
  stip: "Štip", strumica: "Strumica", gevgelija: "Gevgelija", svilengrad: "Svilengrad", "malko-tarnovo": "Malko Tarnovo",
  elhovo: "Elhovo", dragoman: "Dragoman", vidin: "Vidin", kyustendil: "Kyustendil", petrich: "Petrich",
  blagoevgrad: "Blagoevgrad", alexandroupoli: "Alexandroupoli", polykastro: "Polykastro", florina: "Florina", ioannina: "Ioannina",
};
const node = ([id, country, name, bg, lng, lat, km]) => ({
  id, country, name, ...(LATIN[id] ? { en: LATIN[id] } : {}), bg, lng, lat, ...(km ? { km } : {}),
});
const rows = (list) => list.map((row) => `  ${JSON.stringify(row)}`).join(",\n");
writeFileSync(
  OUT,
  `{\n "cities": [\n${rows(CITIES.map(node))}\n ],\n "exits": [\n${rows(EXITS.map(node))}\n ],\n "links": [\n${rows(links)}\n ]\n}\n`
);
console.log("written", links.length);
