import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createAssistant } from "../../../src/features/assistant/application/assistant.ts";
import {
  AssistantError,
  type AssistantTransport,
  type Runtime,
  type SendInput,
} from "../../../src/features/assistant/application/ports.ts";
import type {
  Message,
  RunEvent,
  SessionSnapshot,
} from "../../../src/features/assistant/domain/models.ts";

const policy = { storefrontOrigin: "https://pequeverso.com", linkHosts: [] };
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const message = (id: string, role: Message["role"], content = id): Message => ({
  id,
  role,
  content,
  language: "es",
  createdAt: "2026-09-27T12:00:00Z",
  products: [],
  resources: [],
  links: [],
  sources: [],
  followUps: [],
  notices: [],
});

const snapshot = (messages: Message[] = [], max = 10): SessionSnapshot => ({
  csrfToken: "csrf",
  expiresAt: "2026-09-28T12:00:00Z",
  created: messages.length === 0,
  starters: ["¿Qué incluye?"],
  acceptsLocale: false,
  messages,
  availability: { status: "available" },
  limits: { maxMessageChars: max, messagesPerDay: 30 },
});

type Script = (
  input: SendInput,
  signal: AbortSignal,
  emit: (event: RunEvent) => void,
) => Promise<"terminal" | "eof">;

function setup(script: Script, overrides: Partial<AssistantTransport> = {}, max = 10) {
  const calls = {
    open: 0,
    locales: [] as string[],
    send: [] as SendInput[],
    cancel: [] as string[],
    delete: 0,
    timeouts: [] as number[],
    waits: [] as number[],
  };
  let ids = 0;
  const transport: AssistantTransport = {
    async openSession(_signal, locale) {
      calls.open++;
      calls.locales.push(locale);
      return snapshot([], max);
    },
    async deleteSession() {
      calls.delete++;
    },
    send(input, signal, onEvent) {
      calls.send.push(input);
      return script(input, signal, onEvent);
    },
    async cancelRun(runId) {
      calls.cancel.push(runId);
    },
    ...overrides,
  };
  const runtime: Runtime = {
    id: () => `key-${++ids}`,
    now: () => "2026-09-27T12:00:00Z",
    async wait(milliseconds) {
      calls.waits.push(milliseconds);
    },
    timeout(milliseconds) {
      calls.timeouts.push(milliseconds);
      return AbortSignal.timeout(60_000);
    },
  };
  const assistant = createAssistant(transport, runtime, {
    policy,
    locale: "es",
  });
  return { assistant, calls };
}

const answering: Script = async (_input, _signal, emit) => {
  emit({ type: "started", runId: "run_1", userMessage: message("q", "user") });
  emit({ type: "answer", message: message("a", "assistant", "Hola") });
  emit({ type: "completed" });
  return "terminal";
};

const hanging: Script = (_input, signal, emit) =>
  new Promise((_resolve, reject) => {
    emit({ type: "started", runId: "run_h", userMessage: null });
    signal.addEventListener("abort", () => reject(new Error("aborted")));
  });

async function opened(script: Script, overrides: Partial<AssistantTransport> = {}, max = 10) {
  const fixture = setup(script, overrides, max);
  fixture.assistant.start();
  await tick();
  return fixture;
}

