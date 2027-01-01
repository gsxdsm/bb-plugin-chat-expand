# Chat Expand

Use the diagonal arrows beside the chat scroll controls to hide or restore
the composer and cards in that pane. Restore the composer to see any pending
approvals. Drafts stay mounted.

Swipe down to read history. Swipe up toward newer messages to bring the composer back. Wheel and trackpad scrolling work too. In Plugins → Chat Expand,
toggle **Show expand button** and **Enable scroll gestures** independently.
Both default to on. Turning both off restores the composer.

**When scrolling back** sets what happens to the composer and the cards above it:

- **Move with the chat** (default) scrolls them away with the messages. They scroll back in at the same pace, and return at once if you type in the composer or tap the diagonal arrows.
- **Hide immediately** removes them as soon as you scroll back.

Turn off **Show composer on scroll up** to wait until you reach the bottom. This option defaults to on and only applies when gestures are enabled.

Turn on **Dismiss keyboard on scroll** to close the on-screen keyboard when you swipe through the chat. It defaults to off and works with gestures on or off. Swiping inside the composer keeps the keyboard open.

The content script depends on bb's thread window, sticky footer and scroll
button markup. If the scroll button is absent it adds a separate control row.

Run `npm ci --legacy-peer-deps`, `npx playwright install chromium webkit`,
`npm test`, `npm run typecheck` and `bb plugin build` to verify locally.
