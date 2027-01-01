import { setTimeout as setTimeoutAsync } from "node:timers/promises";
import { BrowserWindow, dialog, Menu, shell } from "electron";
import type { Application, Device, Profile } from "../core/application.js";
import { decideWindowAction, type WindowContext, type WindowEvent } from "../core/window-policy.js";
import type { DesktopBackend } from "../desktop/backend.js";
import { fallbackIcon, withBadge } from "../desktop/icon.js";
import type { Notifier } from "../desktop/notifier.js";
import { text } from "../texts.js";
import { onBadgeChange } from "./badge.js";
import { loadIcon } from "./icon.js";
import { keepSize } from "./keep-size.js";
import { handleNotifications, notificationPreferences, sendMuted } from "./notifications.js";
import { ask, isAsking } from "./questions.js";
import { isAtHome, Sessions } from "./sessions.js";
import { onSiteIcon } from "./site-icon.js";
import { fittingHeight } from "./window-size.js";

function requireHttps(event: { url: string; preventDefault(): void }) {
  if (URL.parse(event.url)?.protocol !== "https:") event.preventDefault();
}

/** Other schemes could start local programs, so only web addresses leave Asomo. */
function openInBrowser(address: string) {
  const url = URL.parse(address);
  if (url?.protocol !== "https:" && url?.protocol !== "http:") return;
  shell.openExternal(url.href).catch(() => console.error("Could not open a link in the browser."));
}

async function hasFocus(window: BrowserWindow) {
  const deadline = Date.now() + 200;
  while (!window.isDestroyed()) {
    if (window.isFocused()) return true;
    if (Date.now() >= deadline) return false;
    await setTimeoutAsync(20);
  }
  return false;
}

/** Retries when the network is not ready at startup and after a crash of the page. */
function keepLoaded(window: BrowserWindow, id: string, url: string) {
  const contents = window.webContents;
  let timer: NodeJS.Timeout | undefined;
  let delay = 2000;
  let loaded = false;
  function retry(reason: string) {
    if (timer || window.isDestroyed()) return;
    console.error(`Could not load ${id}: ${reason}. Trying again in ${delay / 1000} s.`);
    timer = setTimeout(load, delay);
    delay = Math.min(delay * 2, 60_000);
  }
  function load() {
    timer = undefined;
    // The failure event already reports the reason.
    window.loadURL(url).catch(() => {});
  }
  contents.on("did-fail-load", (_event, code, reason, _url, isMainFrame) => {
    const aborted = code === -3;
    // Later pages keep their own error, because loading the first one would lose the place.
    if (isMainFrame && !aborted && !loaded) retry(reason);
  });
  contents.on("did-navigate", () => {
    loaded = true;
  });
  contents.on("did-finish-load", () => {
    if (loaded) delay = 2000;
  });
  contents.on("render-process-gone", (_event, { reason }) => {
    if (reason === "clean-exit") return;
    loaded = false;
    retry(reason);
  });
  window.on("closed", () => clearTimeout(timer));
  load();
}

export interface WindowListener {
  closed(id: string): void;
  iconChanged(id: string, pixels: Buffer): void;
  /** Saves the choice and returns the application with it. */
  allowDevices(id: string, devices: readonly Device[]): Application;
}

export class Windows {
  private readonly windows = new Map<string, BrowserWindow>();
  private readonly sessions = new Sessions((application, devices) =>
    this.offerDevices(application, devices),
  );
  private readonly trays = new Set<string>();
  private readonly closing = new Set<string>();
  private readonly reloading = new Set<string>();
  private readonly muted = new Set<string>();
  private readonly icons = new Map<string, Buffer>();
  private quitting = false;

  constructor(
    private readonly desktop: DesktopBackend,
    private readonly notifier: Notifier,
    private readonly listener: WindowListener,
  ) {}

