import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "smol-toml";

const folder = fileURLToPath(new URL("../locales/", import.meta.url));
const fallback = "en";
type Texts = Readonly<Record<string, string>>;

const english = read(fallback);
let current = english;
let selected = fallback;

/** Each file in locales/ is a language. */
export function availableLanguages() {
  return readdirSync(folder)
    .filter((file) => file.endsWith(".toml"))
    .map((file) => file.slice(0, -".toml".length))
    .sort();
}

/** Uses the first available language, also without its region, or English. */
export function setLanguage(preferred: readonly string[]) {
  const available = availableLanguages();
  const candidates = preferred.flatMap((it) => [it, it.split(/[-_]/)[0] ?? it]);
  selected = candidates.find((it) => available.includes(it)) ?? fallback;
  current = { ...english, ...read(selected) };
}

/** The settings page translates itself. */
export function currentTexts() {
  return { language: selected, texts: current };
}

export function text(key: string, name = "") {
  return (current[key] ?? key).replaceAll("{name}", () => name);
}

function read(language: string): Texts {
  const path = `${folder}${language}.toml`;
  const data = parse(readFileSync(path, "utf8"));
  for (const [key, value] of Object.entries(data)) {
    if (typeof value !== "string") throw new Error(`${path}: ${key} must be a text`);
  }
  return data as Texts;
}
