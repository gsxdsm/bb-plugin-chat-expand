import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { chromium, webkit } from "playwright";

const script = ts.transpile(readFileSync("controls.ts", "utf8"), {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
}).replaceAll("export function ", "function ");

for (const engine of [chromium, webkit]) {
  test(engine.name() + " keeps controls usable across footer updates", async () => {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 375, height: 640 } });
      page.setDefaultTimeout(2500);
      await page.setContent(`<style>
        [data-thread-window]{height:300px;overflow:auto}
        body{margin:0;padding-bottom:34px}
        main{height:600px}
        footer{position:sticky;bottom:0}
        section{padding:16px}
        aside{height:80px}
        nav{display:flex;height:0;align-items:center;justify-content:center}
        button{margin-top:-42px}
        .invisible{visibility:hidden}
      </style>
      <div data-thread-window><main></main><footer data-scroll-footer>
        <section><nav><button data-prompt-jump-button>up</button>
        <button class="invisible" aria-label="Scroll to latest event">down</button></nav>
        <div data-app-composer><aside>card</aside><textarea>draft</textarea></div></section>
      </footer></div>
      <div data-thread-window data-surface-tone><main></main>
        <footer class="sticky"><aside>replacement</aside></footer></div>`);
      // Simulate a phone where bb already reserved the 34px safe area.
      const phoneScript = script.replaceAll("env(safe-area-inset-bottom, 0px)", "34px");
      await page.addScriptTag({content: phoneScript + "\nwindow.dispose = mount()"});
      const expand = page.getByRole("button", {name:"Expand chat"});
      const restore = page.getByRole("button", {name:"Restore composer"});
      const footer = page.locator("footer").first();
      const height = async () => (await footer.boundingBox()).height;
      const before = await height();
      await expand.first().click();
      assert.ok(await height() < before);
      await footer.locator(".invisible").evaluate(el => el.classList.remove("invisible"));
      const bounds = await footer.boundingBox();
      const centers = await footer.locator("nav button").evaluateAll(buttons =>
        buttons.map(button => {
          const rect = button.getBoundingClientRect();
          return rect.y + rect.height / 2;
        }));
      assert.deepEqual(centers, Array(3).fill(bounds.y + bounds.height - 18));
      assert.ok(await page.locator("textarea").isHidden());
      assert.ok(await page.getByText("replacement").isVisible());
      await page.getByText("up").click();
      await footer.evaluate(el => {
        el.querySelector("nav").remove();
        el.parentElement.style.position = "relative";
        el.parentElement.insertAdjacentHTML("beforeend",
          '<button data-prompt-jump-button style="position:absolute;bottom:16px;left:50%;translate:-50% 0;width:32px;height:32px;z-index:20" onclick="this.textContent=123">up</button>');
        el.insertAdjacentHTML("beforeend", "<aside>new card</aside>");
      });
      await restore.waitFor();
      await page.getByText("up").click();
      assert.ok(await page.getByText("123").isVisible());
      assert.ok(await page.getByText("new card").isHidden());
      await restore.click();
      assert.equal(await page.locator("textarea").inputValue(), "draft");
      assert.ok(await page.getByText("new card").isVisible());
      await expand.last().click();
      assert.ok(await page.getByText("replacement").isHidden());
      await page.evaluate(() => window.dispose());
      assert.ok(await page.getByText("replacement").isVisible());
      assert.equal(await page.locator("[data-chat-expand]").count(), 0);
    } finally { await browser.close(); }
  });
}

async function openScrollableChat(browser) {
  const page = await browser.newPage({ hasTouch: true });
  await page.setContent(`<div data-thread-window>
    <div data-page-scroll-viewport style="height:300px;overflow:auto">
      <section style="display:flex;flex-direction:column;min-height:100%">
      <main style="height:1000px"><div style="overflow:auto;height:40px"><p style="height:100px"></p></div></main>
      <footer data-scroll-footer style="position:sticky;bottom:0"><textarea style="height:120px">draft</textarea></footer>
      </section>
    </div></div>`);
  await page.addScriptTag({content: script + "\nwindow.dispose = mount()"});
  const area = page.locator("[data-page-scroll-viewport]");
  const settle = () => page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await area.evaluate(el => el.scrollTop = el.scrollHeight);
  await settle();
  return { page, area, settle };
}

