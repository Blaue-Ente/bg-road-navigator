# Android приложение (Google Play)

Приложението в `android/` е Trusted Web Activity: отваря
`https://bg-road-navigator.vercel.app` на цял екран в Chrome. Всичко, което
публикуваме на сайта, веднага е и в приложението. Ново качване в Google Play
трябва само при смяна на иконата, името, адреса или версията на Android.

Всичко, което назовава приложението, е в `android/gradle.properties`:
пакет `com.iyveris.bgnavigator` (не може да се сменя след първото качване),
адрес на сайта, `versionCode` и `versionName`.

## 1. Ключ за качване (upload key), веднъж

Хранилището е публично: ключът и паролите никога не влизат в него.

1. Създай ключа на свой компютър (нужна е Java):
   `keytool -genkeypair -keystore upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000`
2. Пази `upload.jks` и паролите на две сигурни места (например мениджър на
   пароли). С Play App Signing Google пази истинския ключ на приложението;
   изгубен ключ за качване се сменя през поддръжката на Play Console.
3. GitHub → Settings → Secrets and variables → Actions → New repository secret:
   - `ANDROID_KEYSTORE_BASE64`: съдържанието на `upload.jks` в base64
     (`base64 -w0 upload.jks`, на Mac `base64 -i upload.jks`)
   - `ANDROID_KEYSTORE_PASSWORD`: паролата на файла
   - `ANDROID_KEY_ALIAS`: `upload`
   - `ANDROID_KEY_PASSWORD`: паролата на ключа

## 2. Сглобяване

GitHub → Actions → **Android app** → Run workflow: `version_code` (1 за първото
качване, после всеки път с едно повече) и `version_name` (например `1.0.0`).
След 3-5 минути файлът `.aab` е под Artifacts на изпълнението (пази се 7 дни).

## 3. Google Play Console

1. Create app: име „БГ Навигатор“, език по подразбиране български, App, Free.
2. Качи `.aab` в Testing → Internal testing (Play App Signing се включва сам).
3. Test and release → App integrity → App signing → копирай **SHA-256** на
   „App signing key certificate“.
4. Vercel → Production → Environment Variables:
   - `ANDROID_PACKAGE_NAME` = `com.iyveris.bgnavigator`
   - `ANDROID_SHA256_CERT_FINGERPRINTS` = отпечатъкът от т. 3
   После Redeploy. Провери
   `https://bg-road-navigator.vercel.app/.well-known/assetlinks.json`.
   Без това приложението работи, но показва адресна лента.
5. Store listing: кратко и пълно описание, икона 512x512
   (`public/icons/icon-512x512.png`), графика 1024x500, поне 2 снимки на екрана.
6. App content:
   - Privacy policy: `https://bg-road-navigator.vercel.app/privacy`
   - Изтриване на профил: Настройки → Изтрий профила (описано в `/privacy`)
   - Data safety: местоположение (по избор, за картата и маршрута), имейл и име
     (само при регистрация), сигнали и коментари от шофьорите, без реклами
     и без продажба на данни.
   - Рейтинг на съдържанието, целева аудитория (18+, водачи), без реклами.
7. Профил на разработчик за ЕС (Digital Services Act): като търговец Google
   показва публично името, адреса, имейла и телефона от профила.
8. Личен профил в Play Console (не на фирма), създаден след ноември 2023:
   преди Production е нужен закрит тест с поне 12 тестери за 14 дни.

## Проверка без Play

`cd android && ./gradlew assembleDebug` (нужни са JDK 17+ и Android SDK;
`ANDROID_HOME`). Debug версията е подписана с друг ключ, затова показва
адресна лента.
