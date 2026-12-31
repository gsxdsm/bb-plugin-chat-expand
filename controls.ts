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
${expanded} { padding-bottom: calc(44px + env(safe-area-inset-bottom, 0px)) !important }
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

function createControl(footer: HTMLElement) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.chatExpand = "";
  const update = (open: boolean) => {
    footer.toggleAttribute("data-chat-expanded", open);
    button.title = open ? "Restore composer" : "Expand chat";
    button.setAttribute("aria-label", button.title);
    button.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
      aria-hidden="true"><path d="${open ? "M21 9h-6V3m0 6 6-6M3 15h6v6m0-6-6 6" : "M15 3h6v6m0-6-7 7M9 21H3v-6m0 6 7-7"}"/></svg>`;
  };
  update(false);
  button.onclick = () => update(!footer.hasAttribute("data-chat-expanded"));
  const fallback = document.createElement("div");
  fallback.dataset.chatExpandRow = "";
  return {
    place() {
      const arrows = footer.querySelector(latest)?.parentElement;
      if (!arrows && fallback.parentNode !== footer) footer.prepend(fallback);
      const target = arrows ?? fallback;
      // Prompt Jump inserts its button immediately before the latest arrow.
      if (button.parentNode !== target) target.prepend(button);
      if (arrows) fallback.remove();
    },
    remove() {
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
  observer.observe(document.body, { childList: true, subtree: true });
  scan();
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    for (const control of controls.values()) control.remove();
    style.remove();
  };
}
