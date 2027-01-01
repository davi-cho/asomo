import type { BrowserWindow } from "electron";

const asking = new WeakSet<BrowserWindow>();

/** Hiding a window with an open dialog would leave the dialog alone behind the others. */
export function isAsking(window: BrowserWindow) {
  return asking.has(window);
}

export async function ask<T>(window: BrowserWindow, dialog: Promise<T>) {
  asking.add(window);
  try {
    return await dialog;
  } finally {
    asking.delete(window);
  }
}
