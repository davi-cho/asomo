import { setTimeout as setTimeoutAsync } from "node:timers/promises";
import dbus from "@particle/dbus-next";
import type { Application } from "../core/application.js";
import { StatusItem, type TrayCommand, TrayMenu } from "./status-item.js";

const watcher = "org.kde.StatusNotifierWatcher";
const destination = { destination: watcher, path: "/StatusNotifierWatcher" };

async function queryWatcher(bus: dbus.MessageBus) {
  const reply = await bus.call(
    new dbus.Message({
      ...destination,
      interface: "org.freedesktop.DBus.Properties",
      member: "GetAll",
      signature: "s",
      body: [watcher],
    }),
  );
  const properties = reply?.body[0];
  return {
    hasHost: properties?.IsStatusNotifierHostRegistered?.value === true,
    items: (properties?.RegisteredStatusNotifierItems?.value ?? []) as string[],
  };
}

/** Whether the desktop shows tray icons. A desktop that is slow to reply is assumed to. */
export async function hasTray(): Promise<boolean> {
  const bus = dbus.sessionBus();
  const deadline = new AbortController();
  try {
    return await Promise.race([
      new Promise<boolean>((resolve) => bus.on("error", () => resolve(false))),
      queryWatcher(bus).then(({ hasHost }) => hasHost),
      setTimeoutAsync(1000, true, { signal: deadline.signal }),
    ]);
  } catch {
    return false;
  } finally {
    deadline.abort();
    bus.disconnect();
  }
}

// Closing a dedicated connection unregisters just this item on Linux.
export function startTray(
  application: Application,
  command: (action: TrayCommand) => void,
  update: (available: boolean) => void,
) {
  const bus = dbus.sessionBus();
  const path = `/Asomo/item_${Buffer.from(application.id).toString("hex")}`;
  const item = new StatusItem(application, path, () => command("toggle"));
  bus.export(path, item);
  const menu = new TrayMenu(application, command);
  bus.export(item.Menu, menu);

  let stopped = false;
  let timer: NodeJS.Timeout;
  let pending: Promise<boolean> | undefined;
  let previous: boolean | undefined;
  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    // The desktop may still query the icon. Replying on a closing connection throws.
    bus.send = () => {};
    bus.disconnect();
  }
  function fail() {
    if (stopped) return;
    stop();
    update(false);
  }
  bus.on("error", fail);

  async function status() {
    const { hasHost, items } = await queryWatcher(bus);
    if (!hasHost) return "offline";
    const owner = (bus as typeof bus & { name: string }).name;
    // The extension of GNOME writes an "@" in between.
    const ours = [owner + path, `${owner}@${path}`];
    return items.some((item) => ours.includes(item)) ? "registered" : "missing";
  }

  async function synchronize() {
    const current = await status();
    if (stopped || current !== "missing") return current === "registered";
    await bus.call(
      new dbus.Message({
        ...destination,
        interface: watcher,
        member: "RegisterStatusNotifierItem",
        signature: "s",
        body: [path],
      }),
    );
    return !stopped && (await status()) === "registered";
  }

  async function check() {
    if (stopped) return;
    // A desktop that stops replying may come back, so the pending attempt is kept.
    pending ??= synchronize()
      .catch(() => false)
      .finally(() => {
        pending = undefined;
      });
    const deadline = new AbortController();
    const available = await Promise.race([
      pending,
      setTimeoutAsync(2500, false, { signal: deadline.signal }).catch(() => false),
    ]);
    deadline.abort();
    if (stopped) return;
    if (previous !== available) update(available);
    previous = available;
    if (!stopped) timer = setTimeout(check, 3000);
  }
  void check();
  return {
    stop,
    setIcon(pixels: Buffer) {
      if (!stopped) item.setIcon(pixels);
    },
    translate() {
      if (!stopped) menu.translate();
    },
    setMuted(muted: boolean) {
      if (!stopped) menu.setMuted(muted);
    },
  };
}
