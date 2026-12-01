// Preload for the prototype's run: the UI kit and the Herdr API are stubs, never the real ones
// (herdr-app's own run in tests/ uses other fakes; the two worlds never share one process).
import { mock } from "bun:test";
import * as ui from "./stub/ui.mjs";
import * as herdr from "./stub/herdr.mjs";

mock.module("gpui-kit", () => ui);
mock.module("gpui-base", () => ui);
mock.module("herdr", () => herdr);
