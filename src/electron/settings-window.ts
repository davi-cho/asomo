import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, protocol, session } from "electron";
import { SettingsError } from "../config/save.js";
import type { ApplicationForm, Problem, SettingsState } from "../core/settings.js";
import { text } from "../texts.js";
import { loadIcon } from "./icon.js";
import { ask } from "./questions.js";
import { fittingHeight } from "./window-size.js";

const address = "asomo://settings/";
const root = new URL("../../", import.meta.url);
const files: Record<string, [path: string, type: string]> = {
  "/": ["ui/settings.html", "text/html"],
  "/settings.css": ["ui/settings.css", "text/css"],
  "/icon.svg": ["ui/icon.svg", "image/svg+xml"],
  "/page.js": ["dist/settings/page.js", "text/javascript"],
};
const policy = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'";

export interface SettingsActions {
  state(): Promise<SettingsState>;
  save(form: ApplicationForm, id: string | undefined, chosenIcon: string | undefined): string;
  remove(id: string): void;
  open(id: string): void;
  bringForward(window: BrowserWindow): void;
  setAutostart(enabled: boolean): void;
  setMenuEntry(enabled: boolean): void;
  setLanguage(language: string | undefined): void;
}

/** Must run before Electron is ready. The page needs a real origin to load its script. */
export function registerSettingsScheme() {
  protocol.registerSchemesAsPrivileged([
    { scheme: "asomo", privileges: { standard: true, secure: true } },
  ]);
}

export class SettingsWindow {
  private window?: BrowserWindow;
  private chosenIcon?: string;

  constructor(private readonly actions: SettingsActions) {}

  show(id?: string) {
    if (!this.window) {
      this.open(id);
      return;
    }
    if (id) this.window.webContents.send("settings:select", id);
    this.actions.bringForward(this.window);
  }

  /** The list shows icons and running applications, which change on their own. */
  changed() {
    this.window?.webContents.send("settings:changed");
  }

  private open(id = "") {
    const window = new BrowserWindow({
      width: 900,
      height: fittingHeight(760),
      minWidth: 620,
      minHeight: 420,
      title: windowTitle(),
      autoHideMenuBar: true,
      webPreferences: {
        preload: fileURLToPath(new URL("./settings-preload.cjs", import.meta.url)),
        session: settingsSession(),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    this.window = window;
    this.chosenIcon = undefined;
    window.on("page-title-updated", (event) => event.preventDefault());
    window.on("closed", () => {
      this.window = undefined;
    });
    const contents = window.webContents;
    // The page asks what to do with unsaved changes, but that must not keep Asomo from quitting.
    let quitting = false;
    const quit = () => {
      quitting = true;
    };
    app.on("before-quit", quit);
    window.on("closed", () => app.off("before-quit", quit));
    contents.on("will-prevent-unload", (event) => {
      if (quitting) event.preventDefault();
    });
    contents.setWindowOpenHandler(() => ({ action: "deny" }));
    contents.on("will-navigate", (event) => event.preventDefault());
    contents.ipc.handle("settings:state", () => this.actions.state());
    contents.ipc.handle("settings:save", (_event, form: ApplicationForm, current?: string) =>
      attempt(() => {
        const saved = this.actions.save(form, current, this.chosenIcon);
        this.chosenIcon = undefined;
        return { id: saved };
      }),
    );
    contents.ipc.handle("settings:remove", (_event, current: string) =>
      attempt(() => this.actions.remove(current)),
    );
    contents.ipc.handle("settings:open", (_event, current: string) => this.actions.open(current));
    contents.ipc.handle("settings:autostart", (_event, enabled: boolean) =>
      attempt(() => this.actions.setAutostart(enabled)),
    );
    contents.ipc.handle("settings:menu-entry", (_event, enabled: boolean) =>
      attempt(() => this.actions.setMenuEntry(enabled)),
    );
    contents.ipc.handle("settings:language", (_event, language?: string) =>
      attempt(() => {
        this.actions.setLanguage(language);
        window.setTitle(windowTitle());
      }),
    );
    contents.ipc.handle("settings:quit", () => app.quit());
    contents.ipc.handle("settings:choose-icon", () => this.chooseIcon(window));
    window.loadURL(`${address}#${id}`).catch((error) => console.error(error.message));
  }

  private async chooseIcon(window: BrowserWindow) {
    const extensions = ["png", "jpg", "jpeg", "webp", "svg", "ico"];
    const choice = dialog.showOpenDialog(window, {
      title: text("choose_icon"),
      properties: ["openFile"],
      filters: [{ name: text("images"), extensions }],
    });
    const { filePaths } = await ask(window, choice);
    const [path] = filePaths;
    if (!path) return undefined;
    try {
      const { pixels } = await loadIcon(path, window.webContents.session);
      this.chosenIcon = path;
      return { pixels };
    } catch {
      return { problem: text("error_icon") };
    }
  }
}

function windowTitle() {
  // The ellipsis belongs to the menu, where it announces a window.
  return `${text("settings").replace("…", "")} · Asomo`;
}

function attempt<T>(action: () => T): T | Problem {
  try {
    return action();
  } catch (error) {
    if (error instanceof SettingsError) {
      const field = error.problem === "error_url" ? "url" : "name";
      return { problem: text(error.problem), field };
    }
    const reason = error instanceof Error ? error.message : String(error);
    console.error(reason);
    return { problem: text("error_save", reason) };
  }
}

/** Serves only the files of the page, and nothing from the network. */
function settingsSession() {
  const settings = session.fromPartition("asomo-settings");
  if (settings.protocol.isProtocolHandled("asomo")) return settings;
  settings.setPermissionCheckHandler(() => false);
  settings.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
  settings.protocol.handle("asomo", async ({ url }) => {
    const [path, type] = files[new URL(url).pathname] ?? [];
    if (!path || !type) return new Response(null, { status: 404 });
    return new Response(await readFile(new URL(path, root)), {
      headers: { "Content-Type": `${type}; charset=utf-8`, "Content-Security-Policy": policy },
    });
  });
  return settings;
}
