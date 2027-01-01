import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import type { Application, Device, Profile } from "../core/application.js";
import { type ApplicationForm, toAddress, toId } from "../core/settings.js";
import { availableLanguages } from "../texts.js";
import { loadConfig } from "./load.js";
import { type Change, changeFile, changeToml, forgetProfile, replaceFile } from "./toml.js";

export type SettingsProblem = "error_url" | "error_name";

/** A mistake in the form, named after the text that explains it. */
export class SettingsError extends Error {
  constructor(readonly problem: SettingsProblem) {
    super(problem);
  }
}

/** Creates an empty configuration the first time. */
export function createConfig(directory: string) {
  if (existsSync(join(directory, "config.toml"))) return;
  if (existsSync(join(directory, "profiles.toml"))) return;
  mkdirSync(join(directory, "apps"), { recursive: true });
  writeFileSync(join(directory, "profiles.toml"), "[profiles]\n", {
    flag: "wx",
  });
  writeFileSync(join(directory, "config.toml"), "", { flag: "wx" });
}

/** Without a language, Asomo uses the one of the system. */
export function saveLanguage(directory: string, language: string | undefined) {
  if (language !== undefined && !availableLanguages().includes(language)) {
    throw new Error(`Unknown language ${language}`);
  }
  changeFile(join(directory, "config.toml"), [["", "language", language]]);
}

/** Writes an application and returns its identifier. Nothing changes if the result is not valid. */
export function saveApplication(
  directory: string,
  form: ApplicationForm,
  id?: string,
  chosenIcon?: string,
) {
  const config = loadConfig(directory);
  const current = id === undefined ? undefined : config.apps.get(id);
  if (id !== undefined && !current) throw new Error(`Unknown application ${id}`);
  const name = form.name.trim();
  if (!name) throw new SettingsError("error_name");
  // An untouched address stays exactly as it was written.
  const url = current?.url === form.url ? form.url : toAddress(form.url);
  if (!url) throw new SettingsError("error_url");

  const undo: (() => void)[] = [];
  try {
    const folder = join(directory, "apps");
    const newId = () =>
      toId(name, (it) => config.apps.has(it) || existsSync(join(folder, `${it}.toml`)));
    const saved = current?.id ?? newId();
    const session = chooseSession(directory, config, saved, form.shareWith, undo);
    const file = config.files.get(saved) ?? join(folder, `${saved}.toml`);
    const icon =
      form.icon === "chosen" && chosenIcon
        ? keepIcon(directory, saved, chosenIcon, undo)
        : undefined;
    const changes = [
      ...describe(form, current),
      ...(current?.name === name ? [] : [["app", "name", name] as const]),
      ...(current?.url === url ? [] : [["app", "url", url] as const]),
      ...(current?.profile.name === session ? [] : [["profile", "name", session] as const]),
      ...(form.icon === "keep" ? [] : [["tray", "icon", icon] as const]),
    ];
    if (current) {
      const before = readFileSync(file, "utf8");
      undo.push(() => replaceFile(file, before));
      changeFile(file, changes);
    } else {
      writeFileSync(file, changeToml(`[app]\nid = "${saved}"\n`, order(changes)), { flag: "wx" });
      undo.push(() => rmSync(file, { force: true }));
    }
    const { apps } = loadConfig(directory);
    if (current) forgetUnused(directory, current, apps);
    return saved;
  } catch (error) {
    for (const step of undo.reverse()) step();
    throw error;
  }
}

export function allowDevices(directory: string, id: string, devices: readonly Device[]) {
  const file = loadConfig(directory).files.get(id);
  if (!file) throw new Error(`Unknown application ${id}`);
  changeFile(
    file,
    devices.map((device) => ["permissions", device, true]),
  );
}

/** Removes the application and everything that only it used, except the data in its session. */
export function removeApplication(directory: string, id: string) {
  const { apps, files } = loadConfig(directory);
  const application = apps.get(id);
  const file = files.get(id);
  if (!application || !file) return;
  rmSync(file);
  apps.delete(id);
  forgetUnused(directory, application, apps);
}

