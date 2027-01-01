const footerSelector = "[data-thread-window] [data-scroll-footer], [data-thread-window][data-surface-tone] > .sticky";
const latest = 'button[aria-label="Scroll to latest event"]';
const buttonSelector = "[data-chat-expand]";
const expanded = "[data-chat-expanded]";
const row = `:has(> ${buttonSelector})`;

// Flatten only the wrappers on the way to the scroll controls. Hide their
// siblings, including plugin replacements, without unmounting any draft.
const css = `
${expanded} :has(${buttonSelector}):not(${row}) { display: contents !important }
${expanded} > :not(:has(${buttonSelector})),
${expanded} :has(${buttonSelector}):not(${row}) > :not(:has(${buttonSelector})) { display: none !important }
[data-chat-expand-row] { display: flex; height: 0; justify-content: center; align-items: center }
/* bb's app shell already pads the chat viewport above the home indicator. */
${expanded} {
  --chat-expand-controls: 40px;
  padding-bottom: var(--chat-expand-controls) !important;
  margin-top: max(0px, calc(var(--chat-expand-height, 0px) - var(--chat-expand-controls))) !important;
}
${expanded} ${row} { position: relative; top: 22px }
${buttonSelector} {
  display: grid; place-items: center; flex: none; cursor: pointer;
  z-index: 20; width: 32px; height: 32px; padding: 0;
  margin: -80px 8px 0 0; border-radius: 50%;
  border: 1px solid var(--border); background: var(--background); color: var(--foreground);
}
${buttonSelector}:has(~ [data-prompt-jump-button]), [data-chat-expand-row] > ${buttonSelector} {
  width: 24px; height: 24px; margin-top: -42px;
}
${expanded} ${row} > button { margin-top: 0 !important }
/* Prompt Jump floats at bottom center when bb omits the arrow row. */
[data-chat-expand-row] > ${buttonSelector} { translate: -36px 0 }
${buttonSelector}:hover { background: var(--accent) }
${buttonSelector}:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px }
${buttonSelector} ~ ${latest}.invisible { display: none !important }
`;

let showButton = true;
let gestures = true;
let restoreOnScrollUp = true;
let moveWithChat = true;
let dismissKeyboard = false;
let refresh: (() => void) | undefined;

export function setOptions(
  buttonEnabled: boolean,
  gesturesEnabled: boolean,
  restoreEarly = true,
  move = true,
  dismiss = false,
) {
  showButton = buttonEnabled;
  gestures = gesturesEnabled;
  restoreOnScrollUp = restoreEarly;
  moveWithChat = move;
  dismissKeyboard = dismiss;
  refresh?.();
}

const editable = 'textarea, input, [contenteditable]:not([contenteditable="false"])';

// Independent of the gesture setting. Drags inside the composer or another
// field scroll its text, so they keep the keyboard open.
function listenForKeyboardDismissal() {
  const controller = new AbortController();
  const options = { passive: true, signal: controller.signal };
  let pane: Element | null = null;
  let x = 0, y = 0;
  document.addEventListener("touchstart", event => {
    const { target, touches } = event;
    pane = dismissKeyboard && touches.length === 1 && target instanceof Element &&
      !target.closest(footerSelector) && !target.closest(editable)
      ? target.closest("[data-thread-window]") : null;
    if (!pane) return;
    x = touches[0].clientX;
    y = touches[0].clientY;
  }, options);
  document.addEventListener("touchmove", event => {
    if (event.touches.length !== 1) pane = null;
    if (!pane) return;
    const dx = Math.abs(event.touches[0].clientX - x);
    const dy = Math.abs(event.touches[0].clientY - y);
    if (Math.max(dx, dy) < 10) return;
    const active = document.activeElement;
    if (dy > dx && active instanceof HTMLElement && active.matches(editable) && pane.contains(active)) active.blur();
    pane = null;
  }, options);
  return () => controller.abort();
}

