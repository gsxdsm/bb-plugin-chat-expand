# Chat Expand

Use the diagonal arrows beside the chat scroll controls to hide or restore
the composer and cards in that pane. Restore the composer to see any pending
approvals. Drafts stay mounted.

Swipe down to read history. Once at the bottom, swipe up again to restore
the composer. Wheel and trackpad scrolling work too. In Plugins → Chat Expand,
toggle **Show expand button** and **Enable scroll gestures** independently.
Both default to on. Turning both off restores the composer.

The content script depends on bb's thread window, sticky footer and scroll
button markup. If the scroll button is absent it adds a separate control row.

Run `npm ci --legacy-peer-deps`, `npx playwright install chromium webkit`,
`npm test`, `npm run typecheck` and `bb plugin build` to verify locally.
