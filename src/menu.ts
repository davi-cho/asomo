import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { MenuEntry } from "./desktop/menu-entry.js";

const data = process.env.XDG_DATA_HOME;
const entry = new MenuEntry(data && isAbsolute(data) ? data : join(homedir(), ".local", "share"));
try {
  if (process.argv.includes("--remove")) {
    entry.remove();
    console.info(`Removed ${entry.file}`);
  } else {
    entry.add();
    console.info(`Added ${entry.file}`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
