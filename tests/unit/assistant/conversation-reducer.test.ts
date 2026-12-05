import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  announcement,
  type ConversationEvent,
  type ConversationState,
  canSubmit,
  initialState,
  type Phase,
  phase,
  reduce,
  type Turn,
} from "../../../src/features/assistant/domain/conversation.ts";
import type { Message } from "../../../src/features/assistant/domain/models.ts";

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

const limits = { maxMessageChars: 600, messagesPerDay: 30 };
const available = { status: "available" } as const;

const opened = (
  state: ConversationState = initialState,
  messages: Message[] = [],
  expired = false,
): ConversationState =>
  reduce(state, {
    type: "session.opened",
    starters: ["a", "b"],
    messages,
    availability: available,
    limits,
    expired,
  });

const run = (state: ConversationState, ...events: ConversationEvent[]) =>
  events.reduce(reduce, state);
const turn = (key = "k1", retry = false): Turn => ({
  key,
  prompt: "pregunta",
  retry,
});
const submitted = (state = opened(), t = turn(), question: Message | null = message("q", "user")) =>
  reduce(state, { type: "turn.submitted", turn: t, question });

describe("initial state and session events", () => {
  it("starts opening, empty and available", () => {
    assert.deepEqual(initialState, {
      session: "opening",
      sessionError: null,
      availability: { status: "available" },
      limits: null,
      starters: [],
      messages: [],
      pending: null,
      outcome: null,
      restore: null,
      notice: null,
      refusal: null,
      clearing: false,
    });
  });

  it("session.opening clears a previous session error", () => {
    const failed = reduce(initialState, {
      type: "session.failed",
      code: "timeout",
    });
    const state = reduce(failed, { type: "session.opening" });
    assert.equal(state.session, "opening");
    assert.equal(state.sessionError, null);
  });

  it("session.opened installs the snapshot and resets run state", () => {
    const busy = submitted();
    const state = opened(
      {
        ...busy,
        outcome: { kind: "cancelled", partial: "", turn: turn() },
        clearing: true,
      },
      [message("m", "assistant")],
    );
    assert.deepEqual(state, {
      session: "open",
      sessionError: null,
      availability: available,
      limits,
      starters: ["a", "b"],
      messages: [message("m", "assistant")],
      pending: null,
      outcome: null,
      restore: null,
      notice: null,
      refusal: null,
      clearing: false,
    });
  });

  it("opening keeps a refusal and a rejected notice, drops a stale expired notice", () => {
    const refused = {
      ...opened(),
      refusal: "busy" as const,
      notice: "rejected" as const,
    };
    const kept = opened(refused);
    assert.equal(kept.refusal, "busy");
    assert.equal(kept.notice, "rejected");
    const expired = opened({ ...opened(), notice: "expired" });
    assert.equal(expired.notice, null);
    const fresh = opened({ ...opened(), refusal: "busy" }, [], true);
    assert.equal(fresh.notice, "expired");
    assert.equal(fresh.refusal, null);
  });

  it("session.failed records the code, ends any pending run and may make the API unavailable", () => {
    const plain = reduce(submitted(), {
      type: "session.failed",
      code: "network",
    });
    assert.equal(plain.session, "failed");
    assert.equal(plain.sessionError, "network");
    assert.equal(plain.pending, null);
    assert.deepEqual(plain.availability, available);
    for (const [code, reason] of [
      ["assistant_disabled", "assistant_disabled"],
      ["budget_exhausted", "budget_exhausted"],
      ["catalog_unavailable", "catalog_unavailable"],
    ] as const) {
      assert.deepEqual(reduce(opened(), { type: "session.failed", code }).availability, {
        status: "unavailable",
        reason,
      });
    }
  });
});

describe("canSubmit", () => {
  it("needs an open, available, idle, not-clearing session", () => {
    const base = opened();
    assert.equal(canSubmit(base), true);
    assert.equal(canSubmit(initialState), false);
    assert.equal(canSubmit({ ...base, session: "failed" }), false);
    assert.equal(
      canSubmit({
        ...base,
        availability: { status: "unavailable", reason: "budget_exhausted" },
      }),
      false,
    );
    assert.equal(canSubmit(submitted(base)), false);
    assert.equal(canSubmit({ ...base, clearing: true }), false);
  });
});

