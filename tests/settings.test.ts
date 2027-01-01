import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { loadConfig } from "../src/config/load.js";
import {
  createConfig,
  removeApplication,
  saveApplication,
  saveLanguage,
} from "../src/config/save.js";
import { changeToml } from "../src/config/toml.js";
import { type ApplicationForm, toAddress, toId } from "../src/core/settings.js";
import { Autostart } from "../src/desktop/autostart.js";
import { appImage, installedProgram } from "../src/desktop/desktop-entry.js";
import { MenuEntry } from "../src/desktop/menu-entry.js";

const form: ApplicationForm = {
  name: "Terremotos",
  url: "ign.es",
  shareWith: "",
  icon: "keep",
  start: "visible",
  notifications: false,
  restoreOnClick: false,
  titleBadge: false,
  notificationName: "",
  microphone: false,
  camera: false,
  screen: false,
  clipboard: false,
  downloads: false,
};

function fixture() {
  const folder = mkdtempSync(join(tmpdir(), "asomo-settings-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  const dir = join(folder, "asomo");
  createConfig(dir);
  return dir;
}

test.each([
  ["ign.es", "https://ign.es/"],
  [" https://teams.cloud.microsoft/v2 ", "https://teams.cloud.microsoft/v2"],
  ["http://ign.es", undefined],
  ["file:///etc/passwd", undefined],
  ["https://user@ign.es", undefined],
  ["terremotos", undefined],
  ["", undefined],
])("the address %j becomes %j", (typed, expected) => {
  expect(toAddress(typed)).toBe(expected);
});

test("identifiers are plain and unique", () => {
  expect(toId("Teams · Acme", () => false)).toBe("teams-acme");
  expect(toId("Música Ñ", (id) => id === "musica-n")).toBe("musica-n-2");
  expect(toId("9gag", () => false)).toBe("app-9gag");
  expect(toId("日本", () => false)).toBe("app");
});

test("changing a value keeps the comments, the order and everything else", () => {
  const source = `# Mine
[app]
name = "Old" # visible
url = 'https://a.example'

[permissions]
# Calls
camera = true

[tray]
enabled = true
`;
  const changed = changeToml(source, [
    ["app", "name", 'New "x" # \\'],
    ["permissions", "microphone", true],
    ["permissions", "camera", undefined],
    ["notifications", "desktop", true],
  ]);
  expect(changed).toBe(`# Mine
[app]
name = "New \\"x\\" # \\\\" # visible
url = 'https://a.example'

[permissions]
# Calls
microphone = true

[tray]
enabled = true

[notifications]
desktop = true
`);
});

test("less common styles still end with the right values", () => {
  const changed = changeToml('app = { id = "a", name = "Old" }\n', [["app", "name", "New"]]);
  expect(changed).toContain('name = "New"');
  expect(changed).toContain('id = "a"');
});

test("the first web needs nothing but an address and a name", () => {
  const dir = fixture();
  expect(loadConfig(dir).apps.size).toBe(0);
  expect(saveApplication(dir, form)).toBe("terremotos");
  expect(readFileSync(join(dir, "apps/terremotos.toml"), "utf8")).toBe(`[app]
id = "terremotos"
name = "Terremotos"
url = "https://ign.es/"

[profile]
name = "terremotos"
`);
  // The same website again gets another session.
  expect(saveApplication(dir, form)).toBe("terremotos-2");
  expect([...loadConfig(dir).profiles.keys()]).toEqual(["terremotos", "terremotos-2"]);
  removeApplication(dir, "terremotos");
  expect([...loadConfig(dir).apps.keys()]).toEqual(["terremotos-2"]);
  expect([...loadConfig(dir).profiles.keys()]).toEqual(["terremotos-2"]);
});

test("editing only touches what changed", () => {
  const dir = fixture();
  saveApplication(dir, form);
  const file = join(dir, "apps/terremotos.toml");
  writeFileSync(
    file,
    `# Do not lose me\n${readFileSync(file, "utf8")}\n[window]\nstart_hidden = true\n`,
  );
  const icon = join(dir, "..", "Photo.PNG");
  writeFileSync(icon, "image");
  const edited = { ...form, url: "https://ign.es/", notificationName: "IGN" };
  saveApplication(
    dir,
    { ...edited, start: "hidden", camera: true, icon: "chosen" },
    "terremotos",
    icon,
  );
  expect(loadConfig(dir).apps.get("terremotos")).toMatchObject({
    camera: true,
    microphone: false,
    notificationName: "IGN",
    icon: join(dir, "icons/site-terremotos.png"),
    window: { startHidden: true },
  });
  expect(readFileSync(file, "utf8")).toMatch(/^# Do not lose me\n/);
  saveApplication(dir, { ...edited, icon: "site" }, "terremotos");
  expect(loadConfig(dir).apps.get("terremotos")).toMatchObject({ camera: false, icon: undefined });
  // The copy goes away, but not the original.
  expect(readdirSync(join(dir, "icons"))).toEqual([]);
  expect(existsSync(icon)).toBe(true);
});

test("sessions can be shared, separated and forgotten", () => {
  const dir = fixture();
  const sessions = () =>
    Object.fromEntries([...loadConfig(dir).apps].map(([id, { profile }]) => [id, profile.name]));
  const profiles = () => [...loadConfig(dir).profiles.keys()];
  writeFileSync(join(dir, "profiles.toml"), "# Mine\n[profiles.unused]\npersistent = false\n");
  saveApplication(dir, { ...form, name: "Chat" });
  saveApplication(dir, { ...form, name: "Mail", shareWith: "chat" });
  expect(sessions()).toEqual({ chat: "chat", mail: "chat" });
  saveApplication(dir, { ...form, name: "Chat" }, "chat");
  expect(sessions()).toEqual({ chat: "chat-2", mail: "chat" });
  saveApplication(dir, { ...form, name: "Chat", shareWith: "mail" }, "chat");
  expect(sessions()).toEqual({ chat: "chat", mail: "chat" });
  removeApplication(dir, "mail");
  expect(profiles()).toEqual(["unused", "chat"]);
  removeApplication(dir, "chat");
  // Sessions that were already unused belong to the user.
  expect(readFileSync(join(dir, "profiles.toml"), "utf8")).toMatch(
    /^# Mine\n\[profiles\.unused\]\npersistent = false\n\s*$/,
  );
});

test("a website remembers how it opens while it does not start", () => {
  const dir = fixture();
  const start = () => {
    const app = loadConfig(dir).apps.get("terremotos");
    return [app?.autostart, app?.window.startHidden];
  };
  saveApplication(dir, { ...form, start: "hidden" });
  expect(start()).toEqual([true, true]);
  saveApplication(dir, { ...form, start: "none" }, "terremotos");
  expect(start()).toEqual([false, true]);
  saveApplication(dir, { ...form, start: "visible" }, "terremotos");
  expect(start()).toEqual([true, false]);
});

test("the language is written before any section and can go back to the system", () => {
  const dir = fixture();
  const file = join(dir, "config.toml");
  const before = "# Mine\n[defaults]\nstart_hidden = true\n";
  writeFileSync(file, before);
  saveLanguage(dir, "es");
  expect(readFileSync(file, "utf8")).toBe(`language = "es"\n\n${before}`);
  saveLanguage(dir, "en");
  expect(loadConfig(dir).language).toBe("en");
  expect(() => saveLanguage(dir, "xx")).toThrow("Unknown language xx");
  saveLanguage(dir, undefined);
  expect(readFileSync(file, "utf8").trimStart()).toBe(before);
});

test("starting with the session can be switched on and off", () => {
  const home = join(fixture(), "..");
  const autostart = new Autostart(home);
  const file = join(home, "autostart/asomo.desktop");
  expect(autostart.isEnabled()).toBe(false);
  autostart.set(true);
  expect(autostart.isEnabled()).toBe(true);
  const launcher = /^Exec=bash "(.+)" --background$/m.exec(readFileSync(file, "utf8"))?.[1] ?? "";
  expect(existsSync(launcher)).toBe(true);
  writeFileSync(file, `${readFileSync(file, "utf8")}Hidden=true\n`);
  expect(autostart.isEnabled()).toBe(false);
  autostart.set(true);
  expect(autostart.isEnabled()).toBe(true);
  autostart.set(false);
  expect(existsSync(file)).toBe(false);
});

test("the desktop starts Asomo in the background, also with an older entry", () => {
  const home = join(fixture(), "..");
  const autostart = new Autostart(home);
  const file = join(home, "autostart/asomo.desktop");
  autostart.update();
  expect(existsSync(file)).toBe(false);
  autostart.set(true);
  const current = readFileSync(file, "utf8");
  expect(current).toMatch(/^Exec=bash ".+" --background$/m);
  const older = current.replace(" --background", "");
  writeFileSync(file, older);
  autostart.update();
  autostart.update();
  expect(readFileSync(file, "utf8")).toBe(current);
  for (const untouched of [`${older}Hidden=true\n`, "[Desktop Entry]\nExec=asomo\n"]) {
    writeFileSync(file, untouched);
    autostart.update();
    expect(readFileSync(file, "utf8")).toBe(untouched);
  }
});

test("an AppImage starts from where it is now", () => {
  const home = join(fixture(), "..");
  const file = join(home, "autostart/asomo.desktop");
  const autostart = new Autostart(home, "/new place/Asomo.AppImage");
  const entry = new MenuEntry(home, "/new place/Asomo.AppImage");
  autostart.update();
  entry.update();
  expect(existsSync(file) || entry.exists()).toBe(false);
  new Autostart(home, "/old/Asomo.AppImage").set(true);
  new MenuEntry(home, "/old/Asomo.AppImage").add();
  const { ino } = statSync(entry.file);
  autostart.update();
  entry.update();
  // KDE does not notice a file that changes in place.
  expect(statSync(entry.file).ino).not.toBe(ino);
  expect(readFileSync(file, "utf8")).toMatch(/^Exec="\/new place\/Asomo.AppImage" --background$/m);
  const content = readFileSync(entry.file, "utf8");
  expect(content.match(/^Exec="\/new place\/Asomo.AppImage"$/gm)).toHaveLength(2);
  // Written by the user, so it stays.
  writeFileSync(entry.file, "[Desktop Entry]\nExec=asomo\n");
  entry.update();
  expect(readFileSync(entry.file, "utf8")).toBe("[Desktop Entry]\nExec=asomo\n");
});

test("only the AppImage that contains Asomo counts", () => {
  const env = { APPIMAGE: "/apps/Asomo.AppImage", APPDIR: "/tmp/.mount_a" };
  expect(appImage(env, "/tmp/.mount_a/resources/app.asar/x")).toBe("/apps/Asomo.AppImage");
  expect(appImage(env, "/home/test/asomo/x")).toBeUndefined();
  expect(appImage({}, "/tmp/.mount_a/x")).toBeUndefined();

  const deb = "/opt/Asomo/resources/app.asar/x";
  // Started from another AppImage, such as a terminal.
  expect(installedProgram(env, deb, "/opt/Asomo/asomo")).toBe("/opt/Asomo/asomo");
  expect(installedProgram(env, "/tmp/.mount_a/resources/app.asar/x")).toBeUndefined();
  expect(installedProgram({}, "/home/test/asomo/x")).toBeUndefined();
});

test("an installed package replaces the entries of the AppImage", () => {
  const home = join(fixture(), "..");
  new Autostart(home, "/old/Asomo.AppImage").set(true);
  new MenuEntry(home, "/old/Asomo.AppImage", false).add();
  new Autostart(home, "/opt/Asomo/asomo").update();
  const entry = new MenuEntry(home, undefined, true);
  entry.update();
  expect(readFileSync(join(home, "autostart/asomo.desktop"), "utf8")).toMatch(
    /^Exec="\/opt\/Asomo\/asomo" --background$/m,
  );
  expect(entry.exists()).toBe(false);
});

test("the menu refreshes an outdated Asomo icon even when the launcher has not moved", () => {
  const home = fixture();
  const entry = new MenuEntry(home);
  entry.add();
  const icon = join(home, "asomo/icon.svg");
  const current = readFileSync(icon);
  writeFileSync(icon, "old icon");
  entry.update();
  expect(readFileSync(icon)).toEqual(current);
  const { ino } = statSync(entry.file);
  entry.update();
  expect(statSync(entry.file).ino).toBe(ino);
});

test("the menu entry can be added again and only removes its own file", () => {
  const entry = new MenuEntry(fixture());
  entry.remove();
  entry.add();
  entry.add();
  const content = readFileSync(entry.file, "utf8");
  expect(content).toMatch(/^Exec=bash ".+\/scripts\/launch\.sh"$/m);
  expect(content).toContain("\nComment=Keep your websites one click away\n");
  expect(content).toContain("\nComment[es]=Ten tus webs a un clic\n");
  const [, action] = content.split("[Desktop Action settings]");
  expect(action).toMatch(/^Exec=bash ".+\/scripts\/launch\.sh"$/m);
  expect(action).toContain("\nName[es]=Configuración…\n");
  expect(existsSync(/^Icon=(.+)$/m.exec(content)?.[1] ?? "")).toBe(true);
  entry.remove();
  expect(existsSync(entry.file)).toBe(false);
  writeFileSync(entry.file, "[Desktop Entry]\nExec=asomo\n");
  expect(() => entry.add()).toThrow("left alone");
  expect(() => entry.remove()).toThrow("left alone");
  expect(existsSync(entry.file)).toBe(true);
});

test("an image that the user keeps with the settings is never deleted", () => {
  const dir = fixture();
  mkdirSync(join(dir, "icons"));
  const own = join(dir, "icons/terremotos.png");
  writeFileSync(own, "image");
  saveApplication(dir, { ...form, icon: "chosen" }, undefined, own);
  removeApplication(dir, "terremotos");
  expect(existsSync(own)).toBe(true);
});

test.each([
  [{ url: "http://ign.es" }, "error_url"],
  [{ name: " " }, "error_name"],
])("a mistake such as %j changes nothing", (mistake, problem) => {
  const dir = fixture();
  expect(() => saveApplication(dir, { ...form, ...mistake })).toThrow(problem);
  expect(readdirSync(join(dir, "apps"))).toEqual([]);
});

test("a failure undoes the session", () => {
  const dir = fixture();
  const broken = { ...form, icon: "chosen" } as const;
  expect(() => saveApplication(dir, broken, undefined, "/missing.png")).toThrow("ENOENT");
  expect([...loadConfig(dir).profiles.keys()]).toEqual([]);
  expect(existsSync(join(dir, "apps/terremotos.toml"))).toBe(false);
});

test("an existing configuration is never replaced", () => {
  const dir = fixture();
  writeFileSync(join(dir, "config.toml"), "# mine\n");
  createConfig(dir);
  expect(readFileSync(join(dir, "config.toml"), "utf8")).toBe("# mine\n");
});
