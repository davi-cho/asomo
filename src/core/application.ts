import type { WindowPolicy } from "./window-policy.js";

export interface Profile {
  readonly name: string;
  readonly persistent: boolean;
}

export type Device = "microphone" | "camera";

export interface Application {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly profile: Profile;
  readonly decoration: "native" | "none";
  readonly window: WindowPolicy;
  readonly icon?: string;
  readonly notifications: boolean;
  /** Replaces the name of Asomo in the notices. */
  readonly notificationName?: string;
  readonly restoreOnClick: boolean;
  readonly titleBadge: boolean;
  readonly microphone: boolean;
  readonly camera: boolean;
  readonly screen: boolean;
  readonly clipboard: boolean;
  readonly downloads: boolean;
  readonly trayEnabled: boolean;
  /** Opens together with Asomo. Otherwise it waits in the settings window. */
  readonly autostart: boolean;
}