/** The session that nobody uses after a change. */
export function abandonedSession(
  before: Application | undefined,
  apps: ReadonlyMap<string, Application>,
): Profile | undefined {
  const profile = before?.profile;
  const used = [...apps.values()].some((it) => it.profile.name === profile?.name);
  return used ? undefined : profile;
}

function forgetUnused(
  directory: string,
  before: Application,
  apps: ReadonlyMap<string, Application>,
) {
  const profile = abandonedSession(before, apps);
  if (profile) forgetProfile(join(directory, "profiles.toml"), profile.name);
  const { icon } = before;
  const copied = icon && dirname(icon) === join(directory, "icons") && isCopy(icon);
  if (copied && ![...apps.values()].some((it) => it.icon === icon)) rmSync(icon, { force: true });
}

/** Leaves out what already has the wanted value, so files stay as short as they were. */
function describe(form: ApplicationForm, current: Application | undefined): Change[] {
  // A web that does not open keeps its choice between visible and hidden.
  const hidden = current?.window.startHidden;
  const wantedHidden = form.start === "none" ? hidden : form.start === "hidden";
  const switches = [
    ["window", "start_hidden", wantedHidden ?? false, hidden],
    ["notifications", "desktop", form.notifications, current?.notifications],
    ["notifications", "restore_on_click", form.restoreOnClick, current?.restoreOnClick],
    ["notifications", "title_badge", form.titleBadge, current?.titleBadge],
    ["permissions", "microphone", form.microphone, current?.microphone],
    ["permissions", "camera", form.camera, current?.camera],
    ["permissions", "screen", form.screen, current?.screen],
    ["permissions", "clipboard", form.clipboard, current?.clipboard],
    ["permissions", "downloads", form.downloads, current?.downloads],
  ] as const;
  const changes: Change[] = switches
    .filter(([, , wanted, existing = false]) => wanted !== existing)
    .map(([section, key, wanted]) => [section, key, wanted]);
  const autostart = form.start !== "none";
  if (autostart !== (current?.autostart ?? true)) changes.push(["window", "autostart", autostart]);
  const appName = form.notificationName.trim() || undefined;
  if (appName !== current?.notificationName) changes.push(["notifications", "app_name", appName]);
  return changes;
}

function order(changes: readonly Change[]) {
  const sections = ["app", "profile", "window", "tray", "notifications", "permissions"];
  return changes.toSorted(([a], [b]) => sections.indexOf(a) - sections.indexOf(b));
}

function chooseSession(
  directory: string,
  { apps, profiles }: ReturnType<typeof loadConfig>,
  id: string,
  shareWith: string,
  undo: (() => void)[],
) {
  if (shareWith) {
    const other = apps.get(shareWith);
    if (!other) throw new Error(`Unknown application ${shareWith}`);
    return other.profile.name;
  }
  const current = apps.get(id)?.profile.name;
  const shared = [...apps.values()].some((it) => it.id !== id && it.profile.name === current);
  if (current && !shared) return current;
  const session = toId(id, (it) => profiles.has(it));
  const file = join(directory, "profiles.toml");
  const before = readFileSync(file, "utf8");
  undo.push(() => replaceFile(file, before));
  changeFile(file, [[`profiles.${session}`, "persistent", true]]);
  return session;
}

const copyPrefix = "site-";

/** Images that the user placed in the folder have other names and are never deleted. */
function isCopy(icon: string) {
  return basename(icon).startsWith(copyPrefix);
}

/** Copies the image next to the settings, so moving the original does not break the icon. */
function keepIcon(directory: string, id: string, source: string, undo: (() => void)[]) {
  const folder = join(directory, "icons");
  if (dirname(source) === folder) return `../icons/${basename(source)}`;
  mkdirSync(folder, { recursive: true });
  const extension = extname(source).toLowerCase();
  const name = `${toId(copyPrefix + id, (it) => existsSync(join(folder, it + extension)))}${extension}`;
  copyFileSync(source, join(folder, name), constants.COPYFILE_EXCL);
  undo.push(() => rmSync(join(folder, name), { force: true }));
  return `../icons/${name}`;
}
