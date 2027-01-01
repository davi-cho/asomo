import { expect, test } from "vitest";
import {
  decideWindowAction,
  type WindowAction,
  type WindowEvent,
  type WindowState,
} from "./window-policy.js";

const policy = { startHidden: true, closeAction: "hide" } as const;

test.each<[WindowEvent, WindowState, WindowAction, WindowAction]>([
  ["startup", "closed", "open-hidden", "open"],
  ["toggle", "closed", "open", "open"],
  ["toggle", "visible", "hide", "none"],
  ["toggle", "elsewhere", "show", "show"],
  ["toggle", "hidden", "show", "show"],
  ["close-requested", "visible", "hide", "allow-close"],
  ["close-requested", "elsewhere", "hide", "allow-close"],
  ["close-requested", "hidden", "allow-close", "allow-close"],
  ["toggle", "minimized", "show", "show"],
  ["close-requested", "minimized", "hide", "allow-close"],
  ["tray-changed", "minimized", "none", "show"],
  ["tray-changed", "visible", "none", "none"],
  ["tray-changed", "hidden", "none", "show"],
])("%s while %s: %s with a tray, %s without", (event, state, withTray, withoutTray) => {
  const decide = (trayAvailable: boolean) =>
    decideWindowAction({ state, trayAvailable, quitting: false }, event, policy);
  expect(decide(true)).toBe(withTray);
  expect(decide(false)).toBe(withoutTray);
});

test("quitting always lets windows close and never reopens them", () => {
  const context = { state: "visible", trayAvailable: true, quitting: true } as const;
  expect(decideWindowAction(context, "close-requested", policy)).toBe("allow-close");
  expect(decideWindowAction(context, "toggle", policy)).toBe("none");
});
