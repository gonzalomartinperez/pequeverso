import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createAssistant } from "../../../src/features/assistant/application/assistant.ts";
import {
  AssistantError,
  type AssistantTransport,
  type Runtime,
  type SendInput,
  type StreamEnd,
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

const snapshot = (messages: Message[] = []): SessionSnapshot => ({
  csrfToken: "csrf",
  expiresAt: "2026-09-28T12:00:00Z",
  created: messages.length === 0,
  starters: [],
  acceptsLocale: false,
  messages,
  availability: { status: "available" },
  limits: { maxMessageChars: 100, messagesPerDay: 30 },
});

type Emit = (event: RunEvent) => void;
type Script = (input: SendInput, signal: AbortSignal, emit: Emit) => Promise<StreamEnd>;

function fixture(script: Script, overrides: Partial<AssistantTransport> = {}) {
  const calls = {
    open: 0,
    send: [] as SendInput[],
    cancel: [] as string[],
    waits: [] as number[],
  };
  let ids = 0;
  const transport: AssistantTransport = {
    async openSession() {
      calls.open++;
      return snapshot();
    },
    async deleteSession() {},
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
    timeout: () => AbortSignal.timeout(60_000),
  };
  const assistant = createAssistant(transport, runtime, {
    policy,
    locale: "es",
  });
  return { assistant, calls, transport, runtime };
}

async function opened(script: Script, overrides: Partial<AssistantTransport> = {}) {
  const made = fixture(script, overrides);
  made.assistant.start();
  await tick();
  return made;
}

const started = (runId = "run_1"): RunEvent => ({
  type: "started",
  runId,
  userMessage: null,
});

/** A stream that emits `events`, then stays open until the test finishes it. */
function openStream(...events: RunEvent[]) {
  let finish: (end: StreamEnd) => void = () => undefined;
  let emit: Emit = () => undefined;
  const script: Script = (_input, _signal, onEvent) =>
    new Promise((resolve) => {
      emit = onEvent;
      for (const event of events) onEvent(event);
      finish = resolve;
    });
  return {
    script,
    finish: (end: StreamEnd = "terminal") => finish(end),
    emit: (e: RunEvent) => emit(e),
  };
}

describe("store notifications", () => {
  it("does not notify for events that change nothing", async () => {
    const stream = openStream(started(), {
      type: "answer",
      message: message("a", "assistant"),
    });
    const { assistant } = await opened(stream.script);
    let notified = 0;
    assistant.subscribe(() => notified++);
    assistant.submit("hola");
    const afterSubmit = notified;
    assert.ok(afterSubmit > 0);
    // The answer already settled the run: a late delta is ignored and nobody is woken up.
    stream.emit({ type: "delta", text: "tarde" });
    assert.equal(notified, afterSubmit);
    stream.finish();
    await tick();
  });

  it("drops results that arrive after dispose", async () => {
    let finishDelete: () => void = () => undefined;
    const { assistant } = await opened(openStream().script, {
      deleteSession: () => new Promise<void>((resolve) => (finishDelete = resolve)),
    });
    const before = assistant.getSnapshot();
    let notified = 0;
    assistant.subscribe(() => notified++);
    const clearing = assistant.clear();
    assert.equal(notified, 1);
    assistant.dispose();
    finishDelete();
    await clearing;
    assert.equal(notified, 1, "no event is applied once disposed");
    assert.equal(assistant.getSnapshot().clearing, true);
    assert.notEqual(assistant.getSnapshot(), before);
  });
});

describe("opening the session", () => {
  it("shows no expired notice after a plain start, reconnect or clear", async () => {
    let fail = true;
    const { assistant } = fixture(openStream().script, {
      async openSession() {
        if (fail) throw new AssistantError("network");
        return snapshot();
      },
    });
    assistant.start();
    await tick();
    assert.equal(assistant.getSnapshot().session, "failed");
    fail = false;
    assistant.reconnect();
    await tick();
    assert.equal(assistant.getSnapshot().session, "open");
    assert.equal(assistant.getSnapshot().notice, null);
    await assistant.clear();
    assert.equal(assistant.getSnapshot().notice, null);
  });

  it("shares the request when a subscriber reconnects while a failure is being applied", async () => {
    let opens = 0;
    const { assistant } = fixture(openStream().script, {
      async openSession() {
        opens++;
        throw new AssistantError("network");
      },
    });
    let reconnected = false;
    assistant.subscribe(() => {
      if (assistant.getSnapshot().session === "failed" && !reconnected) {
        reconnected = true;
        assistant.reconnect();
      }
    });
    assistant.start();
    await tick();
    await tick();
    assert.equal(reconnected, true);
    assert.equal(opens, 1);
  });

  it("ignores a late snapshot and a late failure of a disposed session", async () => {
    const pending: {
      ok: (s: SessionSnapshot) => void;
      fail: (e: Error) => void;
    }[] = [];
    const { assistant } = fixture(openStream().script, {
      openSession: () =>
        new Promise<SessionSnapshot>((ok, fail) => {
          pending.push({ ok, fail });
        }),
    });
    assistant.start();
    assistant.dispose();
    assistant.start();
    assert.equal(pending.length, 2);
    pending[1]?.ok(snapshot([message("fresh", "assistant")]));
    await tick();
    pending[0]?.ok(snapshot([message("stale", "assistant")]));
    await tick();
    assert.deepEqual(
      assistant.getSnapshot().messages.map((m) => m.id),
      ["fresh"],
    );
    pending[0]?.fail(new AssistantError("network"));
    await tick();
    assert.equal(assistant.getSnapshot().session, "open");
  });

  it("a late failure of a disposed session does not break the new one", async () => {
    const pending: {
      fail: (e: Error) => void;
      ok: (s: SessionSnapshot) => void;
    }[] = [];
    const { assistant } = fixture(openStream().script, {
      openSession: () =>
        new Promise<SessionSnapshot>((ok, fail) => {
          pending.push({ ok, fail });
        }),
    });
    assistant.start();
    assistant.dispose();
    assistant.start();
    pending[1]?.ok(snapshot());
    await tick();
    pending[0]?.fail(new AssistantError("assistant_disabled"));
    await tick();
    assert.equal(assistant.getSnapshot().session, "open");
    assert.deepEqual(assistant.getSnapshot().availability, {
      status: "available",
    });
  });
});

describe("a settled run cannot be stopped", () => {
  for (const terminal of [
    { type: "completed" },
    { type: "failed", code: "network", retryable: true },
    { type: "cancelled" },
  ] as const) {
    it(`after its ${terminal.type} event`, async () => {
      const stream = openStream(started(), terminal);
      const { assistant, calls } = await opened(stream.script);
      assistant.submit("hola");
      assistant.stop();
      await tick();
      await tick();
      assert.deepEqual(calls.cancel, []);
      assert.deepEqual(calls.waits, []);
      stream.finish();
      await tick();
    });
  }
});

describe("how a run ends", () => {
  it("a terminal stream end without a terminal event is not an interruption", async () => {
    const { assistant } = await opened(async (_i, _s, emit) => {
      emit(started());
      return "terminal";
    });
    assistant.submit("hola");
    await tick();
    assert.equal(assistant.getSnapshot().outcome, null);
  });

  it("an end at EOF without a terminal event is an interruption", async () => {
    const { assistant } = await opened(async (_i, _s, emit) => {
      emit(started());
      return "eof";
    });
    assistant.submit("hola");
    await tick();
    assert.equal(assistant.getSnapshot().outcome?.kind, "interrupted");
  });

  it("only an idempotency conflict on a replay is resent under a fresh key", async () => {
    let attempt = 0;
    const { assistant, calls } = await opened(async (_i, _s, emit) => {
      attempt++;
      if (attempt === 1) {
        emit(started());
        return "eof";
      }
      throw new AssistantError("network");
    });
    assistant.submit("hola");
    await tick();
    assert.equal(assistant.getSnapshot().outcome?.kind, "interrupted");
    // The replay fails with something other than a conflict: refused once, never resent.
    assistant.retry();
    await tick();
    assert.equal(calls.send.length, 2);
    assert.equal(assistant.getSnapshot().refusal, "network");
  });

  it("a first submit failing with a conflict is refused, not resent", async () => {
    const { assistant, calls } = await opened(async () => {
      throw new AssistantError("idempotency_conflict");
    });
    assistant.submit("hola");
    await tick();
    assert.equal(calls.send.length, 1);
    assert.equal(assistant.getSnapshot().refusal, "idempotency_conflict");
  });

  it("a retried question replaces the stored one instead of duplicating it", async () => {
    let attempt = 0;
    const { assistant } = await opened(async (_i, _s, emit) => {
      attempt++;
      emit({
        type: "started",
        runId: `r${attempt}`,
        userMessage: message(`q${attempt}`, "user"),
      });
      if (attempt === 1) {
        emit({ type: "failed", code: "network", retryable: true });
        return "terminal";
      }
      emit({ type: "answer", message: message("a", "assistant") });
      emit({ type: "completed" });
      return "terminal";
    });
    assistant.submit("hola");
    await tick();
    assert.deepEqual(
      assistant.getSnapshot().messages.map((m) => m.id),
      ["q1"],
    );
    assistant.retry();
    await tick();
    assert.deepEqual(
      assistant.getSnapshot().messages.map((m) => m.id),
      ["q2", "a"],
    );
  });
});

describe("superseded runs", () => {
  it("ignores late events of an earlier attempt that shares the replayed key", async () => {
    const leaks: Emit[] = [];
    let attempt = 0;
    const second = openStream(started("r2"));
    const { assistant } = await opened((input, signal, emit) => {
      attempt++;
      if (attempt === 1) {
        leaks.push(emit);
        emit(started("r1"));
        return Promise.resolve("eof");
      }
      return second.script(input, signal, emit);
    });
    assistant.submit("hola");
    await tick();
    assert.equal(assistant.getSnapshot().outcome?.kind, "interrupted");
    assistant.retry();
    await tick();
    assert.equal(assistant.getSnapshot().pending?.runId, "r2");
    leaks[0]?.({ type: "delta", text: "viejo" });
    assert.equal(assistant.getSnapshot().pending?.draft, "");
    second.emit({ type: "delta", text: "nuevo" });
    assert.equal(assistant.getSnapshot().pending?.draft, "nuevo");
    second.finish();
    await tick();
  });

  it("ignores events of a stopped run", async () => {
    const stream = openStream();
    const { assistant } = await opened(stream.script);
    assistant.submit("hola");
    assistant.stop();
    assert.equal(assistant.getSnapshot().pending?.stopping, true);
    stream.emit(started("late"));
    stream.emit({ type: "answer", message: message("a", "assistant") });
    assert.equal(assistant.getSnapshot().pending?.runId ?? null, null);
    assert.equal(assistant.getSnapshot().pending?.answered ?? false, false);
  });

  it("a late session_expired of a disposed run does not reopen the new session", async () => {
    let rejectOld: (error: Error) => void = () => undefined;
    let attempt = 0;
    const second = openStream(started("r2"));
    const { assistant, calls } = await opened((input, signal, emit) => {
      attempt++;
      if (attempt === 1)
        return new Promise<StreamEnd>((_resolve, reject) => {
          rejectOld = reject;
        });
      return second.script(input, signal, emit);
    });
    assistant.submit("hola");
    assistant.dispose();
    assistant.start();
    await tick();
    assistant.submit("otra");
    await tick();
    assert.equal(assistant.getSnapshot().pending?.runId, "r2");
    const opens = calls.open;
    rejectOld(new AssistantError("session_expired"));
    await tick();
    assert.equal(calls.open, opens);
    assert.equal(assistant.getSnapshot().session, "open");
    assert.equal(assistant.getSnapshot().pending?.runId, "r2");
    assert.equal(assistant.reconnect(), undefined);
    assert.equal(calls.open, opens, "the live run is still tracked");
    second.finish();
    await tick();
  });
});

describe("cancellation", () => {
  it("bounds the cancel request by the grace timeout and by the lifetime", async () => {
    const signals: AbortSignal[] = [];
    const grace = new AbortController();
    const made = fixture(openStream(started()).script, {
      cancelRun: (_runId, signal) => {
        signals.push(signal);
        return new Promise<void>(() => undefined);
      },
    });
    const runtime: Runtime = { ...made.runtime, timeout: () => grace.signal };
    const assistant = createAssistant(made.transport, runtime, {
      policy,
      locale: "es",
    });
    assistant.start();
    await tick();
    assistant.submit("hola");
    assistant.stop();
    await tick();
    assert.equal(signals.length, 1);
    assert.equal(signals[0]?.aborted, false);
    grace.abort();
    assert.equal(signals[0]?.aborted, true);
  });

  it("aborts the cancel request when the controller is disposed", async () => {
    const signals: AbortSignal[] = [];
    const { assistant } = await opened(openStream(started()).script, {
      cancelRun: (_runId, signal) => {
        signals.push(signal);
        return new Promise<void>(() => undefined);
      },
    });
    assistant.submit("hola");
    assistant.stop();
    await tick();
    assert.equal(signals[0]?.aborted, false);
    assistant.dispose();
    assert.equal(signals[0]?.aborted, true);
  });

  it("does not wait after cancelling when the run settled meanwhile or the controller is gone", async () => {
    const settled = openStream(started());
    const first = await opened(settled.script, {
      async cancelRun() {
        settled.emit({ type: "cancelled" });
      },
    });
    first.assistant.submit("hola");
    first.assistant.stop();
    await tick();
    await tick();
    assert.deepEqual(first.calls.waits, []);
    settled.finish();
    await tick();

    let release: () => void = () => undefined;
    const second = await opened(openStream(started()).script, {
      cancelRun: () => new Promise<void>((resolve) => (release = resolve)),
    });
    second.assistant.submit("hola");
    second.assistant.stop();
    await tick();
    second.assistant.dispose();
    release();
    await tick();
    await tick();
    assert.deepEqual(second.calls.waits, []);
  });

  it("keeps the stream open when the run settles during the 250 ms wait", async () => {
    const stream = openStream(started());
    const made = fixture(stream.script);
    let seen: AbortSignal | null = null;
    const runtime: Runtime = {
      ...made.runtime,
      async wait() {
        stream.emit({ type: "answer", message: message("a", "assistant") });
      },
    };
    const transport: AssistantTransport = {
      ...made.transport,
      send(input, signal, onEvent) {
        seen = signal;
        return stream.script(input, signal, onEvent);
      },
    };
    const assistant = createAssistant(transport, runtime, {
      policy,
      locale: "es",
    });
    assistant.start();
    await tick();
    assistant.submit("hola");
    assistant.stop();
    await tick();
    await tick();
    assert.equal((seen as AbortSignal | null)?.aborted, false);
    assert.equal(assistant.getSnapshot().pending?.answered, true);
    stream.finish();
    await tick();
  });
});

describe("clear and reconnect edge cases", () => {
  it("does not reopen when the session expired but the controller was disposed meanwhile", async () => {
    let fail: (error: Error) => void = () => undefined;
    const { assistant, calls } = await opened(openStream().script, {
      deleteSession: () => new Promise<void>((_ok, reject) => (fail = reject)),
    });
    const clearing = assistant.clear();
    assistant.dispose();
    fail(new AssistantError("session_expired"));
    await clearing;
    assert.equal(calls.open, 1);
  });

  it("reconnect during a run does not open a second session request", async () => {
    const { assistant, calls } = await opened(openStream(started()).script);
    assistant.submit("hola");
    assistant.reconnect();
    await tick();
    assert.equal(calls.open, 1);
  });
});
