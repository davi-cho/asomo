import { afterAll, beforeAll, beforeEach, expect } from "vitest";
import { launch } from "./asomo.js";
import { startDesktop } from "./desktop.js";

export const eventually = { timeout: 8000 };

/** Gives each test file its own desktop, so files can run in parallel. */
export function useDesktop() {
  let desktop: Awaited<ReturnType<typeof startDesktop>>;
  beforeAll(async () => {
    desktop = await startDesktop();
  });
  afterAll(() => desktop.stop());
  beforeEach(async () => {
    desktop.setTrayAvailable(true);
    desktop.listLikeGnome(false);
    await expect.poll(() => desktop.icons(), eventually).toEqual([]);
  });
  return {
    current: () => desktop,
    launch: (home: string, env: Record<string, string> = {}) =>
      launch(home, { ...desktop.env, ...env }),
    /** Opens Asomo as the user does from the application menu. */
    openByUser: (home: string) => launch(home, desktop.env, true),
  };
}

export const visible = (app: ReturnType<typeof launch>, id: string) =>
  expect.poll(() => app.isVisible(id), eventually);

export const loaded = (app: ReturnType<typeof launch>, id: string) =>
  expect.poll(() => app.evaluate(id, "document.querySelector('h1')?.textContent"), eventually);
