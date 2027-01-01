import dbus from "@particle/dbus-next";
import type { Application } from "../core/application.js";
import { text } from "../texts.js";
import { fallbackIcon, size } from "./icon.js";

const { Interface } = dbus.interface;
const { Variant } = dbus;
export type TrayCommand = "toggle" | "mute" | "reload" | "settings" | "close" | "quit";

export class StatusItem extends Interface {
  readonly Category = "ApplicationStatus";
  readonly Status = "Active";
  readonly ItemIsMenu = false;
  readonly Id: string;
  readonly Title: string;
  IconPixmap: [number, number, Buffer][];
  readonly ToolTip;
  readonly Menu: string;
  constructor(
    application: Application,
    path: string,
    private readonly toggle: () => void,
  ) {
    super("org.kde.StatusNotifierItem");
    this.Id = `asomo-${application.id}`;
    this.Title = application.name;
    this.Menu = `${path}/Menu`;
    this.IconPixmap = [[size, size, fallbackIcon(application.id)]];
    this.ToolTip = ["", [], this.Title, "Asomo"];
  }
  setIcon(pixels: Buffer) {
    this.IconPixmap = [[size, size, pixels]];
    Interface.emitPropertiesChanged(this, { IconPixmap: this.IconPixmap }, []);
    this.NewIcon();
  }
  NewIcon() {
    return undefined;
  }
  Activate() {
    this.toggle();
  }
}
StatusItem.configureMembers({
  properties: Object.fromEntries(
    Object.entries({
      Category: "s",
      Id: "s",
      Title: "s",
      Status: "s",
      ItemIsMenu: "b",
      IconPixmap: "a(iiay)",
      ToolTip: "(sa(iiay)ss)",
      Menu: "o",
    }).map(([key, signature]) => [key, { signature, access: "read" as const }]),
  ),
  signals: { NewIcon: { signature: "" } },
  methods: { Activate: { inSignature: "ii" } },
});

type Entry = readonly [label: string, command: TrayCommand] | "separator";

export class TrayMenu extends Interface {
  readonly Version = 3;
  private entries: readonly Entry[];
  private revision = 1;
  private muted = false;
  constructor(
    private readonly application: Application,
    private readonly command: (action: TrayCommand) => void,
  ) {
    super("com.canonical.dbusmenu");
    this.entries = this.translated();
  }
  /** Uses the current language. */
  translate() {
    this.entries = this.translated();
    this.revision++;
    this.LayoutUpdated();
  }
  private translated(): readonly Entry[] {
    const { name, notifications } = this.application;
    const mute: Entry[] = notifications ? [[text("mute"), "mute"]] : [];
    return [
      [text("toggle", name), "toggle"],
      ...mute,
      [text("reload"), "reload"],
      "separator",
      [text("settings"), "settings"],
      [text("close", name), "close"],
      [text("quit"), "quit"],
    ];
  }
  setMuted(muted: boolean) {
    this.muted = muted;
    this.revision++;
    this.LayoutUpdated();
  }
  LayoutUpdated() {
    return [this.revision, 0];
  }
  private describe(id: number): Record<string, dbus.Variant> {
    const entry = this.entries[id - 1];
    if (!entry) return { "children-display": new Variant("s", "submenu") };
    const visible = { visible: new Variant("b", true) };
    if (entry === "separator") return { ...visible, type: new Variant("s", "separator") };
    const [label, command] = entry;
    const properties = {
      ...visible,
      label: new Variant("s", label),
      enabled: new Variant("b", true),
    };
    if (command !== "mute") return properties;
    return {
      ...properties,
      "toggle-type": new Variant("s", "checkmark"),
      "toggle-state": new Variant("i", this.muted ? 1 : 0),
    };
  }
  GetLayout() {
    const children = this.entries.map(
      (_entry, index) => new Variant("(ia{sv}av)", [index + 1, this.describe(index + 1), []]),
    );
    return [this.revision, [0, this.describe(0), children]];
  }
  // Bars based on libdbusmenu use these instead of the properties in the layout.
  GetGroupProperties(ids: number[], names: string[]) {
    const all = [0, ...this.entries.map((_entry, index) => index + 1)];
    const wanted = ids.length > 0 ? all.filter((id) => ids.includes(id)) : all;
    return wanted.map((id) => {
      const properties = Object.entries(this.describe(id));
      const selected = properties.filter(([name]) => !names.length || names.includes(name));
      return [id, Object.fromEntries(selected)];
    });
  }
  GetProperty(id: number, name: string) {
    return this.describe(id)[name] ?? new Variant("s", "");
  }
  AboutToShow() {
    return false;
  }
  AboutToShowGroup() {
    return [[], []];
  }
  EventGroup(events: [number, string][]) {
    for (const [id, event] of events) this.Event(id, event);
    return [];
  }
  Event(id: number, event: string) {
    const item = this.entries[id - 1];
    if (item && item !== "separator" && event === "clicked") this.command(item[1]);
  }
}
TrayMenu.configureMembers({
  properties: { Version: { signature: "u", access: "read" } },
  signals: { LayoutUpdated: { signature: "ui" } },
  methods: {
    GetLayout: { inSignature: "iias", outSignature: "u(ia{sv}av)" },
    GetGroupProperties: { inSignature: "aias", outSignature: "a(ia{sv})" },
    GetProperty: { inSignature: "is", outSignature: "v" },
    AboutToShow: { inSignature: "i", outSignature: "b" },
    AboutToShowGroup: { inSignature: "ai", outSignature: "aiai" },
    EventGroup: { inSignature: "a(isvu)", outSignature: "ai" },
    Event: { inSignature: "isvu" },
  },
});
