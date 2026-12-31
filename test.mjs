import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { chromium, webkit } from "playwright";

const script = ts.transpile(readFileSync("controls.ts", "utf8"), {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
}).replace("export function mount", "function mount");

for (const engine of [chromium, webkit]) {
  test(engine.name() + " keeps controls usable across footer updates", async () => {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 375, height: 640 } });
      page.setDefaultTimeout(2500);
      await page.setContent(`<style>
        [data-thread-window]{height:300px;overflow:auto}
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
      await page.addScriptTag({content: script + "\nwindow.dispose = mount()"});
      const expand = page.getByRole("button", {name:"Expand chat"});
      const restore = page.getByRole("button", {name:"Restore composer"});
      const footer = page.locator("footer").first();
      const height = async () => (await footer.boundingBox()).height;
      const before = await height();
      await expand.first().click();
      assert.ok(await height() < before);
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
