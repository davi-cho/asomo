import type { BrowserWindow, Rectangle } from "electron";

const settled = 150;
const attempts = 5;
const kept = new WeakSet<BrowserWindow>();

/**
 * Electron 44 adds the shadow of the window to its size each time it is shown again in GNOME.
 * The excess is measured and taken away, and discounted beforehand from then on.
 */
export function keepSize(window: BrowserWindow) {
  if (kept.has(window)) return;
  kept.add(window);
  let wanted: Rectangle | undefined;
  let excess = { width: 0, height: 0 };
  let timer: NodeJS.Timeout | undefined;

  window.on("hide", () => {
    // Hidden again before the correction, so its current size is not the wanted one.
    if (!timer) wanted = isFree(window) ? window.getBounds() : undefined;
    clearTimeout(timer);
    timer = undefined;
    if (!wanted) return;
    const { width, height } = wanted;
    window.setBounds({ ...wanted, width: width - excess.width, height: height - excess.height });
  });
  window.on("show", () => {
    clearTimeout(timer);
    if (wanted) correctLater(wanted, attempts);
  });
  window.on("closed", () => clearTimeout(timer));

  /** The compositor may override a change that arrives too soon, so it is checked again. */
  function correctLater(target: Rectangle, left: number) {
    timer = setTimeout(() => {
      timer = undefined;
      const { width, height } = window.getNormalBounds();
      const free = isFree(window);
      const matches = width === target.width && height === target.height;
      const first = left === attempts;
      if (free && matches && !first) return;
      if (first) {
        // What it grew beyond the discount.
        excess = {
          width: Math.max(0, excess.width + width - target.width),
          height: Math.max(0, excess.height + height - target.height),
        };
      }
      // GNOME maximizes windows that almost fill the screen, which the excess may cause.
      if (!free) window.unmaximize();
      else {
        // GNOME may still remember another size and apply it later, unless this one changes.
        const nudge = matches ? 1 : 0;
        const size = { width: target.width - nudge, height: target.height };
        window.setBounds({ ...window.getBounds(), ...size });
      }
      if (left > 1) correctLater(target, left - 1);
    }, settled);
  }
}

function isFree(window: BrowserWindow) {
  return !window.isMaximized() && !window.isFullScreen();
}
