import { screen } from "electron";

/** Leaves room for the title bar and the panels, whose size Wayland does not tell. */
export function fittingHeight(wanted: number) {
  const available = screen.getPrimaryDisplay().workAreaSize.height - 120;
  return Math.max(420, Math.min(wanted, available));
}
