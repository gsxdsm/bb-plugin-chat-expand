---
name: chat-expand
description: Show more agent output in bb by hiding or restoring the current chat's composer and plugin cards.
---

Choose **Expand chat** beside the scroll arrows. Choose **Restore composer** in
the same place to reply or see pending requests. The buttons also work with
Tab and Enter. Each pane starts in normal mode when its footer mounts.

Drafts stay mounted. All footer content, including approvals, is hidden while
expanded.

Swipe down toward earlier messages to expand. Swipe up toward newer messages to bring the composer back. Wheel and trackpad scrolling follow the same rule.

In Plugins → Chat Expand, **Show expand button** and **Enable scroll gestures**
are independent and default to on. Turning both off restores the composer.
Use `bb plugin config chat-expand set showButton false` or
`bb plugin config chat-expand set gestures false` to disable either.
Set the value to `true` to enable it.

**When scrolling back** is `move` (default) to let the composer and cards
scroll away with the chat, or `hide` to hide them immediately. Set it with
`bb plugin config chat-expand set scrollBehavior hide`.

Turn off **Show composer on scroll up** to wait until you reach the bottom. This option defaults to on and only applies when gestures are enabled.

**Dismiss keyboard on scroll** closes the on-screen keyboard when the user
swipes through the chat. It defaults to off and works with gestures on or off:
`bb plugin config chat-expand set dismissKeyboard true`.
