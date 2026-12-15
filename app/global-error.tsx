"use client";

/**
 * Shown only when the root layout itself fails. It replaces the whole
 * document, so nothing from the app is there: no styles, no language, no
 * theme. Plain inline styles, Bulgarian first with English under it, and the
 * colours follow the device's light or dark setting.
 */
const CSS = `
:root { color-scheme: light dark; }
body {
  margin: 0;
  min-height: 100dvh;
  display: grid;
  place-items: center;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  background: #f4f6fa;
  color: #101828;
}
main { max-width: 26rem; padding: 24px 16px; text-align: center; }
h1 { margin: 0 0 8px; font-size: 1.25rem; }
p { margin: 0 0 6px; line-height: 1.5; color: #475467; }
p.en { font-size: 0.875rem; }
button {
  margin-top: 16px;
  min-height: 44px;
  padding: 10px 20px;
  border: 0;
  border-radius: 12px;
  background: #1d4ed8;
  color: #fff;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
a { color: inherit; }
@media (prefers-color-scheme: dark) {
  body { background: #0b0f14; color: #f2f4f7; }
  p { color: #98a2b3; }
  button { background: #3b82f6; }
}
`;

export default function GlobalError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <html lang="bg">
      <body>
        <title>БГ Навигатор</title>
        <style>{CSS}</style>
        <main>
          <h1>Нещо се обърка</h1>
          <p>
            Опитайте отново или презаредете страницата. Спешният номер в
            Европа е <a href="tel:112">112</a>.
          </p>
          <p lang="en" className="en">
            Something went wrong. Try again or reload the page. The European
            emergency number is 112.
          </p>
          <button type="button" onClick={() => retry()}>
            Опитай отново · Try again
          </button>
        </main>
      </body>
    </html>
  );
}