describe("turns", () => {
  it("turn.submitted creates the pending turn and clears old outcome, refusal and notice", () => {
    const dirty: ConversationState = {
      ...opened(),
      outcome: { kind: "interrupted", partial: "x", turn: turn("old") },
      refusal: "busy",
      notice: "rejected",
    };
    const state = submitted(dirty);
    assert.deepEqual(state.pending, {
      turn: turn(),
      runId: null,
      question: message("q", "user"),
      draft: "",
      answered: false,
      stopping: false,
    });
    assert.equal(state.outcome, null);
    assert.equal(state.refusal, null);
    assert.equal(state.notice, null);
  });

  it("turn.submitted is ignored when a submit is not allowed", () => {
    const busy = submitted();
    assert.equal(
      reduce(busy, {
        type: "turn.submitted",
        turn: turn("k2"),
        question: null,
      }),
      busy,
    );
  });

  it("a refusal restores the question with an increasing nonce and applies unavailability", () => {
    const first = reduce(submitted(), {
      type: "turn.refused",
      key: "k1",
      code: "rate_limited",
    });
    assert.deepEqual(first.restore, { text: "pregunta", nonce: 1 });
    assert.equal(first.refusal, "rate_limited");
    assert.equal(first.pending, null);
    const second = reduce(submitted(first, turn("k2")), {
      type: "turn.refused",
      key: "k2",
      code: "assistant_disabled",
    });
    assert.deepEqual(second.restore, { text: "pregunta", nonce: 2 });
    assert.deepEqual(second.availability, {
      status: "unavailable",
      reason: "assistant_disabled",
    });
  });

  it("a refused retry keeps the earlier outcome and restore, and ignores other keys", () => {
    const outcome = {
      kind: "failed",
      code: "timeout",
      retryable: true,
      partial: "p",
      turn: turn(),
    } as const;
    const base = { ...opened(), outcome, restore: { text: "antes", nonce: 4 } };
    const retrying = reduce(base, {
      type: "turn.submitted",
      turn: turn("k2", true),
      question: null,
    });
    const refused = reduce(retrying, {
      type: "turn.refused",
      key: "k2",
      code: "busy",
    });
    assert.deepEqual(refused.restore, { text: "antes", nonce: 4 });
    assert.equal(refused.refusal, "busy");
    const other = reduce(retrying, {
      type: "turn.refused",
      key: "zzz",
      code: "busy",
    });
    assert.equal(other, retrying);
  });
});

