import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createHttpTransport } from "../../../src/features/assistant/adapters/http.ts";
import {
  PROGRESS_PHASES,
  readSse,
  StreamProtocolError,
  validateEvent,
} from "../../../src/features/assistant/adapters/sse.ts";

// Verbatim copies of the published contract 1.7 examples and invalid fixtures
// (pequeverso-assistant-api 56a15dc: contracts/examples/run-progress, tests/fixtures/contracts).
const fixture = (dir: string, file: string): unknown =>
  JSON.parse(readFileSync(new URL(`./fixtures/${dir}/${file}`, import.meta.url), "utf8"));
const files = (dir: string) => readdirSync(new URL(`./fixtures/${dir}`, import.meta.url)).sort();

const frame = (event: Record<string, unknown>) =>
  `event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`;
const body = (...frames: string[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (const text of frames) controller.enqueue(new TextEncoder().encode(text));
      controller.close();
    },
  });
const base = (type: string, sequence: number) => ({
  type,
  schema_version: "1",
  run_id: "run_0001",
  sequence,
  timestamp: "2026-11-14T12:00:00Z",
});

describe("run.progress (contract 1.7, opt-in)", () => {
  it("accepts every published progress example and names its phase", () => {
    const names = files("run-progress").map((file) => file.replace(/\.json$/, ""));
    assert.deepEqual(names.sort(), [...PROGRESS_PHASES].sort());
    for (const file of files("run-progress")) {
      const example = fixture("run-progress", file) as Record<string, unknown>;
      const event = validateEvent(example, "run.progress");
      assert.equal(event.type, "run.progress");
      assert.equal(event.type === "run.progress" && event.phase, file.replace(/\.json$/, ""));
    }
  });

  it("keeps sources_found when it is a non-negative integer and refuses anything else", () => {
    const ok = validateEvent(
      { ...base("run.progress", 3), phase: "reading", sources_found: 2 },
      "run.progress",
    );
    assert.equal(ok.type === "run.progress" && ok.sourcesFound, 2);
    for (const sources of [-1, 1.5, "2", null]) {
      assert.throws(
        () =>
          validateEvent(
            { ...base("run.progress", 3), phase: "reading", sources_found: sources },
            "run.progress",
          ),
        StreamProtocolError,
        String(sources),
      );
    }
  });

  it("refuses the published invalid fixtures", () => {
    for (const file of files("run-progress-invalid")) {
      assert.throws(
        () => validateEvent(fixture("run-progress-invalid", file), "run.progress"),
        StreamProtocolError,
        file,
      );
    }
  });

  it("flows through the reader in order without ending the stream, and the transport drops it", async () => {
    const stream = () =>
      body(
        frame({ ...base("run.started", 0), user_message: null }),
        frame({ ...base("run.progress", 1), phase: "understanding" }),
        frame({ ...base("run.progress", 2), phase: "writing" }),
        frame({ ...base("message.delta", 3), text: "Hola" }),
        frame(base("run.completed", 4)),
      );
    const types: string[] = [];
    assert.equal(await readSse(stream(), (event) => types.push(event.type)), true);
    assert.deepEqual(types, [
      "run.started",
      "run.progress",
      "run.progress",
      "message.delta",
      "run.completed",
    ]);

    // Out-of-order progress is still a protocol error: ordering rules apply to every event.
    await assert.rejects(
      readSse(
        body(
          frame({ ...base("run.started", 0), user_message: null }),
          frame({ ...base("run.progress", 0), phase: "writing" }),
        ),
        () => {},
      ),
      StreamProtocolError,
    );

    const session = JSON.parse(
      readFileSync(
        new URL("../../../contracts/assistant-api/examples/session.created.json", import.meta.url),
        "utf8",
      ),
    );
    const fetcher: typeof fetch = async (path) =>
      String(path).endsWith("/session")
        ? new Response(JSON.stringify(session), { headers: { "content-type": "application/json" } })
        : new Response(stream(), { headers: { "content-type": "text/event-stream" } });
    const transport = createHttpTransport("https://api.example", fetcher);
    await transport.openSession(new AbortController().signal, "en");
    const run: string[] = [];
    const result = await transport.send(
      { content: "Hi", page: null, key: "profile-key-001", locale: "en" },
      new AbortController().signal,
      (event) => run.push(event.type),
    );
    assert.equal(result, "terminal");
    assert.deepEqual(run, ["started", "delta", "completed"]);
  });
});
