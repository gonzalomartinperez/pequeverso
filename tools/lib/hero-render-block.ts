// Offer pages ship an upsell and a downsell hero in one document. Each hero title must be
// announced in <head> as `<link rel="expect" href="#id" blocking="render">` so the first frame
// carries the LCP heading (see the comment in src/views/product/offer-landing-view.tsx).

/** Errors for a rendered page: every `<h1 id>` of an offer page needs its render-blocking link. */
export function heroRenderBlockErrors(html: string): string[] {
  if (!html.includes("data-offer-root")) return [];
  const head = html.slice(0, html.indexOf("</head>"));
  const ids = [...html.matchAll(/<h1[^>]*\sid="([^"]+)"/g)].map((match) => match[1] ?? "");
  return ids
    .filter(
      (id) =>
        !new RegExp(`<link[^>]*rel="expect"[^>]*href="#${id}"[^>]*blocking="render"`).test(head),
    )
    .map((id) => `h1 #${id} is not render-blocking in <head> (link rel="expect")`);
}
