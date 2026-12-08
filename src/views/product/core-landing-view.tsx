import { formatUsd, localCurrencyNoteShort } from "@config/commerce.ts";
import { checkoutFallbackPath } from "@config/products/index.ts";
import type { CoreProduct } from "@config/products/schema.ts";
import { site } from "@config/site.ts";
import type { CSSProperties, ReactNode } from "react";
import {
  CheckoutLink,
  type CheckoutTarget,
} from "@/features/commerce/presentation/checkout-link.tsx";
import { StickyCTA } from "@/features/commerce/presentation/sticky-cta.tsx";
import { ViewContentOnMount } from "@/features/commerce/presentation/view-content-on-mount.tsx";
import { GallerySlide } from "@/features/gallery/presentation/gallery-slide.tsx";
import { PageGallery } from "@/features/gallery/presentation/page-gallery.tsx";
import { PageWall } from "@/features/gallery/presentation/page-wall.tsx";
import { VideoBlock } from "@/features/gallery/presentation/video-block.tsx";
import { AgeProvider } from "@/features/landing/presentation/age-context.tsx";
import { AgeSelector } from "@/features/landing/presentation/age-selector.tsx";
import { HeroStack } from "@/features/landing/presentation/hero-stack.tsx";
import {
  type GallerySlideItem,
  ProductGallery,
} from "@/features/landing/presentation/product-gallery.tsx";
import { SyllablePlayground } from "@/features/playground/presentation/syllable-playground.tsx";
import { Eyebrow } from "@/shared/editorial/eyebrow.tsx";
import { FAQ } from "@/shared/editorial/faq.tsx";
import { Icon, type IconName } from "@/shared/editorial/icon.tsx";
import { Section } from "@/shared/editorial/section.tsx";
import { SectionHeading } from "@/shared/editorial/section-heading.tsx";
import { Topbar } from "@/shared/editorial/topbar.tsx";
import { Sunrise } from "@/shared/identity/sunrise.tsx";
import { Universe } from "@/shared/identity/universe.tsx";
import { getImage, getVideo } from "@/shared/media/media.ts";
import { MediaImage } from "@/shared/media/media-image.tsx";
import { Marquee } from "@/shared/motion/marquee.tsx";
import { JsonLdScript } from "@/shared/seo/json-ld-script.tsx";
import { buttonVariants } from "@/shared/ui/button-variants.ts";
import { PageShell } from "@/shell/page-shell.tsx";
import { AudienceCards } from "@/views/product/core/audience-cards.tsx";
import { BuyBox } from "@/views/product/core/buy-box.tsx";
import { CreatorNote } from "@/views/product/core/creator-note.tsx";
import { FinalOffer } from "@/views/product/core/final-offer.tsx";
import { GuaranteeBlock } from "@/views/product/core/guarantee-block.tsx";
import { HeroComposition } from "@/views/product/core/hero-composition.tsx";
import { Includes } from "@/views/product/core/includes.tsx";
import { MethodSteps } from "@/views/product/core/method-steps.tsx";
import { OfferCard } from "@/views/product/core/offer-card.tsx";
import { Accent, Arc, Blend, Photo, SyllableTile } from "@/views/product/core/parts.tsx";
import { PlaygroundCard } from "@/views/product/core/playground-card.tsx";
import { ProductDetails } from "@/views/product/core/product-details.tsx";
import { ProductHero } from "@/views/product/core/product-hero.tsx";
import { Walkthrough } from "@/views/product/core/walkthrough.tsx";
import { breadcrumbJsonLd, productJsonLd } from "@/views/product-jsonld.ts";

type Props = { product: CoreProduct };

/** Positions in `media.pageIds` of the hero worksheets, one per age option (3–4 · 5 · 6–7). */
const HERO_STACK_PAGES = [6, 1, 12] as const;
const HERO_STACK_SIZES = "(min-width: 1024px) 280px, 42vw";
/**
 * Visual slots of the landing (manifest ids). Transparent cut-outs and AI lifestyle scenes are
 * illustrative (see `media/manifest.json`); real worksheets come from `media.pageIds`.
 */
