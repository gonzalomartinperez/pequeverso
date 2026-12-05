import { hotmart } from "@config/commerce.ts";
import type { ReactNode } from "react";
import { HotmartWidgetSlot } from "@/features/commerce/presentation/hotmart-widget-slot.tsx";
import { StickyCTA } from "@/features/commerce/presentation/sticky-cta.tsx";
import { CookieSettingsLink } from "@/features/consent/presentation/cookie-settings-link.tsx";
import { CTAButton } from "@/shared/editorial/cta-button.tsx";
import { Notice } from "@/shared/editorial/notice.tsx";
import { Section } from "@/shared/editorial/section.tsx";
import { badgeVariants } from "@/shared/ui/badge-variants.ts";
import { Button } from "@/shared/ui/button.tsx";
import { Skeleton } from "@/shared/ui/skeleton.tsx";
import { WithdrawalStrip } from "@/shell/withdrawal-strip.tsx";

const VARIANTS = [
  "primary",
  "sticker",
  "secondary",
  "outline",
  "inverse",
  "ghost",
  "link",
] as const;
const SIZES = ["sm", "default", "lg", "xl", "icon"] as const;
const BADGES = [
  "chip",
  "turquoise",
  "coral",
  "gold-soft",
  "sky",
  "gold",
  "navy",
  "outline",
] as const;
const TONES = ["info", "success", "warning"] as const;

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} data-gallery-block={id} className="grid gap-4">
      <h2 id={`${id}-title`} className="text-h3">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Every button treatment as a link, as a button and disabled, with and without the trailing icon. */
function Buttons({ variants }: { variants: readonly (typeof VARIANTS)[number][] }) {
  return (
    <div className="grid gap-4">
      {variants.map((variant) => (
        <div
          key={variant}
          data-gallery-row={`button-${variant}`}
          className="flex flex-wrap items-center gap-3"
        >
          <code className="text-small" style={{ width: "6rem" }}>
            {variant}
          </code>
          <CTAButton variant={variant} href="/">
            Link
          </CTAButton>
          <CTAButton variant={variant} iconAfter="arrow">
            Button
          </CTAButton>
          <CTAButton variant={variant} disabled>
            Disabled
          </CTAButton>
          <Button variant={variant} aria-disabled="true">
            Aria-disabled
          </Button>
          <Button variant={variant} loading>
            Cargando
          </Button>
        </div>
      ))}
    </div>
  );
}

const SWATCHES = [
  "navy-50",
  "navy-100",
  "navy-200",
  "navy-400",
  "navy-600",
  "navy-700",
  "navy",
  "navy-deep",
  "navy-950",
  "coral-100",
  "coral",
  "coral-hover",
  "coral-press",
  "coral-700",
  "paper-100",
  "paper-600",
  "sunrise-100",
  "sunrise-200",
  "sunrise-glow",
  "sunrise-700",
] as const;

/** Colour ramps and paper shadows (tokens only; no coral outside the button and price owners). */
function Ramps() {
  return (
    <div className="grid gap-6">
      <ul data-gallery-row="ramps" className="flex flex-wrap gap-3">
        {SWATCHES.map((name) => (
          <li key={name} className="grid w-24 gap-1 text-tiny">
            <span
              data-swatch={name}
              className="h-12 rounded-md shadow-paper-edge"
              style={{ background: `var(--pv-${name})` }}
            />
            <code>{name}</code>
          </li>
        ))}
      </ul>
      <div data-gallery-row="shadows" className="flex flex-wrap gap-6">
        <div className="grid h-20 w-40 place-items-center rounded-lg bg-white text-small shadow-paper-1">
          paper-1
        </div>
        <div className="grid h-20 w-40 place-items-center rounded-lg bg-white text-small shadow-paper-2">
          paper-2
        </div>
        <div className="grid h-20 w-40 place-items-center rounded-lg bg-white text-small shadow-paper-1 shadow-paper-edge">
          paper-edge
        </div>
      </div>
    </div>
  );
}

