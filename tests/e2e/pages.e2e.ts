import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { createHome } from "./asomo.js";
import { eventually, loaded, useDesktop, visible } from "./setup.js";

const session = useDesktop();
const icons = () => expect.poll(() => session.current().icons(), eventually);

const hidden = { window: { start_hidden: true } };
const alerts = { notifications: { desktop: true, restore_on_click: true, title_badge: true } };

describe("sessions", () => {
  const url = "https://teams.test";
  const read = "localStorage.getItem('account')";

  test("profiles isolate accounts and only persistent ones survive a restart", async () => {
    const home = createHome({
      work: { url },
      shared: { url },
      guest: { url, profile: "guest" },
    });
    let app = session.launch(home);
    for (const id of ["work", "shared", "guest"]) await visible(app, id).toBe(true);
    for (const id of ["work", "shared", "guest"]) await loaded(app, id).toBe("teams.test");
    await app.evaluate("work", "localStorage.setItem('account', 'work')");
    await expect.poll(() => app.evaluate("shared", read)).toBe("work");
    expect(await app.evaluate("guest", read)).toBe(null);
    await app.evaluate("guest", "localStorage.setItem('account', 'guest')");
    expect(await app.evaluate("work", read)).toBe("work");

    await icons().toHaveLength(3);
    await session.current().choose("work", "quit");
    expect(await app.exited).toBe(0);
    app = session.launch(home);
    for (const id of ["work", "guest"]) await visible(app, id).toBe(true);
    for (const id of ["work", "guest"]) await loaded(app, id).toBe("teams.test");
    expect(await app.evaluate("work", read)).toBe("work");
    expect(await app.evaluate("guest", read)).toBe(null);
  });

  test("pages only get the permissions of their application", async () => {
    const app = session.launch(createHome({ teams: alerts, mail: {} }));
    for (const id of ["teams", "mail"]) {
      await visible(app, id).toBe(true);
      await loaded(app, id).toBe(`${id}.test`);
    }
    const state = (name: string) =>
      `navigator.permissions.query({ name: "${name}" }).then(({ state }) => state)`;
    expect(await app.evaluate("teams", "Notification.permission")).toBe("granted");
    expect(await app.evaluate("teams", state("camera"))).toBe("denied");
    expect(await app.evaluate("teams", "typeof require")).toBe("undefined");
    expect(await app.evaluate("teams", "window.open('https://teams.test') === null")).toBe(true);
    expect(await app.evaluate("mail", "Notification.permission")).toBe("denied");
    await app.navigate("teams", "https://login.test");
    expect(await app.evaluate("teams", "Notification.permission")).toBe("denied");
  });
});

describe("loading", () => {
  test("a page is loaded again after a network failure or a crash", async () => {
    const app = session.launch(createHome({ flaky: {} }));
    await expect.poll(() => app.visits("flaky.test"), eventually).toBe(2);
    await loaded(app, "flaky").toBe("flaky.test");
    await app.crash("flaky");
    await expect.poll(() => app.visits("flaky.test"), eventually).toBe(3);
    await loaded(app, "flaky").toBe("flaky.test");
  });

  test("a page that starts hidden knows it", async () => {
    const app = session.launch(createHome({ chat: hidden }));
    await icons().toEqual(["chat"]);
    await loaded(app, "chat").toBe("chat.test");
    expect(await app.evaluate("chat", "document.visibilityState")).toBe("hidden");
    await session.current().click("chat");
    await visible(app, "chat").toBe(true);
    await expect
      .poll(() => app.evaluate("chat", "document.visibilityState"), eventually)
      .toBe("visible");
  });
});