const VISUAL = {
  heroCutout: "gf.cutout.hero",
  kit: "gf.cutout.kit",
  stack: "gf.cutout.stack",
  tablet: "gf.cutout.tablet",
  playground: "gf.cutout.tarjetas",
  pointer: "gf.cutout.senala",
  closing: "gf.cutout.celebra",
  life: {
    kit: "gf.life.kit",
    print: "gf.life.imprimir-kit",
    routine: "gf.life.noche",
    proud: "gf.life.reto",
    editorial: "gf.life.trazo",
    flatlay: "gf.life.flatlay",
    family: "gf.life.papa",
  },
} as const;
/** Real worksheets shown as gallery slides (page numbers of `gf.page.NN`). */
const GALLERY_PAGES = [18, 7] as const;
const GALLERY_SIZES = "(min-width: 1024px) 620px, 92vw";
const THUMB_SIZES = "96px";
const CTA_BUY = `${buttonVariants({ size: "xl" })} w-full @max-[26rem]:text-[1.0625rem] @max-[22rem]:px-4 @max-[22rem]:[&_svg[data-icon=inline-start]]:hidden`;
/** Price-card CTA: tighter padding and no leading icon when the card (its container) is narrow. */
const CTA = `${buttonVariants()} @max-[24rem]:px-4 @max-[24rem]:[&_svg[data-icon=inline-start]]:hidden`;
const CTA_FINAL = `${buttonVariants({ size: "lg" })} w-full cq-sm:w-auto`;

function checkoutTarget(product: CoreProduct): CheckoutTarget {
  return {
    slug: product.slug,
    checkoutUrl: product.checkout.url,
    offer: product.checkout.offer,
    sckPrefix: product.checkout.sckPrefix,
    fallbackPath: checkoutFallbackPath(product),
  };
}

/** Full CTA label, or the sticky bar's short one when the enclosing container is narrow. */
const LABEL = {
  /** Price cards (the card itself is the container): short under 26rem. */
  card: ["@max-[26rem]:hidden", "hidden @max-[26rem]:inline"],
  /** Full-width CTAs of the buy box and the closing band: short under 22rem. */
  wide: ["@max-[19rem]:hidden", "hidden @max-[19rem]:inline"],
  /** The closing band's CTA (the band is the container): short under 22rem. */
  band: ["@max-[22rem]:hidden", "hidden @max-[22rem]:inline"],
} as const;

/** CTA label that never wraps at ≥ 320 px. */
function ctaLabel(full: string, short: string, fit: keyof typeof LABEL = "card"): ReactNode {
  const [long, compact] = LABEL[fit];
  return (
    <>
      <span className={long}>{full}</span>
      <span className={compact}>{short}</span>
    </>
  );
}

function captionFor(id: string): string {
  return getImage(id).alt.replace(/^Página real \d+: /i, "");
}

/** Positions in `media.pageIds` of the pages the "see inside" walkthrough walks through (a short word, a longer one, two more). */
const WALKTHROUGH_PAGES = [0, 7, 13, 19] as const;

const pageId = (pageIds: readonly string[], page: number): string =>
  pageIds[page - 1] ?? pageIds[0] ?? "";

/** A slide frame of the product gallery (square from md, a little shorter on phones). */
const SLIDE = "grid aspect-[10/9] place-items-center @min-[30rem]:aspect-square";

function CutoutSlide({ id }: { id: string }) {
  return (
    <div
      className={`${SLIDE} p-[6%] [&_img]:h-auto [&_img]:max-h-full [&_img]:w-full [&_img]:object-contain [&_picture]:contents`}
    >
      <MediaImage id={id} sizes={GALLERY_SIZES} />
    </div>
  );
}

function PageSlide({ id }: { id: string }) {
  return (
    <div className={`${SLIDE} p-[9%]`}>
      <div className="-rotate-2 rounded-lg bg-white p-2 shadow-float [&_img]:h-auto [&_img]:w-full [&_img]:rounded-md [&_img]:object-contain [&_picture]:contents">
        <MediaImage id={id} sizes={GALLERY_SIZES} />
      </div>
    </div>
  );
}

function Thumb({ id }: { id: string }) {
  return <MediaImage id={id} sizes={THUMB_SIZES} alt="" />;
}

function factText(
  composition: CoreProduct["composition"],
  item: { text: string; fact?: "pdf" | "pages" | "ages" },
): string {
  if (item.fact === "pdf") return `${composition.pdfCount} ${item.text}`;
  if (item.fact === "pages") return `${composition.pageCount} ${item.text}`;
  if (item.fact === "ages") return [composition.ageRange, item.text].filter(Boolean).join(" ");
  return item.text;
}