describe("assistant controller: submitting", () => {
  it("accepts a question of exactly the limit and refuses one character more", async () => {
    const { assistant, calls } = await opened(answering, {}, 5);
    assert.equal(assistant.submit("123456"), false);
    assert.equal(assistant.submit("   "), false);
    assert.equal(assistant.submit("12345"), true);
    await tick();
    assert.equal(calls.send.length, 1);
  });

  it("shows the optimistic question at once, as a local user message", async () => {
    const { assistant } = await opened(() => new Promise<never>(() => undefined));
    assistant.submit(" hola ");
    const pending = assistant.getSnapshot().pending;
    assert.deepEqual(pending?.question, {
      id: "local-key-1",
      role: "user",
      content: "hola",
      language: null,
      createdAt: "2026-09-27T12:00:00Z",
      products: [],
      resources: [],
      links: [],
      sources: [],
      followUps: [],
      notices: [],
    });
    assert.deepEqual(pending?.turn, {
      key: "key-1",
      prompt: "hola",
      retry: false,
    });
  });

  it("refuses to submit while the session is not open or a run is active", async () => {
    const fixture = setup(hanging);
    assert.equal(fixture.assistant.submit("hola"), false, "still opening");
    fixture.assistant.start();
    await tick();
    assert.equal(fixture.assistant.submit("hola"), true);
    assert.equal(fixture.assistant.submit("otra"), false, "active run");
    assert.equal(fixture.calls.send.length, 1);
  });

  it("sends the visitor context only when it carries something, and drops unknown paths", async () => {
    const { assistant, calls } = await opened(answering);
    assistant.setContext({
      opened_path: "/grafismo-fonetico/",
      current_path: "/otra/" as never,
      presentation: "compact",
    });
    assistant.submit("uno");
    await tick();
    assert.deepEqual(calls.send[0]?.context, {
      opened_path: "/grafismo-fonetico/",
      current_path: null,
      presentation: "compact",
    });
    assistant.setContext(null);
    assistant.submit("dos");
    await tick();
    assert.equal("context" in (calls.send[1] ?? {}), false);
    assistant.setContext({
      opened_path: "/otra/" as never,
      current_path: null,
      presentation: null,
    });
    assistant.submit("tres");
    await tick();
    assert.equal("context" in (calls.send[2] ?? {}), false);
  });

  it("applies the page and locale in force when the question is sent", async () => {
    const { assistant, calls } = await opened(answering);
    assistant.setPage("support");
    assistant.setLocale("en");
    assistant.submit("hello");
    await tick();
    assert.deepEqual(calls.send[0], {
      content: "hello",
      page: "support",
      key: "key-1",
      locale: "en",
    });
  });
});

describe("assistant controller: run events", () => {
  it("accumulates streamed text and keeps it as the partial of a failed run", async () => {
    const script: Script = async (_i, _s, emit) => {
      emit({ type: "started", runId: "r", userMessage: message("q", "user") });
      emit({ type: "delta", text: "Ho" });
      emit({ type: "delta", text: "la" });
      assert.equal(assistantRef.current?.getSnapshot().pending?.draft, "Hola");
      emit({ type: "failed", code: "generation_failed", retryable: true });
      return "terminal";
    };
    const assistantRef: { current?: ReturnType<typeof setup>["assistant"] } = {};
    const fixture = setup(script);
    assistantRef.current = fixture.assistant;
    fixture.assistant.start();
    await tick();
    fixture.assistant.submit("hola");
    await tick();
    const state = fixture.assistant.getSnapshot();
    assert.equal(state.pending, null);
    assert.deepEqual(
      state.messages.map((m) => m.id),
      ["q"],
    );
    assert.deepEqual(state.outcome && { ...state.outcome, turn: undefined }, {
      kind: "failed",
      code: "generation_failed",
      retryable: true,
      partial: "Hola",
      turn: undefined,
    });
  });

  it("settles a cancelled event as a cancelled outcome", async () => {
    const script: Script = async (_i, _s, emit) => {
      emit({ type: "started", runId: "r", userMessage: null });
      emit({ type: "cancelled" });
      return "terminal";
    };
    const { assistant } = await opened(script);
    assistant.submit("hola");
    await tick();
    assert.equal(assistant.getSnapshot().outcome?.kind, "cancelled");
    assert.equal(assistant.getSnapshot().pending, null);
  });

  it("a completed event with no answer is an interruption, not a success", async () => {
    const script: Script = async (_i, _s, emit) => {
      emit({ type: "started", runId: "r", userMessage: null });
      emit({ type: "completed" });
      return "terminal";
    };
    const { assistant } = await opened(script);
    assistant.submit("hola");
    await tick();
    assert.equal(assistant.getSnapshot().outcome?.kind, "interrupted");
  });

  it("does not mark a terminal stream end as interrupted, but does at EOF", async () => {
    const terminal = await opened(answering);
    terminal.assistant.submit("hola");
    await tick();
    assert.equal(terminal.assistant.getSnapshot().outcome, null);

    const eof = await opened(async (_i, _s, emit) => {
      emit({ type: "started", runId: "r", userMessage: null });
      return "eof";
    });
    eof.assistant.submit("hola");
    await tick();
    assert.equal(eof.assistant.getSnapshot().outcome?.kind, "interrupted");
  });

  it("an answer followed by EOF loses nothing and leaves no outcome", async () => {
    const { assistant } = await opened(async (_i, _s, emit) => {
      emit({ type: "started", runId: "r", userMessage: null });
      emit({ type: "answer", message: message("a", "assistant") });
      return "eof";
    });
    assistant.submit("hola");
    await tick();
    const state = assistant.getSnapshot();
    assert.equal(state.pending, null);
    assert.equal(state.outcome, null);
    assert.deepEqual(
      state.messages.map((m) => m.id),
      ["local-key-1", "a"],
    );
  });

  it("a transport error after the run started is an interruption, not a refusal", async () => {
    const { assistant } = await opened(async (_i, _s, emit) => {
      emit({ type: "started", runId: "r", userMessage: null });
      throw new AssistantError("network", true);
    });
    assistant.submit("hola");
    await tick();
    assert.equal(assistant.getSnapshot().outcome?.kind, "interrupted");
    assert.equal(assistant.getSnapshot().refusal, null);
  });

  it("a transport error after an answer settled is also an interruption of nothing", async () => {
    const { assistant } = await opened(async (_i, _s, emit) => {
      emit({ type: "answer", message: message("a", "assistant") });
      throw new AssistantError("network", true);
    });
    assistant.submit("hola");
    await tick();
    const state = assistant.getSnapshot();
    assert.equal(state.pending, null);
    assert.equal(state.outcome, null);
    assert.equal(state.refusal, null);
  });
});

