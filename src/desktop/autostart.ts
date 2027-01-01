import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isOurs, launchCommand, mark, packagedProgram } from "./desktop-entry.js";

/** Starts Asomo with the session, using the entries that every Linux desktop reads. */
export class Autostart {
  private readonly file: string;

  constructor(
    private readonly configHome: string,
    private readonly program = packagedProgram(),
  ) {
    this.file = join(configHome, "autostart", "asomo.desktop");
  }

  /** Desktops switch an entry off by hiding it instead of deleting it. */
  isEnabled() {
    return existsSync(this.file) && !/^Hidden\s*=\s*true/m.test(readFileSync(this.file, "utf8"));
  }

  set(enabled: boolean) {
    if (!enabled) {
      rmSync(this.file, { force: true });
      return;
    }
    mkdirSync(join(this.configHome, "autostart"), { recursive: true });
    writeFileSync(this.file, this.describe());
  }

  /**
   * Entries from earlier versions would open the settings window at every login, and the
   * program may be somewhere else since the last time.
   */
  update() {
    if (!this.isEnabled()) return;
    const before = readFileSync(this.file, "utf8");
    const after =
      this.program && isOurs(before)
        ? this.describe()
        : before.replace(/^Exec=bash ".*\/scripts\/launch\.sh"$/m, "$& --background");
    if (after !== before) writeFileSync(this.file, after);
  }

  private describe() {
    const command = launchCommand(["--background"], this.program);
    const lines = ["[Desktop Entry]", "Type=Application", "Name=Asomo", `Exec=${command}`, mark];
    return `${lines.join("\n")}\n`;
  }
}
