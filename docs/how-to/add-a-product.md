# Add a product

A product is data plus content: one registry module, one content folder, media entries and a
checkout variable. The page, the sitemap entry, the JSON-LD and the funnel links are derived from
the registry, so there is no route to write.

1. **Media.** Declare every image and video id the product uses in `tools/media/sources.json`,
   then build the derivatives with `node tools/media/media-build.ts --only <prefix>` (see
   [Media](update-media.md)). Pages reference ids, never `/media/...` paths.
2. **Content.** Create `content/es/products/<slug>/` with `copy.ts` (landing copy), `resources.ts`
   (the real PDFs: id, card, title, pages) and `faq.ts`. The shapes are in
   `content/es/products/index.ts`.
3. **Registry module.** Copy `config/products/grafismo-fonetico.ts` (a core product) or
   `config/products/imprime-y-juega.ts` (a post-purchase offer) to `config/products/<slug>.ts`
   and edit it. `satisfies ProductInput` makes the compiler check the shape.
4. **Register it.** Add the module to the array in `config/products/index.ts`, in funnel order.
   `RegistrySchema` then enforces unique slugs and codes, resolvable funnel links and resource
   pages that add up to the declared page count; a mistake fails the build with the field path.
5. **Checkout.** A core product names its variable in `checkout.envKey`
   (`NEXT_PUBLIC_CHECKOUT_URL_<NAME>`). Add it, empty, to `.env.example`; set the real
   `https://pay.hotmart.com/...` value in the hosting panel. Without it the product page answers
   404 on purpose (`tools/check-env.ts` warns).
6. **Reference.** Run `node tools/gen-commerce-reference.ts` to refresh
   [Commerce configuration](../reference/commerce-config.md); `npm test` fails when it is stale.
7. **Check.** `npm run check`, then the browser and Lighthouse jobs run in CI. If the product has
   its own route budget, add it to `config/budgets.json`.

Prices and composition are business facts: record the decision in `docs/decisions` unless the
change is a typo fix.