describe("assistant controller: refusals", () => {
  it("returns the question to the composer with the API's code", async () => {
    const { assistant } = await opened(async () => {
      throw new AssistantError("rate_limited", true);
    });
    assistant.submit("hola");
    await tick();
    const state = assistant.getSnapshot();
    assert.equal(state.refusal, "rate_limited");
    assert.equal(state.restore?.text, "hola");
    assert.equal(state.pending, null);
  });

  it("treats a non-assistant error as a network failure", async () => {
    const { assistant } = await opened(async () => {
      throw new TypeError("boom");
    });
    assistant.submit("hola");
    await tick();
    assert.equal(assistant.getSnapshot().refusal, "network");
  });

  it("does not retry an idempotency conflict on a fresh submit, nor reopen the session", async () => {
    const { assistant, calls } = await opened(async () => {
      throw new AssistantError("idempotency_conflict");
    });
    assistant.submit("hola");
    await tick();
    assert.equal(calls.send.length, 1);
    assert.equal(calls.open, 1);
    assert.equal(assistant.getSnapshot().refusal, "idempotency_conflict");
  });

  it("reopens the session after csrf_failed without the expired notice", async () => {
    const { assistant, calls } = await opened(async () => {
      throw new AssistantError("csrf_failed");
    });
    assistant.submit("hola");
    await tick();
    await tick();
    assert.equal(calls.open, 2);
    assert.equal(assistant.getSnapshot().session, "open");
    assert.notEqual(assistant.getSnapshot().notice, "expired");
    assert.equal(assistant.getSnapshot().refusal, "csrf_failed");
  });

  it("reopens after session_expired and flags the expired notice", async () => {
    const { assistant, calls } = await opened(async () => {
      throw new AssistantError("session_expired");
    });
    assistant.submit("hola");
    await tick();
    await tick();
    assert.equal(calls.open, 2);
    assert.equal(assistant.getSnapshot().notice, "expired");
  });

  it("does not reopen for other codes", async () => {
    for (const code of ["busy", "invalid_request", "origin_denied", "timeout"] as const) {
      const { assistant, calls } = await opened(async () => {
        throw new AssistantError(code);
      });
      assistant.submit("hola");
      await tick();
      assert.equal(calls.open, 1, code);
    }
  });

  it("resends under a fresh key once after an idempotency conflict on a replay", async () => {
    let attempt = 0;
    const script: Script = async (_i, _s, emit) => {
      attempt++;
      if (attempt === 1) {
        emit({ type: "started", runId: "r", userMessage: null });
        return "eof";
      }
      if (attempt === 2) throw new AssistantError("idempotency_conflict");
      if (attempt === 3) throw new AssistantError("idempotency_conflict");
      return "terminal";
    };
    const { assistant, calls } = await opened(script);
    assistant.submit("hola");
    await tick();
    assert.equal(assistant.retry(), true);
    await tick();
    assert.deepEqual(
      calls.send.map((s) => s.key),
      ["key-1", "key-1", "key-2"],
    );
    // The fresh attempt may not fall back again: its conflict is refused.
    assert.equal(assistant.getSnapshot().refusal, "idempotency_conflict");
    assert.equal(calls.send.length, 3);
  });
});

