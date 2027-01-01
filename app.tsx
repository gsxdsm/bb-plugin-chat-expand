import { useEffect } from "react";
import { definePluginApp, useSettings } from "@get-bb/plugin-sdk/app";
import { mount, setOptions } from "./controls";

function SettingsBridge() {
  const { values, isLoading } = useSettings();
  useEffect(() => {
    if (isLoading) return;
    setOptions(
      values?.showButton !== false,
      values?.gestures !== false,
      values?.restoreOnScrollUp !== false,
      values?.scrollBehavior !== "hide",
      values?.dismissKeyboard === true,
    );
  }, [values, isLoading]);
  return null;
}

export default definePluginApp((app) => {
  app.contentScripts.register({ id: "chat-expand", mount });
  app.slots.experimental_appOverlay({ id: "settings", component: SettingsBridge });
});