function listenForGestures(
  footer: HTMLElement,
  button: HTMLElement,
  update: (open: boolean) => void,
  label: (hidden: boolean) => void,
) {
  const pane = footer.closest<HTMLElement>("[data-thread-window]");
  const area = footer.closest<HTMLElement>("[data-page-scroll-viewport]") ?? pane;
  if (!area || !pane) return;

  // Embedded document chats can scroll in an ancestor outside the pane.
  let viewport: Element = area;
  if (!area.hasAttribute("data-page-scroll-viewport")) {
    while (viewport.parentElement && !/auto|scroll/.test(getComputedStyle(viewport).overflowY)) {
      viewport = viewport.parentElement;
    }
  }

  const remaining = () => viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop;
  const atBottom = () => remaining() <= 2;
  function expand() {
    if (moveWithChat) return;
    // Keep the same scroll range during a drag. The margin scrolls with the
    // transcript while only the compact controls remain sticky.
    if (viewport.scrollHeight > viewport.clientHeight) {
      footer.style.setProperty("--chat-expand-height", footer.getBoundingClientRect().height + "px");
    }
    update(true);
  }
  function restoreAtBottom() {
    update(false);
    // The draft or plugin cards may have grown while hidden.
    if (!atBottom()) viewport.scrollTop = viewport.scrollHeight;
  }

  function start(target: EventTarget | null) {
    if (!(target instanceof Element) || target.closest("[data-thread-window]") !== pane ||
        target.closest("textarea, input, [contenteditable=true]") || footer.contains(target)) return;
    for (let el: Element | null = target; el && el !== area; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)) return;
    }
    const bottom = atBottom();
    return (dy: number) => {
      const open = footer.hasAttribute("data-chat-expanded");
      if (dy < 0 && !open) expand();
      if (dy > 0 && open) {
        if (bottom && atBottom()) restoreAtBottom();
        else if (restoreOnScrollUp) update(false);
      }
    };
  }

  const controller = new AbortController();
  const options = { passive: true, signal: controller.signal };
  // bb restores saved positions during thread load. Only use scroll events
  // as a fallback for recent input, including momentum from nested blocks.
  let inputUntil = 0;
  const markInput = () => { inputUntil = performance.now() + 400; };
  area.addEventListener("keydown", event => {
    if (["PageUp", "ArrowUp", "Home"].includes(event.key)) markInput();
  }, options);
  area.addEventListener("pointermove", event => {
    if (event.pointerType === "mouse" && event.buttons === 1) markInput();
  }, options);
  // Ignore scroll events caused by the footer changing height.
  let wasAtBottom = atBottom();
  // A nested output block can hand scrolling to the chat mid-gesture.
  // Track both edges so a layout change alone doesn't count as scrolling.
  let originTop = viewport.scrollTop;
  let originRemaining = remaining();
  function syncPosition() {
    wasAtBottom = atBottom();
    originTop = viewport.scrollTop;
    originRemaining = remaining();
  }

  // "Move with the chat" lowers the sticky edge instead of hiding anything. The
  // footer keeps its size, so the scroll range and the draft never change.
  let slide = 0;
  let slideLimit = 0;
  const slidAway = () => Math.min(slide, remaining()) > footer.offsetHeight / 2;
  function setSlide(px: number) {
    slide = px;
    footer.style.bottom = px ? `${-px}px` : "";
    if (!footer.hasAttribute("data-chat-expanded")) label(slidAway());
  }
  function measureLimit() {
    // The arrows float above the footer. Rest them where the expanded view does.
    let lower = 0;
    for (const el of button.parentElement?.children ?? []) {
      if (!(el instanceof HTMLElement) || !el.offsetParent) continue;
      const center = el.offsetParent.getBoundingClientRect().top + el.offsetTop + el.offsetHeight / 2;
      lower = Math.max(0, footer.getBoundingClientRect().top - center - 18);
      break;
    }
    return slideLimit = footer.offsetHeight + lower;
  }
  function follow() {
    const now = performance.now();
    // iOS scrolls past both ends while it bounces. Stay within the real range.
    const before = Math.max(0, originRemaining);
    const moved = Math.max(0, viewport.scrollTop) - Math.max(0, originTop);
    const closer = before - Math.max(0, remaining());
    // Requiring both edges to move ignores loaded history and resized rows.
    const back = Math.min(-moved, -closer);
    const forward = Math.min(moved, closer);
    if (atBottom()) {
      setSlide(0);
    } else if (back > 0 && (slide || now < inputUntil)) {
      // Momentum keeps scrolling after the last touch event.
      inputUntil = Math.max(inputUntil, now + 150);
      // At the end of the chat the footer already scrolls natively.
      const limit = measureLimit();
      setSlide(before <= slide + 2 ? limit : Math.min(limit, slide + back));
    } else if (forward > 0 && restoreOnScrollUp && slide < before) {
      setSlide(Math.max(0, slide - forward));
    } else if (slide) {
      setSlide(slide);
    }
    syncPosition();
  }
  // Cards can arrive or grow while the footer is out of view. New output moves
  // the bottom without a scroll event, so start the next comparison from here.
  const resize = new ResizeObserver(() => {
    if (!moveWithChat) return;
    syncPosition();
    if (!slide) return;
    const away = slide >= slideLimit;
    const limit = measureLimit();
    setSlide(away ? limit : Math.min(slide, limit));
  });
  resize.observe(footer);
  if (footer.parentElement) resize.observe(footer.parentElement);
  // The keyboard opening or closing resizes the chat.
  resize.observe(area);
  // Typing or tabbing into the composer brings it back. Taps on its buttons
  // must not move them mid-press.
  const reveal = (event: Event) => {
    if (slide && event.target instanceof Element && !button.parentElement?.contains(event.target) &&
        event.target.matches(":focus-visible")) setSlide(0);
  };
  footer.addEventListener("focusin", reveal, options);
  footer.addEventListener("input", reveal, options);

  const scrollTarget = viewport === document.scrollingElement ? document : viewport;
  scrollTarget.addEventListener("scroll", () => {
    if (moveWithChat && !footer.hasAttribute("data-chat-expanded")) {
      follow();
      return;
    }
    const bottom = atBottom();
    if (!footer.hasAttribute("data-chat-expanded")) {
      if (performance.now() >= inputUntil || bottom || viewport.scrollTop >= originTop || remaining() <= originRemaining) {
        syncPosition();
      } else if (viewport === area && originTop - viewport.scrollTop >= 24 && remaining() - originRemaining >= 24) {
        expand();
        return;
      }
    } else if (bottom && !wasAtBottom) {
      restoreAtBottom();
    } else if (restoreOnScrollUp && viewport === area &&
               viewport.scrollTop > Math.max(0, originTop) && remaining() < originRemaining) {
      // Preserve the reading position when reversing mid-drag.
      update(false);
    } else {
      syncPosition();
    }
    wasAtBottom = bottom;
  }, options);

  let swipe: ReturnType<typeof start>;
  let x = 0, y = 0;
  area.addEventListener("touchstart", event => {
    swipe = event.touches.length === 1 ? start(event.target) : undefined;
    if (!swipe) return;
    x = event.touches[0].clientX;
    y = event.touches[0].clientY;
  }, options);
  area.addEventListener("touchmove", event => {
    if (event.touches.length === 1) markInput();
    if (event.touches.length !== 1) swipe = undefined;
    if (!swipe) return;
    const dx = x - event.touches[0].clientX;
    const dy = y - event.touches[0].clientY;
    const threshold = restoreOnScrollUp && dy > 0 ? 4 : 24;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return;
    if (Math.abs(dy) > Math.abs(dx)) swipe(dy);
    swipe = undefined;
  }, options);

  // Group wheel momentum into one gesture.
  let wheel: ReturnType<typeof start>;
  let last = -Infinity, distance = 0;
  area.addEventListener("wheel", event => {
    if (event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
    markInput();
    if (event.timeStamp - last > 180 || distance * event.deltaY < 0) {
      wheel = start(event.target);
      distance = 0;
    }
    last = event.timeStamp;
    distance += event.deltaY * (event.deltaMode === 0 ? 1 : 24);
    if (wheel && (Math.abs(distance) >= 24 || (restoreOnScrollUp && distance > 0))) {
      wheel(distance);
      wheel = undefined;
    }
  }, options);
  return {
    stop() {
      controller.abort();
      resize.disconnect();
      setSlide(0);
    },
    syncPosition,
    slidAway,
    resetSlide: () => { if (slide) setSlide(0); },
  };
}