describe("assistant controller: retry", () => {
  const failing: Script = async (_i, _s, emit) => {
    emit({ type: "started", runId: "r", userMessage: null });
    emit({ type: "failed", code: "provider_unavailable", retryable: true });
    return "terminal";
  };

  it("does nothing without an outcome or during a run", async () => {
    const idle = await opened(answering);
    assert.equal(idle.assistant.retry(), false);
    const busy = await opened(hanging);
    busy.assistant.submit("hola");
    assert.equal(busy.assistant.retry(), false);
  });

  it("starts afresh after a failure with a new key and the current page, locale and context", async () => {
    const { assistant, calls } = await opened(failing);
    assistant.submit("hola");
    await tick();
    assistant.setPage("product");
    assistant.setLocale("en");
    assistant.setContext({
      opened_path: "/",
      current_path: null,
      presentation: null,
    });
    assert.equal(assistant.retry(), true);
    await tick();
    assert.deepEqual(calls.send[1], {
      content: "hola",
      page: "product",
      key: "key-2",
      locale: "en",
      context: { opened_path: "/", current_path: null, presentation: null },
    });
  });

  it("a retry without context sends none", async () => {
    const { assistant, calls } = await opened(failing);
    assistant.submit("hola");
    await tick();
    assistant.retry();
    await tick();
    assert.equal("context" in (calls.send[1] ?? {}), false);
  });

  it("replays an interrupted request byte for byte under the same key", async () => {
    const { assistant, calls } = await opened(async (_i, _s, emit) => {
      emit({ type: "started", runId: "r", userMessage: null });
      return "eof";
    });
    assistant.setPage("home");
    assistant.setContext({
      opened_path: "/",
      current_path: null,
      presentation: null,
    });
    assistant.submit("hola");
    await tick();
    assistant.setPage("support");
    assistant.setContext(null);
    assistant.retry();
    await tick();
    assert.deepEqual(calls.send[1], calls.send[0]);
  });

  it("is refused while the assistant is unavailable", async () => {
    const { assistant } = await opened(async (_i, _s, emit) => {
      emit({ type: "started", runId: "r", userMessage: null });
      emit({ type: "delta", text: "x" });
      emit({ type: "failed", code: "budget_exhausted", retryable: false });
      return "terminal";
    });
    assistant.submit("hola");
    await tick();
    assert.equal(assistant.getSnapshot().availability.status, "unavailable");
    assert.equal(assistant.retry(), false);
  });
});

