import { spawn } from "node:child_process";
import { once } from "node:events";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stringify } from "smol-toml";
import { onTestFinished } from "vitest";

const electron: string = process.env.ASOMO_ELECTRON ?? createRequire(import.meta.url)("electron");

type Settings = Record<string, unknown>;

/** A home where Asomo has never run. */
export function emptyHome() {
  const home = mkdtempSync(join(tmpdir(), "asomo-e2e-"));
  // Electron may still be writing its last files.
  onTestFinished(() => rmSync(home, { recursive: true, force: true, maxRetries: 10 }));
  return home;
}

/** A temporary home whose data survives restarts within one test. */
export function createHome(apps: Record<string, Settings>, config: Settings = {}) {
  const home = emptyHome();
  mkdirSync(join(home, "asomo/apps"), { recursive: true });
  const write = (file: string, data: Settings) =>
    writeFileSync(join(home, "asomo", file), stringify(data));
  write("config.toml", config);
  write("profiles.toml", {
    profiles: { work: { persistent: true }, guest: { persistent: false } },
  });
  for (const [id, { url = `https://${id}.test`, profile = "work", ...rest }] of Object.entries(
    apps,
  )) {
    write(`apps/${id}.toml`, { app: { id, name: id, url }, profile: { name: profile }, ...rest });
  }
  return home;
}

/** Replaces hyprctl with one that reports the given workspaces. */
export function fakeHyprland(home: string) {
  const bin = join(home, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "hyprctl"), `#!/bin/sh\ncat "${bin}/$1.json"\n`);
  chmodSync(join(bin, "hyprctl"), 0o755);
  return {
    env: { HYPRLAND_INSTANCE_SIGNATURE: "test", PATH: `${bin}:${process.env.PATH}` },
    place(pid: number, title: string, workspace: number, active: number) {
      const clients = [{ pid, title, workspace: { id: workspace } }];
      writeFileSync(join(bin, "clients.json"), JSON.stringify(clients));
      writeFileSync(join(bin, "activeworkspace.json"), JSON.stringify({ id: active }));
    },
  };
}

/** Starts like at login unless the user opens it, which also shows the settings window. */
export function launch(
  home: string,
  env: Record<string, string> = {},
  byUser = false,
  extra: string[] = [],
) {
  const options = [...(byUser ? [] : ["--background"]), ...extra];
  const child = spawn(electron, ["--ozone-platform=headless", "tests/e2e/app.mjs", ...options], {
    stdio: ["ignore", "ignore", "pipe", "ipc"],
    env: {
      ...process.env,
      HYPRLAND_INSTANCE_SIGNATURE: undefined,
      ASOMO_CONFIG_DIR: undefined,
      LANGUAGE: undefined,
      LC_ALL: "es_ES.UTF-8",
      HOME: home,
      XDG_CONFIG_HOME: home,
      XDG_CACHE_HOME: join(home, "cache"),
      XDG_DATA_HOME: join(home, "data"),
      ...env,
    },
  });
  onTestFinished(() => void child.kill("SIGKILL"));
  let stderr = "";
  child.stderr?.on("data", (chunk) => {
    stderr += chunk;
  });
  const exited = once(child, "close").then(([code]) => code as number | null);

  let calls = 0;
  function send(name: string, ...args: unknown[]) {
    // Retrying cannot help once the application is gone.
    if (!child.connected) throw new Error(`Asomo exited: ${stderr}`);
    const call = ++calls;
    return new Promise<unknown>((resolve, reject) => {
      function receive(reply: { call: number; value?: unknown; error?: string }) {
        if (reply.call !== call) return;
        child.off("message", receive);
        if (reply.error) reject(new Error(reply.error));
        else resolve(reply.value);
      }
      child.on("message", receive);
      exited.then(() => reject(new Error(`Asomo exited: ${stderr}`)));
      child.send({ call, name, args }, (error) => error && reject(error));
    });
  }

  return {
    pid: child.pid ?? 0,
    exited,
    stderr: () => stderr,
    /** null when the window does not exist. */
    isVisible: (id: string) => send("isVisible", id),
    /** How many times the main page of a site was requested. */
    visits: (host: string) => send("visits", host),
    crash: (id: string) => send("crash", id),
    /** Takes the focus away, as if another window were in front. */
    blur: (id: string) => send("blur", id),
    pressClose: (id: string) => send("pressClose", id),
    navigate: (id: string, url: string) => send("navigate", id, url),
    /** Chooses what the next system dialogs share. Without a choice, they are cancelled. */
    chooseScreen: (id: string | null) => send("chooseScreen", id),
    /** How many times the system dialog was opened. */
    dialogs: () => send("dialogs"),
    /** What the user was asked, and the position of the button to press from now on. */
    questions: () => send("questions"),
    answerQuestions: (button: number | null) => send("answerQuestions", button),
    /** Runs code in the settings window. Returns null while it is closed. */
    settings: (code: string) => send("settings", code),
    settingsOpen: () => send("settingsOpen"),
    closeSettings: () => send("closeSettings"),
    /** Answers the next dialogs that ask for a file. */
    chooseFile: (path: string) => send("chooseFile", path),
    /** Addresses sent to the default browser. */
    links: () => send("links"),
    evaluate: (id: string, code: string) => send("evaluate", id, code),
  };
}
