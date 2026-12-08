import { cellOf, profile, type Route, sectionAllowed } from "../domain/profile.ts";

const excluded =
  'form,input,textarea,select,label,canvas,dialog,[contenteditable],[role="textbox"],[role="dialog"],[data-assistant-host],[data-analytics-private],[data-analytics-exclude],[inert],[hidden]';
type Receiver = {
  exposure(section: string): void;
  click(section: string, x: number, y: number): void;
};
type Binding = { section: string; region: HTMLElement; visible: boolean };
type Observed = {
  alive: boolean;
  pending: Map<Element, number>;
  qualified: Set<Element>;
  bindings: Map<Element, Binding>;
};
type View = Window & typeof globalThis;

const hiddenOrExcluded = (element: Element) =>
  Boolean(element.closest(excluded) || element.closest('[aria-hidden="true"]'));

/** Rendered with at least half of its box inside the viewport. */
function mostlyOnScreen(view: View, target: Element): boolean {
  const style = view.getComputedStyle(target),
    bounds = target.getBoundingClientRect();
  const width = Math.max(0, Math.min(bounds.right, view.innerWidth) - Math.max(bounds.left, 0));
  const height = Math.max(0, Math.min(bounds.bottom, view.innerHeight) - Math.max(bounds.top, 0));
  const rendered =
    style.visibility !== "hidden" &&
    style.display !== "none" &&
    bounds.width > 0 &&
    bounds.height > 0;
  return rendered && (width * height) / (bounds.width * bounds.height) >= 0.5;
}

/** Called once a heading stayed visible: reports the exposure only if it still qualifies. */
function qualifyExposure(
  view: View,
  state: Observed,
  receiver: Receiver,
  target: Element,
  binding: Binding,
): void {
  state.pending.delete(target);
  const stillShown =
    state.alive &&
    binding.visible &&
    target.isConnected &&
    binding.region.contains(target) &&
    view.document.visibilityState === "visible" &&
    !hiddenOrExcluded(target);
  if (!stillShown || !mostlyOnScreen(view, target)) return;
  state.qualified.add(target);
  receiver.exposure(binding.section);
}

function onIntersection(
  view: View,
  state: Observed,
  receiver: Receiver,
  entries: IntersectionObserverEntry[],
): void {
  for (const entry of entries) {
    const binding = state.bindings.get(entry.target);
    if (!binding) continue;
    binding.visible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
    const old = state.pending.get(entry.target);
    if (old !== undefined) {
      view.clearTimeout(old);
      state.pending.delete(entry.target);
    }
    if (
      !state.alive ||
      !binding.visible ||
      state.qualified.has(entry.target) ||
      view.document.visibilityState !== "visible"
    )
      continue;
    const timer = view.setTimeout(() => {
      if (state.pending.get(entry.target) !== timer) return;
      qualifyExposure(view, state, receiver, entry.target, binding);
    }, 500);
    state.pending.set(entry.target, timer);
  }
}

/** The approved section a trusted primary click landed in, or null (excluded, hidden, unknown). */
function clickedSection(view: View, route: Route, event: MouseEvent): HTMLElement | null {
  if (
    !event.isTrusted ||
    event.button !== 0 ||
    event.detail < 1 ||
    view.document.visibilityState !== "visible"
  )
    return null;
  const inExcluded = event
    .composedPath()
    .some(
      (node) =>
        node instanceof view.Element && (node.matches(excluded) || node.tagName.includes("-")),
    );
  const target = event.target;
  if (inExcluded || !(target instanceof view.Element)) return null;
  // Nested unrelated IDs cannot broaden the exact approved section registry.
  let section: HTMLElement | null = target.closest<HTMLElement>("[id]");
  while (section && !sectionAllowed(route, section.id))
    section = section.parentElement?.closest<HTMLElement>("[id]") ?? null;
  return section && !hiddenOrExcluded(section) ? section : null;
}

/** Binds the heading sentinel of every reviewed section of the route. */
function bindSections(
  view: View,
  route: Route,
  state: Observed,
  observer: IntersectionObserver | undefined,
): void {
  for (const section of profile[route]) {
    const region = view.document.getElementById(section);
    if (!region || hiddenOrExcluded(region)) continue;
    // Heading visibility is a bounded exposure sentinel, not proof the whole section was read.
    const target = region.querySelector<HTMLElement>("h1,h2");
    if (!target || target.closest(excluded)) continue;
    state.bindings.set(target, { section, region, visible: false });
    observer?.observe(target);
  }
}

/** Only reviewed public sections and their heading sentinels. Never read text, forms or URLs. */
export function observePublicSections(view: View, route: Route, receiver: Receiver) {
  const document = view.document;
  const state: Observed = {
    alive: true,
    pending: new Map(),
    qualified: new Set(),
    bindings: new Map(),
  };
  const observer = view.IntersectionObserver
    ? new view.IntersectionObserver((entries) => onIntersection(view, state, receiver, entries), {
        threshold: [0, 0.5, 1],
      })
    : undefined;
  bindSections(view, route, state, observer);
  const click = (event: MouseEvent) => {
    if (!state.alive) return;
    const section = clickedSection(view, route, event);
    const cell = section && cellOf(event.clientX, event.clientY, section.getBoundingClientRect());
    if (section && cell) receiver.click(section.id, cell.x, cell.y);
  };
  document.addEventListener("click", click, { capture: true, passive: true });
  return () => {
    state.alive = false;
    observer?.disconnect();
    for (const timer of state.pending.values()) view.clearTimeout(timer);
    state.pending.clear();
    state.bindings.clear();
    document.removeEventListener("click", click, true);
  };
}
