import { spawn } from "node:child_process";
import { once } from "node:events";
import dbus from "@particle/dbus-next";

const { Interface } = dbus.interface;
const itemInterface = "org.kde.StatusNotifierItem";

class TrayHost extends Interface {
  IsStatusNotifierHostRegistered = true;
  RegisteredStatusNotifierItems: string[] = [];
  sender = "";
  separator = "";
  registrations = 0;
  RegisterStatusNotifierItem(path: string) {
    this.registrations++;
    const item = this.sender + this.separator + path;
    // Desktops keep a single icon however many times it is registered.
    if (!this.RegisteredStatusNotifierItems.includes(item)) {
      this.RegisteredStatusNotifierItems.push(item);
    }
  }
}
TrayHost.configureMembers({
  properties: {
    IsStatusNotifierHostRegistered: { signature: "b", access: "read" },
    RegisteredStatusNotifierItems: { signature: "as", access: "read" },
  },
  methods: { RegisterStatusNotifierItem: { inSignature: "s" } },
});

class NotificationHost extends Interface {
  readonly received: string[] = [];
  readonly details: { app: string; title: string; body: string; image?: unknown[] }[] = [];
  GetCapabilities() {
    return ["body", "body-markup", "actions"];
  }
  GetServerInformation() {
    return ["Asomo", "Test", "1", "1.2"];
  }
  Notify(
    app: string,
    replaces: number,
    _icon: string,
    title: string,
    body: string,
    _actions: string[],
    hints: Record<string, { value: unknown[] }>,
  ) {
    this.details.push({ app, title, body, image: hints["image-data"]?.value });
    const id = this.received.push(title);
    return replaces || id;
  }
  CloseNotification(id: number) {
    this.NotificationClosed(id, 3);
  }
  NotificationClosed(id: number, reason: number) {
    return [id, reason];
  }
  ActionInvoked(id: number, action: string) {
    return [id, action];
  }
}
NotificationHost.configureMembers({
  signals: { ActionInvoked: { signature: "us" }, NotificationClosed: { signature: "uu" } },
  methods: {
    GetCapabilities: { outSignature: "as" },
    GetServerInformation: { outSignature: "ssss" },
    Notify: { inSignature: "susssasa{sv}i", outSignature: "u" },
    CloseNotification: { inSignature: "u" },
  },
});

const labels = {
  toggle: /^Mostrar/,
  mute: /^Silenciar/,
  reload: /^Recargar/,
  settings: /^Configuración/,
  close: /^Cerrar/,
  quit: /^Salir/,
};