describe("assistant controller: stopping", () => {
  it("does nothing without a run, and twice only cancels once", async () => {
    const idle = await opened(answering);
    idle.assistant.stop();
    assert.equal(idle.calls.cancel.length, 0);

    const { assistant, calls } = await opened(hanging);
    assistant.submit("hola");
    assistant.stop();
    assistant.stop();
    await tick();
    assert.deepEqual(calls.cancel, ["run_h"]);
    assert.equal(assistant.getSnapshot().pending?.stopping ?? true, true);
  });

  it("gives the cancellation five seconds, then waits 250 ms before releasing the stream", async () => {
    const { assistant, calls } = await opened(hanging);
    assistant.submit("hola");
    assistant.stop();
    await tick();
    await tick();
    assert.deepEqual(calls.timeouts, [5000]);
    assert.deepEqual(calls.waits, [250]);
    assert.equal(assistant.getSnapshot().outcome?.kind, "cancelled");
  });

  it("is best effort: a failing cancel request still releases the stream", async () => {
    const { assistant } = await opened(hanging, {
      async cancelRun() {
        throw new AssistantError("network");
      },
    });
    assistant.submit("hola");
    assistant.stop();
    await tick();
    await tick();
    assert.equal(assistant.getSnapshot().outcome?.kind, "cancelled");
  });

  it("does not release a stream that already settled", async () => {
    let release: () => void = () => undefined;
    const script: Script = (_i, _s, emit) =>
      new Promise((resolve) => {
        emit({ type: "started", runId: "r", userMessage: null });
        release = () => {
          emit({ type: "cancelled" });
          resolve("terminal");
        };
      });
    const { assistant, calls } = await opened(script, {
      async cancelRun(runId) {
        calls.cancel.push(runId);
        release();
      },
    });
    assistant.submit("hola");
    assistant.stop();
    await tick();
    await tick();
    assert.deepEqual(calls.waits, [], "settled by the stream itself: no extra wait");
    assert.equal(assistant.getSnapshot().outcome?.kind, "cancelled");
  });

  it("stop after the answer arrived is ignored", async () => {
    let finish: () => void = () => undefined;
    const script: Script = (_i, _s, emit) =>
      new Promise((resolve) => {
        emit({ type: "started", runId: "r", userMessage: null });
        emit({ type: "answer", message: message("a", "assistant") });
        finish = () => resolve("terminal");
      });
    const { assistant, calls } = await opened(script);
    assistant.submit("hola");
    assistant.stop();
    assert.deepEqual(calls.cancel, []);
    finish();
    await tick();
  });
});

describe("assistant controller: clear and reconnect", () => {
  const withHistory = (overrides: Partial<AssistantTransport> = {}) => opened(answering, overrides);

  it("deletes the session, empties the transcript and opens a fresh one", async () => {
    const { assistant, calls } = await withHistory();
    assistant.submit("hola");
    await tick();
    await assistant.clear();
    assert.equal(calls.delete, 1);
    assert.equal(calls.open, 2);
    assert.deepEqual(assistant.getSnapshot().messages, []);
    assert.equal(assistant.getSnapshot().clearing, false);
    assert.equal(assistant.getSnapshot().refusal, null);
  });

  it("treats an already-expired session as cleared", async () => {
    const { assistant, calls } = await withHistory({
      async deleteSession() {
        throw new AssistantError("session_expired");
      },
    });
    await assistant.clear();
    assert.equal(calls.open, 2);
    assert.equal(assistant.getSnapshot().clearing, false);
    assert.equal(assistant.getSnapshot().refusal, null);
  });

  it("reports any other failure and keeps the conversation", async () => {
    const { assistant, calls } = await withHistory({
      async deleteSession() {
        throw new AssistantError("busy");
      },
    });
    assistant.submit("hola");
    await tick();
    await assistant.clear();
    assert.equal(calls.open, 1);
    assert.equal(assistant.getSnapshot().refusal, "network");
    assert.equal(assistant.getSnapshot().clearing, false);
    assert.equal(assistant.getSnapshot().messages.length, 2);
  });

  it("is ignored during a run, while clearing, and before the session is open", async () => {
    const busy = await opened(hanging);
    busy.assistant.submit("hola");
    await busy.assistant.clear();
    assert.equal(busy.calls.delete, 0);

    const closed = setup(answering);
    await closed.assistant.clear();
    assert.equal(closed.calls.delete, 0);

    let release: () => void = () => undefined;
    const slow = await opened(answering, {
      deleteSession: () => new Promise<void>((resolve) => (release = resolve)),
    });
    const first = slow.assistant.clear();
    await slow.assistant.clear();
    release();
    await first;
    assert.equal(slow.calls.open, 2);
  });

  it("does nothing if disposed while deleting", async () => {
    let fail: (error: unknown) => void = () => undefined;
    const { assistant, calls } = await opened(answering, {
      deleteSession: () => new Promise<void>((_resolve, reject) => (fail = reject)),
    });
    const clearing = assistant.clear();
    assistant.dispose();
    fail(new AssistantError("busy"));
    await clearing;
    assert.equal(calls.open, 1);
    assert.equal(assistant.getSnapshot().refusal, null);
  });

  it("reconnect reopens a failed session, once, and not during a run", async () => {
    let fail = true;
    const failed = setup(answering, {
      async openSession() {
        if (fail) throw new AssistantError("network", true);
        return snapshot();
      },
    });
    failed.assistant.start();
    await tick();
    assert.equal(failed.assistant.getSnapshot().session, "failed");
    assert.equal(failed.assistant.getSnapshot().sessionError, "network");
    fail = false;
    failed.assistant.reconnect();
    await tick();
    assert.equal(failed.assistant.getSnapshot().session, "open");

    const busy = await opened(hanging);
    busy.assistant.submit("hola");
    busy.assistant.reconnect();
    await tick();
    assert.equal(busy.calls.open, 1);
  });

  it("reconnect while a session is opening shares that request", async () => {
    const { assistant, calls } = setup(answering);
    assistant.start();
    assistant.reconnect();
    await tick();
    assert.equal(calls.open, 1);
  });

  it("opens with the current interface language", async () => {
    const { assistant, calls } = setup(answering);
    assistant.setLocale("en");
    assistant.start();
    await tick();
    assert.deepEqual(calls.locales, ["en"]);
  });

  it("an unknown error opening the session is a network failure", async () => {
    const { assistant } = setup(answering, {
      async openSession() {
        throw new Error("down");
      },
    });
    assistant.start();
    await tick();
    assert.equal(assistant.getSnapshot().sessionError, "network");
  });
});