describe("run events", () => {
  it("run.started adopts the stored question in place of the optimistic one, once", () => {
    const stored = message("stored", "user", "redactado");
    const state = reduce(submitted(), {
      type: "run.started",
      key: "k1",
      runId: "r",
      question: stored,
    });
    assert.deepEqual(state.messages, [stored]);
    assert.equal(state.pending?.runId, "r");
    assert.equal(state.pending?.question, null);
    const again = reduce(state, {
      type: "run.started",
      key: "k1",
      runId: "r2",
      question: null,
    });
    assert.equal(again, state);
  });

  it("run.started falls back to the optimistic question, and to none", () => {
    const optimistic = reduce(submitted(), {
      type: "run.started",
      key: "k1",
      runId: "r",
      question: null,
    });
    assert.deepEqual(
      optimistic.messages.map((m) => m.id),
      ["q"],
    );
    const none = reduce(submitted(opened(), turn(), null), {
      type: "run.started",
      key: "k1",
      runId: "r",
      question: null,
    });
    assert.deepEqual(none.messages, []);
  });

  it("a retry keeps a single user bubble, replacing it only with a stored copy", () => {
    const before = opened(initialState, [message("u", "user", "vieja"), message("a", "assistant")]);
    const retrying = reduce(before, {
      type: "turn.submitted",
      turn: turn("k2", true),
      question: null,
    });
    const kept = reduce(retrying, {
      type: "run.started",
      key: "k2",
      runId: "r",
      question: null,
    });
    assert.deepEqual(kept.messages, before.messages);
    const stored = message("u2", "user", "nueva");
    const replaced = reduce(retrying, {
      type: "run.started",
      key: "k2",
      runId: "r",
      question: stored,
    });
    assert.deepEqual(
      replaced.messages.map((m) => m.id),
      ["u2", "a"],
    );
    const lonely = reduce(
      reduce(opened(), {
        type: "turn.submitted",
        turn: turn("k3", true),
        question: null,
      }),
      { type: "run.started", key: "k3", runId: "r", question: stored },
    );
    assert.deepEqual(lonely.messages, []);
  });

  it("deltas append, but not after the answer, after stop, or for another key", () => {
    const started = run(submitted(), {
      type: "run.started",
      key: "k1",
      runId: "r",
      question: null,
    });
    const one = run(
      started,
      { type: "run.delta", key: "k1", text: "Ho" },
      { type: "run.delta", key: "k1", text: "la" },
    );
    assert.equal(one.pending?.draft, "Hola");
    assert.equal(reduce(started, { type: "run.delta", key: "other", text: "x" }), started);
    const stopping = reduce(one, { type: "run.stopping", key: "k1" });
    assert.equal(reduce(stopping, { type: "run.delta", key: "k1", text: "!" }), stopping);
    const answered = reduce(one, {
      type: "run.answer",
      key: "k1",
      message: message("a", "assistant"),
    });
    assert.equal(reduce(answered, { type: "run.delta", key: "k1", text: "!" }), answered);
  });

  it("run.answer appends once and empties the draft", () => {
    const state = run(
      submitted(),
      { type: "run.started", key: "k1", runId: "r", question: null },
      { type: "run.delta", key: "k1", text: "x" },
      { type: "run.answer", key: "k1", message: message("a", "assistant") },
    );
    assert.equal(state.pending?.draft, "");
    assert.equal(state.pending?.answered, true);
    assert.deepEqual(
      state.messages.map((m) => m.id),
      ["q", "a"],
    );
    assert.equal(
      reduce(state, {
        type: "run.answer",
        key: "k1",
        message: message("b", "assistant"),
      }),
      state,
    );
    assert.equal(
      reduce(state, {
        type: "run.answer",
        key: "x",
        message: message("b", "assistant"),
      }).messages.length,
      2,
    );
  });

  it("run.completed ends an answered run and ignores unknown keys", () => {
    const answered = run(
      submitted(),
      { type: "run.started", key: "k1", runId: "r", question: null },
      { type: "run.answer", key: "k1", message: message("a", "assistant") },
    );
    assert.equal(reduce(answered, { type: "run.completed", key: "k1" }).pending, null);
    assert.equal(reduce(answered, { type: "run.completed", key: "zzz" }), answered);
    assert.equal(reduce(opened(), { type: "run.completed", key: "k1" }).pending, null);
  });

  it("run.failed keeps the draft as partial and the turn for retry", () => {
    const state = run(
      submitted(),
      { type: "run.started", key: "k1", runId: "r", question: null },
      { type: "run.delta", key: "k1", text: "parcial" },
      {
        type: "run.failed",
        key: "k1",
        code: "generation_failed",
        retryable: true,
      },
    );
    assert.deepEqual(state.outcome, {
      kind: "failed",
      code: "generation_failed",
      retryable: true,
      partial: "parcial",
      turn: turn(),
    });
    assert.equal(state.pending, null);
    assert.deepEqual(state.availability, available);
  });

  it("run.failed before the run id still shows the question; after, it does not duplicate it", () => {
    const early = run(submitted(), {
      type: "run.failed",
      key: "k1",
      code: "timeout",
      retryable: true,
    });
    assert.deepEqual(
      early.messages.map((m) => m.id),
      ["q"],
    );
    const late = run(
      submitted(),
      { type: "run.started", key: "k1", runId: "r", question: null },
      { type: "run.failed", key: "k1", code: "timeout", retryable: true },
    );
    assert.deepEqual(
      late.messages.map((m) => m.id),
      ["q"],
    );
    const unknown = reduce(submitted(), {
      type: "run.failed",
      key: "x",
      code: "timeout",
      retryable: true,
    });
    assert.equal(unknown.pending?.turn.key, "k1");
  });

  it("run.failed after an answer just ends the run", () => {
    const state = run(
      submitted(),
      { type: "run.started", key: "k1", runId: "r", question: null },
      { type: "run.answer", key: "k1", message: message("a", "assistant") },
      { type: "run.failed", key: "k1", code: "timeout", retryable: true },
    );
    assert.equal(state.pending, null);
    assert.equal(state.outcome, null);
  });

  it("an unavailability failure with nothing to keep shows no outcome; with a draft it does", () => {
    const empty = run(
      submitted(),
      { type: "run.started", key: "k1", runId: "r", question: null },
      {
        type: "run.failed",
        key: "k1",
        code: "budget_exhausted",
        retryable: false,
      },
    );
    assert.equal(empty.outcome, null);
    assert.deepEqual(empty.availability, {
      status: "unavailable",
      reason: "budget_exhausted",
    });
    const kept = run(
      submitted(),
      { type: "run.started", key: "k1", runId: "r", question: null },
      { type: "run.delta", key: "k1", text: "algo" },
      {
        type: "run.failed",
        key: "k1",
        code: "budget_exhausted",
        retryable: false,
      },
    );
    assert.equal(kept.outcome?.kind, "failed");
    assert.equal(kept.outcome?.partial, "algo");
  });

  it("cancelled and interrupted keep the draft; with the run id known they do not re-add the question", () => {
    for (const type of ["run.cancelled", "run.interrupted"] as const) {
      const started = run(
        submitted(),
        { type: "run.started", key: "k1", runId: "r", question: null },
        { type: "run.delta", key: "k1", text: "txt" },
      );
      const state = reduce(started, { type, key: "k1" });
      assert.equal(state.outcome?.kind, type === "run.cancelled" ? "cancelled" : "interrupted");
      assert.equal(state.outcome?.partial, "txt");
      assert.deepEqual(state.outcome?.turn, turn());
      assert.deepEqual(
        state.messages.map((m) => m.id),
        ["q"],
      );
      const early = reduce(submitted(), { type, key: "k1" });
      assert.deepEqual(
        early.messages.map((m) => m.id),
        ["q"],
      );
      assert.equal(reduce(started, { type, key: "zzz" }), started);
      const answered = run(
        started,
        { type: "run.answer", key: "k1", message: message("a", "assistant") },
        { type, key: "k1" },
      );
      assert.equal(answered.pending, null);
      assert.equal(answered.outcome, null);
    }
  });

  it("run.stopping marks the pending run, not an answered or foreign one", () => {
    const started = run(submitted(), {
      type: "run.started",
      key: "k1",
      runId: "r",
      question: null,
    });
    assert.equal(reduce(started, { type: "run.stopping", key: "k1" }).pending?.stopping, true);
    assert.equal(reduce(started, { type: "run.stopping", key: "zzz" }), started);
    const answered = reduce(started, {
      type: "run.answer",
      key: "k1",
      message: message("a", "assistant"),
    });
    assert.equal(reduce(answered, { type: "run.stopping", key: "k1" }), answered);
  });
});

