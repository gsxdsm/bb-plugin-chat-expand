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
      description: "With gestures enabled, let the composer and plugin cards scroll away with the chat, or hide them immediately.",
      options: ["move", "hide"],
      experimental_optionLabels: { move: "Move with the chat", hide: "Hide immediately" },
      default: "move",
    },
    restoreOnScrollUp: {
      type: "boolean",
      label: "Show composer on scroll up",
      description: "With gestures enabled, show the composer as soon as you swipe up toward newer messages. Turn off to wait until you reach the bottom.",
      default: true,
    },
    dismissKeyboard: {
      type: "boolean",
      label: "Dismiss keyboard on scroll",
      description: "On phones and tablets, close the on-screen keyboard when you swipe through the chat. Your draft stays in place.",
      default: false,
    },
  });
}
