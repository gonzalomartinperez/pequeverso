/**
 * Inline-script inventory for the CSP hash spike (M5-9, ADR-0014). A `script-src` hash source
 * covers an inline `<script>` byte for byte, so the spike needs, per prerendered page, the
 * executable inline scripts (those without `src`, and not data blocks such as JSON-LD) and
 * their `sha256-<base64>` sources.
 */
import { createHash } from "node:crypto";

export type InlineScript = { hash: string; length: number; kind: "flight" | "bootstrap" | "other" };

const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script[^>]*>/gi;
const DATA_TYPE = /\btype\s*=\s*["'](?!module|text\/javascript|application\/javascript)[^"']*["']/i;

export const hashSource = (content: string): string =>
  `'sha256-${createHash("sha256").update(content, "utf8").digest("base64")}'`;

const kindOf = (content: string): InlineScript["kind"] =>
  content.includes("self.__next_f")
    ? "flight"
    : /\$RC|\$RS|\$RV|__next/.test(content)
      ? "bootstrap"
      : "other";

/** Executable inline scripts of one HTML document, in document order. */
export function inlineScripts(html: string): InlineScript[] {
  const found: InlineScript[] = [];
  for (const [, attributes = "", content = ""] of html.matchAll(SCRIPT)) {
    if (/\bsrc\s*=/i.test(attributes) || DATA_TYPE.test(attributes) || content.trim() === "")
      continue;
    found.push({ hash: hashSource(content), length: content.length, kind: kindOf(content) });
  }
  return found;
}

/** Hashes shared by every page versus hashes that exist on one route only. */
export function summarise(perPage: ReadonlyMap<string, readonly InlineScript[]>): {
  pages: number;
  distinct: number;
  shared: number;
  perRoute: Record<string, number>;
} {
  const counts = new Map<string, number>();
  const perRoute: Record<string, number> = {};
  for (const [name, scripts] of perPage) {
    perRoute[name] = new Set(scripts.map((script) => script.hash)).size;
    for (const hash of new Set(scripts.map((script) => script.hash)))
      counts.set(hash, (counts.get(hash) ?? 0) + 1);
  }
  const shared = [...counts.values()].filter((count) => count === perPage.size).length;
  return { pages: perPage.size, distinct: counts.size, shared, perRoute };
}