describe("availability, dismissal and clearing", () => {
  it("availability replaces the availability", () => {
    const next = {
      status: "unavailable",
      reason: "catalog_unavailable",
    } as const;
    assert.deepEqual(
      reduce(opened(), { type: "availability", availability: next }).availability,
      next,
    );
  });

  it("outcome.dismissed clears outcome, refusal and notice only", () => {
    const state = reduce(
      {
        ...opened(initialState, [message("m", "user")]),
        outcome: { kind: "cancelled", partial: "", turn: turn() },
        refusal: "busy",
        notice: "rejected",
        restore: { text: "t", nonce: 1 },
      },
      { type: "outcome.dismissed" },
    );
    assert.equal(state.outcome, null);
    assert.equal(state.refusal, null);
    assert.equal(state.notice, null);
    assert.deepEqual(state.restore, { text: "t", nonce: 1 });
    assert.equal(state.messages.length, 1);
  });

  it("clear.started sets clearing unless a run is pending", () => {
    assert.equal(reduce(opened(), { type: "clear.started" }).clearing, true);
    const busy = submitted();
    assert.equal(reduce(busy, { type: "clear.started" }), busy);
  });

  it("clear.finished empties the transcript on success and flags a network refusal on failure", () => {
    const base: ConversationState = {
      ...opened(initialState, [message("m", "user")]),
      clearing: true,
      outcome: { kind: "cancelled", partial: "", turn: turn() },
      refusal: "busy",
      notice: "rejected",
    };
    const ok = reduce(base, { type: "clear.finished", ok: true });
    assert.deepEqual(
      [ok.clearing, ok.messages, ok.outcome, ok.refusal, ok.notice],
      [false, [], null, null, null],
    );
    const bad = reduce(base, { type: "clear.finished", ok: false });
    assert.equal(bad.clearing, false);
    assert.equal(bad.refusal, "network");
    assert.equal(bad.messages.length, 1);
    assert.equal(bad.outcome?.kind, "cancelled");
  });
});

