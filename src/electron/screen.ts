import { type DesktopCapturerSource, desktopCapturer } from "electron";

/**
 * Under Wayland, the system asks the user before any capture. Elsewhere, a page could capture
 * everything without asking. These are the conditions Chromium uses to choose the method.
 */
export function canShareScreen(env = process.env) {
  return Boolean(env.WAYLAND_DISPLAY && env.XDG_SESSION_TYPE?.startsWith("wayland"));
}

/** Lets the user choose what to share in the system dialog. */
export async function chooseScreen(): Promise<DesktopCapturerSource | undefined> {
  try {
    const [source] = await desktopCapturer.getSources({
      // A single request for both kinds opens a single dialog.
      types: ["screen", "window"],
      thumbnailSize: { width: 0, height: 0 },
    });
    return source;
  } catch (error) {
    // Cancelling the dialog also ends here.
    console.warn(`Nothing was shared: ${error instanceof Error ? error.message : error}`);
    return undefined;
  }
}
