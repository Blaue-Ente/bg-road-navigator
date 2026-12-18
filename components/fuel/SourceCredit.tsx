import { Fragment } from "react";

/** Providers whose name in a credit line must link to their site. */
const LINKED: Record<string, string> = {
  "Fuelo.net": "https://fuelo.net",
};

const PATTERN = new RegExp(`(${Object.keys(LINKED).map((name) => name.replace(".", "\\.")).join("|")})`);

/**
 * A credit line with the provider's name as a link where the provider asks
 * for one (Fuelo: "Fuelo.net" links to https://fuelo.net). Other text stays plain.
 */
export function SourceCredit({ text }: { text: string }) {
  const parts = text.split(PATTERN);
  return (
    <>
      {parts.map((part, index) =>
        LINKED[part] ? (
          <a
            key={index}
            href={LINKED[part]}
            target="_blank"
            rel="noopener noreferrer"
            className="underline decoration-dotted underline-offset-2 hover:text-[var(--waze-text)]"
          >
            {part}
          </a>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        )
      )}
    </>
  );
}