function heroGallerySlides(
  product: CoreProduct,
  defaultAge: number,
  stackPages: { id: string; node: ReactNode }[],
): GallerySlideItem[] {
  const { copy, media } = product;
  const pdp = copy.hero.pdp;
  const ages = copy.hero.ages;
  const caption = copy.illustrativeImage;
  return pdp
    ? [
        {
          id: VISUAL.heroCutout,
          label: pdp.slides[0] ?? "",
          node: (
            <HeroComposition
              cutout={VISUAL.heroCutout}
              sizes="(min-width: 1024px) 360px, 56vw"
              stack={
                <HeroStack
                  pages={stackPages}
                  featured={defaultAge}
                  layout="orbit"
                  labels={ages?.items.map((item) => pdp.featuredLabel.replace("{age}", item.label))}
                />
              }
            />
          ),
          thumb: <Thumb id={VISUAL.heroCutout} />,
        },
        {
          id: VISUAL.life.kit,
          label: pdp.slides[1] ?? "",
          node: (
            <div className={SLIDE}>
              <Photo
                id={VISUAL.life.kit}
                sizes={GALLERY_SIZES}
                caption={caption}
                className="size-full rounded-none shadow-none"
              />
            </div>
          ),
          thumb: <Thumb id={VISUAL.life.kit} />,
        },
        {
          id: VISUAL.kit,
          label: pdp.slides[2] ?? "",
          node: <CutoutSlide id={VISUAL.kit} />,
          thumb: <Thumb id={VISUAL.kit} />,
        },
        {
          id: pageId(media.pageIds, GALLERY_PAGES[0]),
          label: pdp.slides[3] ?? "",
          node: <PageSlide id={pageId(media.pageIds, GALLERY_PAGES[0])} />,
          thumb: <Thumb id={pageId(media.pageIds, GALLERY_PAGES[0])} />,
        },
        {
          id: VISUAL.stack,
          label: pdp.slides[4] ?? "",
          node: <CutoutSlide id={VISUAL.stack} />,
          thumb: <Thumb id={VISUAL.stack} />,
        },
        {
          id: VISUAL.life.print,
          label: pdp.slides[5] ?? "",
          node: (
            <div className={SLIDE}>
              <Photo
                id={VISUAL.life.print}
                sizes={GALLERY_SIZES}
                caption={caption}
                className="size-full rounded-none shadow-none"
              />
            </div>
          ),
          thumb: <Thumb id={VISUAL.life.print} />,
        },
        {
          id: pageId(media.pageIds, GALLERY_PAGES[1]),
          label: pdp.slides[6] ?? "",
          node: <PageSlide id={pageId(media.pageIds, GALLERY_PAGES[1])} />,
          thumb: <Thumb id={pageId(media.pageIds, GALLERY_PAGES[1])} />,
        },
        {
          id: VISUAL.tablet,
          label: pdp.slides[7] ?? "",
          node: <CutoutSlide id={VISUAL.tablet} />,
          thumb: <Thumb id={VISUAL.tablet} />,
        },
      ]
    : [];
}

function productDetails(product: CoreProduct) {
  const pdp = product.copy.hero.pdp;
  const labels = product.copy.included.bundle;
  return pdp
    ? [
        {
          title: pdp.details.includes,
          body: (
            <ul className="grid gap-2" role="list">
              {product.resources.map((resource, index) => (
                <li
                  key={resource.id}
                  className="flex flex-wrap items-baseline justify-between gap-3"
                >
                  <span className="font-bold text-ink">
                    {index === 0
                      ? resource.title
                      : `${labels?.bonus ?? ""} ${index} · ${resource.title}`}
                  </span>
                  <span className="shrink-0 text-tiny font-bold text-subtle">
                    {resource.pagesLabel}
                  </span>
                </li>
              ))}
            </ul>
          ),
        },
        { title: pdp.details.usage.title, body: <p>{pdp.details.usage.text}</p> },
        { title: pdp.details.format.title, body: <p>{pdp.details.format.text}</p> },
        { title: pdp.details.guarantee.title, body: <p>{pdp.details.guarantee.text}</p> },
      ]
    : [];
}

function trustItems(copy: CoreProduct["copy"]): { icon: IconName; text: string }[] {
  const assurance = copy.hero.assurance;
  return assurance
    ? [
        { icon: "shield", text: copy.trust[0]?.text ?? assurance.payment },
        { icon: "download", text: assurance.access },
        { icon: "refresh", text: assurance.guarantee },
      ]
    : copy.trust.slice(0, 3);
}

function FactsBand({ product }: Props) {
  const { copy, composition } = product;
  return copy.facts ? (
    <section aria-label={copy.facts.label} className="bg-linear-to-b from-cream to-white pb-6">
      <Marquee
        label={copy.facts.label}
        seconds={38}
        gap="0.75rem"
        className="py-2"
        items={copy.facts.items.map((item) => (
          <span
            key={item.text}
            className="inline-flex min-h-11 items-center gap-2 rounded-pill border border-navy/8 bg-white px-4 text-small font-extrabold whitespace-nowrap text-navy shadow-sm"
          >
            <Icon name={item.icon} size={18} strokeWidth={2.4} className="text-teal" />
            {factText(composition, item)}
          </span>
        ))}
      />
    </section>
  ) : null;
}

