# Домейн priberi.me (Cloudflare DNS → Vercel)

Сайтът живее на `https://priberi.me`. `www.priberi.me` пренасочва към него.
DNS се води в Cloudflare, сайтът се обслужва от Vercel.

## 1. Vercel: добавете домейна

Vercel → проект → Settings → Domains → Add:

1. `priberi.me` (Production).
2. `www.priberi.me` → изберете „Redirect to priberi.me“ (308).

Vercel показва точните DNS записи, които очаква. Ползвайте тях, ако се
различават от примерите по-долу.

## 2. Cloudflare: прехвърлете домейна и задайте записите

1. Cloudflare → Add a site → `priberi.me` → безплатен план.
2. При регистратора на домейна сменете nameservers с двата, които Cloudflare
   показва. Активирането отнема от няколко минути до 24 часа.
3. DNS → Records:

| Тип   | Име   | Стойност                                   | Proxy             |
| ----- | ----- | ------------------------------------------ | ----------------- |
| A     | `@`   | IP адресът, който Vercel показва (напр. `76.76.21.21`) | DNS only (сив облак) |
| CNAME | `www` | стойността от Vercel (напр. `cname.vercel-dns.com`)    | DNS only (сив облак) |

Оставете облачето **сиво** (DNS only). Тогава Vercel сам издава SSL
сертификата и защитата от ботове на Vercel работи както досега. С оранжево
облаче (през proxy на Cloudflare) SSL/TLS режимът трябва да е „Full (strict)“,
иначе страницата влиза в безкрайно пренасочване.

4. Ако Cloudflare е добавил стари A/AAAA/CNAME записи за `@` или `www` от
   предишния хостинг, изтрийте ги. MX записи за поща (ако има) остават.

## 3. Vercel: променливите на средата (Production)

След като Vercel покаже домейна като „Valid Configuration“:

| Променлива             | Стойност              |
| ---------------------- | --------------------- |
| `NEXT_PUBLIC_APP_URL`  | `https://priberi.me`  |
| `BETTER_AUTH_URL`      | `https://priberi.me`  |

После Deployments → последния Production → Redeploy.

## 4. Вход с Google / Apple

Добавете новите адреси (старите може да останат, докато всичко работи):

- Google Cloud → Credentials → OAuth client:
  - Authorized JavaScript origins: `https://priberi.me`
  - Redirect URI: `https://priberi.me/api/auth/callback/google`
  - OAuth consent screen: име на приложението `Priberi.me`, домейн `priberi.me`.
- Apple (ако е включен): Domains `priberi.me`, Return URL
  `https://priberi.me/api/auth/callback/apple`.

## 5. Ключове с ограничение по домейн

Ако някой доставчик (TomTom, HERE, Tripadvisor, картите) е ограничен по
referrer или домейн, добавете `priberi.me` в списъка му.

## 6. Проверка

- `https://priberi.me` отваря картата, `https://www.priberi.me` пренасочва.
- `https://priberi.me/api/health` показва `database_reachable: true`.
- Вход с имейл и (ако е включен) с Google.
- `https://priberi.me/robots.txt` и `/sitemap.xml` показват новия адрес.
- Android: `https://priberi.me/.well-known/assetlinks.json` (виж `docs/ANDROID.md`).

Старият адрес `bg-road-navigator.vercel.app` продължава да работи.
