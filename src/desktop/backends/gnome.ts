import type { DesktopBackend } from "../backend.js";
import { genericBackend } from "./generic.js";

export const gnomeBackend: DesktopBackend = {
  ...genericBackend,
  name: "gnome",
  windowsGrow: true,
};
