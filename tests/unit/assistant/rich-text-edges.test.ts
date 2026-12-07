import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseInline, parseRichText } from "../../../src/features/assistant/domain/rich-text.ts";

const t = (text: string) => ({ kind: "text", text });
const b = (text: string) => ({ kind: "strong", text });

describe("inline bold", () => {
  it("keeps text before, between and after bold runs, and nothing else", () => {
    assert.deepEqual(parseInline("antes **uno** medio **dos** después"), [
      t("antes "),
      b("uno"),
      t(" medio "),
      b("dos"),
      t(" después"),
    ]);
  });

  it("emits no empty text nodes around bold at the edges", () => {
    assert.deepEqual(parseInline("**solo**"), [b("solo")]);
    assert.deepEqual(parseInline("**a****b**"), [b("a"), b("b")]);
    assert.deepEqual(parseInline(""), []);
  });
});

describe("block structure", () => {
  it("splits paragraphs on blank and whitespace-only lines", () => {
    assert.deepEqual(parseRichText("a\n\nb"), [
      { kind: "paragraph", lines: [[t("a")]] },
      { kind: "paragraph", lines: [[t("b")]] },
    ]);
    assert.equal(parseRichText("a\n   \t\nb").length, 2);
    assert.deepEqual(parseRichText("solo una línea"), [
      { kind: "paragraph", lines: [[t("solo una línea")]] },
    ]);
  });

  it("trims paragraph lines and keeps consecutive lines in one paragraph", () => {
    assert.deepEqual(parseRichText("  hola  \n\t**dos**  "), [
      { kind: "paragraph", lines: [[t("hola")], [b("dos")]] },
    ]);
  });

  it("normalizes CRLF and lone CR into line breaks", () => {
    assert.deepEqual(parseRichText("a\r\nb"), [{ kind: "paragraph", lines: [[t("a")], [t("b")]] }]);
    assert.deepEqual(parseRichText("a\rb"), [{ kind: "paragraph", lines: [[t("a")], [t("b")]] }]);
    assert.deepEqual(parseRichText("- a\r\n- b"), [
      { kind: "list", ordered: false, items: [[t("a")], [t("b")]] },
    ]);
  });

  it("closes a paragraph before a list and a list before a paragraph", () => {
    assert.deepEqual(parseRichText("intro\n- a\ncierre"), [
      { kind: "paragraph", lines: [[t("intro")]] },
      { kind: "list", ordered: false, items: [[t("a")]] },
      { kind: "paragraph", lines: [[t("cierre")]] },
    ]);
  });

  it("starts a new list after a blank line", () => {
    assert.deepEqual(parseRichText("- a\n\n- b"), [
      { kind: "list", ordered: false, items: [[t("a")]] },
      { kind: "list", ordered: false, items: [[t("b")]] },
    ]);
  });

  it("starts a new list when the kind changes", () => {
    assert.deepEqual(parseRichText("- a\n1. b\n2. c\n* d"), [
      { kind: "list", ordered: false, items: [[t("a")]] },
      { kind: "list", ordered: true, items: [[t("b")], [t("c")]] },
      { kind: "list", ordered: false, items: [[t("d")]] },
    ]);
  });
});

describe("list markers", () => {
  it("accepts every bullet glyph, indentation and repeated spaces; the item loses the marker", () => {
    assert.deepEqual(parseRichText("- a\n• b\n* c\n   -   d"), [
      {
        kind: "list",
        ordered: false,
        items: [[t("a")], [t("b")], [t("c")], [t("d")]],
      },
    ]);
  });

  it("accepts 1 to 3 digit numbers with dot or parenthesis and keeps the full item", () => {
    assert.deepEqual(parseRichText("1. uno\n12) dos\n123.   tres abc"), [
      {
        kind: "list",
        ordered: true,
        items: [[t("uno")], [t("dos")], [t("tres abc")]],
      },
    ]);
  });

  it("does not treat marker lookalikes as list items", () => {
    for (const line of [
      "-sin espacio",
      "1.sin espacio",
      "1234. cuatro dígitos",
      "Paso 1. algo",
      "x1. a",
    ]) {
      assert.deepEqual(parseRichText(line), [{ kind: "paragraph", lines: [[t(line)]] }], line);
    }
  });

  it("requires the marker to cover the whole line (no match across Unicode line separators)", () => {
    for (const line of ["- a b", "1. a b"]) {
      assert.deepEqual(parseRichText(line), [{ kind: "paragraph", lines: [[t(line)]] }]);
    }
  });
});