  /** The first report opens the window, so it can start hidden only with a tray. */
  setTray(application: Application, available: boolean) {
    const { id } = application;
    if (available) this.trays.add(id);
    else this.trays.delete(id);
    const window = this.windows.get(id);
    const action = this.decide(application, window ? "tray-changed" : "startup");
    if (action === "open" || action === "open-hidden") this.open(application, action === "open");
    if (action === "show") window?.show();
  }

  async toggle(application: Application) {
    const window = this.windows.get(application.id);
    if (window && isAsking(window)) {
      window.focus();
      return;
    }
    const elsewhere = window ? await this.isElsewhere(window) : false;
    if (window?.isDestroyed()) return;
    const action = this.decide(application, "toggle", elsewhere);
    if (action === "open") this.open(application, true);
    if (action === "hide") window?.hide();
    if (action === "show" && window) this.reveal(window, elsewhere);
  }

  /** Closes the window even if its close button only hides it. */
  close({ id }: Application) {
    if (this.windows.has(id)) this.closing.add(id);
    this.windows.get(id)?.close();
  }

  /** Goes back to the start when the window is anywhere else, such as a stuck login. */
  reload(application: Application) {
    const { id, url } = application;
    const contents = this.windows.get(id)?.webContents;
    if (!contents) return;
    this.reloading.add(id);
    if (isAtHome(contents, application)) contents.reload();
    // A failure is reported and retried like the first load.
    else contents.loadURL(url).catch(() => {});
  }

  has(id: string) {
    return this.windows.has(id);
  }

  eraseSession(profile: Profile) {
    return this.sessions.erase(profile);
  }

  isHidden(id: string) {
    return this.trays.has(id) && this.windows.get(id)?.isVisible() === false;
  }

  isMuted(id: string) {
    return this.muted.has(id);
  }

  /** The icon without the unread dot. */
  icon(id: string) {
    return this.icons.get(id) ?? fallbackIcon(id);
  }

  async show({ id }: Application) {
    const window = this.windows.get(id);
    if (window) await this.bringForward(window);
  }

  /** Shows any window of Asomo on the active workspace. */
  async bringForward(window: BrowserWindow) {
    const elsewhere = !isAsking(window) && (await this.isElsewhere(window));
    if (!this.quitting && !window.isDestroyed()) this.reveal(window, elsewhere);
  }

  /** Lasts until Asomo exits. The settings can turn the notices off for good. */
  toggleMuted({ id }: Application) {
    const muted = !this.muted.delete(id);
    if (muted) this.muted.add(id);
    const contents = this.windows.get(id)?.webContents;
    if (contents) sendMuted(contents, muted);
    return muted;
  }

  quit() {
    this.quitting = true;
  }

  /** The page is waiting for the answer, so it goes on without loading again. */
  private async offerDevices({ id, name }: Application, devices: readonly Device[]) {
    const window = this.windows.get(id);
    // A hidden page cannot be answering a click.
    if (!window?.isVisible()) return false;
    let message = text("offer_both", name);
    if (devices.length === 1) {
      message = devices[0] === "camera" ? text("offer_camera", name) : text("offer_mic", name);
    }
    const question = dialog.showMessageBox(window, {
      type: "question",
      message,
      detail: text("offer_help"),
      buttons: [text("allow"), text("not_now")],
      // The question may appear while the user is typing.
      defaultId: 1,
      cancelId: 1,
    });
    const { response } = await ask(window, question);
    if (response !== 0 || window.isDestroyed()) return false;
    try {
      this.sessions.assign(window.webContents, this.listener.allowDevices(id, devices));
      return true;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error(reason);
      await dialog.showMessageBox(window, { type: "error", message: text("error_save", reason) });
      return false;
    }
  }

  private decide(application: Application, event: WindowEvent, elsewhere = false) {
    const window = this.windows.get(application.id);
    let state: WindowContext["state"] = "closed";
    if (window) {
      if (window.isMinimized()) state = "minimized";
      else if (!window.isVisible()) state = "hidden";
      else state = elsewhere ? "elsewhere" : "visible";
    }
    const trayAvailable = this.trays.has(application.id);
    return decideWindowAction(
      { state, trayAvailable, quitting: this.quitting },
      event,
      application.window,
    );
  }

