import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { availableLanguages, currentTexts, setLanguage, text } from "../texts.js";
import { appImage, installedProgram, isOurs, launchCommand, mark } from "./desktop-entry.js";

const image = fileURLToPath(new URL("../../ui/icon.svg", import.meta.url));

/** Asomo in the application menu of the desktop. */
export class MenuEntry {
  readonly file: string;
  /** A copy, because the files of an AppImage are only there while it runs. */
  private readonly icon: string;

  constructor(
    dataHome: string,
    private readonly image = appImage(),
    /** A package has its own entry for every user. */
    readonly installed = installedProgram() !== undefined,
  ) {
    this.file = join(dataHome, "applications", "asomo.desktop");
    this.icon = join(dataHome, "asomo", "icon.svg");
  }

  exists() {
    return existsSync(this.file);
  }

  add() {
    this.requireOurs();
    mkdirSync(dirname(this.file), { recursive: true });
    mkdirSync(dirname(this.icon), { recursive: true, mode: 0o700 });
    writeFileSync(this.icon, readFileSync(image));
    // KDE only notices changes in the folder, so writing on the same file would keep the old command.
    writeFileSync(`${this.file}.new`, this.describe());
    renameSync(`${this.file}.new`, this.file);
  }

  /** The AppImage may have been moved, or replaced by a package whose entry this one would hide. */
  update() {
    if (!this.exists()) return;
    const before = readFileSync(this.file, "utf8");
    if (!isOurs(before)) return;
    if (this.installed) return this.remove();
    if (before !== this.describe()) {
      if (this.image) this.add();
      return;
    }
    const icon = lstatSync(this.icon, { throwIfNoEntry: false });
    if (!icon || (icon.isFile() && !readFileSync(this.icon).equals(readFileSync(image)))) {
      this.add();
    }
  }

  remove() {
    this.requireOurs();
    rmSync(this.file, { force: true });
    rmSync(this.icon, { force: true });
  }

  private requireOurs() {
    if (existsSync(this.file) && !isOurs(readFileSync(this.file, "utf8"))) {
      throw new Error(`${this.file} was not created by this command, so it was left alone.`);
    }
  }

  private describe() {
    const { language } = currentTexts();
    try {
      return describe(launchCommand([], this.image), this.icon);
    } finally {
      setLanguage([language]);
    }
  }
}

function describe(command: string, icon: string) {
  const lines = [
    "[Desktop Entry]",
    "Type=Application",
    "Name=Asomo",
    `Exec=${command}`,
    `Icon=${icon.replaceAll("\\", "\\\\")}`,
    "Terminal=false",
    "Categories=Network;",
    "StartupWMClass=asomo",
    "SingleMainWindow=true",
    "Actions=settings;",
    mark,
  ];
  // GNOME focuses a window that is already open instead of running the command again.
  const action = ["", "[Desktop Action settings]", `Exec=${command}`];
  for (const language of availableLanguages()) {
    setLanguage([language]);
    // The entry without a language is for everyone else.
    const suffix = language === "en" ? "" : `[${language}]`;
    lines.push(
      `GenericName${suffix}=${text("menu_generic_name")}`,
      `Comment${suffix}=${text("menu_comment")}`,
      `Keywords${suffix}=${text("menu_keywords")}`,
    );
    action.push(`Name${suffix}=${text("settings")}`);
  }
  return `${[...lines, ...action].join("\n")}\n`;
}
