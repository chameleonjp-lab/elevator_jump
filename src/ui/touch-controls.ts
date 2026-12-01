// Keep one-finger timing while rejecting a two-finger gesture and the
// compatibility click it may send after release.
export function installTouchControls() {
  const options = { capture: true, passive: false } as const;
  const pointers = new Set<number>();
  let blocked = false;
  let rejectTouches = false;
  let ignoreClick = false;
  let adjustingRange = false;
  let started = 0;
  let pending: (() => void) | null = null;
  const flush = () => {
    const action = pending;
    pending = null;
    action?.();
  };
  let lastTap: {
    x: number;
    y: number;
    at: number;
  } | null = null;

  const edge = (x: number, y: number) =>
    Math.min(x, y, innerWidth - x, innerHeight - y) < 14;
  const cancel = (event: Event) => {
    if (event.cancelable) event.preventDefault();
    event.stopImmediatePropagation();
  };
  const clear = () => {
    rejectTouches = false;
    pending = null;
    pointers.clear();
    blocked = false;
    ignoreClick = false;
    adjustingRange = false;
    lastTap = null;
  };

  document.addEventListener(
    "pointerdown",
    (event) => {
      if (event.pointerType !== "touch") {
        if (pointers.size) cancel(event);
        else ignoreClick = false;
        return;
      }
      const range = event.target instanceof HTMLInputElement && event.target.type === "range";
      if (!pointers.size) adjustingRange = range;
      pointers.add(event.pointerId);
      const now = performance.now();
      const { clientX: x, clientY: y } = event;
      const repeated =
        !range &&
        lastTap &&
        now - lastTap.at < 350 &&
        Math.hypot(x - lastTap.x, y - lastTap.y) < 32;
      blocked ||=
        rejectTouches ||
        !event.isPrimary ||
        pointers.size > 1 ||
        edge(x, y) ||
        Boolean(repeated);
      ignoreClick = blocked;
      started = now;
      // Repeated adjustments are normal for a slider, including a new drag
      // starting at the thumb's previous position. Native touch-action rules
      // still prevent zoom, and edge/multiple-finger guards remain active.
      lastTap = range ? null : { x, y, at: now };
      if (blocked) {
        pending = null;
        cancel(event);
      }
    },
    options,
  );

  const finishPointer = (event: PointerEvent) => {
    if (!pointers.delete(event.pointerId)) return;
    ignoreClick ||=
      blocked ||
      event.type === "pointercancel" ||
      (!adjustingRange && performance.now() - started >= 500);
    if (ignoreClick) pending = null;
    else flush();
    if (!pointers.size) {
      blocked = false;
      adjustingRange = false;
      if (lastTap) lastTap.at = performance.now();
    }
  };
  document.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType === "touch" && blocked) cancel(event);
    },
    options,
  );
  document.addEventListener("pointerup", finishPointer, options);
  document.addEventListener("pointercancel", finishPointer, options);
  document.addEventListener(
    "click",
    (event) => {
      // Keyboard and assistive activations use detail zero.
      if (event.detail > 0 && ignoreClick) cancel(event);
    },
    options,
  );

  // Safari can claim an edge swipe before touchmove. Cancel at its origin
  // and keep a pinch blocked even after one finger has already lifted.
  document.addEventListener(
    "touchstart",
    (event) => {
      if (event.touches.length === event.changedTouches.length)
        rejectTouches = false;
      const first = event.changedTouches[0];
      rejectTouches ||=
        event.touches.length > 1 ||
        blocked ||
        Boolean(first && edge(first.clientX, first.clientY));
      if (rejectTouches) {
        pending = null;
        ignoreClick = true;
        cancel(event);
      }
    },
    options,
  );
  document.addEventListener(
    "touchmove",
    (event) => {
      if (rejectTouches || event.touches.length > 1) cancel(event);
    },
    options,
  );
  for (const kind of ["touchend", "touchcancel"] as const) {
    document.addEventListener(
      kind,
      (event) => {
        if (rejectTouches) cancel(event);
        if (!event.touches.length) rejectTouches = false;
      },
      options,
    );
  }
  for (const kind of [
    "gesturestart",
    "gesturechange",
    "gestureend",
    "dblclick",
    "contextmenu",
    "selectstart",
    "dragstart",
  ])
    document.addEventListener(kind, cancel, options);
  document.addEventListener(
    "wheel",
    (event) => {
      if (event.ctrlKey) cancel(event);
    },
    options,
  );
  window.addEventListener("blur", clear);
  window.addEventListener("pagehide", clear);
  document.addEventListener("visibilitychange", clear);
  // Many browsers send two pointerdowns for a simultaneous two-finger touch.
  // Flush before physics advances, or on the first finger lifting sooner.
  return {
    queue(action: () => void) {
      pending = action;
    },
    flush,
  };
}
