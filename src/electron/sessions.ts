import {
  type MediaAccessPermissionRequest,
  type Session,
  session,
  type WebContents,
  webContents,
} from "electron";
import type { Application, Device, Profile } from "../core/application.js";
import { saveDownload } from "./downloads.js";
import { canShareScreen, chooseScreen } from "./screen.js";

/** Login pages and other redirects do not inherit the application's privileges. */
export function isAtHome(contents: WebContents, application: Application) {
  return isSameOrigin(contents.getURL(), application.url);
}

function isSameOrigin(url: string, expected: string) {
  return URL.parse(url)?.origin === new URL(expected).origin;
}

/** The settings that control each request. Screen requests are media without any kind. */
function settingsFor(permission: string, kinds: readonly (string | undefined)[] = []): Setting[] {
  if (permission === "media" && kinds.length > 0) {
    return kinds.map((kind) => (kind === "audio" ? "microphone" : "camera"));
  }
  if (permission === "media" || permission === "display-capture") return ["screen"];
  return settings[permission] ?? [];
}

type Setting = "microphone" | "camera" | "screen" | "notifications" | "clipboard";
const settings: Record<string, Setting[]> = {
  notifications: ["notifications"],
  "clipboard-read": ["clipboard"],
};
const alwaysGranted = new Set([
  "clipboard-sanitized-write",
  "fullscreen",
  "persistent-storage",
  "screen-wake-lock",
]);

function grants(application: Application, permission: string, required: readonly Setting[]) {
  if (alwaysGranted.has(permission)) return true;
  if (required.includes("screen") && !canShareScreen()) return false;
  return required.length > 0 && required.every((setting) => application[setting]);
}

/** Asks the user for what a page needs and is switched off. */
export type Offer = (application: Application, devices: readonly Device[]) => Promise<boolean>;

export class Sessions {
  private readonly refused = new WeakMap<WebContents, Set<Device>>();
  private readonly offers = new WeakMap<WebContents, Promise<void>>();
  private readonly owners = new WeakMap<WebContents, Application>();
  private readonly sessions = new Map<string, Session>();
  private readonly reported = new Set<string>();

  constructor(private readonly offer: Offer) {}

  /** Applications with the same profile share cookies and storage. */
  get(profile: Profile): Session {
    const existing = this.sessions.get(profile.name);
    if (existing) return existing;
    const created = session.fromPartition(
      `${profile.persistent ? "persist:" : ""}asomo-${profile.name}`,
    );
    created.setPermissionCheckHandler((contents, permission, origin, details) => {
      const { mediaType, securityOrigin = origin, isMainFrame } = details;
      const unknown = permission === "media" && mediaType !== "audio" && mediaType !== "video";
      if (!contents || unknown) return false;
      const required = settingsFor(permission, [mediaType]);
      // Some pages give up after a denied check, so these are reported like requests.
      return this.decide(contents, permission, required, securityOrigin, isMainFrame);
    });
    created.setPermissionRequestHandler(async (contents, permission, respond, details) => {
      const { mediaTypes, securityOrigin } = details as MediaAccessPermissionRequest;
      const required = settingsFor(permission, mediaTypes);
      // Blank frames have no URL of their own, only the origin they inherit.
      const source = securityOrigin ?? details.requestingUrl;
      if (permission === "media") await this.offerDevices(contents, required, source);
      // The page may have closed or navigated while the user was choosing.
      if (contents.isDestroyed()) {
        respond(false);
        return;
      }
      const allowed = this.decide(contents, permission, required, source, details.isMainFrame);
      if (!allowed && required.length === 0) this.report(contents, permission, source);
      respond(allowed);
    });
    created.setDisplayMediaRequestHandler(async ({ frame, securityOrigin }, respond) => {
      const contents = (frame && webContents.fromFrame(frame)) ?? null;
      const allowed = () => {
        const owner = this.mediaOwner(contents, securityOrigin);
        return owner !== undefined && grants(owner, "display-capture", ["screen"]);
      };
      const video = allowed() ? await chooseScreen() : undefined;
      // The page may have closed or navigated while the user was choosing.
      const current = frame && !frame.isDestroyed() && !contents?.isDestroyed() && allowed();
      respond(video && current ? { video } : null);
    });
    created.on("will-download", (event, item, contents) => {
      const owner = contents && this.owners.get(contents);
      if (owner?.downloads && isAtHome(contents, owner)) saveDownload(item);
      else event.preventDefault();
    });
    this.sessions.set(profile.name, created);
    return created;
  }

  /** Erases everything that the websites stored in a session. */
  async erase(profile: Profile) {
    const erased = this.get(profile);
    await Promise.all([erased.clearStorageData(), erased.clearCache(), erased.clearAuthCache()]);
    await erased.clearData();
  }

  assign(contents: WebContents, application: Application) {
    this.owners.set(contents, application);
  }

  /** A page that loads again may offer what the user refused before. */
  forgetRefusals(contents: WebContents) {
    this.refused.delete(contents);
  }

  private async offerDevices(contents: WebContents, required: readonly Setting[], source: string) {
    // A page may ask several times at once, but one answer is enough.
    const previous = this.offers.get(contents);
    const current = (async () => {
      await previous;
      const owner = contents.isDestroyed() ? undefined : this.mediaOwner(contents, source);
      const devices = required.filter((it) => it === "microphone" || it === "camera");
      const missing = devices.filter((device) => owner && !owner[device]);
      const refused = this.refused.get(contents) ?? new Set();
      if (!owner || missing.length === 0 || missing.some((it) => refused.has(it))) return;
      if (await this.offer(owner, missing)) return;
      this.refused.set(contents, new Set([...refused, ...missing]));
    })();
    this.offers.set(contents, current);
    await current;
  }

  private decide(
    contents: WebContents,
    permission: string,
    required: readonly Setting[],
    source: string,
    isMainFrame: boolean,
  ) {
    const shared =
      permission === "media" || permission === "display-capture" || alwaysGranted.has(permission);
    const owner = shared
      ? this.mediaOwner(contents, source)
      : isMainFrame && this.requester(contents, source);
    if (owner && grants(owner, permission, required)) return true;
    if (required.length > 0) this.report(contents, required.join(" and "), source);
    return false;
  }

  /** Pages ask again and again, so each refusal is only shown once. */
  private report(contents: WebContents, name: string, source: string) {
    const id = this.owners.get(contents)?.id;
    const message = `Blocked ${name} for ${id}, requested by ${URL.parse(source)?.origin}.`;
    if (!id || this.reported.has(message)) return;
    this.reported.add(message);
    console.warn(message);
  }

  /** The application behind a request from its own origin, or undefined for any other. */
  private requester(contents: WebContents | null, url: string) {
    const owner = contents && this.owners.get(contents);
    if (!owner) return undefined;
    return isSameOrigin(url, owner.url) && isAtHome(contents, owner) ? owner : undefined;
  }

  /** Embedded sites share the devices and the harmless permissions of the application. */
  private mediaOwner(contents: WebContents | null, url: string) {
    const owner = contents && this.owners.get(contents);
    if (!owner || URL.parse(url)?.protocol !== "https:") return undefined;
    return isAtHome(contents, owner) ? owner : undefined;
  }
}
