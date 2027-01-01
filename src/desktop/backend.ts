import { genericBackend } from "./backends/generic.js";
import { gnomeBackend } from "./backends/gnome.js";
import { hyprlandBackend } from "./backends/hyprland.js";

export interface DesktopWindow {
  readonly pid: number;
  readonly title: string;
  /** Waits for the focus to return, because the menu of a tray icon takes it for a moment. */
  hasFocus(): Promise<boolean>;
}

export interface DesktopBackend {
  readonly name: string;
  /** Whether the user is not looking at a visible window, so it has to be brought to them. */
  isElsewhere(window: DesktopWindow): Promise<boolean>;
  /** Whether windows come back larger than they were when hidden. */
  readonly windowsGrow?: boolean;
}

export type BackendChoice = "auto" | "hyprland" | "generic";

export function selectBackend(
  choice: BackendChoice,
  env: NodeJS.ProcessEnv = process.env,
): DesktopBackend {
  if (choice === "hyprland" || (choice === "auto" && env.HYPRLAND_INSTANCE_SIGNATURE)) {
    return hyprlandBackend();
  }
  // Distributions add their own name, as in "ubuntu:GNOME".
  if (choice === "auto" && env.XDG_CURRENT_DESKTOP?.split(":").includes("GNOME")) {
    return gnomeBackend;
  }
  return genericBackend;
}
