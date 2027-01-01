import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { Autostart } from "./desktop/autostart.js";
import { selectBackend } from "./desktop/backend.js";
import { MenuEntry } from "./desktop/menu-entry.js";
import { Notifier } from "./desktop/notifier.js";
import { hasTray, startTray } from "./desktop/tray.js";

export function linuxPlatform(env: NodeJS.ProcessEnv = process.env, home = homedir()) {
  const data = env.XDG_DATA_HOME;
  const config = env.XDG_CONFIG_HOME;
  const dataHome = data && isAbsolute(data) ? data : join(home, ".local", "share");
  return {
    dataDirectory: join(dataHome, "asomo", "electron"),
    traySupported: Boolean(env.DBUS_SESSION_BUS_ADDRESS),
    hasTray,
    autostart: new Autostart(config && isAbsolute(config) ? config : join(home, ".config")),
    menuEntry: new MenuEntry(dataHome),
    startTray,
    createNotifier: () => new Notifier(),
    selectBackend,
  };
}

export type Platform = ReturnType<typeof linuxPlatform>;

export function selectPlatform(name: NodeJS.Platform = process.platform): Platform {
  if (name === "linux") return linuxPlatform();
  throw new Error(`Asomo does not support ${name} yet.`);
}
