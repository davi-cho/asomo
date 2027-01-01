export type WindowState = "closed" | "visible" | "elsewhere" | "minimized" | "hidden";

export type WindowEvent = "startup" | "toggle" | "close-requested" | "tray-changed";

export type WindowAction = "open" | "open-hidden" | "hide" | "show" | "allow-close" | "none";

export interface WindowContext {
  readonly state: WindowState;
  readonly trayAvailable: boolean;
  readonly quitting: boolean;
}

export interface WindowPolicy {
  readonly startHidden: boolean;
  readonly closeAction: "hide" | "close";
}

/** A window is only hidden while its tray icon can bring it back. */
export function decideWindowAction(
  { state, trayAvailable, quitting }: WindowContext,
  event: WindowEvent,
  policy: WindowPolicy,
): WindowAction {
  if (event === "close-requested") {
    const hide = !quitting && trayAvailable && state !== "hidden" && policy.closeAction === "hide";
    return hide ? "hide" : "allow-close";
  }
  if (quitting) return "none";
  switch (event) {
    case "startup":
      return policy.startHidden && trayAvailable ? "open-hidden" : "open";
    case "tray-changed":
      return (state === "hidden" || state === "minimized") && !trayAvailable ? "show" : "none";
    case "toggle":
      if (state === "closed") return "open";
      if (state !== "visible") return "show";
      return trayAvailable ? "hide" : "none";
  }
}
