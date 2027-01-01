import type { WebContents } from "electron";
import type { Application } from "../core/application.js";
import { hasUnread } from "./badge.js";
import { type Icon, loadIcon } from "./icon.js";
import { isAtHome } from "./sessions.js";

const maxCandidates = 8;

/** Reports the icon that the site itself shows in browsers. */
export function onSiteIcon(
  contents: WebContents,
  application: Application,
  publish: (pixels: Buffer) => void,
) {
  let found = false;
  let latest = 0;
  contents.on("page-favicon-updated", async (_event, urls) => {
    // Sites draw their own counter while something is unread. The tray already has its dot.
    const settled = () =>
      !contents.isDestroyed() &&
      isAtHome(contents, application) &&
      !(found && hasUnread(contents.getTitle()));
    if (!settled()) return;
    const update = ++latest;
    const sources = urls.filter((url) => /^(https|data):/.test(url)).slice(0, maxCandidates);
    const loading = sources.map((url) => loadIcon(url, contents.session).catch(() => undefined));
    const icons = (await Promise.all(loading)).filter((icon) => icon !== undefined);
    const best = icons.reduce<Icon | undefined>(
      (chosen, icon) => (chosen && chosen.detail >= icon.detail ? chosen : icon),
      undefined,
    );
    if (!best || update !== latest || !settled()) return;
    found = true;
    publish(best.pixels);
  });
}
