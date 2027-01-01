import { readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { parse, stringify } from "smol-toml";

/** An undefined value removes the key. An empty section is the start of the file. */
export type Change = readonly [section: string, key: string, value: string | boolean | undefined];

/** Changes single values and leaves the comments and the order of the file alone. */
export function changeToml(source: string, changes: readonly Change[]) {
  const expected = parse(source);
  let lines = source.split("\n");
  for (const [section, key, value] of changes) {
    let table = expected;
    for (const name of section.split(".").filter(Boolean)) {
      table[name] ??= {};
      table = table[name] as typeof expected;
    }
    if (value === undefined) delete table[key];
    else table[key] = value;
    lines = changeLine(lines, section, key, value);
  }
  const result = lines.join("\n");
  // Less common styles, such as inline tables, are written again.
  return sameValues(result, expected) ? result : `${stringify(expected)}\n`;
}

function changeLine(
  lines: readonly string[],
  section: string,
  key: string,
  value: string | boolean | undefined,
) {
  const top = section === "";
  const header = top
    ? -1
    : lines.findIndex((line) => /^\s*\[([^[\]]+)\]/.exec(line)?.[1]?.trim() === section);
  const setting = `${key} = ${JSON.stringify(value)}`;
  if (header < 0 && !top) {
    if (value === undefined) return [...lines];
    const before = lines.join("\n").trimEnd();
    return [...(before ? [...before.split("\n"), ""] : []), `[${section}]`, setting, ""];
  }
  const next = lines.findIndex((line, index) => index > header && /^\s*\[/.test(line));
  const end = next < 0 ? lines.length : next;
  const pattern = new RegExp(`^(\\s*${key}\\s*=\\s*)("(?:[^"\\\\]|\\\\.)*"|'[^']*'|[^\\s#]+)(.*)$`);
  const found = lines.findIndex(
    (line, index) => index > header && index < end && pattern.test(line),
  );
  if (found >= 0) {
    const replacement =
      value === undefined
        ? []
        : [
            (lines[found] ?? "").replace(
              pattern,
              (_line, start, _old, rest) => start + JSON.stringify(value) + rest,
            ),
          ];
    return lines.toSpliced(found, 1, ...replacement);
  }
  if (value === undefined) return [...lines];
  // Before everything else, no comment is separated from what it explains.
  if (top) return [setting, ...(/^\s*[[#]/.test(lines[0] ?? "") ? [""] : []), ...lines];
  let last = end;
  while (last > header + 1 && lines[last - 1]?.trim() === "") last--;
  return lines.toSpliced(last, 0, setting);
}

/** Tables from the parser have no prototype, unlike the ones created here. */
function plain(value: unknown) {
  return JSON.parse(JSON.stringify(value));
}

/** Never leaves a half-written file. Follows links, so shared dotfiles keep working. */
export function replaceFile(path: string, content: string) {
  const target = realpathSync(path);
  const temporary = `${target}.${process.pid}.tmp`;
  try {
    writeFileSync(temporary, content, { flag: "wx" });
    renameSync(temporary, target);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

export function changeFile(path: string, changes: readonly Change[]) {
  const before = readFileSync(path, "utf8");
  const after = changeToml(before, changes);
  if (after !== before) replaceFile(path, after);
}

/** Removes a whole session with its header. */
export function forgetProfile(path: string, name: string) {
  const before = readFileSync(path, "utf8");
  const expected = parse(before);
  const profiles = expected.profiles as typeof expected;
  delete profiles[name];
  const lines = before.split("\n");
  const header = lines.findIndex(
    (line) => /^\s*\[([^[\]]+)\]/.exec(line)?.[1]?.trim() === `profiles.${name}`,
  );
  const next = lines.findIndex((line, index) => index > header && /^\s*(\[|#)/.test(line));
  const result = lines.toSpliced(header, (next < 0 ? lines.length : next) - header).join("\n");
  replaceFile(path, sameValues(result, expected) ? result : `${stringify(expected)}\n`);
}

function sameValues(source: string, expected: unknown) {
  try {
    return isDeepStrictEqual(plain(parse(source)), plain(expected));
  } catch {
    return false;
  }
}