  private async isElsewhere(window: BrowserWindow) {
    if (!window.isVisible()) return false;
    return this.desktop.isElsewhere({
      pid: process.pid,
      title: window.getTitle(),
      hasFocus: () => hasFocus(window),
    });
  }

  private reveal(window: BrowserWindow, elsewhere: boolean) {
    if (this.desktop.windowsGrow) keepSize(window);
    // Mapping the window again lets the compositor place it on the active workspace and on top.
    if (elsewhere) window.hide();
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  }

  private open(application: Application, show: boolean) {
    const { id, name, profile, url } = application;
    const window = new BrowserWindow({
      width: 1080,
      height: fittingHeight(760),
      // Desktop backends find the window by this title.
      title: `${name} · Asomo [${id}]`,
      frame: application.decoration === "native",
      autoHideMenuBar: true,
      show,
      // Otherwise a page that starts hidden believes that the user is looking at it.
      paintWhenInitiallyHidden: false,
      webPreferences: {
        ...notificationPreferences(application),
        session: this.sessions.get(profile),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
      },
    });
    if (this.desktop.windowsGrow) keepSize(window);
    const contents = window.webContents;
    this.windows.set(id, window);
    this.sessions.assign(contents, application);

    window.on("page-title-updated", (event) => event.preventDefault());
    window.on("close", (event) => {
      if (!this.closing.has(id) && this.decide(application, "close-requested") === "hide") {
        event.preventDefault();
        window.hide();
      } else this.closing.add(id);
    });
    window.on("closed", () => {
      this.windows.delete(id);
      this.closing.delete(id);
      this.reloading.delete(id);
      this.trays.delete(id);
      this.listener.closed(id);
    });

    contents.setWindowOpenHandler(({ url }) => {
      // A hidden page cannot be answering a click.
      if (window.isVisible()) openInBrowser(url);
      return { action: "deny" };
    });
    // Electron does not ask the user. Without this, the page would silently cancel the close.
    contents.on("will-prevent-unload", (event) => {
      const wanted = this.quitting || this.closing.has(id) || this.reloading.has(id);
      if (wanted) event.preventDefault();
    });
    contents.on("did-navigate", () => this.sessions.forgetRefusals(contents));
    contents.on("did-stop-loading", () => this.reloading.delete(id));
    contents.on("will-navigate", requireHttps);
    contents.on("will-redirect", requireHttps);
    contents.on("context-menu", (_event, params) => {
      const { isEditable, selectionText, linkURL, mediaType } = params;
      if (isEditable || selectionText || linkURL || mediaType !== "none") return;
      Menu.buildFromTemplate([
        {
          label: text("hide"),
          enabled: this.trays.has(id),
          click: () => window.hide(),
        },
        { label: text("close", name), click: () => this.close(application) },
      ]).popup({ window });
    });

    handleNotifications(
      contents,
      application,
      this.notifier,
      () => this.muted.has(id),
      () => this.bringForward(window),
    );
    this.trackIcon(window, application);
    keepLoaded(window, id, url);
  }

  private trackIcon(window: BrowserWindow, application: Application) {
    const { id, icon, titleBadge } = application;
    const contents = window.webContents;
    let pixels = fallbackIcon(id);
    let unread = false;
    this.icons.delete(id);
    const publish = () => {
      this.icons.set(id, pixels);
      this.listener.iconChanged(id, unread ? withBadge(pixels) : pixels);
    };
    if (!icon) {
      onSiteIcon(contents, application, (loaded) => {
        pixels = loaded;
        publish();
      });
    } else {
      loadIcon(icon, contents.session).then(
        (loaded) => {
          pixels = loaded.pixels;
          publish();
        },
        (error) => console.warn(`Could not load the icon of ${id}: ${error.message}`),
      );
    }
    if (titleBadge) {
      onBadgeChange(contents, application, (next) => {
        unread = next;
        publish();
      });
    }
  }
}
