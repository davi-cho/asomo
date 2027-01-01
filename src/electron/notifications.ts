import { fileURLToPath } from "node:url";
import type { IpcMainEvent, WebContents, WebPreferences } from "electron";
import { z } from "zod";
import type { Application } from "../core/application.js";
import type { Notifier } from "../desktop/notifier.js";
import { isAtHome } from "./sessions.js";

const preload = fileURLToPath(new URL("./notification-preload.cjs", import.meta.url));

const side = z.number().int().min(1).max(256);
const noticeSchema = z.object({
  id: z.string().max(64),
  title: z.string(),
  body: z.string(),
  tag: z.string(),
  persistent: z.boolean(),
  image: z
    .object({ width: side, height: side, data: z.instanceof(Uint8Array) })
    .refine(({ width, height, data }) => data.length === width * height * 4)
    .optional(),
});

export function notificationPreferences(application: Application): WebPreferences {
  if (!application.notifications) return {};
  const origin = new URL(application.url).origin;
  const named = application.notificationName ? ["--asomo-named-notices"] : [];
  return { preload, additionalArguments: [`--asomo-origin=${origin}`, ...named] };
}

export function sendMuted(contents: WebContents, muted: boolean) {
  contents.send("asomo:muted", muted);
}

export function handleNotifications(
  contents: WebContents,
  application: Application,
  notifier: Notifier,
  isMuted: () => boolean,
  restore: () => void,
) {
  if (!application.notifications) return;
  const trusted = (event: IpcMainEvent) =>
    event.senderFrame === contents.mainFrame && isAtHome(contents, application);
  const clicked = () => {
    if (application.restoreOnClick) restore();
  };
  // Each page asks once while it starts, before it can create a notice.
  contents.ipc.on("asomo:is-muted", (event) => {
    event.returnValue = isMuted();
  });
  contents.ipc.on("asomo:notification-click", (event) => {
    if (trusted(event)) clicked();
  });

  const appName = application.notificationName;
  if (!appName) return;
  const shown = new Map<string, Promise<number>>();
  const tags = new Map<string, Promise<number>>();
  const failed = (error: unknown) =>
    console.error(
      `Could not show a notice of ${application.id}: ${error instanceof Error ? error.message : error}`,
    );

  contents.ipc.on("asomo:notice-show", (event, data) => {
    const parsed = noticeSchema.safeParse(data);
    if (!trusted(event) || !parsed.success) return;
    const { id, tag, ...notice } = parsed.data;
    const report = (type: string) => {
      if (!contents.isDestroyed()) contents.send("asomo:notice-event", id, type);
    };
    const forget = () => {
      shown.delete(id);
      if (tags.get(tag) === sent) tags.delete(tag);
    };
    const show = async () => {
      const replaces = await tags.get(tag)?.catch(() => undefined);
      return notifier.show(
        { ...notice, appName, replaces },
        {
          clicked() {
            report("click");
            clicked();
          },
          closed() {
            forget();
            report("close");
          },
        },
      );
    };
    const sent = show();
    shown.set(id, sent);
    if (tag) tags.set(tag, sent);
    sent.then(
      () => report("show"),
      (error) => {
        forget();
        failed(error);
        report("error");
      },
    );
  });
  contents.ipc.on("asomo:notice-close", (event, id) => {
    if (!trusted(event)) return;
    shown
      .get(id)
      ?.then((notice) => notifier.close(notice))
      .catch(() => {});
  });
}
