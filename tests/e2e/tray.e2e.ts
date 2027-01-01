import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { createHome, fakeHyprland } from "./asomo.js";
import { eventually, loaded, useDesktop, visible } from "./setup.js";

const session = useDesktop();
const icons = () => expect.poll(() => session.current().icons(), eventually);

const hidden = { window: { start_hidden: true } };
const alerts = { notifications: { desktop: true, restore_on_click: true, title_badge: true } };

describe("tray", () => {
  test("hides and restores each window from its own icon", async () => {
    const app = session.launch(createHome({ teams: hidden, mail: {} }));
    await icons().toEqual(["mail", "teams"]);
    await visible(app, "mail").toBe(true);
    await visible(app, "teams").toBe(false);

    await session.current().click("teams");
    await visible(app, "teams").toBe(true);
    await session.current().click("teams");
    await visible(app, "teams").toBe(false);
    expect(await app.isVisible("mail")).toBe(true);
  });

  test("the close button hides, the menu closes and quits", async () => {
    const app = session.launch(
      createHome({ teams: {}, mail: {}, chat: { window: { close_action: "close" } } }),
    );
    await icons().toEqual(["chat", "mail", "teams"]);
    for (const id of ["teams", "mail", "chat"]) await visible(app, id).toBe(true);

    await app.pressClose("teams");
    await visible(app, "teams").toBe(false);
    await app.pressClose("chat");
    await icons().toEqual(["mail", "teams"]);

    await session.current().choose("teams", "close");
    await icons().toEqual(["mail"]);
    await visible(app, "teams").toBe(null);
    expect(await app.isVisible("mail")).toBe(true);

    await session.current().choose("mail", "quit");
    expect(await app.exited).toBe(0);
    await icons().toEqual([]);
  });

  test("a page cannot prevent closing or quitting", async () => {
    const window = { close_action: "close" };
    const app = session.launch(createHome({ teams: {}, mail: {}, chat: { window } }));
    await icons().toEqual(["chat", "mail", "teams"]);
    for (const id of ["teams", "mail", "chat"]) {
      await loaded(app, id).toBe(`${id}.test`);
      await app.evaluate(id, 'addEventListener("beforeunload", (event) => event.preventDefault())');
    }
    await session.current().choose("teams", "close");
    await icons().toEqual(["chat", "mail"]);
    await app.pressClose("chat");
    await icons().toEqual(["mail"]);
    await session.current().choose("mail", "quit");
    expect(await app.exited).toBe(0);
  });

  test("the icon survives a desktop that stops replying for a while", async () => {
    const app = session.launch(createHome({ teams: hidden }));
    await icons().toEqual(["teams"]);
    await visible(app, "teams").toBe(false);
    session.current().pause();
    try {
      // Without a tray the window must stay reachable.
      await visible(app, "teams").toBe(true);
    } finally {
      session.current().resume();
    }
    await new Promise((resolve) => setTimeout(resolve, 3500));
    expect(await session.current().icons()).toEqual(["teams"]);
    await session.current().click("teams");
    await visible(app, "teams").toBe(false);
  });

  test("the menu only offers muting to applications with notices", async () => {
    session.launch(createHome({ teams: { ...hidden, ...alerts }, quakes: hidden }));
    await icons().toEqual(["quakes", "teams"]);
    const rest = (id: string) => [
      "Recargar",
      "---",
      "Configuración…",
      `Cerrar ${id}`,
      "Salir de Asomo",
    ];
    expect(await session.current().menu("teams")).toEqual([
      "Mostrar / ocultar teams",
      "Silenciar",
      ...rest("teams"),
    ]);
    expect(await session.current().menu("quakes")).toEqual([
      "Mostrar / ocultar quakes",
      ...rest("quakes"),
    ]);
  });

  test.each([
    ["the system", {}, "en_GB.UTF-8", "Quit Asomo"],
    ["the settings", { language: "es" }, "en_GB.UTF-8", "Salir de Asomo"],
    ["English without a translation", {}, "xh_ZA.UTF-8", "Quit Asomo"],
  ])("the language comes from %s", async (_source, config, LC_ALL, quit) => {
    session.launch(createHome({ quakes: hidden }, config), { LC_ALL });
    await icons().toEqual(["quakes"]);
    expect(await session.current().menu("quakes")).toContain(quit);
  });

  test("reloading ignores unsaved changes and leaves other sites", async () => {
    const app = session.launch(createHome({ mail: hidden }));
    await icons().toEqual(["mail"]);
    await loaded(app, "mail").toBe("mail.test");
    await app.evaluate(
      "mail",
      'addEventListener("beforeunload", (event) => event.preventDefault())',
    );
    await session.current().choose("mail", "reload");
    await expect.poll(() => app.visits("mail.test"), eventually).toBe(2);
    await loaded(app, "mail").toBe("mail.test");
    await app.navigate("mail", "https://login.test");
    await session.current().choose("mail", "reload");
    await loaded(app, "mail").toBe("mail.test");
    expect(await app.isVisible("mail")).toBe(false);
  });

  test("recognizes its icon in the list of GNOME", async () => {
    session.current().listLikeGnome(true);
    const before = session.current().registrations();
    const app = session.launch(createHome({ teams: hidden }));
    await icons().toEqual(["teams"]);
    await visible(app, "teams").toBe(false);
    // Longer than the time between two checks.
    await new Promise((resolve) => setTimeout(resolve, 3500));
    expect(session.current().registrations() - before).toBe(1);
    expect(await app.isVisible("teams")).toBe(false);
  });

  test("windows stay reachable while there is no tray", async () => {
    session.current().setTrayAvailable(false);
    const app = session.launch(createHome({ teams: hidden }));
    await visible(app, "teams").toBe(true);

    session.current().setTrayAvailable(true);
    await icons().toEqual(["teams"]);
    // Registration is visible to the desktop slightly before Asomo confirms it.
    await expect
      .poll(async () => {
        if (await app.isVisible("teams")) await session.current().click("teams");
        return app.isVisible("teams");
      }, eventually)
      .toBe(false);

    session.current().setTrayAvailable(false);
    await visible(app, "teams").toBe(true);
    await app.pressClose("teams");
    expect(await app.exited).toBe(0);
  });

  // An old icon with a bitmap inside: directory, header, one BGRA pixel and its mask.
  const ico = Buffer.from(
    "0000010001000101000001002000300000001600000028000000010000000200000001002000" +
      "0000000008000000000000000000000000000000000000000000ffff00000000",
    "hex",
  );
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="9" height="9" fill="red"/></svg>`;
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==",
    "base64",
  );
  const filled = (...argb: number[]) => Buffer.alloc(4096, Buffer.from(argb));

  test.each([
    ["png", png],
    ["svg", svg],
    ["ico", ico],
  ])("shows a configured %s icon and an unread badge", async (type, image) => {
    const home = createHome({ teams: { ...alerts, tray: { icon: `../red.${type}` } } });
    writeFileSync(join(home, `asomo/red.${type}`), image);
    const app = session.launch(home);
    await icons().toEqual(["teams"]);
    const pixels = expect.poll(() => session.current().pixels("teams"), eventually);
    await pixels.toEqual(filled(255, 255, 0, 0));
    const plain = await session.current().pixels("teams");

    await app.evaluate("teams", "document.title = '(3) Chat'");
    await expect.poll(() => session.current().pixels("teams"), eventually).not.toEqual(plain);
    await app.evaluate("teams", "document.title = 'Chat'");
    await expect.poll(() => session.current().pixels("teams"), eventually).toEqual(plain);
  });

  test("uses the icon of the site unless another is configured", async () => {
    const app = session.launch(createHome({ quakes: {} }));
    await icons().toEqual(["quakes"]);
    await loaded(app, "quakes").toBe("quakes.test");
    const drawing = await session.current().pixels("quakes");
    const use = (color: string) => {
      const image = svg.replace("red", color);
      return app.evaluate(
        "quakes",
        `{ document.querySelector("link")?.remove();
           const link = document.createElement("link");
           link.rel = "icon";
           link.href = "data:image/svg+xml," + encodeURIComponent(${JSON.stringify(image)});
           document.head.append(link); }`,
      );
    };
    const pixels = () => expect.poll(() => session.current().pixels("quakes"), eventually);
    await use("red");
    await pixels().toEqual(filled(255, 255, 0, 0));
    expect(drawing).not.toEqual(filled(255, 255, 0, 0));

    // The counters that sites draw on their icon do not replace it.
    await app.evaluate("quakes", "document.title = '(3) Quakes'");
    await use("lime");
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(await session.current().pixels("quakes")).toEqual(filled(255, 255, 0, 0));
    await app.evaluate("quakes", "document.title = 'Quakes'");
    await use("blue");
    await pixels().toEqual(filled(255, 0, 0, 255));

    // Neither does the icon of a login page.
    await app.navigate("quakes", "https://login.test");
    await use("lime");
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(await session.current().pixels("quakes")).toEqual(filled(255, 0, 0, 255));
  });
});

test("a window with an open question is not hidden, so the question stays with it", async () => {
  const app = session.launch(createHome({ calls: {} }));
  await icons().toEqual(["calls"]);
  await visible(app, "calls").toBe(true);
  await loaded(app, "calls").toBe("calls.test");
  await app.answerQuestions(null);
  await app.evaluate("calls", "void navigator.mediaDevices.getUserMedia({ audio: true })");
  await expect.poll(() => app.questions(), eventually).toHaveLength(1);
  await session.current().click("calls");
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(await app.isVisible("calls")).toBe(true);
});

describe("desktop backends", () => {
  test("generic: clicking a window without focus brings it instead of hiding it", async () => {
    const app = session.launch(createHome({ teams: {} }));
    await icons().toEqual(["teams"]);
    await visible(app, "teams").toBe(true);
    await app.blur("teams");

    await session.current().click("teams");
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(await app.isVisible("teams")).toBe(true);
    await session.current().click("teams");
    await visible(app, "teams").toBe(false);
  });

  test.each([
    ["auto", true],
    ["generic", false],
  ])("%s: clicking a window on another workspace leaves it visible: %s", async (backend, stays) => {
    const home = createHome({ teams: {} }, { desktop: { backend } });
    const hyprland = fakeHyprland(home);
    const app = session.launch(home, hyprland.env);
    const title = "teams · Asomo [teams]";
    hyprland.place(app.pid, title, 2, 1);
    await icons().toEqual(["teams"]);
    await visible(app, "teams").toBe(true);

    await session.current().click("teams");
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(await app.isVisible("teams")).toBe(stays);
    if (!stays) return;

    hyprland.place(app.pid, title, 1, 1);
    await session.current().click("teams");
    await visible(app, "teams").toBe(false);
  });
});

test("an invalid configuration stops the launch and names the file", async () => {
  const app = session.launch(createHome({ teams: { profile: "missing" } }));
  expect(await app.exited).toBe(1);
  expect(app.stderr()).toMatch(/teams\.toml: unknown profile missing/);
});
