import { closeSync, mkdirSync, openSync, rmSync } from "node:fs";
import { basename, join, parse } from "node:path";
import { app, type DownloadItem, Notification, shell } from "electron";
import { text } from "../texts.js";

// Notices must stay referenced or their clicks are lost.
const notices = new Set<Notification>();

/** Saves into the downloads folder without replacing existing files. */
export function saveDownload(item: DownloadItem) {
  let path: string;
  try {
    path = reserve(app.getPath("downloads"), basename(item.getFilename()) || "download");
  } catch (error) {
    item.cancel();
    console.error(`Could not save a download: ${error instanceof Error ? error.message : error}`);
    notify(text("download_failed"));
    return;
  }
  item.setSavePath(path);
  item.once("done", (_event, state) => {
    if (state === "completed") {
      notify(text("download_completed"), basename(path), () => shell.showItemInFolder(path));
      return;
    }
    rmSync(path, { force: true });
    if (state === "interrupted") notify(text("download_interrupted"), basename(path));
  });
}

/** Creates the file, so simultaneous downloads cannot choose the same name. */
function reserve(folder: string, filename: string) {
  mkdirSync(folder, { recursive: true });
  const { name, ext } = shorten(filename);
  for (let copy = 0; ; copy++) {
    const path = join(folder, `${name}${copy ? ` (${copy})` : ""}${ext}`);
    try {
      closeSync(openSync(path, "wx"));
      return path;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}

/** Names are limited to 255 bytes, including the suffixes for copies and unfinished downloads. */
function shorten(filename: string) {
  let { name, ext } = parse(filename);
  if (Buffer.byteLength(ext) > 30) [name, ext] = [filename, ""];
  const limit = 220 - Buffer.byteLength(ext);
  const characters = [...name];
  while (Buffer.byteLength(name) > limit) {
    characters.pop();
    name = characters.join("");
  }
  return { name, ext };
}

function notify(title: string, body = "", clicked?: () => void) {
  const notice = new Notification({ title, body });
  notices.add(notice);
  notice.on("click", () => clicked?.());
  notice.on("close", () => notices.delete(notice));
  notice.show();
}
