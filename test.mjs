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
  await page.addScriptTag({content: script + `\nwindow.dispose = mount();
    const setHide = (button, gestures, early = true) => setOptions(button, gestures, early, false);
    setHide(true, true);`});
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

        if (!early) await page.evaluate(() => setHide(true, true, false));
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
        setHide(false, true);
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
      await page.evaluate(() => setHide(false, true, false));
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
      await page.evaluate(() => setHide(true, true));
      await button.evaluate(el => el.click());
      await settle();
      assert.ok(await draft.isHidden());
      await button.evaluate(el => el.click());
      await page.evaluate(() => { bottom(); swipe(50); setHide(false, false); });
      assert.ok(await draft.isVisible());
      await page.evaluate(() => { setHide(true, false); bottom(); swipe(50); wheel(-80); });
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
        setHide(false, true);
      });
      await settle();
      await page.evaluate(() => swipe(50));
      await settle();
      assert.ok(await draft.isHidden(), "short chat expands even when scrollTop is zero");
      await page.evaluate(() => swipe(-50));
      assert.ok(await draft.isVisible());
      await page.evaluate(() => { setHide(true, true); window.dispose(); bottom(); swipe(50); });
      assert.ok(await draft.isVisible());
    } finally { await browser.close(); }
  });
}

for (const engine of [chromium, webkit]) {
  for (const early of [true, false]) {
    test(engine.name() + " composer moves with the chat, returns " + (early ? "on reversal" : "at bottom"), async () => {
      const browser = await engine.launch();
      try {
        const page = await browser.newPage();
        // Same nesting and button offsets as bb's page footer.
        await page.setContent(`<style>
          body{margin:0}
          section{display:flex;flex-direction:column;min-height:100%}
          nav{display:flex;height:0;align-items:center;justify-content:center}
          nav button{width:32px;height:32px;box-sizing:border-box;margin:-80px 0 0}
          footer{position:sticky;bottom:0;flex:none}
          textarea{display:block;box-sizing:border-box;height:120px}
        </style>
        <div data-thread-window><div data-page-scroll-viewport style="height:400px;overflow:auto;overflow-anchor:none">
          <section><main style="height:1600px;flex:none"></main>
          <footer data-scroll-footer><div style="position:relative"><div style="padding:0 16px">
            <nav><button aria-label="Scroll to latest event">down</button></nav>
            <div data-app-composer><aside style="height:60px">card</aside><textarea>draft</textarea></div>
          </div></div></footer></section>
        </div></div>`);
        await page.addScriptTag({content: script + `\nwindow.dispose = mount(); setOptions(true, true, ${early})`});
        const area = page.locator("[data-page-scroll-viewport]");
        const draft = page.locator("textarea");
        const button = page.locator("[data-chat-expand]");
        const settle = () => page.evaluate(() => new Promise(resolve =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        const jump = async top => {
          await area.evaluate((el, top) => el.scrollTop = top, top);
          await settle();
        };
        const scroll = async dy => {
          await area.evaluate((el, dy) => {
            el.dispatchEvent(new WheelEvent("wheel", {deltaY: dy}));
            el.scrollTop += dy;
          }, dy);
          await settle();
        };
        // Pixels of footer showing, and its gap below the transcript.
        const state = () => page.evaluate(() => {
          const footer = document.querySelector("footer").getBoundingClientRect();
          return {
            shown: 400 - footer.top,
            gap: footer.top - document.querySelector("main").getBoundingClientRect().bottom,
            range: document.querySelector("[data-page-scroll-viewport]").scrollHeight,
          };
        });
        const end = 1600 + 180 - 400;

        // Opening a thread partway through leaves the composer in view.
        for (const top of [end, 700, 300, end]) {
          await jump(top);
          assert.equal((await state()).shown, 180, `restored at ${top}`);
        }
        await page.waitForTimeout(450);

        for (let offset = 4; offset <= 40; offset += 4) {
          await scroll(-4);
          assert.deepEqual(await state(), { shown: 180 - offset, gap: 0, range: 1780 }, `${offset}px back`);
        }
        assert.equal(await button.getAttribute("aria-label"), "Expand chat");
        await scroll(-400);
        assert.ok((await state()).shown <= 0);
        assert.equal(await button.getAttribute("aria-label"), "Restore composer");
        assert.equal(await draft.inputValue(), "draft");
        const centers = await page.locator("nav button").evaluateAll(buttons => buttons.map(el => {
          const rect = el.getBoundingClientRect();
          return rect.y + rect.height / 2;
        }));
        assert.deepEqual(centers, [382, 382], "arrows rest low, in reach");

        await page.evaluate(() => document.querySelector("aside").style.height = "100px");
        await settle();
        assert.ok((await state()).shown <= 0, "a growing card stays out of view");
        await page.evaluate(() => document.querySelector("aside").style.height = "60px");
        await settle();
        await area.evaluate(el => {
          document.querySelector("main").style.height = "2000px";
          el.scrollTop += 400;
        });
        await settle();
        assert.ok((await state()).shown <= 0, "loading older messages is not a scroll");

        const away = await state();
        for (let step = 1; step <= 10; step++) {
          await scroll(4);
          const { shown } = await state();
          assert.equal(shown, early ? away.shown + step * 4 : away.shown, `${step * 4}px forward`);
        }
        if (early) {
          await scroll(-12);
          assert.equal((await state()).shown, away.shown + 28, "reversing again hides it at the same pace");
        }
        await scroll(-60);
        assert.ok((await state()).shown <= 0);

        // New output changes the distance to the bottom without a scroll event.
        await page.evaluate(() => document.querySelector("main").style.height = "2100px");
        await settle();
        const streamed = (await state()).shown;
        await scroll(20);
        assert.equal((await state()).shown, streamed + (early ? 20 : 0), "first scroll after new output");
        await scroll(-60);

        // iOS reports positions past the top while the page bounces.
        await scroll(-2000);
        const top = (await state()).shown;
        await area.evaluate(async el => {
          const bounce = y => {
            if (y) Object.defineProperty(el, "scrollTop", { configurable: true, get: () => y });
            else delete el.scrollTop;
            el.dispatchEvent(new Event("scroll"));
          };
          for (const y of [-30, -60, -20, 0]) bounce(y);
        });
        assert.equal((await state()).shown, top, "bouncing at the top is not a scroll");
        await scroll(600);
        await scroll(-300);

        await button.evaluate(el => el.click());
        assert.equal((await state()).shown, 180, "restore button");
        assert.equal(await button.getAttribute("aria-label"), "Expand chat");
        await scroll(-300);
        assert.ok((await state()).shown <= 0);
        await draft.evaluate(el => el.focus({preventScroll: true}));
        assert.equal((await state()).shown, 180, "focusing the composer");
        await scroll(-300);
        await scroll(2000);
        assert.deepEqual(await state(), { shown: 180, gap: 0, range: 2280 }, "back at the bottom");

        await scroll(-300);
        await page.evaluate(() => setOptions(true, true, true, false));
        assert.equal((await state()).shown, 180, "switching to Hide immediately");
        await scroll(-30);
        assert.ok(await draft.isHidden());
        await page.evaluate(() => { window.dispose(); });
        assert.ok(await draft.isVisible());
        assert.equal(await page.locator("footer").evaluate(el => el.style.bottom), "");
      } finally { await browser.close(); }
    });
  }
}

for (const engine of [chromium, webkit]) {
  test(engine.name() + " swiping the chat dismisses the keyboard when enabled", async () => {
    const browser = await engine.launch();
    try {
      const { page } = await openScrollableChat(browser);
      const focusedAfter = (dy, { dx = 0, on = true, gestures = true, from = "main" } = {}) =>
        page.evaluate(({ dy, dx, on, gestures, from }) => {
          setOptions(true, gestures, true, true, on);
          const draft = document.querySelector("textarea");
          draft.focus({ preventScroll: true });
          const target = document.querySelector(from);
          for (const [type, moved] of [["touchstart", 0], ["touchmove", 1]]) {
            const event = new Event(type, { bubbles: true });
            Object.defineProperty(event, "touches", { value: [{ clientX: 100 + dx * moved, clientY: 100 + dy * moved }] });
            target.dispatchEvent(event);
          }
          return document.activeElement === draft;
        }, { dy, dx, on, gestures, from });
      assert.equal(await focusedAfter(40, { on: false }), true, "off by default");
      assert.equal(await focusedAfter(5), true, "a tap that wobbles");
      assert.equal(await focusedAfter(20, { dx: 60 }), true, "a sideways swipe");
      assert.equal(await focusedAfter(40, { from: "textarea" }), true, "scrolling the draft itself");
      assert.equal(await focusedAfter(40), false, "toward history");
      assert.equal(await focusedAfter(-40), false, "toward newer messages");
      assert.equal(await focusedAfter(40, { gestures: false }), false, "with gestures off");
      assert.equal(await page.locator("textarea").inputValue(), "draft");
      await page.evaluate(() => window.dispose());
      assert.equal(await focusedAfter(40), true, "after unloading");
    } finally { await browser.close(); }
  });
}
