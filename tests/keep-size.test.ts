import { EventEmitter } from "node:events";
import type { BrowserWindow, Rectangle } from "electron";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { keepSize } from "../src/electron/keep-size.js";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** Grows like the windows of Electron in GNOME, which maximizes those that are too large. */
class GrowingWindow extends EventEmitter {
  maximized = false;
  private shown = true;
  private remembered = 0;
  /** The sizes in which the user sees it appear. */
  readonly appeared: number[] = [];
  constructor(
    private bounds: Rectangle,
    private readonly largest = Number.POSITIVE_INFINITY,
  ) {
    super();
  }
  getBounds = () => (this.maximized ? { x: 0, y: 0, width: 1280, height: 768 } : this.bounds);
  getNormalBounds = () => this.bounds;
  setBounds = (bounds: Rectangle) => {
    // The compositor only learns about sizes that change.
    if (this.shown && bounds.width !== this.bounds.width) this.remembered = bounds.width;
    this.bounds = bounds;
  };
  /** The compositor applies the size that it remembers. */
  changeFocus() {
    this.bounds = { ...this.bounds, width: this.remembered };
  }
  isMaximized = () => this.maximized;
  isFullScreen = () => false;
  unmaximize = () => {
    this.maximized = false;
  };
  reopen() {
    this.shown = false;
    this.emit("hide");
    const { width, height } = this.bounds;
    this.bounds = { ...this.bounds, width: width + 44, height: height + 44 };
    this.remembered = width + 22;
    this.shown = true;
    if (this.bounds.width > this.largest) this.maximized = true;
    this.appeared.push(this.bounds.width);
    this.emit("show");
  }
}

function open(width: number, largest?: number) {
  const window = new GrowingWindow({ x: 0, y: 0, width, height: 600 }, largest);
  keepSize(window as unknown as BrowserWindow);
  return window;
}

test("a window keeps its size however many times it is hidden", () => {
  const window = open(1000);
  for (let i = 0; i < 3; i++) {
    window.reopen();
    vi.runAllTimers();
    window.changeFocus();
    expect(window.getBounds()).toMatchObject({ width: 1000, height: 600 });
  }
  // Only the first time is the change seen.
  expect(window.appeared).toEqual([1044, 1000, 1000]);
});

test("hiding it again before the correction does not lose the size", () => {
  const window = open(1000);
  window.reopen();
  window.reopen();
  vi.runAllTimers();
  expect(window.getBounds()).toMatchObject({ width: 1000, height: 600 });
});

test("a window that became maximized by growing recovers its size", () => {
  const window = open(1100, 1120);
  window.reopen();
  vi.runAllTimers();
  expect(window.isMaximized()).toBe(false);
  expect(window.getBounds()).toMatchObject({ width: 1100, height: 600 });
});

test("a window maximized by the user stays maximized", () => {
  const window = open(1000);
  window.maximized = true;
  window.reopen();
  vi.runAllTimers();
  expect(window.isMaximized()).toBe(true);
});