export function DesignGalleryView() {
  return (
    <main id="contenido" data-design-gallery="pv-design-gallery">
      <Section tone="cream">
        <div className="grid gap-12">
          <header className="grid gap-2">
            <h1 className="text-h2">Design state gallery</h1>
            <p>
              Unpublishable verification build (NEXT_PUBLIC_DESIGN_GALLERY). Hover and focus are
              exercised by tests on the controls below.
            </p>
          </header>

          <Block id="buttons" title="Buttons: treatment x state">
            <Buttons variants={VARIANTS.filter((variant) => variant !== "inverse")} />
            <div data-gallery-row="button-sizes" className="flex flex-wrap items-center gap-3">
              {SIZES.map((size) => (
                <CTAButton key={size} size={size} variant="primary" aria-label={`Size ${size}`}>
                  {size}
                </CTAButton>
              ))}
            </div>
          </Block>

          <Block id="ramps" title="Colour ramps and paper shadows">
            <Ramps />
          </Block>

          <Block id="badges" title="Badges">
            <div className="flex flex-wrap gap-3">
              {BADGES.map((variant) => (
                <span key={variant} className={badgeVariants({ variant, dot: true })}>
                  {variant}
                </span>
              ))}
            </div>
          </Block>

          <Block id="notices" title="Notices">
            <div className="grid gap-4 md:grid-cols-3">
              {TONES.map((tone) => (
                <Notice key={tone} tone={tone} title={tone}>
                  <p>Notice body text for the {tone} tone.</p>
                </Notice>
              ))}
              <Notice tone="warning" role="alert" title="alert">
                <p>The same panel announced as an alert.</p>
              </Notice>
            </div>
          </Block>

          <Block id="skeleton" title="Skeleton">
            <Skeleton className="h-16 w-full max-w-md" />
          </Block>

          <Block id="banners" title="Banners">
            <p>
              The consent banner is mounted by the root layout and opens on request (it reads the
              pixel and analytics configuration of this build).
            </p>
            <div>
              <CookieSettingsLink />
            </div>
            <div className="grid gap-4">
              <WithdrawalStrip tone="navy" />
              <WithdrawalStrip tone="light" />
            </div>
          </Block>

          <Block id="sticky" title="Sticky purchase bar (viewports below lg)">
            <p>
              Fixed to the bottom of the viewport. Its sentinel is never visible, so the bar is
              shown.
            </p>
            <div
              id="gallery-sticky-sentinel"
              aria-hidden="true"
              style={{ position: "absolute", top: "-200vh", width: 1, height: 1 }}
            />
            <StickyCTA
              hideWhenVisible={["#gallery-sticky-sentinel"]}
              label="Kit completo · US$14,99"
              note="Se cobra en tu moneda local."
            >
              <CTAButton variant="primary" size="sm">
                Comprar
              </CTAButton>
            </StickyCTA>
          </Block>

          <Block id="widget" title="Hotmart widget slot (loading, then fallback after the timeout)">
            <HotmartWidgetSlot
              heading={<h2 id="gfp-decision-title">Widget heading</h2>}
              loadingText="Cargando tu oferta..."
              fallbackTitle="No pudimos cargar la oferta"
              fallbackText="Recarga la página para intentarlo de nuevo."
              reloadLabel="Recargar"
              frameTitle="Oferta adicional de Hotmart"
              supportLabel="Escribir a soporte"
              timeoutMs={4000}
            />
            <p className="text-small">Container id: {hotmart.salesFunnelContainerId}.</p>
          </Block>
        </div>
      </Section>

      <Section tone="navy">
        <div className="grid gap-4">
          <h2 className="text-h3">Buttons on navy</h2>
          <Buttons variants={VARIANTS} />
        </div>
      </Section>
    </main>
  );
}
