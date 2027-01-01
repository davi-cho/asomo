import { existsSync, globSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parse } from "smol-toml";
import { expect, test } from "vitest";

const pages = globSync(["*.md", "docs/**/*.md"]);

for (const file of pages) {
  const text = readFileSync(file, "utf8");
  test(`relative links in ${file} resolve`, () => {
    for (const [, target] of text.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)) {
      if (!target || /^\w+:/.test(target)) continue;
      expect(existsSync(resolve(dirname(file), decodeURIComponent(target))), target).toBe(true);
    }
  });
  for (const [, toml] of text.matchAll(/```toml\n([\s\S]*?)\n```/g)) {
    test(`TOML example in ${file} parses`, () => {
      expect(() => parse(toml ?? "")).not.toThrow();
    });
  }
}
