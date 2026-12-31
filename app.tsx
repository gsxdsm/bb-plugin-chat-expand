import { definePluginApp } from "@get-bb/plugin-sdk/app";
import { mount } from "./controls";

export default definePluginApp((app) => {
  app.contentScripts.register({ id: "chat-expand", mount });
});
