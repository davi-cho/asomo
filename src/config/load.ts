import { readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { parse } from "smol-toml";
import { z } from "zod";
import type { Application, Profile } from "../core/application.js";
import { availableLanguages } from "../texts.js";

const id = z.string().regex(/^[a-z][a-z0-9_-]*$/);
const windowOptions = z.strictObject({
  start_hidden: z.boolean().optional(),
  close_action: z.enum(["hide", "close"]).optional(),
  decoration: z.enum(["native", "none"]).optional(),
});
const globalSchema = z.strictObject({
  language: z.string().optional(),
  desktop: z.strictObject({ backend: z.enum(["auto", "hyprland", "generic"]) }).optional(),
  defaults: windowOptions.optional(),
});
const profilesSchema = z.strictObject({
  profiles: z.record(id, z.strictObject({ persistent: z.boolean() })),
});
const httpsUrl = z.url({ protocol: /^https$/ }).refine((value) => {
  const url = URL.parse(value);
  return url !== null && !url.username && !url.password;
});
const iconSource = z.union([
  httpsUrl,
  z
    .string()
    .trim()
    .min(1)
    .refine((path) => !path.includes(":") && !path.includes("\0")),
]);
const appSchema = z.strictObject({
  app: z.strictObject({
    id,
    name: z.string().trim().min(1),
    url: httpsUrl,
  }),
  profile: z.strictObject({ name: id }),
  window: windowOptions.extend({ autostart: z.boolean().optional() }).optional(),
  notifications: z
    .strictObject({
      desktop: z.boolean().optional(),
      app_name: z.string().trim().min(1).optional(),
      restore_on_click: z.boolean().optional(),
      title_badge: z.boolean().optional(),
    })
    .optional(),
  permissions: z
    .strictObject({
      microphone: z.boolean().optional(),
      camera: z.boolean().optional(),
      screen: z.boolean().optional(),
      clipboard: z.boolean().optional(),
      downloads: z.boolean().optional(),
    })
    .optional(),
  tray: z.strictObject({ enabled: z.boolean().optional(), icon: iconSource.optional() }).optional(),
});

export function configDirectory(xdg = process.env.XDG_CONFIG_HOME, home = homedir()) {
  return join(xdg && isAbsolute(xdg) ? xdg : join(home, ".config"), "asomo");
}

function read<T>(path: string, schema: z.ZodType<T>): T {
  const source = readFileSync(path, "utf8");
  let data: unknown;
  try {
    data = parse(source);
  } catch {
    throw new Error(`${path}: invalid TOML`);
  }
  const result = schema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => {
      const keys = issue.code === "unrecognized_keys" ? ` ${JSON.stringify(issue.keys)}` : "";
      return `${issue.path.join(".") || "root"}: ${issue.code}${keys}`;
    });
    throw new Error(`${path}: ${issues.join(", ")}`);
  }
  return result.data;
}

export function loadConfig(directory = configDirectory()) {
  const general = join(directory, "config.toml");
  const { defaults, desktop, language } = read(general, globalSchema);
  if (language !== undefined && !availableLanguages().includes(language)) {
    const available = availableLanguages().join(", ");
    throw new Error(`${general}: unknown language ${language}. Available: ${available}`);
  }
  const definitions = read(join(directory, "profiles.toml"), profilesSchema);
  const profiles = new Map<string, Profile>();
  for (const [name, settings] of Object.entries(definitions.profiles)) {
    profiles.set(name, { name, ...settings });
  }
  const apps = new Map<string, Application>();
  const files = new Map<string, string>();
  const folder = join(directory, "apps");
  for (const file of readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.name.endsWith(".toml"))
    .sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(folder, file.name);
    if (!file.isFile()) throw new Error(`${path}: expected a regular file`);
    const { app, profile, window, tray, notifications, permissions } = read(path, appSchema);
    const selected = profiles.get(profile.name);
    if (!selected) throw new Error(`${path}: unknown profile ${profile.name}`);
    if (apps.has(app.id)) throw new Error(`${path}: duplicate application id ${app.id}`);
    const trayEnabled = tray?.enabled ?? true;
    files.set(app.id, path);
    apps.set(app.id, {
      ...app,
      icon: tray?.icon && !URL.canParse(tray.icon) ? resolve(folder, tray.icon) : tray?.icon,
      decoration: window?.decoration ?? defaults?.decoration ?? "native",
      profile: selected,
      trayEnabled,
      autostart: window?.autostart ?? true,
      notifications: notifications?.desktop ?? false,
      notificationName: notifications?.app_name,
      restoreOnClick: notifications?.restore_on_click ?? false,
      titleBadge: notifications?.title_badge ?? false,
      microphone: permissions?.microphone ?? false,
      camera: permissions?.camera ?? false,
      screen: permissions?.screen ?? false,
      clipboard: permissions?.clipboard ?? false,
      downloads: permissions?.downloads ?? false,
      window: {
        startHidden: trayEnabled && (window?.start_hidden ?? defaults?.start_hidden ?? false),
        closeAction: trayEnabled
          ? (window?.close_action ?? defaults?.close_action ?? "hide")
          : "close",
      },
    });
  }
  return {
    language,
    desktop: desktop?.backend ?? "auto",
    profiles,
    apps,
    files,
  } as const;
}