function ProblemAndBenefits({ product }: Props) {
  const { copy } = product;
  const caption = product.copy.illustrativeImage;
  return (
    <Section tone="aurora-cream" labelledBy="problema-title" className="cq overflow-x-clip">
      <Blend from="var(--pv-celeste)" />
      <div className="relative grid items-center gap-12 cq-lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] cq-lg:gap-16">
        <div className="grid content-center justify-items-start gap-5" data-reveal="blur">
          <Eyebrow>{copy.problem.kicker}</Eyebrow>
          <h2 id="problema-title" className="text-[clamp(2rem,1.5rem+1.6vw,2.875rem)]">
            <Accent text={copy.problem.title} accent={copy.problem.titleAccent} />
          </h2>
          {copy.problem.paragraphs.map((paragraph) => (
            <p key={paragraph} className="lead max-w-[62ch] text-pretty">
              {paragraph}
            </p>
          ))}
          <ul className="grid gap-3" role="list">
            {copy.problem.bullets.map((bullet) => (
              <li key={bullet} className="flex items-start gap-3 font-semibold text-ink">
                <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-lemon text-navy">
                  <Icon name="star" size={15} strokeWidth={2.6} />
                </span>
                <span>{bullet}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="relative mx-auto w-full max-w-xl pb-14 pl-4 cq-lg:pl-0" data-reveal="">
          <Photo
            id={VISUAL.life.routine}
            sizes="(min-width: 1024px) 560px, 92vw"
            caption={caption}
            className="aspect-[4/3.2]"
          />
          <div className="absolute bottom-0 -left-1 w-[44%] rotate-[-4deg] overflow-hidden rounded-xl border-4 border-white shadow-float [&_img]:aspect-[5/4] [&_img]:w-full [&_img]:object-cover [&_picture]:contents">
            <MediaImage id={VISUAL.life.proud} sizes="(min-width: 1024px) 250px, 40vw" alt="" />
          </div>
          {copy.problem.note ? (
            <div className="glass absolute -right-1 bottom-[calc(3.5rem+15%)] flex max-w-[60%] items-center gap-3 rounded-xl p-3 pr-5 shadow-float cq-sm:-right-6 cq-sm:max-w-none">
              <span className="grid size-11 place-items-center rounded-lg bg-lemon text-navy">
                <Icon name="clock" size={22} strokeWidth={2.4} />
              </span>
              <span className="grid">
                <span className="font-display text-xl leading-tight font-bold text-ink">
                  {copy.problem.note.title}
                </span>
                <span className="text-small font-bold text-body">{copy.problem.note.text}</span>
              </span>
            </div>
          ) : null}
          <SyllableTile tone="turquoise" size="sm" delay={2} rotate={8} className="-top-4 right-4">
            MA
          </SyllableTile>
        </div>
      </div>

      <div className="mt-20 grid gap-8">
        <div className="grid max-w-[62ch] gap-3" data-reveal="">
          <Eyebrow>{copy.benefits.kicker}</Eyebrow>
          <h3 className="font-display text-[clamp(1.75rem,1.4rem+1.4vw,2.5rem)] leading-tight font-bold text-ink">
            <Accent text={copy.benefits.title} accent={copy.benefits.titleAccent} />
          </h3>
        </div>
        <ul
          className="grid grid-cols-1 gap-3 cq-xs:grid-cols-2 cq-sm:gap-4 cq-lg:grid-cols-4"
          role="list"
        >
          {copy.benefits.items.map((item, index) => (
            <li
              key={item.title}
              className="grid content-start gap-2 rounded-xl border border-white bg-white/85 p-4 shadow-float cq-sm:gap-3 cq-sm:p-6"
              data-reveal=""
              style={{ "--i": index } as CSSProperties}
            >
              <span
                className={`grid size-13 place-items-center rounded-lg text-navy ${
                  [
                    "bg-linear-135 from-mint to-turquoise",
                    "bg-linear-135 from-sky to-blue-soft",
                    "bg-linear-135 from-lemon to-gold",
                    "bg-linear-135 from-rose to-peach",
                  ][index % 4]
                }`}
              >
                <Icon name={item.icon} size={24} strokeWidth={2.2} />
              </span>
              <h4 className="text-base font-extrabold text-ink cq-sm:text-h3">{item.title}</h4>
              <p className="text-small text-pretty text-body cq-sm:text-base">{item.text}</p>
            </li>
          ))}
        </ul>
        <figure
          className="cq relative m-0 overflow-hidden rounded-2xl bg-sky shadow-float"
          data-reveal=""
        >
          <div className="aspect-[16/10] cq-md:aspect-[16/7] [&_img]:size-full [&_img]:object-cover [&_img]:object-left [&_picture]:contents">
            <MediaImage
              id={VISUAL.life.editorial}
              sizes="(min-width: 1280px) 1200px, 96vw"
              alt=""
            />
          </div>
          <blockquote className="glass m-0 grid gap-3 p-6 cq-md:absolute cq-md:top-1/2 cq-md:right-6 cq-md:w-[40%] cq-md:-translate-y-1/2 cq-md:rounded-xl cq-md:p-8 cq-md:shadow-float">
            <span aria-hidden="true" className="font-display text-5xl leading-none text-teal">
              “
            </span>
            <p className="font-display text-[clamp(1.35rem,1.15rem+0.9vw,1.9rem)] leading-snug font-semibold text-balance text-ink">
              {copy.benefits.callout}
            </p>
          </blockquote>
          {caption ? (
            <figcaption className="absolute top-3 left-3 rounded-pill bg-white/88 px-3 py-1 text-tiny font-bold text-body shadow-sm">
              {caption}
            </figcaption>
          ) : null}
        </figure>
      </div>
    </Section>
  );
}

function MethodSection({ product }: Props) {
  const { copy, media } = product;
  return (
    <Section
      tone="navy"
      id="metodo"
      labelledBy="metodo-title"
      divider="arc"
      backdrop={<Universe variant="band" />}
      container={false}
      className="cq pb-[calc(var(--section-pad)+clamp(2.5rem,7vw,6.5rem))]"
    >
      <Sunrise />
      <div className="page-container relative grid gap-12">
        <SectionHeading
          id="metodo-title"
          kicker={copy.method.kicker}
          title={<Accent text={copy.method.title} accent={copy.method.titleAccent} tone="sky" />}
          lead={copy.method.lead}
          align="center"
          className="mb-0"
        />
        <MethodSteps steps={copy.method.steps} />
        {copy.playground ? (
          <PlaygroundCard kicker={copy.playground.kicker} image={VISUAL.playground}>
            <SyllablePlayground
              title={copy.playground.title}
              hint={copy.playground.hint}
              doneLabel={copy.playground.doneLabel}
              words={copy.playground.words.map((word) => ({
                syllables: word.syllables,
                word: word.word,
                page: (
                  <MediaImage
                    id={pageId(media.pageIds, word.page)}
                    sizes="(min-width: 1024px) 380px, 86vw"
                  />
                ),
              }))}
            />
          </PlaygroundCard>
        ) : null}
        <div
          className="glass-dark grid items-center gap-8 overflow-hidden rounded-2xl p-5 cq-sm:p-8 @min-[56rem]:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] @min-[56rem]:p-6"
          data-reveal=""
        >
          <Photo
            id={VISUAL.life.flatlay}
            sizes="(min-width: 1024px) 540px, 90vw"
            className="aspect-[4/3] shadow-none"
          />
          <div className="grid content-center gap-4 @min-[56rem]:pr-6">
            <Eyebrow>{copy.credibility.kicker}</Eyebrow>
            <h3 className="font-display text-[clamp(1.6rem,1.3rem+1.2vw,2.25rem)] leading-tight font-bold text-white">
              {copy.credibility.title}
            </h3>
            <p className="text-pretty">{copy.credibility.text}</p>
            <ul className="grid gap-2.5" role="list">
              {copy.credibility.points.map((point) => (
                <li key={point} className="flex items-start gap-3 font-bold">
                  <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-gold text-ink">
                    <Icon name="check" size={14} strokeWidth={2.8} />
                  </span>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <Arc fill="var(--pv-white)" className="absolute inset-x-0 -bottom-px" />
    </Section>
  );
}

function PagesSection({ product }: Props) {
  const { copy, media } = product;
  return (
    <Section
      tone="aurora-sky"
      id="paginas"
      labelledBy="paginas-title"
      container={false}
      className="overflow-x-clip"
    >
      <div className="page-container">
        <SectionHeading
          id="paginas-title"
          kicker={copy.pages.kicker}
          title={<Accent text={copy.pages.title} accent={copy.pages.titleAccent} />}
          lead={copy.pages.lead}
          align="center"
        />
      </div>
      <div className="page-container mt-10">
        <Walkthrough
          listLabel={copy.pages.title}
          steps={WALKTHROUGH_PAGES.flatMap((position) => {
            const id = media.pageIds[position];
            return id
              ? [
                  {
                    id,
                    label: `${copy.pages.itemLabel} ${position + 1}`,
                    caption: captionFor(id),
                  },
                ]
              : [];
          })}
        />
      </div>
      <PageWall
        ids={media.pageIds}
        label={copy.pages.wallLabel ?? copy.pages.galleryLabel}
        className="my-10"
      />
      <div className="page-container">
        <PageGallery
          count={media.pageIds.length}
          label={copy.pages.galleryLabel}
          itemLabel={copy.pages.itemLabel}
          zoomTitle={copy.pages.zoomTitle}
          zoomHint={copy.pages.zoomHint}
        >
          {media.pageIds.map((id) => (
            <GallerySlide key={id} id={id} caption={captionFor(id)} />
          ))}
        </PageGallery>
      </div>
    </Section>
  );
}

function AudienceSection({ product }: Props) {
  const { copy } = product;
  const caption = product.copy.illustrativeImage;
  return copy.audience ? (
    <Section tone="aurora-sky" id="para-quien" labelledBy="audience-title" className="cq">
      <SectionHeading
        id="audience-title"
        kicker={copy.audience.kicker}
        title={<Accent text={copy.audience.title} accent={copy.audience.titleAccent} />}
        align="center"
      />
      <AudienceCards
        yes={copy.audience.yes}
        no={copy.audience.no}
        photo={
          <Photo
            id={VISUAL.life.family}
            sizes="(min-width: 1024px) 520px, 50vw"
            caption={caption}
            className="h-full min-h-80"
            imgClassName="[&_img]:object-[70%_50%]"
          />
        }
      />
    </Section>
  ) : null;
}

function CreatorSection({ product }: Props) {
  const { copy } = product;
  return copy.creator?.enabled ? (
    <Section tone="lemon" labelledBy="creator-title">
      <CreatorNote
        titleId="creator-title"
        kicker={copy.creator.kicker}
        title={copy.creator.title}
        paragraphs={copy.creator.paragraphs}
        signature={copy.creator.signature}
      />
    </Section>
  ) : null;
}

function GuaranteeSection({ product }: Props) {
  const { copy } = product;
  return copy.guaranteeBlock ? (
    <Section
      tone="aurora-cream"
      id="garantia"
      labelledBy="garantia-title"
      className="cq scroll-mt-(--header-height)"
    >
      <GuaranteeBlock
        titleId="garantia-title"
        kicker={copy.guaranteeBlock.kicker}
        title={copy.guaranteeBlock.title}
        text={copy.guaranteeBlock.text}
        emailLead={copy.guaranteeBlock.emailLead}
        supportEmail={site.supportEmail}
        linkLabel={copy.guaranteeBlock.linkLabel}
        href="/compras-y-reembolsos/#garantia-y-ley"
      />
    </Section>
  ) : null;
}

function FaqSection({ product }: Props) {
  const { copy } = product;
  return (
    <Section tone="aurora-sky" id="preguntas" labelledBy="faq-title" className="cq">
      <div className="grid grid-cols-1 gap-10 cq-lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] cq-lg:gap-16">
        <div className="grid grid-cols-1 content-start gap-5 cq-lg:sticky cq-lg:top-[calc(var(--header-height)+1.5rem)]">
          <SectionHeading
            id="faq-title"
            kicker={copy.faq.kicker}
            title={<Accent text={copy.faq.title} accent={copy.faq.titleAccent} />}
            className="mb-0"
          />
          <div className="glass flex items-start gap-3 rounded-xl p-5 shadow-float">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-mint text-teal">
              <Icon name="mail" size={20} strokeWidth={2.2} />
            </span>
            <p className="min-w-0 text-small text-pretty">
              {copy.faq.supportNote} <a href={`mailto:${site.supportEmail}`}>{site.supportEmail}</a>
            </p>
          </div>
        </div>
        <FAQ items={copy.faq.items} surface="glass" />
      </div>
    </Section>
  );
}

function heroDefaultAge(copy: CoreProduct["copy"]): number {
  const ages = copy.hero.ages;
  return ages
    ? Math.max(
        0,
        ages.items.findIndex((item) => item.id === ages.defaultId),
      )
    : 0;
}

function heroStackPages(product: CoreProduct, defaultAge: number) {
  const { media } = product;
  return HERO_STACK_PAGES.map((position, index) => {
    const id = media.pageIds[position] ?? media.hero;
    return {
      id,
      node: <MediaImage id={id} sizes={HERO_STACK_SIZES} priority={index === defaultAge} />,
    };
  });
}

function bundleLines(product: CoreProduct) {
  const labels = product.copy.included.bundle;
  const price = product.pricing.list;
  const bonusCount = product.resources.length - 1;
  const bundleLine = labels ? `${labels.main} + ${bonusCount} ${labels.bonuses}` : undefined;
  const allIncluded = labels ? `${labels.allIncluded} ${formatUsd(price)}.` : undefined;
  const withBundle = (checks: readonly string[]) => (bundleLine ? [bundleLine, ...checks] : checks);
  return { withBundle, allIncluded };
}

function HeroBlock({ product }: Props) {
  const { copy, composition } = product;
  const price = product.pricing.list;
  const target = checkoutTarget(product);
  const ages = copy.hero.ages;
  const pdp = copy.hero.pdp;
  const defaultAge = heroDefaultAge(copy);
  const gallerySlides = heroGallerySlides(product, defaultAge, heroStackPages(product, defaultAge));
  const details = productDetails(product);
  const trust = trustItems(copy);
  return (
    <AgeProvider initial={defaultAge}>
      <ProductHero
        id="hero"
        titleId="hero-title"
        breadcrumb={pdp?.breadcrumb ?? { home: "Inicio", label: product.shortName }}
        gallery={
          <ProductGallery
            slides={gallerySlides}
            label={pdp?.galleryLabel ?? product.name}
            itemLabel={pdp?.galleryItem ?? ""}
            frameClassName="rounded-2xl border border-white/90 shadow-float bg-[radial-gradient(70%_55%_at_72%_18%,oklch(1_0_0/95%),transparent_70%),linear-gradient(165deg,var(--pv-celeste),var(--pv-white)_55%,var(--pv-peach))]"
          />
        }
        buyBox={
          <BuyBox
            id="comprar"
            titleId="hero-title"
            kicker={copy.hero.kicker}
            title={copy.hero.title}
            tagline={pdp?.tagline ?? ""}
            taglineAccent={pdp?.taglineAccent}
            lead={copy.hero.lead}
            badges={(pdp?.badges ?? []).map((badge) => ({
              icon: badge.icon,
              text: factText(composition, badge),
            }))}
            price={price}
            priceTag={pdp?.priceTag ?? ""}
            taxNote={copy.hero.taxNote}
            variant={
              ages ? (
                <AgeSelector legend={ages.legend} options={ages.items} initial={defaultAge} />
              ) : null
            }
            cta={
              <CheckoutLink product={target} position="hero" className={CTA_BUY}>
                {ctaLabel(copy.hero.cta, copy.sticky.cta, "wide")}
              </CheckoutLink>
            }
            trust={trust}
            secondary={copy.hero.secondary}
          />
        }
        details={details.length > 0 ? <ProductDetails details={details} /> : null}
      />
    </AgeProvider>
  );
}

function IncludesSection({ product }: Props) {
  const { copy, composition } = product;
  const price = product.pricing.list;
  const labels = copy.included.bundle;
  const units = copy.included.units ?? { pdf: "PDF", pages: "páginas" };
  return (
    <Section
      tone="aurora-sky"
      id="incluye"
      labelledBy="incluye-title"
      className="scroll-mt-(--header-height)"
    >
      <Includes
        titleId="incluye-title"
        kicker={copy.included.kicker}
        title={copy.included.title}
        titleAccent={copy.included.titleAccent}
        lead={copy.included.lead}
        counts={{ pdf: composition.pdfCount, pages: composition.pageCount }}
        units={units}
        resources={product.resources}
        labels={{
          main: labels?.main ?? "",
          bonus: labels?.bonus ?? "",
          included: labels?.included ?? "",
        }}
        kit={{
          title: copy.included.tiles?.kitTitle ?? "",
          text: copy.included.tiles?.kitText ?? "",
          image: VISUAL.kit,
        }}
        price={{
          kicker: copy.included.tiles?.priceKicker ?? "",
          value: formatUsd(price),
          note: copy.included.tiles?.priceNote ?? "",
          link: copy.included.tiles?.priceLink ?? "",
          href: "#oferta",
        }}
      />
    </Section>
  );
}

function VideosSection({ product }: Props) {
  const { copy, media } = product;
  const videos = media.videoIds.map((id) => getVideo(id));
  return (
    <Section tone="aurora-cream" id="videos" labelledBy="videos-title" className="cq">
      <Blend from="var(--pv-celeste)" />
      <div className="relative">
        <SectionHeading
          id="videos-title"
          kicker={copy.videos.kicker}
          title={<Accent text={copy.videos.title} accent={copy.videos.titleAccent} />}
          lead={copy.videos.lead}
          align="center"
        />
        <VideoBlock items={videos} illustrativeLabel={copy.videos.illustrative} />
      </div>
    </Section>
  );
}

function OfferSection({ product }: Props) {
  const { copy } = product;
  const price = product.pricing.list;
  const target = checkoutTarget(product);
  const { withBundle, allIncluded } = bundleLines(product);
  return (
    <Section
      tone="aurora-blue"
      id="oferta"
      labelledBy="oferta-title"
      className="scroll-mt-(--header-height)"
    >
      <OfferCard
        titleId="oferta-title"
        kicker={copy.offer?.kicker ?? copy.hero.priceKicker}
        title={copy.midOffer.title}
        text={copy.midOffer.text}
        checks={withBundle(copy.offer?.checks ?? copy.finalOffer.checks)}
        highlight={allIncluded}
        pointer={VISUAL.pointer}
        price={{
          kicker: copy.hero.priceKicker,
          value: price,
          taxNote: copy.hero.taxNote,
          guarantee: copy.hero.ctaNote,
        }}
        cta={
          <CheckoutLink product={target} position="oferta" className={CTA}>
            {ctaLabel(copy.midOffer.cta, copy.sticky.cta)}
          </CheckoutLink>
        }
        footer={
          <ul
            className="flex flex-wrap justify-center gap-x-6 gap-y-3 text-small font-bold text-body"
            role="list"
          >
            {copy.trust.map((item) => (
              <li key={item.text} className="flex items-center gap-2">
                <Icon name={item.icon} size={18} strokeWidth={2.2} className="text-teal" />
                {item.text}
              </li>
            ))}
          </ul>
        }
      />
    </Section>
  );
}

function FinalSection({ product }: Props) {
  const { copy } = product;
  const price = product.pricing.list;
  const target = checkoutTarget(product);
  const { withBundle } = bundleLines(product);
  return (
    <Section
      tone="navy"
      id="oferta-final"
      labelledBy="final-title"
      divider="arc"
      backdrop={<Universe variant="band" />}
      className="cq scroll-mt-(--header-height) [&>[data-slot=universe]]:sky-nebula"
    >
      <FinalOffer
        titleId="final-title"
        kicker={copy.finalOffer.kicker}
        title={copy.finalOffer.title}
        titleAccent={copy.finalOffer.titleAccent}
        checks={withBundle(copy.finalOffer.checks)}
        image={VISUAL.closing}
        cta={
          <CheckoutLink product={target} position="final" className={CTA_FINAL}>
            {ctaLabel(copy.finalOffer.cta, copy.sticky.cta, "band")}
          </CheckoutLink>
        }
        priceLine={[formatUsd(price), copy.finalOffer.priceNote].filter(Boolean).join(" · ")}
        currencyNote={localCurrencyNoteShort}
        note={copy.finalOffer.note}
      />
    </Section>
  );
}

function StickyBar({ product }: Props) {
  const { copy, media } = product;
  const price = product.pricing.list;
  const target = checkoutTarget(product);
  return (
    <StickyCTA
      hideWhenVisible={[
        'a[data-position="hero"]',
        "#comprar",
        '[data-slot="product-details"]',
        "#oferta",
        "#oferta-final",
        "footer",
      ]}
      label={`${copy.sticky.label} · ${formatUsd(price)}`}
      note={localCurrencyNoteShort}
      thumb={<MediaImage id={media.cards[0] ?? media.hero} sizes="44px" alt="" />}
    >
      <CheckoutLink product={target} position="sticky" className={CTA}>
        {copy.sticky.cta}
      </CheckoutLink>
    </StickyCTA>
  );
}

/**
 * Principal product landing as a modern product page: the PDP hero (gallery + buy box with the
 * age variant) → facts → everything included → the problem and benefits → the method with the
 * playground → real pages → videos → the offer → who it is for → FAQ → the closing band, plus the
 * mobile sticky bar. Navy frames the top, the method and the close; everything else reads on
 * light gradients.
 */
export function CoreLanding({ product }: Props) {
  const { copy } = product;
  const price = product.pricing.list;
  const target = checkoutTarget(product);
  const headerCta = (
    <CheckoutLink
      product={target}
      position="header"
      className={buttonVariants({ size: "sm" })}
      title={localCurrencyNoteShort}
    >
      Comprar · {formatUsd(price)}
    </CheckoutLink>
  );

  return (
    <PageShell
      topbar={<Topbar items={copy.topbar} />}
      nav={copy.nav}
      cta={headerCta}
      subtitle={copy.subtitle}
      overlay
    >
      <JsonLdScript data={productJsonLd(product)} />
      <JsonLdScript data={breadcrumbJsonLd(product)} />
      <ViewContentOnMount product={product.slug} name={product.name} value={price} />

      <HeroBlock product={product} />

      <FactsBand product={product} />

      <IncludesSection product={product} />

      <ProblemAndBenefits product={product} />

      <MethodSection product={product} />

      <PagesSection product={product} />

      <VideosSection product={product} />

      <AudienceSection product={product} />

      <CreatorSection product={product} />

      <GuaranteeSection product={product} />

      <OfferSection product={product} />

      <FaqSection product={product} />

      <FinalSection product={product} />

      <StickyBar product={product} />
    </PageShell>
  );
}