function createControl(footer: HTMLElement) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.chatExpand = "";
  let listeners: ReturnType<typeof listenForGestures>;
  let labelled: boolean | undefined;
  const label = (open: boolean) => {
    if (labelled === open) return;
    labelled = open;
    button.title = open ? "Restore composer" : "Expand chat";
    button.setAttribute("aria-label", button.title);
    button.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
      aria-hidden="true"><path d="${open ? "M21 9h-6V3m0 6 6-6M3 15h6v6m0-6-6 6" : "M15 3h6v6m0-6-7 7M9 21H3v-6m0 6 7-7"}"/></svg>`;
  };
  const update = (open: boolean) => {
    if (!open) footer.style.removeProperty("--chat-expand-height");
    footer.toggleAttribute("data-chat-expanded", open);
    listeners?.resetSlide();
    listeners?.syncPosition();
    label(open);
  };
  update(false);
  button.onclick = () =>
    update(!footer.hasAttribute("data-chat-expanded") && !listeners?.slidAway());
  const fallback = document.createElement("div");
  fallback.dataset.chatExpandRow = "";
  return {
    place() {
      if (gestures) listeners ??= listenForGestures(footer, button, update, label);
      else if (listeners) {
        listeners.stop();
        listeners = undefined;
      }
      if (!moveWithChat) listeners?.resetSlide();
      if (!showButton && !gestures && footer.hasAttribute("data-chat-expanded")) update(false);
      // Keep the row anchor so the scroll arrows remain usable in gesture-only mode.
      button.style.display = showButton ? "" : "none";
      const arrows = footer.querySelector(latest)?.parentElement;
      if (!arrows && fallback.parentNode !== footer) footer.prepend(fallback);
      const target = arrows ?? fallback;
      // Prompt Jump inserts its button immediately before the latest arrow.
      if (button.parentNode !== target) target.prepend(button);
      if (arrows) fallback.remove();
    },
    remove() {
      listeners?.stop();
      footer.style.removeProperty("--chat-expand-height");
      footer.removeAttribute("data-chat-expanded");
      button.remove();
      fallback.remove();
    },
  };
}

export function mount() {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
  const controls = new Map<HTMLElement, ReturnType<typeof createControl>>();
  function scan() {
    for (const [footer, control] of controls) {
      if (!footer.isConnected || !footer.matches(footerSelector)) {
        control.remove();
        controls.delete(footer);
      }
    }
    for (const footer of document.querySelectorAll<HTMLElement>(footerSelector)) {
      const control = controls.get(footer) ?? createControl(footer);
      controls.set(footer, control);
      control.place();
    }
  }
  let frame = 0;
  const observer = new MutationObserver(() => {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      scan();
    });
  });
  const stopDismissal = listenForKeyboardDismissal();
  refresh = scan;
  observer.observe(document.body, { childList: true, subtree: true });
  scan();
  return () => {
    refresh = undefined;
    stopDismissal();
    observer.disconnect();
    cancelAnimationFrame(frame);
    for (const control of controls.values()) control.remove();
    style.remove();
  };
}
