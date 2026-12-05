import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  expireConsentCookie,
  hasConsent,
  onConsentChange,
  readConsent,
  writeConsent,
} from "../../src/features/consent/adapters/browser-storage.ts";
import {
  CONSENT_EVENT,
  CONSENT_KEY,
  CONSENT_VERSION,
} from "../../src/features/consent/domain/policy.ts";

type Listener = (event: Event) => void;

/** A minimal window and document: just what the adapter touches. */
function installBrowser(options: { failStorage?: boolean } = {}) {
  const store = new Map<string, string>();
  const listeners = new Map<string, Set<Listener>>();
  const events: Event[] = [];
  const document = { cookie: "" };
  const window = {
    localStorage: {
      getItem(key: string) {
        if (options.failStorage) throw new Error("denied");
        return store.get(key) ?? null;
      },
      setItem(key: string, value: string) {
        if (options.failStorage) throw new Error("denied");
        store.set(key, value);
      },
    },
    addEventListener(name: string, listener: Listener) {
      const set = listeners.get(name) ?? new Set();
      set.add(listener);
      listeners.set(name, set);
    },
    removeEventListener(name: string, listener: Listener) {
      listeners.get(name)?.delete(listener);
    },
    dispatchEvent(event: Event) {
      events.push(event);
      for (const listener of listeners.get(event.type) ?? []) listener(event);
      return true;
    },
  };
  Object.assign(globalThis, { window, document });
  return { store, listeners, events, document };
}

const names = ["window", "document"] as const;
const saved = new Map<string, PropertyDescriptor | undefined>();

beforeEach(() => {
  for (const name of names) saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
});
afterEach(() => {
  for (const name of names) {
    const original = saved.get(name);
    if (original) Object.defineProperty(globalThis, name, original);
    else Reflect.deleteProperty(globalThis, name);
  }
});

const storageEvent = (key: string | null) => Object.assign(new Event("storage"), { key });

describe("consent storage outside a browser", () => {
  it("reads nothing, writes nothing and subscribes to nothing", () => {
    assert.equal(readConsent(), null);
    const state = writeConsent({ analytics: true, marketing: false });
    assert.deepEqual(
      [state.version, state.analytics, state.marketing],
      [CONSENT_VERSION, true, false],
    );
    assert.doesNotThrow(() => expireConsentCookie());
    const unsubscribe = onConsentChange(() => assert.fail("never called"));
    assert.equal(typeof unsubscribe, "function");
    assert.doesNotThrow(() => unsubscribe());
  });

  it("needs both window and document: a window alone is not a browser", () => {
    const { store, listeners } = installBrowser();
    Reflect.deleteProperty(globalThis, "document");
    store.set(CONSENT_KEY, "x");
    assert.equal(readConsent(), null);
    writeConsent({ analytics: true, marketing: true });
    assert.equal(store.get(CONSENT_KEY), "x", "nothing was written");
    onConsentChange(() => undefined);
    assert.equal(listeners.size, 0);
    assert.doesNotThrow(() => expireConsentCookie());
  });

  it("needs a window too: a document alone is not a browser", () => {
    const { document } = installBrowser();
    Reflect.deleteProperty(globalThis, "window");
    expireConsentCookie();
    assert.equal(document.cookie, "");
    assert.equal(readConsent(), null);
  });
});

describe("consent storage in a browser", () => {
  it("writes the choice to localStorage and the cookie, then announces it once", () => {
    const { store, events, document } = installBrowser();
    const state = writeConsent({ analytics: true, marketing: false });
    assert.equal(store.get(CONSENT_KEY), JSON.stringify(state));
    assert.equal(state.version, CONSENT_VERSION);
    assert.match(state.updatedAt, /^\d{4}-\d\d-\d\dT[\d:.]+Z$/);
    assert.equal(
      document.cookie,
      `pv_consent=a1m0.v${CONSENT_VERSION}; Max-Age=${60 * 60 * 24 * 180}; Path=/; SameSite=Lax; Secure`,
    );
    assert.equal(events.length, 1);
    assert.equal(events[0]?.type, CONSENT_EVENT);
    assert.equal((events[0] as CustomEvent).detail, state);
    assert.deepEqual(readConsent(), state);
  });

  it("returns the state without announcing when storage refuses the write", () => {
    const { events, document } = installBrowser({ failStorage: true });
    const state = writeConsent({ analytics: false, marketing: true });
    assert.equal(state.marketing, true);
    assert.equal(events.length, 0);
    assert.equal(document.cookie, "");
  });

  it("reads null for nothing stored, an empty value, garbage and a refusing storage", () => {
    const { store } = installBrowser();
    assert.equal(readConsent(), null);
    store.set(CONSENT_KEY, "");
    assert.equal(readConsent(), null);
    store.set(CONSENT_KEY, "{not json");
    assert.equal(readConsent(), null);
    installBrowser({ failStorage: true });
    assert.equal(readConsent(), null);
  });

  it("expires exactly the consent cookie, for the whole site", () => {
    const { document } = installBrowser();
    expireConsentCookie();
    assert.equal(document.cookie, "pv_consent=; Max-Age=0; Path=/; SameSite=Lax; Secure");
  });

  it("hasConsent reads the stored choice unless a state is given", () => {
    installBrowser();
    assert.equal(hasConsent("analytics"), false);
    writeConsent({ analytics: true, marketing: false });
    assert.equal(hasConsent("analytics"), true);
    assert.equal(hasConsent("marketing"), false);
    assert.equal(hasConsent("none"), true);
    assert.equal(hasConsent("analytics", null), false);
  });
});

describe("onConsentChange", () => {
  it("hands the listener the validated stored choice, not the event payload", () => {
    const { events } = installBrowser();
    const seen: unknown[] = [];
    onConsentChange((state) => seen.push(state));
    const state = writeConsent({ analytics: true, marketing: true });
    assert.deepEqual(seen, [state]);
    const forged = new CustomEvent(CONSENT_EVENT, { detail: { analytics: true } });
    (
      globalThis as unknown as { window: { dispatchEvent(e: Event): boolean } }
    ).window.dispatchEvent(forged);
    assert.equal(seen.length, 2);
    assert.deepEqual(seen[1], state);
    assert.equal(events.length, 2);
  });

  it("reacts to other-tab storage events for the consent key or a full clear only", () => {
    const { listeners } = installBrowser();
    let calls = 0;
    onConsentChange(() => calls++);
    const dispatch = (event: Event) => {
      for (const listener of listeners.get("storage") ?? []) listener(event);
    };
    dispatch(storageEvent("other"));
    assert.equal(calls, 0);
    dispatch(storageEvent(CONSENT_KEY));
    assert.equal(calls, 1);
    dispatch(storageEvent(null));
    assert.equal(calls, 2);
    dispatch(storageEvent(""));
    assert.equal(calls, 2);
  });

  it("unsubscribe removes both listeners", () => {
    const { listeners } = installBrowser();
    const unsubscribe = onConsentChange(() => undefined);
    assert.equal(listeners.get(CONSENT_EVENT)?.size, 1);
    assert.equal(listeners.get("storage")?.size, 1);
    unsubscribe();
    assert.equal(listeners.get(CONSENT_EVENT)?.size, 0);
    assert.equal(listeners.get("storage")?.size, 0);
  });
});