describe("capabilities", () => {
  const capture = (constraints: string) =>
    `navigator.mediaDevices.getUserMedia(${constraints}).then(
       (stream) => stream.getTracks().map(({ kind }) => kind).sort().join(),
       ({ name }) => name)`;
  const download = (text: string) =>
    `{ const link = document.createElement("a");
       link.href = URL.createObjectURL(new Blob(["${text}"]));
       link.download = "report.txt";
       link.click(); }`;

  test("each application chooses its microphone and camera", async () => {
    const app = session.launch(
      createHome({
        calls: { permissions: { microphone: true, camera: true } },
        voice: { permissions: { microphone: true } },
        mail: {},
      }),
    );
    for (const id of ["calls", "voice", "mail"]) await loaded(app, id).toBe(`${id}.test`);
    const both = capture("{ audio: true, video: true }");
    expect(await app.evaluate("calls", both)).toBe("audio,video");
    expect(await app.evaluate("voice", capture("{ audio: true }"))).toBe("audio");
    expect(await app.evaluate("voice", both)).toBe("NotAllowedError");
    expect(await app.evaluate("mail", capture("{ audio: true }"))).toBe("NotAllowedError");
    await app.navigate("calls", "https://login.test");
    expect(await app.evaluate("calls", both)).toBe("NotAllowedError");
  });

  test("a website that needs a device offers to switch it on without reloading", async () => {
    const home = createHome({ calls: {}, mail: { window: { start_hidden: true } } });
    const app = session.launch(home);
    for (const id of ["calls", "mail"]) await loaded(app, id).toBe(`${id}.test`);
    await visible(app, "calls").toBe(true);
    const audio = capture("{ audio: true }");
    const video = capture("{ video: true }");
    const both = capture("{ audio: true, video: true }");
    const file = join(home, "asomo/apps/calls.toml");
    const before = readFileSync(file, "utf8");

    // A refusal lasts until the page loads again.
    expect(await app.evaluate("calls", both)).toBe("NotAllowedError");
    expect(await app.evaluate("calls", audio)).toBe("NotAllowedError");
    expect(await app.questions()).toEqual(["calls quiere usar el micrófono y la cámara"]);
    expect(readFileSync(file, "utf8")).toBe(before);
    await session.current().choose("calls", "reload");
    await expect.poll(() => app.visits("calls.test"), eventually).toBe(2);
    await loaded(app, "calls").toBe("calls.test");

    // Several requests at once need a single answer, and the page goes on.
    await app.answerQuestions(0);
    expect(await app.evaluate("calls", `Promise.all([${audio}, ${audio}])`)).toEqual([
      "audio",
      "audio",
    ]);
    expect(readFileSync(file, "utf8")).toContain("[permissions]\nmicrophone = true");
    expect(await app.evaluate("calls", both)).toBe("audio,video");
    expect(await app.evaluate("calls", video)).toBe("video");
    expect(await app.questions()).toEqual([
      "calls quiere usar el micrófono y la cámara",
      "calls quiere usar el micrófono",
      "calls quiere usar la cámara",
    ]);
    expect(await app.visits("calls.test")).toBe(2);

    // Nobody is looking at a hidden page, and a login page is not the website.
    expect(await app.evaluate("mail", audio)).toBe("NotAllowedError");
    await app.navigate("mail", "https://login.test");
    expect(await app.evaluate("mail", audio)).toBe("NotAllowedError");
    expect(await app.questions()).toHaveLength(3);
  });

  test("embedded pages share the devices of the application", async () => {
    const app = session.launch(
      createHome({ calls: { permissions: { microphone: true } }, mail: {} }),
    );
    for (const id of ["calls", "mail"]) await loaded(app, id).toBe(`${id}.test`);
    const embed = (site: string, allow = "microphone *") => `new Promise((resolve) => {
      addEventListener("message", ({ data }) => resolve(data), { once: true });
      const frame = document.createElement("iframe");
      frame.allow = "${allow}";
      frame.src = "https://${site}/ask-microphone";
      document.body.append(frame);
    })`;
    expect(await app.evaluate("calls", embed("calls.test"))).toBe("allowed");
    expect(await app.evaluate("calls", embed("other.test"))).toBe("allowed");
    // The application has to hand over the device.
    expect(await app.evaluate("calls", embed("other.test", ""))).not.toBe("allowed");
    expect(await app.evaluate("mail", embed("other.test"))).toBe("denied");
    await app.navigate("calls", "https://login.test");
    expect(await app.evaluate("calls", embed("calls.test"))).toBe("denied");
  });

  test("reading the clipboard needs permission and refusals are reported once", async () => {
    const app = session.launch(
      createHome({ notes: { permissions: { clipboard: true } }, mail: {} }),
    );
    for (const id of ["notes", "mail"]) await loaded(app, id).toBe(`${id}.test`);
    const state = (name: string) =>
      `navigator.permissions.query({ name: "${name}" }).then(({ state }) => state)`;
    const idle = "IdleDetector.requestPermission()";
    const awake = `navigator.wakeLock.request("screen").then(() => "awake", ({ name }) => name)`;
    expect(await app.evaluate("notes", state("clipboard-read"))).toBe("granted");
    // Permissions without a setting stay blocked.
    expect(await app.evaluate("notes", idle)).toBe("denied");
    expect(await app.evaluate("mail", state("clipboard-read"))).toBe("denied");
    expect(await app.evaluate("mail", idle)).toBe("denied");
    expect(await app.evaluate("mail", awake)).toBe("awake");
    await app.navigate("notes", "https://login.test");
    expect(await app.evaluate("notes", state("clipboard-read"))).toBe("denied");
    // The terminal says once what was blocked, with the name of its setting.
    await app.evaluate("mail", idle);
    await expect
      .poll(() => app.stderr().split("Blocked idle-detection for mail").length, eventually)
      .toBe(2);
    expect(app.stderr()).toContain("Blocked clipboard for mail, requested by https://mail.test.");
  });

  test("sharing the screen needs permission and a choice in the system dialog", async () => {
    const home = createHome({ calls: { permissions: { screen: true } }, mail: {} });
    const share = `navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }).then(
      (stream) => stream.getTracks().map(({ kind }) => kind).join(), () => "rejected")`;
    let app = session.launch(home, { WAYLAND_DISPLAY: "test", XDG_SESSION_TYPE: "wayland" });
    for (const id of ["calls", "mail"]) await loaded(app, id).toBe(`${id}.test`);
    await app.chooseScreen("mail");
    expect(await app.evaluate("mail", share)).toBe("rejected");
    expect(await app.dialogs()).toBe(0);
    expect(await app.evaluate("calls", share)).toBe("video");
    expect(await app.dialogs()).toBe(1);
    await app.chooseScreen(null);
    expect(await app.evaluate("calls", share)).toBe("rejected");
    expect(await app.dialogs()).toBe(2);
    await app.navigate("calls", "https://login.test");
    expect(await app.evaluate("calls", share)).toBe("rejected");
    expect(await app.dialogs()).toBe(2);

    await icons().toHaveLength(2);
    await session.current().choose("calls", "quit");
    await app.exited;
    // Without Wayland there is no dialog to choose from.
    app = session.launch(home, { WAYLAND_DISPLAY: "", XDG_SESSION_TYPE: "x11" });
    await loaded(app, "calls").toBe("calls.test");
    await app.chooseScreen("calls");
    expect(await app.evaluate("calls", share)).toBe("rejected");
    expect(await app.dialogs()).toBe(0);
    const legacy = `navigator.mediaDevices.getUserMedia({ video: { mandatory: {
      chromeMediaSource: "desktop", chromeMediaSourceId: "screen:0:0" } } }).then(
        () => "captured", ({ name }) => name)`;
    expect(await app.evaluate("calls", legacy)).toBe("NotAllowedError");
  });

  test("links to another window open in the default browser", async () => {
    const app = session.launch(createHome({ chat: {}, mail: hidden }));
    await icons().toEqual(["chat", "mail"]);
    for (const id of ["chat", "mail"]) await loaded(app, id).toBe(`${id}.test`);
    await visible(app, "chat").toBe(true);
    const open = (url: string) => `window.open("${url}") === null`;
    // Only web addresses may reach the system, and only from a window the user can see.
    for (const url of ["about:blank", "file:///etc/hosts", "mailto:a@example.org"]) {
      expect(await app.evaluate("chat", open(url))).toBe(true);
    }
    expect(await app.evaluate("mail", open("https://hidden.test/"))).toBe(true);
    await app.evaluate(
      "chat",
      `{ const link = document.createElement("a");
         link.href = "https://docs.test/page?id=1#top";
         link.target = "_blank";
         document.body.append(link);
         link.click(); }`,
    );
    await expect.poll(() => app.links(), eventually).toEqual(["https://docs.test/page?id=1#top"]);
    expect(await app.evaluate("chat", open("http://plain.test/"))).toBe(true);
    await expect.poll(() => app.links(), eventually).toHaveLength(2);
    expect(await app.evaluate("chat", "location.host")).toBe("chat.test");
  });

  test("embedded pages can go full screen", async () => {
    const app = session.launch(createHome({ video: {} }));
    await loaded(app, "video").toBe("video.test");
    await app.evaluate(
      "video",
      `new Promise((resolve) => {
         window.frame = document.createElement("iframe");
         frame.allow = "fullscreen *";
         frame.src = "/player";
         frame.onload = () => resolve();
         document.body.append(frame);
       })`,
    );
    // The simulated click only reaches frames that already exist.
    const result = await app.evaluate(
      "video",
      `frame.contentDocument.body.requestFullscreen()
         .then(() => "full screen", ({ message }) => message)`,
    );
    expect(result).toBe("full screen");
  });

  test("downloads with a very long name are shortened", async () => {
    const home = createHome({ files: { permissions: { downloads: true } } });
    writeFileSync(join(home, "user-dirs.dirs"), 'XDG_DOWNLOAD_DIR="$HOME/Descargas"\n');
    const app = session.launch(home);
    await loaded(app, "files").toBe("files.test");
    const long = download("text").replace("report.txt", `${"ñ".repeat(200)}.txt`);
    await app.evaluate("files", long);
    const files = () => {
      const folder = join(home, "Descargas");
      return existsSync(folder) ? readdirSync(folder) : [];
    };
    await expect.poll(files, eventually).toEqual([expect.stringMatching(/^ñ{50,}\.txt$/)]);
  });

  test("downloads keep existing files and need permission", async () => {
    const home = createHome({ files: { permissions: { downloads: true } }, mail: {} });
    writeFileSync(join(home, "user-dirs.dirs"), 'XDG_DOWNLOAD_DIR="$HOME/Descargas"\n');
    const app = session.launch(home);
    for (const id of ["files", "mail"]) await loaded(app, id).toBe(`${id}.test`);
    const earlier = session.current().notifications.length;
    await app.evaluate("mail", download("blocked"));
    await app.evaluate("files", download("first"));
    await app.evaluate("files", download("second"));
    const notices = () =>
      session
        .current()
        .notifications.slice(earlier)
        .filter((it) => /^Descarga/.test(it));
    await expect.poll(notices, eventually).toEqual(["Descarga completada", "Descarga completada"]);
    const folder = join(home, "Descargas");
    const files = readdirSync(folder).sort();
    // Chromium takes the next free number for a moment, so the second download may skip it.
    expect(files).toEqual([expect.stringMatching(/^report \(\d\)\.txt$/), "report.txt"]);
    expect(files.map((file) => readFileSync(join(folder, file), "utf8")).sort()).toEqual([
      "first",
      "second",
    ]);
  });

  test("pages see a regular browser with storage and clipboard", async () => {
    const app = session.launch(createHome({ chat: {} }));
    await loaded(app, "chat").toBe("chat.test");
    expect(await app.evaluate("chat", "navigator.userAgent")).toMatch(
      /like Gecko\) Chrome\/\S+ Safari\/\S+$/,
    );
    expect(await app.evaluate("chat", "navigator.storage.persist()")).toBe(true);
    const state = `navigator.permissions.query({ name: "clipboard-write" }).then((it) => it.state)`;
    expect(await app.evaluate("chat", state)).toBe("granted");
  });
});

