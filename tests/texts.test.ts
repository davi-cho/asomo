import { globSync, readFileSync } from "node:fs";
import { parse } from "smol-toml";
import { afterEach, expect, test } from "vitest";
import { availableLanguages, setLanguage, text } from "../src/texts.js";

afterEach(() => setLanguage([]));

const read = (language: string) =>
  parse(readFileSync(`locales/${language}.toml`, "utf8")) as Record<string, string>;

test.each(availableLanguages())("the %s texts are complete", (language) => {
  const english = read("en");
  const translated = read(language);
  expect(Object.keys(translated).sort()).toEqual(Object.keys(english).sort());
  for (const [key, value] of Object.entries(english)) {
    expect(translated[key]?.includes("{name}"), key).toBe(value.includes("{name}"));
  }
});

test("every text is used and every used text exists", () => {
  const sources = [...globSync("src/**/*.{ts,cts}"), ...globSync("ui/*.html")].map((file) =>
    readFileSync(file, "utf8"),
  );
  const used = sources.flatMap((source) =>
    [
      ...source.matchAll(/\btext\("([a-z_]+)"/g),
      ...source.matchAll(/data-(?:text|placeholder)="([a-z_]+)"/g),
      ...source.matchAll(/"(error_[a-z]+)"/g),
      ...source.matchAll(/\btext\([^)"]*\? "([a-z_]+)" : "([a-z_]+)"/g),
    ].flatMap(([, ...keys]) => keys),
  );
  expect([...new Set(used)].sort()).toEqual(Object.keys(read("en")).sort());
});

test.each([
  [["es"], "Cerrar $& Chat"],
  [["es-MX", "en-US"], "Cerrar $& Chat"],
  [["xx", "es-ES"], "Cerrar $& Chat"],
  [["xx"], "Close $& Chat"],
  [[], "Close $& Chat"],
])("prefers %j", (preferred, expected) => {
  setLanguage(preferred);
  expect(text("close", "$& Chat")).toBe(expected);
});