describe("phase", () => {
  const turnState = (state: ConversationState) => phase(state);
  it("derives the named phase in priority order", () => {
    assert.deepEqual(phase(initialState), { kind: "initializing" });
    assert.deepEqual(phase(opened()), { kind: "ready" });
    assert.deepEqual(turnState(submitted()), { kind: "submitting" });
    const started = reduce(submitted(), {
      type: "run.started",
      key: "k1",
      runId: "r",
      question: null,
    });
    assert.deepEqual(phase(started), { kind: "streaming", stopping: false });
    assert.deepEqual(phase(reduce(started, { type: "run.stopping", key: "k1" })), {
      kind: "streaming",
      stopping: true,
    });
    const stoppingEarly = reduce(submitted(), {
      type: "run.stopping",
      key: "k1",
    });
    assert.deepEqual(phase(stoppingEarly), {
      kind: "streaming",
      stopping: true,
    });
  });

  it("covers failed, unavailable, expired, cancelled, interrupted and completed", () => {
    assert.deepEqual(phase({ ...opened(), session: "failed", sessionError: "timeout" }), {
      kind: "failed",
      code: "timeout",
      retryable: true,
    });
    assert.deepEqual(phase({ ...opened(), session: "failed", sessionError: null }), {
      kind: "failed",
      code: "network",
      retryable: true,
    });
    assert.deepEqual(
      phase({
        ...opened(),
        availability: { status: "unavailable", reason: "assistant_disabled" },
      }),
      { kind: "unavailable", reason: "assistant_disabled" },
    );
    const t = turn();
    assert.deepEqual(
      phase({
        ...opened(),
        outcome: { kind: "cancelled", partial: "", turn: t },
      }),
      {
        kind: "cancelled",
      },
    );
    assert.deepEqual(
      phase({
        ...opened(),
        outcome: { kind: "interrupted", partial: "", turn: t },
      }),
      {
        kind: "failed",
        code: "interrupted",
        retryable: true,
      },
    );
    assert.deepEqual(
      phase({
        ...opened(),
        outcome: {
          kind: "failed",
          code: "busy",
          retryable: false,
          partial: "",
          turn: t,
        },
      }),
      { kind: "failed", code: "busy", retryable: false },
    );
    assert.deepEqual(phase({ ...opened(), refusal: "rate_limited" }), {
      kind: "failed",
      code: "rate_limited",
      retryable: true,
    });
    assert.deepEqual(phase({ ...opened(), notice: "expired" }), {
      kind: "expired",
    });
    assert.deepEqual(phase(opened(initialState, [message("a", "assistant")])), {
      kind: "completed",
    });
    assert.deepEqual(phase(opened(initialState, [message("u", "user")])), {
      kind: "ready",
    });
  });
});

describe("announcement", () => {
  const failed = (code: "interrupted" | "busy"): Phase => ({
    kind: "failed",
    code,
    retryable: true,
  });
  it("announces only changes made while answering", () => {
    assert.equal(announcement("ready", { kind: "ready" }), null);
    assert.equal(announcement("ready", { kind: "submitting" }), "thinking");
    assert.equal(announcement("submitting", { kind: "streaming", stopping: false }), null);
    assert.equal(announcement("streaming", { kind: "cancelled" }), "stopped");
    assert.equal(announcement("submitting", { kind: "cancelled" }), "stopped");
    assert.equal(announcement("initializing", { kind: "cancelled" }), null);
    assert.equal(announcement("streaming", failed("interrupted")), "interrupted");
    assert.equal(announcement("initializing", failed("interrupted")), null);
    assert.equal(announcement("streaming", failed("busy")), "failed");
    assert.equal(announcement("submitting", failed("busy")), "failed");
    assert.equal(announcement("initializing", failed("busy")), null);
    assert.equal(announcement("streaming", { kind: "completed" }), "ready");
    assert.equal(announcement("submitting", { kind: "completed" }), "ready");
    assert.equal(announcement("initializing", { kind: "completed" }), null);
    assert.equal(announcement("streaming", { kind: "ready" }), null);
    assert.equal(announcement("streaming", { kind: "expired" }), null);
  });
});