/** A tray and a notification service on their own private bus. */
export async function startDesktop() {
  const daemon = spawn(
    "dbus-daemon",
    ["--config-file=tests/e2e/session.conf", "--nofork", "--print-address"],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  const [output] = await once(daemon.stdout, "data");
  const busAddress = String(output).trim();
  const bus = dbus.sessionBus({ busAddress });
  const tray = new TrayHost("org.kde.StatusNotifierWatcher");
  const notifications = new NotificationHost("org.freedesktop.Notifications");
  bus.on("message", (message: { member: string; sender: string; body: string[] }) => {
    if (message.member === "RegisterStatusNotifierItem") tray.sender = message.sender;
    // An item disappears when its connection closes.
    if (message.member === "NameOwnerChanged" && message.body[2] === "") {
      tray.RegisteredStatusNotifierItems = tray.RegisteredStatusNotifierItems.filter(
        (item) => split(item)[0] !== message.body[0],
      );
    }
  });
  bus.export("/StatusNotifierWatcher", tray);
  bus.export("/org/freedesktop/Notifications", notifications);
  await bus.requestName("org.kde.StatusNotifierWatcher", dbus.NameFlag.DO_NOT_QUEUE);
  await bus.requestName("org.freedesktop.Notifications", dbus.NameFlag.DO_NOT_QUEUE);
  await call("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "AddMatch", [
    "s",
    "type='signal',member='NameOwnerChanged'",
  ]);

  async function call(
    destination: string,
    path: string,
    iface: string,
    member: string,
    [signature, ...body]: [string, ...unknown[]],
  ) {
    const message = new dbus.Message({
      destination,
      path,
      interface: iface,
      member,
      signature,
      body,
    });
    return (await bus.call(message))?.body[0];
  }

  async function property(item: string, name: string) {
    const [owner, path] = split(item);
    const args: [string, ...unknown[]] = ["ss", itemInterface, name];
    return (await call(owner, path, "org.freedesktop.DBus.Properties", "Get", args)).value;
  }

  function split(item: string): [string, string] {
    const slash = item.indexOf("/");
    return [item.slice(0, slash).replace("@", ""), item.slice(slash)];
  }

  async function find(id: string) {
    for (const item of tray.RegisteredStatusNotifierItems) {
      if ((await property(item, "Id")) === `asomo-${id}`) return item;
    }
    throw new Error(`No tray icon for ${id}`);
  }

  async function entries(id: string) {
    const [owner, path] = split(await find(id));
    const args: [string, ...unknown[]] = ["aias", [], []];
    const items: [number, Record<string, { value: unknown }>][] = await call(
      owner,
      `${path}/Menu`,
      "com.canonical.dbusmenu",
      "GetGroupProperties",
      args,
    );
    return items
      .filter(([item]) => item > 0)
      .map(([item, it]) => {
        const label = String(it.label?.value ?? "");
        return [item, { type: it.type?.value, label, state: it["toggle-state"]?.value }] as const;
      });
  }

  return {
    env: { DBUS_SESSION_BUS_ADDRESS: busAddress },
    notifications: notifications.received,
    notice: (title: string) => notifications.details.findLast((it) => it.title === title),
    setTrayAvailable(available: boolean) {
      tray.IsStatusNotifierHostRegistered = available;
    },
    /** The extension of GNOME lists the items as "owner@path" instead of "ownerpath". */
    listLikeGnome(enabled: boolean) {
      tray.separator = enabled ? "@" : "";
    },
    registrations: () => tray.registrations,
    async icons() {
      const ids = tray.RegisteredStatusNotifierItems.map((item) => property(item, "Id"));
      return (await Promise.all(ids)).map((id) => id.slice("asomo-".length)).sort();
    },
    async pixels(id: string): Promise<Buffer> {
      return Buffer.from((await property(await find(id), "IconPixmap"))[0][2]);
    },
    async click(id: string) {
      const [owner, path] = split(await find(id));
      await call(owner, path, itemInterface, "Activate", ["ii", 0, 0]);
    },
    async choose(id: string, entry: keyof typeof labels) {
      const [owner, path] = split(await find(id));
      const [position] = (await entries(id)).find(([, it]) => labels[entry].test(it.label)) ?? [];
      if (position === undefined) throw new Error(`No ${entry} entry for ${id}`);
      const args: [string, ...unknown[]] = [
        "isvu",
        position,
        "clicked",
        new dbus.Variant("s", ""),
        0,
      ];
      await call(owner, `${path}/Menu`, "com.canonical.dbusmenu", "Event", args);
    },
    /** The labels of the menu, with a mark on those that are switched on. */
    async menu(id: string) {
      return (await entries(id)).map(([, { type, label, state }]) =>
        type === "separator" ? "---" : `${label}${state === 1 ? " ✓" : ""}`,
      );
    },
    /** Stops every reply until the desktop is resumed. */
    pause: () => daemon.kill("SIGSTOP"),
    resume: () => daemon.kill("SIGCONT"),
    async restartNotifications() {
      await bus.releaseName("org.freedesktop.Notifications");
      await bus.requestName("org.freedesktop.Notifications", dbus.NameFlag.DO_NOT_QUEUE);
    },
    clickNotification(title: string) {
      notifications.ActionInvoked(notifications.received.lastIndexOf(title) + 1, "default");
    },
    stop() {
      bus.disconnect();
      daemon.kill("SIGKILL");
    },
  };
}