describe("notifications", () => {
  test("a notice sent through a service worker registration arrives", async () => {
    const app = session.launch(createHome({ chat: { ...hidden, ...alerts } }));
    await icons().toEqual(["chat"]);
    await loaded(app, "chat").toBe("chat.test");
    await app.evaluate(
      "chat",
      `navigator.serviceWorker.register("/worker.js").then((registration) =>
         registration.showNotification("From worker", { actions: [{ action: "a", title: "A" }] }))`,
    );
    await expect.poll(() => session.current().notifications, eventually).toContain("From worker");
    session.current().clickNotification("From worker");
    await visible(app, "chat").toBe(true);
  });

  test("each application can choose the name shown in its notices", async () => {
    const named = { desktop: true, restore_on_click: true, app_name: "WhatsApp Business" };
    const app = session.launch(
      createHome({ chat: { ...hidden, notifications: named }, mail: { ...hidden, ...alerts } }),
    );
    await icons().toEqual(["chat", "mail"]);
    for (const id of ["chat", "mail"]) await loaded(app, id).toBe(`${id}.test`);
    const notice = (title: string) =>
      expect.poll(() => session.current().notice(title), eventually);

    await app.evaluate("mail", 'void new Notification("Unnamed")');
    // The tests start Electron directly, so it does not use the name in package.json.
    await notice("Unnamed").toMatchObject({ app: "Electron" });
    await app.evaluate(
      "chat",
      `{ const canvas = document.createElement("canvas");
         canvas.width = canvas.height = 2;
         const context = canvas.getContext("2d");
         context.fillStyle = "#ff0000";
         context.fillRect(0, 0, 2, 2);
         window.events = [];
         window.notice = new Notification("Named", {
           body: "<b>1 & 2</b>", icon: canvas.toDataURL(), data: 7 });
         notice.onclick = ({ target }) => events.push("click " + target.data);
         notice.addEventListener("close", () => events.push("close")); }`,
    );
    await notice("Named").toMatchObject({
      app: "WhatsApp Business",
      body: "&lt;b&gt;1 &amp; 2&lt;/b&gt;",
      image: [2, 2, 8, true, 8, 4, Buffer.from("ff0000ff".repeat(4), "hex")],
    });
    expect(await app.evaluate("chat", "Notification.permission")).toBe("granted");
    expect(await app.isVisible("chat")).toBe(false);

    session.current().clickNotification("Named");
    await visible(app, "chat").toBe(true);
    expect(await app.isVisible("mail")).toBe(false);
    await app.evaluate("chat", "notice.close()");
    await expect
      .poll(() => app.evaluate("chat", "events"), eventually)
      .toEqual(["click 7", "close"]);

    // A broken image does not hold back a notice requested through a service worker.
    await app.evaluate(
      "chat",
      `navigator.serviceWorker.register("/worker.js").then((registration) =>
         registration.showNotification("Worker", { icon: "/broken.png" }))`,
    );
    await notice("Worker").toMatchObject({ app: "WhatsApp Business" });
  });

  test.each([
    ["plain", {}],
    ["named", { app_name: "Chat" }],
  ])("muting drops %s notices until it is turned off", async (kind, name) => {
    const notifications = { ...alerts.notifications, ...name };
    const app = session.launch(createHome({ chat: { ...hidden, notifications } }));
    await icons().toEqual(["chat"]);
    await loaded(app, "chat").toBe("chat.test");
    const notify = (title: string) =>
      app.evaluate(
        "chat",
        `{ const notice = new Notification("${kind} ${title}", { body: "text" });
           notice.onclick = () => {};
           notice.close.name + notice.body + Notification.permission; }`,
      );
    const mute = () => session.current().choose("chat", "mute");
    const menu = () => expect.poll(() => session.current().menu("chat"), eventually);
    await mute();
    await menu().toContain("Silenciar ✓");
    expect(await notify("muted")).toBe("closetextgranted");
    // A new page is muted from the start, and the dot still works.
    const plain = await session.current().pixels("chat");
    await session.current().choose("chat", "reload");
    await expect.poll(() => app.visits("chat.test"), eventually).toBe(2);
    await loaded(app, "chat").toBe("chat.test");
    await notify("muted after reload");
    await app.evaluate("chat", "document.title = '(1) Chat'");
    await expect.poll(() => session.current().pixels("chat"), eventually).not.toEqual(plain);

    await mute();
    await menu().toContain("Silenciar");
    await notify("audible");
    const titles = () => session.current().notifications.filter((it) => it.startsWith(kind));
    await expect.poll(titles, eventually).toEqual([`${kind} audible`]);
  });

  test("named notices keep their order while images load", async () => {
    const notifications = { desktop: true, app_name: "Chat" };
    const app = session.launch(createHome({ chat: { notifications } }));
    await loaded(app, "chat").toBe("chat.test");
    await app.evaluate(
      "chat",
      `window.events = [];
       const closed = new Notification("Closed at once", { icon: "/slow.png" });
       closed.onclose = () => events.push("closed");
       closed.close();
       new Notification("Older", { icon: "/slow.png", tag: "order" });
       new Notification("Newer", { icon: "https://[", tag: "order" });`,
    );
    await expect.poll(() => app.evaluate("chat", "events"), eventually).toEqual(["closed"]);
    const titles = () =>
      session.current().notifications.filter((it) => it === "Older" || it === "Newer");
    await expect.poll(titles, eventually).toEqual(["Older", "Newer"]);
  });

  test("a restarted notification service cannot click earlier notices", async () => {
    const notifications = { desktop: true, restore_on_click: true, app_name: "Chat" };
    const app = session.launch(createHome({ chat: { ...hidden, notifications } }));
    await icons().toEqual(["chat"]);
    await loaded(app, "chat").toBe("chat.test");
    await app.evaluate(
      "chat",
      `window.gone = false;
       new Notification("Before restart").onclose = () => { gone = true; }; 0`,
    );
    await expect
      .poll(() => session.current().notifications, eventually)
      .toContain("Before restart");
    await session.current().restartNotifications();
    await expect.poll(() => app.evaluate("chat", "gone"), eventually).toBe(true);
    session.current().clickNotification("Before restart");
    await app.evaluate("chat", 'void new Notification("After restart")');
    await expect.poll(() => session.current().notifications, eventually).toContain("After restart");
    expect(await app.isVisible("chat")).toBe(false);
  });

  test("a notice with the same tag replaces the earlier one", async () => {
    const notifications = { desktop: true, app_name: "Chat" };
    const app = session.launch(createHome({ chat: { notifications } }));
    await loaded(app, "chat").toBe("chat.test");
    await app.evaluate(
      "chat",
      `window.replaced = 0;
       new Notification("First", { tag: "t" }).onclose = () => replaced++;
       void new Notification("Second", { tag: "t" });`,
    );
    await expect.poll(() => session.current().notifications, eventually).toContain("Second");
    await expect.poll(() => app.evaluate("chat", "replaced"), eventually).toBe(1);
  });

  test.each([
    [true, true],
    [false, false],
  ])("restore_on_click = %s: clicking shows the hidden window: %s", async (restore, shown) => {
    const notifications = { desktop: true, restore_on_click: restore };
    const app = session.launch(createHome({ teams: { ...hidden, notifications }, mail: hidden }));
    await icons().toEqual(["mail", "teams"]);
    await visible(app, "teams").toBe(false);
    await loaded(app, "teams").toBe("teams.test");

    const title = `Message ${restore}`;
    await app.evaluate(
      "teams",
      `window.clicked = 0;
       window.notice = new Notification("${title}");
       notice.onclick = () => clicked++;
       notice.dispatchEvent(new Event("click"));`,
    );
    await expect.poll(() => session.current().notifications, eventually).toContain(title);
    // The synthetic click reaches the page without opening the window.
    expect(await app.evaluate("teams", "clicked")).toBe(1);
    expect(await app.isVisible("teams")).toBe(false);

    session.current().clickNotification(title);
    await expect.poll(() => app.evaluate("teams", "clicked"), eventually).toBe(2);
    await visible(app, "teams").toBe(shown);
    expect(await app.isVisible("mail")).toBe(false);
  });
});
