import dbus from "@particle/dbus-next";
import { text } from "../texts.js";

const service = "org.freedesktop.Notifications";
const destination = {
  destination: service,
  path: "/org/freedesktop/Notifications",
  interface: service,
};

const daemon = {
  destination: "org.freedesktop.DBus",
  path: "/org/freedesktop/DBus",
  interface: "org.freedesktop.DBus",
};

export interface Notice {
  readonly appName: string;
  readonly title: string;
  readonly body: string;
  readonly persistent: boolean;
  /** RGBA pixels. */
  readonly image?: { readonly width: number; readonly height: number; readonly data: Uint8Array };
  /** Shows the notice in place of an earlier one. */
  readonly replaces?: number;
}

export interface NoticeListener {
  clicked(): void;
  closed(): void;
}

interface Connection {
  readonly bus: dbus.MessageBus;
  /** Rejects when the connection ends. Pending calls would otherwise wait forever. */
  readonly lost: Promise<never>;
  readonly end: (error: Error) => void;
}

/** Sends notices with their own application name. Electron uses a single name per process. */
export class Notifier {
  private readonly open = new Map<number, NoticeListener>();
  private connection?: Connection;
  private markup?: Promise<boolean>;

  constructor(private readonly timeout = 10_000) {}

  async show(notice: Notice, listener: NoticeListener): Promise<number> {
    const connection = this.connect();
    this.markup ??= this.call(connection, "GetCapabilities").then((capabilities) =>
      capabilities.includes("body-markup"),
    );
    const body = (await this.markup) ? escapeMarkup(notice.body) : notice.body;
    const hints: Record<string, dbus.Variant> = {};
    if (notice.image) {
      const { width, height, data } = notice.image;
      const pixels = [width, height, width * 4, true, 8, 4, Buffer.from(data)];
      hints["image-data"] = new dbus.Variant("(iiibiiay)", pixels);
    }
    const id: number = await this.call(connection, "Notify", "susssasa{sv}i", [
      notice.appName,
      notice.replaces ?? 0,
      "",
      notice.title,
      body,
      ["default", text("open")],
      hints,
      notice.persistent ? 0 : -1,
    ]);
    const previous = this.open.get(id);
    this.open.set(id, listener);
    previous?.closed();
    return id;
  }

  async close(id: number) {
    if (this.open.has(id)) await this.call(this.connect(), "CloseNotification", "u", [id]);
  }

  private async call(
    connection: Connection,
    member: string,
    signature = "",
    body: unknown[] = [],
    target = destination,
  ) {
    const reply = connection.bus.call(new dbus.Message({ ...target, member, signature, body }));
    const timer = setTimeout(
      () => connection.end(new Error("the desktop does not reply")),
      this.timeout,
    );
    try {
      return (await Promise.race([reply, connection.lost]))?.body[0];
    } finally {
      clearTimeout(timer);
    }
  }

  private connect() {
    if (this.connection) return this.connection;
    const bus = dbus.sessionBus();
    const { promise: lost, reject } = Promise.withResolvers<never>();
    lost.catch(() => {});
    const connection: Connection = {
      bus,
      lost,
      end: (error) => {
        if (this.connection !== connection) return;
        this.connection = undefined;
        this.markup = undefined;
        reject(error);
        bus.disconnect();
        // The identifiers mean nothing to the next connection or service.
        const listeners = [...this.open.values()];
        this.open.clear();
        for (const listener of listeners) listener.closed();
      },
    };
    this.connection = connection;
    // The listener stays, because an unhandled error would end the process.
    bus.on("error", connection.end);
    bus.on("message", (message: dbus.Message) => this.receive(connection, message));
    const rules = [
      `type='signal',interface='${service}'`,
      `type='signal',member='NameOwnerChanged',arg0='${service}'`,
    ];
    for (const rule of rules) {
      this.call(connection, "AddMatch", "s", [rule], daemon).catch(connection.end);
    }
    return connection;
  }

  private receive(connection: Connection, { interface: source, member, body }: dbus.Message) {
    if (this.connection !== connection) return;
    if (source === daemon.interface && member === "NameOwnerChanged") {
      const [name, previous] = body;
      if (name === service && previous) {
        connection.end(new Error("the notification service stopped"));
      }
    }
    if (source !== service) return;
    const listener = this.open.get(body[0]);
    if (member === "ActionInvoked" && body[1] === "default") listener?.clicked();
    if (member === "NotificationClosed") {
      this.open.delete(body[0]);
      listener?.closed();
    }
  }
}

function escapeMarkup(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
