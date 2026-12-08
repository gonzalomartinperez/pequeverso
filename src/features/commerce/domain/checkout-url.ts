import {
  checkoutPassthroughParams,
  checkoutPassthroughPrefixes,
} from "../../../../config/commerce.ts";

/**
 * Builds the checkout URL for a CTA: the configured Hotmart URL plus the allowlisted
 * acquisition parameters found in the current page URL. `extra` uses the same allowlist;
 * forwarded `sck` values are capped at 30 characters. `off`/`ref` are never
 * forwarded (they would let a visitor select an arbitrary Hotmart offer).
 */
export function buildCheckoutUrl(
  base: string,
  pageSearch: string,
  extra: Record<string, string> = {},
): string {
  if (!base) return "";
  const url = new URL(base);
  const incoming = new URLSearchParams(pageSearch);
  setAllowed(url, incoming.entries());
  setAllowed(url, Object.entries(extra));
  return url.toString();
}

/** Copies the non-empty, allowlisted params the URL does not already carry; `sck` is capped at 30. */
function setAllowed(url: URL, entries: Iterable<[string, string]>): void {
  for (const [key, value] of entries) {
    if (value && isAllowedParam(key) && !url.searchParams.has(key))
      url.searchParams.set(key, key.toLowerCase() === "sck" ? value.slice(0, 30) : value);
  }
}

export function isAllowedParam(key: string): boolean {
  const lower = key.toLowerCase();
  if ((checkoutPassthroughParams as readonly string[]).includes(lower)) return true;
  return checkoutPassthroughPrefixes.some((prefix) => lower.startsWith(prefix));
}

/** Keeps allowlisted acquisition params when linking between internal pages (hub → landing). */
export function withPassthrough(path: string, pageSearch: string): string {
  const incoming = new URLSearchParams(pageSearch);
  const kept = new URLSearchParams();
  for (const [key, value] of incoming.entries())
    if (value && isAllowedParam(key)) kept.set(key, value);
  const query = kept.toString();
  if (!query) return path;
  // Keep a fragment after the query (`/#bebe` → `/?utm_source=ig#bebe`).
  const hashAt = path.indexOf("#");
  return hashAt === -1
    ? `${path}?${query}`
    : `${path.slice(0, hashAt)}?${query}${path.slice(hashAt)}`;
}

/** `pv-<product prefix>-<position>`; Hotmart `sck` is limited to 30 characters. */
export function sckFor(prefix: string, position: string): string {
  return `pv-${prefix}-${position}`.replace(/[^a-z0-9-]/gi, "").slice(0, 30);
}
