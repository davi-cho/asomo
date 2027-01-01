import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { type Session, WebContentsView } from "electron";
import { size } from "../desktop/icon.js";

const maxBytes = 2_000_000;

export interface Icon {
  /** ARGB pixels in network order, as the tray expects them. */
  readonly pixels: Buffer;
  /** Side of the original image, to choose the sharpest one. */
  readonly detail: number;
}

async function read(source: string, session: Session) {
  if (isAbsolute(source)) return readFile(source);
  const options = { signal: AbortSignal.timeout(5000) };
  const response = source.startsWith("data:")
    ? await fetch(source, options)
    : await session.fetch(source, { ...options, credentials: "omit", redirect: "error" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

/** Loads any image that Chromium understands. */
export async function loadIcon(source: string, session: Session): Promise<Icon> {
  const raw = await read(source, session);
  if (raw.length > maxBytes) throw new Error("the image is too large");
  // Only SVG needs its type. Chromium recognizes the rest by their content.
  const vector = /^\s*(<\?xml|<!--|<svg|<!doctype svg)/i.test(raw.toString("utf8", 0, 200));
  const type = vector ? "image/svg+xml" : "image/png";
  const { data, detail } = await decode(`data:${type};base64,${raw.toString("base64")}`);
  const pixels = Buffer.from(data, "base64");
  for (let i = 0; i < pixels.length; i += 4) {
    pixels.writeUInt32BE(((pixels.readUInt32BE(i) >>> 8) | ((pixels[i + 3] ?? 0) << 24)) >>> 0, i);
  }
  return { pixels, detail: vector ? Number.POSITIVE_INFINITY : detail };
}

/** Decodes in a separate sandboxed page, because the image comes from outside. */
async function decode(url: string): Promise<{ data: string; detail: number }> {
  const view = new WebContentsView({
    webPreferences: { sandbox: true, partition: "asomo-icon" },
  });
  const contents = view.webContents;
  let timer: NodeJS.Timeout | undefined;
  try {
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error("the image took too long")), 5000);
    });
    const drawn = contents
      .loadURL("about:blank")
      .then(() => contents.executeJavaScript(`(${draw})(${JSON.stringify(url)}, ${size})`));
    return await Promise.race([drawn, timeout]);
  } finally {
    clearTimeout(timer);
    contents.close();
  }
}

/** Runs inside the page, so it cannot use anything from this file. */
const draw = `async (url, size) => {
  const image = new Image();
  const loaded = await new Promise((resolve) => {
    image.onload = () => resolve(true);
    image.onerror = () => resolve(false);
    image.src = url;
  });
  if (!loaded) throw new Error("invalid image");
  const width = image.naturalWidth || size;
  const height = image.naturalHeight || size;
  const scale = size / Math.max(width, height);
  const context = new OffscreenCanvas(size, size).getContext("2d");
  context.imageSmoothingQuality = "high";
  context.drawImage(
    image,
    (size - width * scale) / 2,
    (size - height * scale) / 2,
    width * scale,
    height * scale,
  );
  const { data } = context.getImageData(0, 0, size, size);
  return { data: btoa(String.fromCharCode(...data)), detail: Math.max(width, height) };
}`;
