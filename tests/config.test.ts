import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { configDirectory, loadConfig } from "../src/config/load.js";

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "asomo-config-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  cpSync("examples/config", dir, { recursive: true });
  return dir;
}

function edit(dir: string, file: string, from: string | RegExp, to: string) {
  const path = join(dir, file);
  writeFileSync(path, readFileSync(path, "utf8").replace(from, to));
}

test("resolves absolute XDG paths and ignores relative ones", () => {
  expect(configDirectory("/settings", "/home/test")).toBe("/settings/asomo");
  expect(configDirectory("relative", "/home/test")).toBe("/home/test/.config/asomo");
});

test("the examples share one persistent profile", () => {
  const { apps, desktop } = loadConfig("examples/config");
  expect([...apps.keys()]).toEqual(["outlook", "teams"]);
  expect(apps.get("teams")?.profile).toEqual({ name: "work", persistent: true });
  expect(apps.get("teams")?.profile).toBe(apps.get("outlook")?.profile);
  expect(apps.get("teams")?.window.startHidden).toBe(true);
  expect(desktop).toBe("auto");
});

test("application settings override the shared defaults", () => {
  const dir = fixture();
  writeFileSync(
    join(dir, "config.toml"),
    '[defaults]\nstart_hidden=true\nclose_action="close"\ndecoration="none"',
  );
  appendFileSync(
    join(dir, "apps/outlook.toml"),
    '\n[window]\nstart_hidden=false\ndecoration="native"',
  );
  const { apps } = loadConfig(dir);
  expect(apps.get("teams")).toMatchObject({
    decoration: "none",
    window: { startHidden: true, closeAction: "close" },
  });
  expect(apps.get("outlook")).toMatchObject({
    decoration: "native",
    window: { startHidden: false, closeAction: "close" },
  });
});

test("disabling the tray keeps the window reachable", () => {
  const dir = fixture();
  edit(dir, "apps/teams.toml", "enabled = true", "enabled = false");
  expect(loadConfig(dir).apps.get("teams")?.window).toEqual({
    startHidden: false,
    closeAction: "close",
  });
});

test("notification options are off by default", () => {
  const dir = fixture();
  edit(dir, "apps/outlook.toml", /\[notifications\][\s\S]*/, "");
  expect(loadConfig(dir).apps.get("outlook")).toMatchObject({
    notifications: false,
    restoreOnClick: false,
    titleBadge: false,
  });
});

test("notices keep the name of Asomo unless another is given", () => {
  const dir = fixture();
  edit(dir, "apps/teams.toml", "[notifications]", '[notifications]\napp_name = "Trabajo"');
  const { apps } = loadConfig(dir);
  expect(apps.get("teams")?.notificationName).toBe("Trabajo");
  expect(apps.get("outlook")?.notificationName).toBeUndefined();
  edit(dir, "apps/teams.toml", '"Trabajo"', '" "');
  expect(() => loadConfig(dir)).toThrow("notifications.app_name");
});

test("permissions are off by default and enabled one by one", () => {
  const dir = fixture();
  edit(dir, "apps/outlook.toml", /\[permissions\][\s\S]*/, "");
  edit(dir, "apps/teams.toml", /\[permissions\][\s\S]*/, "[permissions]\nmicrophone = true\n");
  const { apps } = loadConfig(dir);
  expect(apps.get("outlook")).toMatchObject({
    microphone: false,
    camera: false,
    screen: false,
    clipboard: false,
    downloads: false,
  });
  expect(apps.get("teams")).toMatchObject({
    microphone: true,
    camera: false,
    screen: false,
    clipboard: false,
    downloads: false,
  });
});

test("relative icon paths resolve from the application file", () => {
  const dir = fixture();
  edit(dir, "apps/outlook.toml", /^icon = .*/m, 'icon = "../icons/mail.png"');
  expect(loadConfig(dir).apps.get("outlook")?.icon).toBe(join(dir, "icons/mail.png"));
});

test.each([
  ["[bad", "invalid TOML"],
  ["[defaults]\nstart_hidden='false'", "defaults.start_hidden"],
  ["[defaults]\nstart_hiden=true", "unrecognized_keys"],
  ["language='xx'", "unknown language xx"],
  ["[desktop]\nbackend='unknown'", "desktop.backend"],
])("rejects the global setting %s", (source, error) => {
  const dir = fixture();
  writeFileSync(join(dir, "config.toml"), source);
  expect(() => loadConfig(dir)).toThrow(error);
});

test.each([
  ["id", "outlook", "duplicate application id"],
  ["id", "../escape", "app.id"],
  ["url", "file:///tmp/test", "app.url"],
  ["url", "https://user@asomo.invalid", "app.url"],
  ["icon", "http://example.org/i.png", "tray.icon"],
  ["camera", "ask", "permissions.camera"],
])("rejects the application setting %s = %s", (field, value, error) => {
  const dir = fixture();
  edit(dir, "apps/teams.toml", new RegExp(`^${field} = .*`, "m"), `${field} = "${value}"`);
  expect(() => loadConfig(dir)).toThrow(error);
});

test("errors do not reveal the rejected URL", () => {
  const dir = fixture();
  edit(dir, "apps/teams.toml", "https://teams.cloud.microsoft", "invalid?private-value");
  expect(() => loadConfig(dir)).toThrow(/teams\.toml: app\.url/);
  expect(() => loadConfig(dir)).not.toThrow(/private-value/);
});
