import Image from "next/image";
import { PRODUCT_NAME } from "@/lib/i18n/locales/brand-names";

/**
 * The app icon with the name "Priberi.me": "Priberi" in the text colour and
 * ".me" in the accent, so the name reads as the web address it is.
 */
export function BrandMark({
  size = 32,
  className = "",
  nameClassName = "text-base",
}: {
  size?: number;
  className?: string;
  nameClassName?: string;
}) {
  const dot = PRODUCT_NAME.lastIndexOf(".");
  const head = dot > 0 ? PRODUCT_NAME.slice(0, dot) : PRODUCT_NAME;
  const tail = dot > 0 ? PRODUCT_NAME.slice(dot) : "";
  return (
    <span className={`inline-flex min-w-0 items-center gap-2 ${className}`}>
      <Image
        src="/icons/icon-192x192.png"
        unoptimized
        alt=""
        width={size}
        height={size}
        className="shrink-0 rounded-[28%]"
        style={{ width: size, height: size }}
      />
      <BrandName className={nameClassName} head={head} tail={tail} />
    </span>
  );
}

function BrandName({
  className,
  head,
  tail,
}: {
  className: string;
  head: string;
  tail: string;
}) {
  return (
    <span className={`truncate font-bold tracking-tight text-[var(--waze-text)] ${className}`}>
      {head}
      {tail && <span className="text-[var(--waze-accent-text)]">{tail}</span>}
    </span>
  );
}
