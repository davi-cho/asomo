import { mkdirSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { app, dialog } from "electron";
import { configDirectory, loadConfig } from "./config/load.js";
import {
  abandonedSession,
  allowDevices,
  createConfig,
  removeApplication,
  saveApplication,
  saveLanguage,
} from "./config/save.js";
import type { Application, Profile } from "./core/application.js";
import type { TrayCommand } from "./desktop/status-item.js";
import { registerSettingsScheme, SettingsWindow } from "./electron/settings-window.js";
import { Windows } from "./electron/windows.js";
import { type Platform, selectPlatform } from "./platform.js";
import { availableLanguages, currentTexts, setLanguage, text } from "./texts.js";

function main() {
  if (process.versions.electron.split(".")[0] !== "44") {
    throw new Error("Asomo requires Electron 44.");
  }
  // The AppImage launcher adds it when the system forbids the sandbox that contains the websites.
  if (app.commandLine.hasSwitch("no-sandbox")) {
    app.whenReady().then(refuseWithoutSandbox).catch(fail);
    return;
  }
  app.enableSandbox();
  // Some sites, such as WhatsApp, reject browsers they do not recognize.
  app.userAgentFallback = app.userAgentFallback.replace(
    /(like Gecko\) ).*?(Chrome\/\S+).*?(Safari\/\S+).*/,
    "$1$2 $3",
  );
  const platform = selectPlatform();
  mkdirSync(platform.dataDirectory, { recursive: true, mode: 0o700 });
  app.setPath("userData", platform.dataDirectory);
  app.setPath("sessionData", platform.dataDirectory);
  // The desktop starts Asomo like this. Whoever opens it wants to see something.
  const background = process.argv.includes("--background");
  if (!app.requestSingleInstanceLock({ background })) {
    app.quit();
    return;
  }
  try {
    platform.autostart.update();
    platform.menuEntry.update();
  } catch (error) {
    console.warn(`Could not update the desktop entries: ${error}`);
  }

  const directory = process.env.ASOMO_CONFIG_DIR ?? configDirectory();
  createConfig(directory);
  let config = loadConfig(directory);
  registerSettingsScheme();

  const trays = new Map<string, ReturnType<Platform["startTray"]>>();
  const reopening = new Map<string, Application>();
  const erasing = new Map<string, Promise<void>>();
  /** Applications that will soon have a window, so Asomo must not quit without one. */
  const opening = new Set<string>();
  let settingsWanted = !background;
  const windows = new Windows(platform.selectBackend(config.desktop), platform.createNotifier(), {
    closed(id) {
      stopTray(id);
      const next = reopening.get(id);
      reopening.delete(id);
      if (next) openWhenErased(next);
      eraseAbandoned(id);
      settings.changed();
    },
    iconChanged(id, pixels) {
      trays.get(id)?.setIcon(pixels);
      settings.changed();
    },
    allowDevices(id, devices) {
      allowDevices(directory, id, devices);
      config = loadConfig(directory);
      const application = config.apps.get(id);
      if (!application) throw new Error(`Unknown application ${id}`);
      settings.changed();
      return application;
    },
  });
  const settings = new SettingsWindow({
    state: async () => ({
      tray: platform.traySupported && (await platform.hasTray()),
      ...currentTexts(),
      languages: availableLanguages(),
      chosenLanguage: config.language,
      autostart: platform.autostart.isEnabled(),
      menuEntry: platform.menuEntry.installed ? undefined : platform.menuEntry.exists(),
      applications: [...config.apps.values()].map((application) => ({
        id: application.id,
        name: application.name,
        url: application.url,
        session: application.profile.name,
        start: !application.autostart
          ? "none"
          : application.window.startHidden
            ? "hidden"
            : "visible",
        notifications: application.notifications,
        restoreOnClick: application.restoreOnClick,
        titleBadge: application.titleBadge,
        notificationName: application.notificationName ?? "",
        microphone: application.microphone,
        camera: application.camera,
        screen: application.screen,
        clipboard: application.clipboard,
        downloads: application.downloads,
        customIcon: application.icon !== undefined,
        running: windows.has(application.id),
        pixels: windows.icon(application.id),
      })),
    }),
    save(form, id, chosenIcon) {
      const saved = saveApplication(directory, form, id, chosenIcon);
      const previous = config.apps.get(saved);
      config = loadConfig(directory);
      const application = config.apps.get(saved);
      forget(previous);
      if (previous && !windows.has(saved)) {
        // A closed website stays closed.
        eraseAbandoned(saved);
        settings.changed();
      } else if (application && !isDeepStrictEqual(running(application), running(previous))) {
        start(application);
      } else settings.changed();
      return saved;
    },
    bringForward: (window) => windows.bringForward(window).catch(fail),
    setAutostart: (enabled) => platform.autostart.set(enabled),
    setMenuEntry(enabled) {
      if (enabled) platform.menuEntry.add();
      else platform.menuEntry.remove();
    },
    setLanguage(language) {
      saveLanguage(directory, language);
      config = loadConfig(directory);
      applyLanguage();
      for (const tray of trays.values()) tray.translate();
    },
    remove(id) {
      removeApplication(directory, id);
      const application = config.apps.get(id);
      config = loadConfig(directory);
      forget(application);
      if (windows.has(id) && application) windows.close(application);
      else {
        stopTray(id);
        eraseAbandoned(id);
      }
    },
    open(id) {
      const application = config.apps.get(id);
      if (!application) return;
      if (windows.has(id)) windows.show(application).catch(fail);
      else start(application);
    },
  });

  function applyLanguage() {
    setLanguage(config.language ? [config.language] : app.getPreferredSystemLanguages());
  }

  const abandoned = new Map<string, Profile>();

  /** Its session is erased once the window is closed, unless another application uses it. */
  function forget(application: Application | undefined) {
    const profile = abandonedSession(application, config.apps);
    if (application && profile) abandoned.set(application.id, profile);
  }

  function eraseAbandoned(id: string) {
    const profile = abandoned.get(id);
    if (!profile) return;
    abandoned.delete(id);
    const erased = windows
      .eraseSession(profile)
      .catch((error) => console.error(`Could not erase ${profile.name}: ${error.message}`))
      .finally(() => erasing.delete(profile.name));
    erasing.set(profile.name, erased);
  }

  /** A new application may reuse the name of a session that is still being erased. */
  function openWhenErased(application: Application) {
    opening.add(application.id);
    const pending = erasing.get(application.profile.name);
    if (pending) pending.then(() => open(application));
    else open(application);
  }

  function stopTray(id: string) {
    trays.get(id)?.stop();
    trays.delete(id);
    opening.delete(id);
  }

  /** The settings window goes last, so that it is not left behind the others. */
  function opened(id: string) {
    opening.delete(id);
    if (opening.size > 0 || !settingsWanted) return;
    settingsWanted = false;
    settings.show();
  }

  /** Opens an application with its latest settings, as visible or hidden as it was. */
  function start(application: Application) {
    const { id } = application;
    const startHidden = application.trayEnabled && windows.isHidden(id);
    const next = { ...application, window: { ...application.window, startHidden } };
    if (windows.has(id)) {
      reopening.set(id, next);
      windows.close(application);
    } else {
      stopTray(id);
      openWhenErased(next);
      eraseAbandoned(id);
    }
  }

  function run(application: Application, command: TrayCommand) {
    if (!trays.has(application.id)) return;
    if (command === "quit") app.quit();
    if (command === "close") windows.close(application);
    if (command === "settings") settings.show(application.id);
    if (command === "reload") windows.reload(application);
    if (command === "mute") {
      trays.get(application.id)?.setMuted(windows.toggleMuted(application));
    }
    if (command === "toggle") windows.toggle(application).catch(fail);
  }

  function open(application: Application) {
    if (!application.trayEnabled || !platform.traySupported) {
      windows.setTray(application, false);
      opened(application.id);
      settings.changed();
      return;
    }
    const tray = platform.startTray(
      application,
      // Let D-Bus return the menu event before closing its connection.
      (command) => setImmediate(run, application, command),
      (available) => {
        windows.setTray(application, available);
        opened(application.id);
        settings.changed();
      },
    );
    if (windows.isMuted(application.id)) tray.setMuted(true);
    trays.set(application.id, tray);
  }

  app.on("second-instance", (_event, _arguments, _directory, data) => {
    if ((data as { background?: boolean } | undefined)?.background) return;
    app
      .whenReady()
      .then(() => settings.show())
      .catch(fail);
  });
  app.on("window-all-closed", () => {
    if (opening.size === 0) app.quit();
  });
  app.on("before-quit", (event) => {
    windows.quit();
    if (erasing.size === 0) return;
    // Otherwise part of a removed session could stay on the disk.
    event.preventDefault();
    Promise.all(erasing.values()).then(() => app.quit());
  });
  app.on("will-quit", () => {
    for (const tray of trays.values()) tray.stop();
  });
  app
    .whenReady()
    .then(() => {
      applyLanguage();
      const initial = [...config.apps.values()].filter(({ autostart }) => autostart);
      initial.forEach(openWhenErased);
      if (initial.length > 0) return;
      // At login, a window without a reason would be a nuisance, and so would a hidden process.
      if (background) app.quit();
      else settings.show();
    })
    .catch(fail);
}

/** Leaves out what only matters the next time, so changing it does not reload the website. */
function running(application: Application | undefined) {
  if (!application) return undefined;
  const { autostart: _autostart, window, ...rest } = application;
  return { ...rest, closeAction: window.closeAction };
}

function refuseWithoutSandbox() {
  setLanguage(app.getPreferredSystemLanguages());
  dialog.showErrorBox(text("error_sandbox"), text("error_sandbox_help"));
  app.exit(1);
}

function fail(error: unknown) {
  console.error(error instanceof Error ? error.message : error);
  app.exit(1);
}

try {
  main();
} catch (error) {
  fail(error);
}
