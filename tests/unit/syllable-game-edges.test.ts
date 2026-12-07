import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { press, slotTexts, tileOrder } from "../../src/features/playground/domain/syllable-game.ts";

describe("tile order is the same everywhere (SSR = client)", () => {
  it("is pinned for known words, so the order never drifts between releases", () => {
    const pinned: [number, string, number[]][] = [
      [2, "mama", [0, 1]],
      [2, "pato", [1, 0]],
      [2, "sapo", [0, 1]],
      [2, "luna", [1, 0]],
      [3, "mariposa", [1, 2, 0]],
      [4, "elefante", [2, 0, 3, 1]],
      [5, "abcde", [1, 3, 2, 0, 4]],
      [6, "hipopotamo", [3, 5, 4, 2, 0, 1]],
    ];
    for (const [count, key, expected] of pinned)
      assert.deepEqual(tileOrder(count, key), expected, key);
  });

  it("is a permutation for every length and different keys give different orders", () => {
    const seen = new Set<string>();
    for (let count = 0; count <= 8; count += 1) {
      const order = tileOrder(count, `word-${count}`);
      assert.deepEqual(
        [...order].sort((a, b) => a - b),
        Array.from({ length: count }, (_, index) => index),
      );
    }
    for (let index = 0; index < 30; index += 1) seen.add(tileOrder(5, `key${index}`).join(""));
    assert.ok(seen.size > 10, `only ${seen.size} distinct orders`);
  });

  it("never shows the solved order for three or more syllables, even when the shuffle lands on it", () => {
    // These keys shuffle to the identity before the guard rotates the tiles by one.
    assert.deepEqual(tileOrder(3, "w9"), [1, 2, 0]);
    assert.deepEqual(tileOrder(3, "w10"), [1, 2, 0]);
    assert.deepEqual(tileOrder(4, "w25"), [1, 2, 3, 0]);
    assert.deepEqual(tileOrder(4, "w66"), [1, 2, 3, 0]);
  });

  it("keeps a partly ordered shuffle as it is (only a fully solved order is rotated)", () => {
    // "k1" gives 1,0,2: tile 2 is in place but the order is not solved.
    assert.deepEqual(tileOrder(3, "k1"), [1, 0, 2]);
    assert.deepEqual(tileOrder(3, "k4"), [0, 2, 1]);
  });

  it("returns the trivial order for fewer than two syllables", () => {
    assert.deepEqual(tileOrder(0, "x"), []);
    assert.deepEqual(tileOrder(1, "x"), [0]);
  });
});

describe("slotTexts", () => {
  it("keeps the capitalization and accents printed in the word when the lengths add up", () => {
    assert.deepEqual(slotTexts("León", ["le", "ón"]), ["Le", "ón"]);
    assert.deepEqual(slotTexts("PATO", ["pa", "to"]), ["PA", "TO"]);
    assert.deepEqual(slotTexts("", []), []);
  });

  it("lower-cases the syllables when they do not add up to the word", () => {
    assert.deepEqual(slotTexts("Abc", ["A", "B"]), ["a", "b"]);
    assert.deepEqual(slotTexts("Ab", ["A", "BC"]), ["a", "bc"]);
    assert.deepEqual(slotTexts("Sol", []), []);
  });
});

describe("press", () => {
  const word = ["pa", "to"];

  it("ignores presses once the word is complete, whatever the tile", () => {
    assert.equal(press(word, 2, 0), "ignored");
    assert.equal(press(word, 2, 1), "ignored");
    assert.equal(press(word, 3, 0), "ignored");
  });

  it("ignores used tiles and tiles that do not exist", () => {
    assert.equal(press(word, 0, 0, new Set([0])), "ignored");
    assert.equal(press(word, 0, 5), "ignored");
    assert.equal(press(word, 0, -1), "ignored");
    assert.equal(press([], 0, 0), "ignored");
  });

  it("answers correct, wrong and done", () => {
    assert.equal(press(word, 0, 0), "correct");
    assert.equal(press(word, 0, 1), "wrong");
    assert.equal(press(word, 1, 1), "done");
    assert.equal(press(word, 1, 0), "wrong");
    assert.equal(press(["pa", "pa"], 0, 1), "correct", "repeated syllables are interchangeable");
  });
});
