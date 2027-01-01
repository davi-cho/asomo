import { fileURLToPath } from "node:url";

const launcher = fileURLToPath(new URL("../../scripts/launch.sh", import.meta.url));

/** Marks the entries written by Asomo, whatever command they run. */
export const mark = "X-Asomo-Entry=true";

/**
 * The AppImage that contains this program, if any. Its files are mounted in a different folder
 * each time. The variables could also come from another AppImage that started this program.
 */
export function appImage(env: NodeJS.ProcessEnv = process.env, program = launcher) {
  return env.APPIMAGE && env.APPDIR && program.startsWith(`${env.APPDIR}/`)
    ? env.APPIMAGE
    : undefined;
}

/** The program that a package such as a .deb installed, if any. Only packages use an archive. */
export function installedProgram(
  env: NodeJS.ProcessEnv = process.env,
  program = launcher,
  executable = process.execPath,
) {
  return program.includes("/app.asar/") && !appImage(env, program) ? executable : undefined;
}

/** What starts Asomo without its source code. */
export function packagedProgram() {
  return appImage() ?? installedProgram();
}

/** The command that desktops run to start Asomo. */
export function launchCommand(options: readonly string[] = [], program = packagedProgram()) {
  return [...(program ? [quote(program)] : ["bash", quote(launcher)]), ...options].join(" ");
}

/** Whether an entry was written by Asomo, also from another folder. */
export function isOurs(entry: string) {
  return entry.split("\n").includes(mark) || /^Exec=bash ".*\/scripts\/launch\.sh"/m.test(entry);
}

/** The format escapes twice: once for the argument and once for the value. */
function quote(argument: string) {
  const escaped = argument.replace(/["`$\\]/g, "\\$&").replaceAll("%", "%%");
  return `"${escaped.replaceAll("\\", "\\\\")}"`;
}