for (const engine of [chromium, webkit]) {
  test(engine.name() + " loading a saved thread position keeps the composer visible", async () => {
    const browser = await engine.launch();
    try {
      const { page, area, settle } = await openScrollableChat(browser);
      for (const top of [650, 450, 205]) {
        await area.evaluate((el, y) => el.scrollTop = y, top);
        await settle();
        assert.ok(await page.locator("textarea").isVisible());
      }
      await area.evaluate(el => el.dispatchEvent(new WheelEvent("wheel", {deltaY: -30})));
      assert.ok(await page.locator("textarea").isHidden());
    } finally { await browser.close(); }
  });

  for (const early of [true, false]) {
    test(engine.name() + " slow scroll in 4-pixel steps, restore " + (early ? "on reversal" : "at bottom"), async () => {
      const browser = await engine.launch();
      try {
        const { page, area, settle } = await openScrollableChat(browser);
        const draft = page.locator("textarea");
        const footer = page.locator("footer");
        const startTop = await area.evaluate(el => el.scrollTop);
        const viewport = await area.boundingBox();
        assert.ok(await draft.isVisible());

        if (!early) await page.evaluate(() => setOptions(true, true, false));
        for (const delta of [-4, 4]) {
          for (let step = 1; step <= 8; step++) {
            const offset = delta < 0 ? step * 4 : 32 - step * 4;
            await area.evaluate((el, dy) => {
              el.dispatchEvent(new WheelEvent("wheel", {deltaY: dy}));
              el.scrollTop += dy;
            }, delta);
            await settle();
            const expanded = delta < 0 ? offset >= 24 : !early && offset > 0;
            const label = `${delta < 0 ? "out" : "back"} at ${offset}px from bottom`;
            assert.equal(await area.evaluate(el => el.scrollTop), startTop - offset, label);
            assert.equal(await draft.isHidden(), expanded, label);
            const box = await footer.boundingBox();
            assert.equal(box.y + box.height, viewport.y + viewport.height, label);
            if (expanded) assert.ok(box.height < 60, label);
          }
        }
      } finally { await browser.close(); }
    });
  }

  test(engine.name() + " independent settings, swipe direction and bottom boundary", async () => {
    const browser = await engine.launch();
    try {
      const { page, area, settle } = await openScrollableChat(browser);
      await page.evaluate(() => {
        const area = document.querySelector("[data-page-scroll-viewport]");
        window.bottom = () => area.scrollTop = area.scrollHeight;
        window.swipe = (dy, selector = "main", dx = 0) => {
          const el = document.querySelector(selector);
          for (const type of ["touchstart", "touchmove"]) {
            const event = new Event(type, { bubbles: true });
            Object.defineProperty(event, "touches", {value:[{
              clientY: type === "touchstart" ? 100 : 100 + dy,
              clientX: type === "touchstart" ? 100 : 100 + dx,
            }]});
            el.dispatchEvent(event);
          }
        };
        window.wheel = deltaY => area.dispatchEvent(new WheelEvent("wheel", {deltaY}));
        bottom();
        setOptions(false, true);
        swipe(80, "p");
        swipe(5);
        swipe(45, "main", 90);
      });
      const draft = page.locator("textarea");
      const button = page.locator("[data-chat-expand]");
      assert.ok(await button.isHidden());
      assert.ok(await draft.isVisible());
      // A swipe inside a scrollable output block can continue into the chat.
      await page.evaluate(() => swipe(60, "p"));
      await settle();
      assert.ok(await draft.isVisible(), "nested scrolling alone leaves the composer visible");
      await area.evaluate(el => el.scrollTop -= 48);
      await settle();
      assert.ok(await draft.isHidden(), "expand when the chat itself starts scrolling");
      await area.evaluate(el => el.scrollTop = 200);
      await settle();
      await page.evaluate(() => bottom());
      await settle();
      assert.ok(await draft.isVisible());

      for (const input of ["swipe", "wheel"]) {
        await page.evaluate(() => swipe(50));
        await area.evaluate(el => el.scrollTop = 200);
        await settle();
        assert.ok(await draft.isHidden());
        await page.evaluate(input => input === "swipe" ? swipe(-4) : wheel(1), input);
        assert.ok(await draft.isVisible());
        assert.equal(await area.evaluate(el => el.scrollTop), 200);
        await page.evaluate(() => bottom());
        await settle();
      }
      await page.evaluate(() => setOptions(false, true, false));
      for (const input of ["swipe", "wheel"]) {
        // Start slowly, still within the height of the tall footer.
        await area.evaluate(el => el.scrollTop -= 8);
        await settle();
        await page.evaluate(input => input === "swipe" ? swipe(50) : wheel(-50), input);
        await settle();
        assert.ok(await draft.isHidden());
        await area.evaluate(el => el.scrollTop = 200);
        await settle();
        assert.ok(await draft.isHidden());
        await page.evaluate(input => input === "swipe" ? swipe(-50) : wheel(50), input);
        await area.evaluate(el => el.scrollTop = el.scrollHeight - el.clientHeight - 10);
        await settle();
        assert.ok(await draft.isHidden());
        // Momentum reaches the end without any further touch or wheel input.
        await page.evaluate(() => bottom());
        await settle();
        assert.ok(await draft.isVisible());
        assert.ok(await area.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight <= 2));
      }
      await page.evaluate(() => setOptions(true, true));
      await button.evaluate(el => el.click());
      await settle();
      assert.ok(await draft.isHidden());
      await button.evaluate(el => el.click());
      await page.evaluate(() => { bottom(); swipe(50); setOptions(false, false); });
      assert.ok(await draft.isVisible());
      await page.evaluate(() => { setOptions(true, false); bottom(); swipe(50); wheel(-80); });
      assert.ok(await button.isVisible());
      assert.ok(await draft.isVisible());
      await button.evaluate(el => el.click());
      assert.ok(await draft.isHidden());
      await button.evaluate(el => el.click());
      await area.evaluate(el => el.scrollTop = 200);
      await settle();
      assert.ok(await draft.isVisible(), "disabled gestures ignore scrolling");
      await page.evaluate(() => {
        document.querySelector("main").style.height = "100px";
        setOptions(false, true);
      });
      await settle();
      await page.evaluate(() => swipe(50));
      await settle();
      assert.ok(await draft.isHidden(), "short chat expands even when scrollTop is zero");
      await page.evaluate(() => swipe(-50));
      assert.ok(await draft.isVisible());
      await page.evaluate(() => { setOptions(true, true); window.dispose(); bottom(); swipe(50); });
      assert.ok(await draft.isVisible());
    } finally { await browser.close(); }
  });
}
