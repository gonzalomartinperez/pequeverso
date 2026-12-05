import assert from "node:assert/strict";
import { test } from "node:test";
import { heroRenderBlockErrors } from "../../tools/lib/hero-render-block.ts";

const link = (id: string) => `<link rel="expect" href="#${id}" blocking="render"/>`;
const page = (head: string, body: string) =>
  `<html><head>${head}</head><body><main data-offer-root>${body}</main></body></html>`;
const h1 = (id: string) => `<h1 id="${id}" data-hero-enter="title">Title</h1>`;

test("an offer page passes when every h1 id has its render-blocking link in the head", () => {
  const html = page(
    link("hero-title-upsell") + link("hero-title-downsell"),
    h1("hero-title-upsell") + h1("hero-title-downsell"),
  );
  assert.deepEqual(heroRenderBlockErrors(html), []);
});

test("a missing, misplaced or non-blocking link is reported per h1", () => {
  const body = h1("hero-title-upsell") + h1("hero-title-downsell");
  assert.deepEqual(heroRenderBlockErrors(page(link("hero-title-upsell"), body)), [
    'h1 #hero-title-downsell is not render-blocking in <head> (link rel="expect")',
  ]);
  const nonBlocking = '<link rel="expect" href="#hero-title-upsell"/>';
  assert.equal(heroRenderBlockErrors(page(nonBlocking, h1("hero-title-upsell"))).length, 1);
  const inBody = page("", link("hero-title-upsell") + h1("hero-title-upsell"));
  assert.equal(heroRenderBlockErrors(inBody).length, 1);
});

test("pages without an offer root are not checked", () => {
  assert.deepEqual(
    heroRenderBlockErrors("<html><head></head><body><h1 id=a>x</h1></body></html>"),
    [],
  );
});
