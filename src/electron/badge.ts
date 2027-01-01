import type { WebContents } from "electron";
import type { Application } from "../core/application.js";
import { isAtHome } from "./sessions.js";

/** Recognizes counters such as "(3) Inbox". */
export function hasUnread(title: string) {
  return /^\([1-9]\d*\+?\)/.test(title);
}

/** Reports unread counters such as "(3) Inbox" in the page title. */
export function onBadgeChange(
  contents: WebContents,
  application: Application,
  publish: (unread: boolean) => void,
) {
  let unread = false;
  function update(title: string) {
    const next = isAtHome(contents, application) && hasUnread(title);
    if (next === unread) return;
    unread = next;
    publish(unread);
  }
  contents.on("page-title-updated", (_event, title) => update(title));
  contents.on("did-navigate", () => update(""));
}
