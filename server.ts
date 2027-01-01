import type { BbPluginApi } from "@get-bb/plugin-sdk";

export default function plugin(bb: BbPluginApi) {
  bb.settings.define({
    showButton: {
      type: "boolean",
      label: "Show expand button",
      description: "Toggle the composer and plugin cards beside the scroll arrows.",
      default: true,
    },
    gestures: {
      type: "boolean",
      label: "Enable scroll gestures",
      description: "Swipe down to expand while reading history. Also works with a mouse wheel or trackpad.",
      default: true,
    },
    scrollBehavior: {
      type: "select",
      label: "When scrolling back",
      description: "With gestures enabled, hide the composer and plugin cards immediately, or let them scroll away with the chat.",
      options: ["hide", "move"],
      experimental_optionLabels: { hide: "Hide immediately", move: "Move with the chat" },
      default: "hide",
    },
    restoreOnScrollUp: {
      type: "boolean",
      label: "Show composer on scroll up",
      description: "With gestures enabled, show the composer as soon as you swipe up toward newer messages. Turn off to wait until you reach the bottom.",
      default: true,
    },
  });
}
