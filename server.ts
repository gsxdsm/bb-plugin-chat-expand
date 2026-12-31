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
    restoreOnScrollUp: {
      type: "boolean",
      label: "Show composer on scroll up",
      description: "With gestures enabled, show the composer as soon as you swipe up toward newer messages. Turn off to wait until you reach the bottom.",
      default: true,
    },
  });
}
