import { contextBridge, ipcRenderer } from "electron";

interface NoticeData {
  id: string;
  title: string;
  body: string;
  tag: string;
  persistent: boolean;
}

const expected = process.argv
  .find((arg) => arg.startsWith("--asomo-origin="))
  ?.slice("--asomo-origin=".length);
if (process.isMainFrame && location.origin === expected) {
  if (process.argv.includes("--asomo-named-notices")) replaceNotices();
  else watchClicks();
  dropWhileMuted();
  // Electron drops service worker notices, so the page shows its own instead.
  contextBridge.executeInMainWorld({
    func: () => {
      const Notice = window.Notification;
      ServiceWorkerRegistration.prototype.showNotification = async (title, options) => {
        // The constructor rejects actions, which only service workers support.
        const { actions: _actions, ...supported } = (options ?? {}) as Record<string, unknown>;
        new Notice(title, supported);
      };
    },
  });
}

function watchClicks() {
  contextBridge.executeInMainWorld({
    func: (clicked: () => void) => {
      // Keep the originals: the page can replace them later.
      const listen = Function.prototype.call.bind(EventTarget.prototype.addEventListener);
      const construct = Reflect.construct;
      window.Notification = new Proxy(Notification, {
        construct(target, args, newTarget) {
          const notice = construct(target, args, newTarget);
          listen(notice, "click", (event: Event) => {
            if (event.isTrusted) clicked();
          });
          return notice;
        },
      });
    },
    args: [() => ipcRenderer.send("asomo:notification-click")],
  });
}

/** The permission stays granted. Otherwise the page would ask the user to turn notices on. */
function dropWhileMuted() {
  let muted: boolean = ipcRenderer.sendSync("asomo:is-muted");
  ipcRenderer.on("asomo:muted", (_event, next) => {
    muted = next;
  });
  contextBridge.executeInMainWorld({
    func: (isMuted: () => boolean) => {
      const construct = Reflect.construct;
      window.Notification = new Proxy(window.Notification, {
        construct(target, args, newTarget) {
          if (!isMuted()) return construct(target, args, newTarget);
          const [title, options] = args;
          const ignored = { title: String(title), ...options, close() {} };
          return Object.assign(new EventTarget(), ignored);
        },
      });
    },
    args: [() => muted],
  });
}

/** Sends the notices of the page to Asomo, which shows them with the configured name. */
function replaceNotices() {
  // Images load at the same time, but the notices leave in the order of the page.
  let queue = Promise.resolve();
  const show = (notice: NoticeData, icon: string) => {
    const loading = icon ? readImage(icon) : undefined;
    queue = queue.then(async () => {
      ipcRenderer.send("asomo:notice-show", { ...notice, image: await loading });
    });
  };
  const close = (id: string) => {
    queue = queue.then(() => ipcRenderer.send("asomo:notice-close", id));
  };
  const subscribe = (receive: (id: string, type: string) => void) => {
    ipcRenderer.on("asomo:notice-event", (_event, id, type) => receive(id, type));
  };
  contextBridge.executeInMainWorld({
    func: (
      send: (notice: NoticeData, icon: string) => void,
      dismiss: (id: string) => void,
      listen: (receive: (id: string, type: string) => void) => void,
    ) => {
      const native = window.Notification;
      const open = new Map<string, Notice>();
      type Handler = ((event: Event) => void) | null;

      class Notice extends EventTarget {
        onclick: Handler = null;
        onclose: Handler = null;
        onerror: Handler = null;
        onshow: Handler = null;
        readonly title: string;
        readonly body: string;
        readonly icon: string;
        readonly tag: string;
        readonly data: unknown;
        readonly requireInteraction: boolean;
        readonly #id = crypto.randomUUID();

        constructor(title: string, options: NotificationOptions = {}) {
          super();
          this.title = String(title);
          this.body = String(options.body ?? "");
          this.icon = options.icon ? (URL.parse(options.icon, document.baseURI)?.href ?? "") : "";
          this.tag = String(options.tag ?? "");
          this.data = options.data ?? null;
          this.requireInteraction = Boolean(options.requireInteraction);
          for (const type of ["click", "close", "error", "show"] as const) {
            this.addEventListener(type, (event) => this[`on${type}`]?.(event));
          }
          if (native.permission !== "granted") {
            setTimeout(() => this.dispatchEvent(new Event("error")));
            return;
          }
          open.set(this.#id, this);
          const { body, tag, requireInteraction: persistent } = this;
          send({ id: this.#id, title: this.title, body, tag, persistent }, this.icon);
        }

        close() {
          dismiss(this.#id);
        }
      }

      listen((id, type) => {
        const notice = open.get(id);
        if (type === "close" || type === "error") open.delete(id);
        notice?.dispatchEvent(new Event(type, { cancelable: type === "click" }));
      });
      // The permission and the other static members stay native.
      window.Notification = new Proxy(native, {
        construct: (_target, [title, options]) => new Notice(title, options ?? undefined),
      });
    },
    args: [show, close, subscribe],
  });
}

/** Decodes inside the sandbox. A missing or unreadable image must not hold back the notice. */
async function readImage(url: string) {
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const loading = new Image();
      loading.crossOrigin = "anonymous";
      // Hidden pages never finish decode(), but they do load images.
      loading.onload = () => resolve(loading);
      loading.onerror = reject;
      loading.src = url;
      setTimeout(reject, 2000);
    });
    const scale = Math.min(1, 128 / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = new OffscreenCanvas(width, height).getContext("2d");
    if (!context) return undefined;
    context.drawImage(image, 0, 0, width, height);
    return { width, height, data: new Uint8Array(context.getImageData(0, 0, width, height).data) };
  } catch {
    return undefined;
  }
}
