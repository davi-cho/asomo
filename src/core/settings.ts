/** What the settings window can change in an application. */
export interface ApplicationForm {
  readonly name: string;
  readonly url: string;
  /** Another application whose session is used too. Empty for a session of its own. */
  readonly shareWith: string;
  readonly icon: "keep" | "site" | "chosen";
  /** What happens when Asomo starts. */
  readonly start: "hidden" | "visible" | "none";
  readonly notifications: boolean;
  readonly restoreOnClick: boolean;
  readonly titleBadge: boolean;
  readonly notificationName: string;
  readonly microphone: boolean;
  readonly camera: boolean;
  readonly screen: boolean;
  readonly clipboard: boolean;
  readonly downloads: boolean;
}

/** Adds the scheme that people leave out. Returns undefined unless the result uses HTTPS. */
export function toAddress(typed: string) {
  const trimmed = typed.trim();
  const url = URL.parse(/^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`);
  if (url?.protocol !== "https:" || url.username || url.password) return undefined;
  if (!url.hostname.includes(".")) return undefined;
  return url.href;
}

/** Turns a name into an identifier that is not taken yet. */
export function toId(name: string, taken: (id: string) => boolean) {
  const plain = name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const base = /^[a-z]/.test(plain) ? plain : `app-${plain}`.replace(/-$/, "");
  let id = base;
  for (let copy = 2; taken(id); copy++) id = `${base}-${copy}`;
  return id;
}

export interface ApplicationState extends Omit<ApplicationForm, "icon" | "shareWith"> {
  readonly id: string;
  /** Applications with the same value share the session. */
  readonly session: string;
  readonly running: boolean;
  readonly customIcon: boolean;
  /** ARGB pixels, as in the tray. */
  readonly pixels: Uint8Array;
}

export interface SettingsState {
  /** Whether the desktop shows tray icons. */
  readonly tray: boolean;
  readonly language: string;
  /** The languages to choose from, and the chosen one unless it is that of the system. */
  readonly languages: readonly string[];
  readonly chosenLanguage?: string | undefined;
  readonly texts: Readonly<Record<string, string>>;
  /** Whether Asomo starts with the computer. */
  readonly autostart: boolean;
  /** Whether the application menu has Asomo, unless a package already put it there. */
  readonly menuEntry?: boolean | undefined;
  readonly applications: readonly ApplicationState[];
}

/** A text that explains to the user what went wrong. */
export interface Problem {
  readonly problem: string;
  /** The field that has the mistake, if it is only one. */
  readonly field?: "url" | "name";
}

/** What the settings page can ask for. */
export interface SettingsBridge {
  state(): Promise<SettingsState>;
  save(form: ApplicationForm, id?: string): Promise<{ readonly id: string } | Problem>;
  remove(id: string): Promise<Problem | undefined>;
  open(id: string): Promise<void>;
  quit(): Promise<void>;
  setAutostart(enabled: boolean): Promise<Problem | undefined>;
  setMenuEntry(enabled: boolean): Promise<Problem | undefined>;
  setLanguage(language?: string): Promise<Problem | undefined>;
  chooseIcon(): Promise<{ readonly pixels: Uint8Array } | Problem | undefined>;
  onChange(changed: () => void): void;
  onSelect(selected: (id: string) => void): void;
}
