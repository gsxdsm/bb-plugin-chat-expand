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
      description: "Swipe down to expand while reading history. At the bottom, swipe up again to restore the composer. Also works with a mouse wheel or trackpad.",
      default: true,
    },
  });
}
