import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { DesktopBackend } from "../backend.js";

const execute = promisify(execFile);

async function hyprctl(command: string): Promise<string> {
  return (await execute("hyprctl", [command, "-j"], { timeout: 600 })).stdout;
}

export function hyprlandBackend(query = hyprctl): DesktopBackend {
  return {
    name: "hyprland",
    async isElsewhere({ pid, title }) {
      try {
        const [clients, active] = await Promise.all([query("clients"), query("activeworkspace")]);
        const windows: { pid: number; title: string; workspace: { id: number } }[] =
          JSON.parse(clients);
        const current = JSON.parse(active).id;
        return windows.some(
          (win) => win.pid === pid && win.title === title && win.workspace.id !== current,
        );
      } catch {
        return false;
      }
    },
  };
}
