import assert from "node:assert/strict";
import { test } from "node:test";
import { buttonVariants } from "../../src/shared/ui/button-variants.ts";

const classes = (
  variant: Parameters<typeof buttonVariants>[0] extends infer P
    ? P extends { variant?: infer V }
      ? V
      : never
    : never,
) => buttonVariants({ variant }).split(/\s+/);

test("every treatment keeps a pill geometry and a pressed scale (playbook 3.1)", () => {
  for (const variant of [
    "primary",
    "sticker",
    "secondary",
    "outline",
    "inverse",
    "ghost",
  ] as const) {
    const list = classes(variant);
    assert.ok(list.includes("rounded-pill"), `${variant} is a pill`);
    assert.ok(list.includes("motion-safe:active:scale-[0.97]"), `${variant} scales when pressed`);
    assert.ok(list.includes("aria-disabled:opacity-55"), `${variant} dims when aria-disabled`);
    assert.ok(
      list.includes("aria-busy:pointer-events-none"),
      `${variant} ignores input while busy`,
    );
  }
});

test("primary presses to coral-press and sticker collapses its slab", () => {
  const primary = classes("primary");
  for (const stop of ["from", "via", "to"])
    assert.ok(primary.includes(`active:${stop}-primary-press`), `primary ${stop} stop on press`);
  const sticker = classes("sticker");
  assert.ok(sticker.includes("shadow-sticker"));
  assert.ok(sticker.includes("active:shadow-sticker-pressed"));
  assert.ok(sticker.includes("border-navy"));
});

test("transform, opacity, colour and the legacy shadow layer are the only transitions", () => {
  const base = buttonVariants().match(/transition-\[([^\]]+)\]/)?.[1] ?? "";
  const props = base.split(",");
  for (const prop of props)
    assert.ok(
      ["background", "border-color", "color", "translate", "scale", "box-shadow"].includes(prop),
      `unexpected transition property ${prop}`,
    );
  assert.ok(!props.includes("width") && !props.includes("height"));
});

test("only the transform-based press moves a control: one px for fills, two for the sticker", () => {
  assert.ok(!classes("sticker").includes("motion-safe:active:translate-y-px"));
  assert.ok(classes("sticker").includes("motion-safe:active:translate-y-0.5"));
  for (const variant of ["primary", "secondary", "inverse"] as const)
    assert.ok(classes(variant).includes("motion-safe:active:translate-y-px"), variant);
});

test("a blocked control has no press or shadow (aria-disabled, disabled)", () => {
  const base = classes("primary");
  for (const rule of [
    "aria-disabled:active:scale-100",
    "aria-disabled:active:translate-y-0",
    "disabled:shadow-none",
  ])
    assert.ok(base.includes(rule), rule);
});
