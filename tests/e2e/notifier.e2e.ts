import { expect, onTestFinished, test, vi } from "vitest";
import { Notifier } from "../../src/desktop/notifier.js";
import { startDesktop } from "./desktop.js";

test("a notice fails when the desktop stops replying, and the next one recovers", async () => {
  const desktop = await startDesktop();
  onTestFinished(() => desktop.stop());
  vi.stubEnv("DBUS_SESSION_BUS_ADDRESS", desktop.env.DBUS_SESSION_BUS_ADDRESS);
  onTestFinished(() => void vi.unstubAllEnvs());
  const notifier = new Notifier(500);
  const listener = { clicked: vi.fn(), closed: vi.fn() };
  const notice = { appName: "Chat", title: "First", body: "", persistent: false };
  await notifier.show(notice, listener);
  desktop.pause();
  await expect(notifier.show({ ...notice, title: "Lost" }, listener)).rejects.toThrow();
  desktop.resume();
  expect(listener.closed).toHaveBeenCalled();
  await notifier.show({ ...notice, title: "Second" }, listener);
  expect(desktop.notifications).toContain("Second");
});