describe("assistant controller: store contract", () => {
  it("notifies subscribers on change only, and stops after unsubscribe", async () => {
    const { assistant } = setup(answering);
    let notified = 0;
    const unsubscribe = assistant.subscribe(() => notified++);
    assistant.start();
    await tick();
    const afterOpen = notified;
    assert.ok(afterOpen >= 1);
    assistant.start();
    assert.equal(notified, afterOpen, "an already open session changes nothing");
    unsubscribe();
    assistant.submit("hola");
    await tick();
    assert.equal(notified, afterOpen);
  });

  it("dismiss clears an outcome", async () => {
    const { assistant } = await opened(async (_i, _s, emit) => {
      emit({ type: "started", runId: "r", userMessage: null });
      return "eof";
    });
    assistant.submit("hola");
    await tick();
    assert.ok(assistant.getSnapshot().outcome);
    assistant.dismiss();
    assert.equal(assistant.getSnapshot().outcome, null);
  });

  it("restarts cleanly after dispose and ignores late results of the old session", async () => {
    let resolveOld: (value: SessionSnapshot) => void = () => undefined;
    let calls = 0;
    const { assistant } = setup(answering, {
      openSession() {
        calls++;
        if (calls === 1) return new Promise<SessionSnapshot>((resolve) => (resolveOld = resolve));
        return Promise.resolve(snapshot([message("fresh", "assistant")]));
      },
    });
    assistant.start();
    assistant.dispose();
    resolveOld(snapshot([message("stale", "assistant")]));
    await tick();
    assert.equal(assistant.getSnapshot().messages.length, 0);
    assistant.start();
    await tick();
    assert.deepEqual(
      assistant.getSnapshot().messages.map((m) => m.id),
      ["fresh"],
    );
    assert.equal(calls, 2);
  });

  it("start on an already open session issues no request", async () => {
    const { assistant, calls } = await opened(answering);
    assistant.start();
    await tick();
    assert.equal(calls.open, 1);
  });

  it("applies the link policy to restored and streamed messages", async () => {
    const bad: Message = {
      ...message("a", "assistant"),
      links: [{ id: "l", label: "x", url: "https://evil.example/" }],
    };
    const restored = setup(answering, {
      async openSession() {
        return snapshot([bad]);
      },
    });
    restored.assistant.start();
    await tick();
    assert.deepEqual(restored.assistant.getSnapshot().messages[0]?.links, []);

    const streamed = await opened(async (_i, _s, emit) => {
      emit({
        type: "started",
        runId: "r",
        userMessage: { ...bad, id: "q", role: "user" },
      });
      emit({ type: "answer", message: bad });
      emit({ type: "completed" });
      return "terminal";
    });
    streamed.assistant.submit("hola");
    await tick();
    for (const m of streamed.assistant.getSnapshot().messages) assert.deepEqual(m.links, []);
  });
});
