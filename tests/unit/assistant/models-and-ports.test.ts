import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { AssistantError } from "../../../src/features/assistant/application/ports.ts";
import { ERROR_CODES } from "../../../src/features/assistant/domain/models.ts";

const documented = Object.keys(
  JSON.parse(readFileSync("contracts/assistant-api/examples/errors.json", "utf8")) as object,
);

describe("assistant error codes", () => {
  it("are the API's documented codes plus not_found and the two transport-level ones, each once", () => {
    assert.deepEqual(
      [...ERROR_CODES].sort(),
      [...documented, "not_found", "network", "protocol"].sort(),
    );
    assert.equal(new Set(ERROR_CODES).size, ERROR_CODES.length);
  });

  it("are non-empty lowercase snake_case identifiers", () => {
    for (const code of ERROR_CODES) assert.match(code, /^[a-z]+(_[a-z]+)*$/);
  });
});

describe("AssistantError", () => {
  it("carries the code as name-tagged message and is not retryable by default", () => {
    const error = new AssistantError("busy");
    assert.ok(error instanceof Error);
    assert.equal(error.name, "AssistantError");
    assert.equal(error.message, "busy");
    assert.equal(error.code, "busy");
    assert.equal(error.retryable, false);
  });

  it("keeps the API's retryable classification when given", () => {
    const error = new AssistantError("timeout", true);
    assert.equal(error.code, "timeout");
    assert.equal(error.retryable, true);
  });
});
