"use client";

import { ArrowRight, ShoppingBag } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { buildCheckoutUrl, sckFor } from "@/features/commerce/domain/checkout-url.ts";
import { trackCheckoutIntent } from "@/features/tracking/adapters/track.ts";

/** Plain checkout facts of a core product, passed from the server template (never the registry). */
export type CheckoutTarget = {
  slug: string;
  checkoutUrl: string;
  offer: string;
  sckPrefix: string;
  fallbackPath: string;
};

type Props = {
  product: CheckoutTarget;
  position: string;
  children: ReactNode;
  className?: string;
  /** Native tooltip (e.g. the local-currency note on the compact header CTA). */
  title?: string;
};

/**
 * Principal CTA. Server-renders the base checkout URL, then upgrades it on the client with
 * the allowlisted acquisition parameters from the page URL and a per-position `sck`.
 * Fires exactly one CheckoutIntent per click. The link opens the checkout in a new tab
 * (`target="_blank"` with `rel="noopener"`) whenever a checkout URL is configured.
 */
export function CheckoutLink({ product, position, children, className, title }: Props) {
  const { checkoutUrl, fallbackPath, sckPrefix } = product;
  const [href, setHref] = useState(checkoutUrl || fallbackPath);

  useEffect(() => {
    if (!checkoutUrl) return;
    setHref(
      buildCheckoutUrl(checkoutUrl, window.location.search, { sck: sckFor(sckPrefix, position) }),
    );
  }, [checkoutUrl, sckPrefix, position]);

  const onClick = () => {
    trackCheckoutIntent({ product: product.slug, offer: product.offer, position });
  };

  return (
    <a
      href={href}
      className={className}
      title={title}
      onClick={onClick}
      data-checkout
      data-position={position}
      target={checkoutUrl ? "_blank" : undefined}
      rel={checkoutUrl ? "noopener" : undefined}
    >
      <ShoppingBag
        aria-hidden="true"
        focusable="false"
        size={20}
        strokeWidth={2.4}
        data-icon="inline-start"
      />
      <span>{children}</span>
      <ArrowRight
        aria-hidden="true"
        focusable="false"
        size={18}
        strokeWidth={2.4}
        data-icon="inline-end"
      />
    </a>
  );
}
