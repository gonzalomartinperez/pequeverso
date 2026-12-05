import { formatUsd, localCurrencyNote } from "@config/commerce.ts";
import { ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/shared/editorial/icon.tsx";
import { cn } from "@/shared/styles/cn.ts";
import { Accent } from "./parts";

type Props = {
  id: string;
  titleId: string;
  kicker: string;
  title: string;
  tagline: string;
  taglineAccent?: string | undefined;
  lead: string;
  badges: readonly { icon: IconName; text: string }[];
  price: number;
  priceTag: string;
  taxNote: string;
  /** The age variant selector (client island). */
  variant?: ReactNode | undefined;
  /** The purchase CTA (`CheckoutLink`, position `hero`). */
  cta: ReactNode;
  /** Payment, access and guarantee facts under the CTA. */
  trust: readonly { icon: IconName; text: string }[];
  secondary?: { label: string; href: string } | undefined;
  className?: string | undefined;
};

/**
 * The product page "buy box": name, promise, fact badges, price with its tax and currency
 * notes, the age variant, the full-width coral CTA and trust icons, on a paper card. Carries
 * `#comprar`, the target of the checkout fallback. The detail accordions live in `ProductDetails`.
 */
export function BuyBox({
  id,
  titleId,
  kicker,
  title,
  tagline,
  taglineAccent,
  lead,
  badges,
  price,
  priceTag,
  taxNote,
  variant,
  cta,
  trust,
  secondary,
  className,
}: Props) {
  return (
    <div
      id={id}
      data-slot="buy-box"
      className={cn(
        "on-light cq grid scroll-mt-(--header-height) gap-5 rounded-2xl border border-paper-100 bg-white p-5 shadow-paper-2 cq-sm:p-8",
        className,
      )}
    >
      <div className="grid gap-3">
        <p className="text-tiny font-extrabold tracking-[0.12em] text-teal-text uppercase">
          {kicker}
        </p>
        <h1 id={titleId} className="text-[clamp(2rem,1.55rem+1.6vw,3rem)] leading-[1.04]">
          {title}
        </h1>
        <p className="font-display text-[clamp(1.25rem,1.1rem+0.6vw,1.6rem)] leading-snug font-semibold text-balance text-ink">
          <Accent text={tagline} accent={taglineAccent} />
        </p>
        <ul className="mt-1 flex flex-wrap gap-2" role="list">
          {badges.map((badge) => (
            <li
              key={badge.text}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-pill border border-teal/20 bg-mint px-3 text-small font-extrabold text-navy"
            >
              <Icon name={badge.icon} size={16} strokeWidth={2.4} className="text-teal" />
              {badge.text}
            </li>
          ))}
        </ul>
      </div>

      <div className="grid gap-1.5 border-y border-border py-5">
        <div className="cq flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="font-display text-[min(clamp(2.5rem,2.1rem+1.4vw,3.25rem),20cqw)] leading-none font-bold whitespace-nowrap text-coral tabular-nums">
            <span className="sr-only">Precio: </span>
            {formatUsd(price)}
          </p>
          <span className="rounded-pill bg-rose px-3 py-1 text-small font-extrabold text-coral-hover">
            {priceTag}
          </span>
        </div>
        <p className="text-small text-muted-foreground">{taxNote}</p>
        <p className="flex items-start gap-2 text-small text-pretty text-muted-foreground">
          <Icon name="globe" size={16} className="mt-[0.2em] shrink-0 text-teal-text" />
          <span>{localCurrencyNote}</span>
        </p>
      </div>

      {variant}

      <div className="grid gap-4">
        {cta}
        <ul className="grid gap-2 cq-xs:grid-cols-3" role="list">
          {trust.map((item) => (
            <li
              key={item.text}
              className="flex items-center gap-3 text-left text-tiny leading-snug font-bold text-body cq-xs:grid cq-xs:justify-items-center cq-xs:gap-1.5 cq-xs:text-center"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sky text-navy">
                <Icon name={item.icon} size={20} strokeWidth={2.2} />
              </span>
              {item.text}
            </li>
          ))}
        </ul>
        <p className="text-pretty text-body">{lead}</p>
        {secondary ? (
          <a
            href={secondary.href}
            className="inline-flex min-h-11 items-center justify-center gap-1 justify-self-center text-small font-extrabold text-link underline-offset-4 hover:underline"
          >
            {secondary.label}
            <ChevronDownIcon aria-hidden="true" className="size-4" strokeWidth={2.6} />
          </a>
        ) : null}
      </div>
    </div>
  );
}
