import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createHome, emptyHome, launch } from "./asomo.js";
import { eventually, loaded, useDesktop, visible } from "./setup.js";

const session = useDesktop();
const icons = () => expect.poll(() => session.current().icons(), eventually);
type App = ReturnType<typeof session.launch>;

const ready = (app: App) =>
  expect
    .poll(() => app.settings("document.getElementById('save')?.textContent"), eventually)
    .toBeTruthy();
const title = (app: App) =>
  expect.poll(() => app.settings("document.getElementById('title').textContent"), eventually);
const message = (app: App) =>
  expect.poll(() => app.settings("document.getElementById('message').textContent"), eventually);
const text = (app: App, id: string) =>
  expect.poll(() => app.settings(`document.getElementById("${id}").textContent`), eventually);
const barVisible = (app: App) =>
  expect.poll(() => app.settings("!document.getElementById('bar').hidden"), eventually);
const click = (app: App, id: string) => app.settings(`document.getElementById("${id}").click()`);
const fill = (app: App, name: string, value: string | boolean) =>
  app.settings(`{
    const field = document.querySelector('[name="${name}"], #${name}');
    field[typeof ${JSON.stringify(value)} === "boolean" ? "checked" : "value"] = ${JSON.stringify(value)};
    field.dispatchEvent(new Event("input", { bubbles: true })); }`);

test("the first launch asks for a website and opens it", async () => {
  const home = emptyHome();
  const app = session.openByUser(home);
  await ready(app);
  await title(app).toBe("Hola, soy Asomo");
  await text(app, "save").toBe("Añadir mi primera web");
  // The headless desktop can be too short to show the illustration.
  await app.settings("document.getElementById('picture').style.display = 'block'");
  await expect
    .poll(() => app.settings("document.querySelector('#picture use').getBBox().width"), eventually)
    .toBeGreaterThan(0);
  await app.settings("document.getElementById('picture').style.removeProperty('display')");
  expect(await app.settings("document.querySelector('#more').checkVisibility()")).toBe(false);
  // The mistake is explained where it is, and typing makes it go away.
  await click(app, "save");
  await text(app, "url-error").toContain("Escribe una dirección");
  expect(await app.settings("document.activeElement.id")).toBe("url");
  await fill(app, "url", "www.quakes.test");
  await text(app, "url-error").toBe("");
  expect(await app.settings("document.querySelector('[name=name]').value")).toBe("Quakes");
  // Only the address and the name are asked for, and there is nothing else to choose.
  expect(
    await app.settings(
      "[...document.querySelectorAll('input, select, nav')].filter((it) => it.checkVisibility()).map((it) => it.name)",
    ),
  ).toEqual(["url", "name"]);
  await click(app, "save");
  await icons().toEqual(["quakes"]);
  await visible(app, "quakes").toBe(true);
  await loaded(app, "quakes").toBe("www.quakes.test");
  await title(app).toBe("Quakes");
  await text(app, "added").toContain("Quakes ya está en la bandeja.");
  // The website has no icon to load, but the page still learns that it opened.
  await text(app, "subtitle").toBe("En ejecución");
  expect(await app.settings("document.querySelector('#applications .item').textContent")).toBe(
    "Quakes",
  );
  expect(readFileSync(join(home, "asomo/apps/quakes.toml"), "utf8")).toBe(
    '[app]\nid = "quakes"\nname = "Quakes"\nurl = "https://www.quakes.test/"\n\n' +
      '[profile]\nname = "quakes"\n\n' +
      "[window]\nstart_hidden = true\n\n[notifications]\nrestore_on_click = true\ntitle_badge = true\n",
  );
});

test("without a tray, the settings do not promise icons", async () => {
  session.current().setTrayAvailable(false);
  const app = session.openByUser(emptyHome());
  await ready(app);
  const shown = (id: string) =>
    expect.poll(
      () => app.settings(`document.getElementById("${id}").checkVisibility()`),
      eventually,
    );
  await shown("no-tray").toBe(true);
  await shown("picture").toBe(false);
  await text(app, "no-tray").toContain("Tu escritorio no muestra iconos de bandeja");
  await text(app, "subtitle").toBe("");
  await fill(app, "url", "quakes.test");
  await click(app, "save");
  await visible(app, "quakes").toBe(true);
  await title(app).toBe("Quakes");
  await shown("no-tray").toBe(true);
  await shown("added").toBe(false);

  session.current().setTrayAvailable(true);
  await app.settings("dispatchEvent(new Event('focus'))");
  await shown("no-tray").toBe(false);
});

test("closing the first window without adding anything quits", async () => {
  const app = session.openByUser(emptyHome());
  await ready(app);
  await app.closeSettings();
  expect(await app.exited).toBe(0);
});

test("changes apply at once and keep the window as it was", async () => {
  const home = createHome({ mail: { window: { start_hidden: true } }, chat: {} });
  const app = session.launch(home);
  await icons().toEqual(["chat", "mail"]);
  await loaded(app, "mail").toBe("mail.test");
  await session.current().choose("mail", "settings");
  await ready(app);
  await title(app).toBe("mail");
  expect(await session.current().menu("mail")).not.toContain("Silenciar");
  await click(app, "more");
  await click(app, "edit");
  await fill(app, "name", "Correo");
  await fill(app, "notifications", true);

  // Another website cannot be chosen until the changes are saved or discarded.
  await app.settings("document.querySelector('[data-id=chat]').click()");
  await message(app).toBe("Guarda o descarta los cambios.");
  await title(app).toBe("mail");
  await text(app, "hint").toBe("Al guardar, la web se recarga y se cortan las llamadas.");
  // Once they are, the user gets where they were going.
  await click(app, "save");
  await title(app).toBe("chat");
  await app.settings("document.querySelector('[data-id=mail]').click()");
  await title(app).toBe("Correo");
  const menu = () =>
    expect.poll(
      () =>
        session
          .current()
          .menu("mail")
          .catch(() => []),
      eventually,
    );
  await menu().toContain("Silenciar");
  await menu().toContain("Cerrar Correo");
  await loaded(app, "mail").toBe("mail.test");
  expect(await app.isVisible("mail")).toBe(false);
  expect(await app.evaluate("mail", "Notification.permission")).toBe("granted");
  expect(await app.isVisible("chat")).toBe(true);
  expect(await app.visits("chat.test")).toBe(1);
});

test("a website that does not start waits in the settings window", async () => {
  const home = createHome({ quakes: { window: { autostart: false } }, mail: {} });
  let app = session.launch(home);
  await icons().toEqual(["mail"]);
  await loaded(app, "mail").toBe("mail.test");
  await session.current().choose("mail", "settings");
  await ready(app);

  // Changing how it starts does not reload it.
  await fill(app, "start", "none");
  await text(app, "hint").toBe("Cambios sin guardar");
  await click(app, "save");
  const file = join(home, "asomo/apps/mail.toml");
  await expect.poll(() => readFileSync(file, "utf8"), eventually).toContain("autostart = false");
  await title(app).toBe("mail");
  expect(await app.visits("mail.test")).toBe(1);

  await app.settings("document.querySelector('[data-id=quakes]').click()");
  await title(app).toBe("quakes");

  // Changing a closed website does not open it.
  await fill(app, "camera", true);
  await click(app, "save");
  await expect
    .poll(() => readFileSync(join(home, "asomo/apps/quakes.toml"), "utf8"), eventually)
    .toContain("camera = true");
  await barVisible(app).toBe(false);
  expect(await session.current().icons()).toEqual(["mail"]);
  await text(app, "subtitle").toBe("Cerrada");
  await text(app, "open-label").toBe("Abrir");
  await click(app, "open");
  await icons().toEqual(["mail", "quakes"]);
  await text(app, "subtitle").toBe("En ejecución");
  await visible(app, "quakes").toBe(true);
  await text(app, "open-label").toBe("Mostrar");

  await click(app, "show-general");
  await click(app, "autostart");
  await expect.poll(() => existsSync(join(home, "autostart/asomo.desktop")), eventually).toBe(true);
  const menuEntry = join(home, "data/applications/asomo.desktop");
  await click(app, "menu-entry");
  await expect.poll(() => existsSync(menuEntry), eventually).toBe(true);
  // Writing it in every language must not change the one of the page.
  await text(app, "quit").toBe("Salir de Asomo");
  await click(app, "menu-entry");
  await expect.poll(() => existsSync(menuEntry), eventually).toBe(false);
  await session.current().choose("mail", "quit");
  await app.exited;

  // Nothing opens by itself, so there must be a window to choose from.
  app = session.openByUser(home);
  await ready(app);
  expect(await app.settings("document.getElementById('autostart').checked")).toBe(true);
  expect(await session.current().icons()).toEqual([]);
});

test("an old answer does not move a switch that was just pressed", async () => {
  const home = createHome({ mail: {} });
  const app = session.openByUser(home);
  await ready(app);
  await click(app, "show-general");
  const moved = await app.settings(`(async () => {
    document.getElementById("autostart").click();
    // By now, the page has asked for the state again.
    await asomo.setAutostart(true);
    // A slow computer: the answer arrives, but the page is busy and the user presses first.
    for (const end = Date.now() + 300; Date.now() < end; );
    const field = document.getElementById("menu-entry");
    field.click();
    for (const end = Date.now() + 300; Date.now() < end; ) {
      await new Promise((resolve) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = resolve;
        port2.postMessage(0);
      });
      if (!field.checked) return true;
    }
    return false;
  })()`);
  expect(moved).toBe(false);
  const menuEntry = join(home, "data/applications/asomo.desktop");
  await expect.poll(() => existsSync(menuEntry), eventually).toBe(true);
});

test("a website chosen while saving is shown afterwards", async () => {
  const app = session.launch(createHome({ mail: {}, chat: {} }));
  await icons().toEqual(["chat", "mail"]);
  await session.current().choose("mail", "settings");
  await ready(app);
  await fill(app, "start", "none");
  await app.settings(`{
    document.getElementById("save").click();
    document.querySelector("[data-id=chat]").click(); }`);
  await title(app).toBe("chat");
  await message(app).toBe("");
});

test("mistakes are explained and change nothing", async () => {
  const home = createHome({ mail: {} });
  const file = join(home, "asomo/apps/mail.toml");
  const before = readFileSync(file, "utf8");
  const app = session.launch(home);
  await icons().toEqual(["mail"]);
  await session.current().choose("mail", "settings");
  await ready(app);
  await click(app, "more");
  await click(app, "edit");
  await fill(app, "url", "http://mail.test");
  await click(app, "fold");
  await click(app, "save");
  await text(app, "url-error").toBe(
    "Escribe una dirección como youtube.com. No puede empezar por http://.",
  );
  await text(app, "message").toBe("");
  expect(await app.settings("document.activeElement.id")).toBe("url");
  await barVisible(app).toBe(true);
  expect(readFileSync(file, "utf8")).toBe(before);
  // Undoing the change by hand leaves nothing to save.
  await fill(app, "url", "https://mail.test");
  await barVisible(app).toBe(false);
  await fill(app, "url", "http://mail.test");
  await barVisible(app).toBe(true);
  await click(app, "discard");
  expect(await app.settings("document.querySelector('[name=url]').value")).toBe(
    "https://mail.test",
  );
});

test("a website can have its own session and icon, and leaves nothing behind", async () => {
  const home = createHome({ mail: {}, chat: {} });
  const image = join(home, "Blue.svg");
  writeFileSync(
    image,
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="9" height="9" fill="blue"/></svg>',
  );
  const app = session.launch(home);
  await icons().toEqual(["chat", "mail"]);
  await loaded(app, "mail").toBe("mail.test");
  await app.evaluate("mail", "localStorage.setItem('session', 'work')");
  await session.current().choose("mail", "settings");
  await ready(app);
  await click(app, "more");
  await click(app, "edit");
  await app.chooseFile(image);
  await click(app, "choose-icon");
  await barVisible(app).toBe(true);
  expect(await app.settings("document.getElementById('session').value")).toBe("chat");
  await fill(app, "session", "");
  await click(app, "save");
  const blue = Buffer.alloc(4096, Buffer.from([255, 0, 0, 255]));
  await expect
    .poll(
      () =>
        session
          .current()
          .pixels("mail")
          .catch(() => undefined),
      eventually,
    )
    .toEqual(blue);
  await loaded(app, "mail").toBe("mail.test");
  expect(await app.evaluate("mail", "localStorage.getItem('session')")).toBe(null);
  expect(readdirSync(join(home, "asomo/icons"))).toEqual(["site-mail.svg"]);
  expect(readFileSync(join(home, "asomo/profiles.toml"), "utf8")).toContain("[profiles.mail]");

  await app.evaluate("mail", "localStorage.setItem('session', 'own')");

  await click(app, "more");
  await click(app, "remove");
  await text(app, "question").toBe("¿Quitar mail de Asomo?");
  await text(app, "consequence").toBe(
    "Se borrarán de este equipo los datos de esta web y tu sesión. Tu cuenta en la web no cambia.",
  );
  expect(existsSync(join(home, "asomo/apps/mail.toml"))).toBe(true);
  await click(app, "confirm-remove");
  await icons().toEqual(["chat"]);
  await title(app).toBe("chat");
  expect(existsSync(join(home, "asomo/apps/mail.toml"))).toBe(false);
  expect(readdirSync(join(home, "asomo/icons"))).toEqual([]);
  expect(readFileSync(join(home, "asomo/profiles.toml"), "utf8")).not.toContain("mail");
  // The other session is untouched, and adding the website again starts from nothing.
  expect(await app.evaluate("chat", "localStorage.length")).toBe(0);
  await click(app, "add");
  await fill(app, "url", "mail.test");
  await click(app, "save");
  await icons().toEqual(["chat", "mail"]);
  await loaded(app, "mail").toBe("mail.test");
  expect(await app.evaluate("mail", "localStorage.getItem('session')")).toBe(null);
});

test("the same website again is told apart and can use another account", async () => {
  const home = createHome({ chat: { url: "https://chat.test" } });
  const app = session.launch(home);
  await icons().toEqual(["chat"]);
  await loaded(app, "chat").toBe("chat.test");
  await app.evaluate("chat", "localStorage.setItem('session', 'work')");
  await session.current().choose("chat", "settings");
  await ready(app);
  await click(app, "add");
  await fill(app, "url", "chat.test");
  expect(await app.settings("document.getElementById('name').value")).toBe("Chat 2");
  await click(app, "save");
  await title(app).toBe("Chat 2");
  await loaded(app, "chat-2").toBe("chat.test");
  expect(await app.evaluate("chat-2", "localStorage.getItem('session')")).toBe(null);
  // Sharing from the start means signing in only once.
  await click(app, "add");
  await fill(app, "url", "teams.cloud.test");
  expect(await app.settings("document.getElementById('name').value")).toBe("Teams");
  await fill(app, "url", "es.news.test");
  expect(await app.settings("document.getElementById('name').value")).toBe("News");
  await fill(app, "session", "chat");
  await click(app, "save");
  await title(app).toBe("News");
  await loaded(app, "news").toBe("es.news.test");
  const profile = (id: string) =>
    /\[profile\]\nname = "(.+)"/.exec(
      readFileSync(join(home, `asomo/apps/${id}.toml`), "utf8"),
    )?.[1];
  expect(profile("news")).toBe("work");
  expect(profile("chat-2")).toBe("chat-2");

  // What each choice does to the session is said before saving.
  await fill(app, "session", "");
  await text(app, "session-help").toBe("Al guardar, tendrás que iniciar sesión de nuevo.");
  await fill(app, "session", "chat-2");
  await text(app, "session-help").toBe("Al guardar, se usa la cuenta de Chat 2.");
  await click(app, "discard");
  await app.settings("document.querySelector('[data-id=chat-2]').click()");
  await fill(app, "session", "chat");
  await text(app, "session-help").toBe(
    "Al guardar, se borra tu sesión en esta web y se usa la cuenta de chat y News.",
  );
});

test("closing the window does not lose changes, but quitting works", async () => {
  const home = createHome({ mail: {} });
  const file = join(home, "asomo/apps/mail.toml");
  const app = session.launch(home);
  await icons().toEqual(["mail"]);
  const open = async () => {
    await session.current().choose("mail", "settings");
    await ready(app);
    await title(app).toBe("mail");
  };
  const closed = () => expect.poll(() => app.settingsOpen(), eventually).toBe(false);
  await open();
  await fill(app, "camera", true);
  await app.closeSettings();
  await message(app).toBe("Guarda o descarta los cambios.");
  await click(app, "discard");
  await closed();
  expect(readFileSync(file, "utf8")).not.toContain("camera");

  await open();
  await fill(app, "start", "none");
  await app.closeSettings();
  await message(app).toBe("Guarda o descarta los cambios.");
  await click(app, "save");
  await closed();
  expect(readFileSync(file, "utf8")).toContain("autostart = false");

  await open();
  await fill(app, "camera", true);
  await session.current().choose("mail", "quit");
  expect(await app.exited).toBe(0);
  expect(readFileSync(file, "utf8")).not.toContain("camera");
});

test("the language changes at once, without reloading the websites", async () => {
  const home = createHome({ mail: {} });
  const app = session.launch(home);
  await icons().toEqual(["mail"]);
  await loaded(app, "mail").toBe("mail.test");
  await session.current().choose("mail", "settings");
  await ready(app);
  await click(app, "show-general");
  expect(
    await app.settings("[...document.getElementById('language').options].map((it) => it.text)"),
  ).toEqual(["El del sistema", "English", "Español"]);
  const choose = (language: string) =>
    app.settings(`{ const it = document.getElementById("language");
      it.value = "${language}"; it.dispatchEvent(new Event("change")); }`);
  await choose("en");
  await text(app, "add").toContain("Add a website");
  await text(app, "edit").toContain("Edit website…");
  await text(app, "remove").toContain("Remove from Asomo…");
  expect(await session.current().menu("mail")).toContain("Close mail");
  expect(readFileSync(join(home, "asomo/config.toml"), "utf8")).toMatch(/^language = "en"/);
  await choose("");
  await text(app, "add").toContain("Añadir web");
  expect(await session.current().menu("mail")).toContain("Cerrar mail");
  expect(readFileSync(join(home, "asomo/config.toml"), "utf8")).not.toContain("language");
  expect(await app.visits("mail.test")).toBe(1);
});

test("allowing a device from the website keeps the other changes", async () => {
  const home = createHome({ mail: {} });
  const app = session.launch(home);
  await icons().toEqual(["mail"]);
  await loaded(app, "mail").toBe("mail.test");
  await session.current().choose("mail", "settings");
  await ready(app);
  await fill(app, "start", "none");
  await app.answerQuestions(0);
  await app.evaluate("mail", "navigator.mediaDevices.getUserMedia({ audio: true }).then(() => 1)");
  const microphone = "document.querySelector('[name=microphone]').checked";
  await expect.poll(() => app.settings(microphone), eventually).toBe(true);
  await text(app, "hint").toBe("Cambios sin guardar");
  await click(app, "save");
  const file = join(home, "asomo/apps/mail.toml");
  await expect.poll(() => readFileSync(file, "utf8"), eventually).toContain("autostart = false");
  expect(readFileSync(file, "utf8")).toContain("microphone = true");
});

test("Asomo does not open websites without the sandbox", async () => {
  const app = launch(createHome({ mail: {} }), {}, false, ["--no-sandbox"]);
  expect(await app.exited).toBe(1);
  expect(app.stderr()).toContain("Error box: Asomo no puede abrirse");
});

test("whoever opens Asomo sees the settings, and login shows nothing extra", async () => {
  const home = createHome({ mail: { window: { start_hidden: true } }, chat: {} });
  const app = session.launch(home);
  await icons().toEqual(["chat", "mail"]);
  await visible(app, "chat").toBe(true);
  await loaded(app, "mail").toBe("mail.test");
  expect(await app.settingsOpen()).toBe(false);
  // At login it may be started twice, which changes nothing.
  expect(await session.launch(home).exited).toBe(0);
  expect(await app.settingsOpen()).toBe(false);

  expect(await session.openByUser(home).exited).toBe(0);
  await ready(app);
  expect(await app.isVisible("mail")).toBe(false);
  expect(await app.isVisible("chat")).toBe(true);
  // Opening it again keeps the page and what was being changed.
  await app.settings("document.querySelector('[data-id=mail]').click()");
  await click(app, "more");
  await click(app, "edit");
  await fill(app, "name", "Correo");
  expect(await session.openByUser(home).exited).toBe(0);
  await title(app).toBe("mail");
  expect(await app.settings("document.getElementById('name').value")).toBe("Correo");
  await text(app, "message").toBe("");

  // Showing the selected website leaves its pending changes intact.
  await click(app, "open");
  await visible(app, "mail").toBe(true);
  await title(app).toBe("mail");
  await text(app, "message").toBe("");
  await click(app, "discard");
  await app.closeSettings();
  await expect.poll(() => app.settingsOpen(), eventually).toBe(false);
  expect(await app.isVisible("chat")).toBe(true);
});

test("opening Asomo also opens the websites as configured", async () => {
  const home = createHome({
    mail: { window: { start_hidden: true } },
    quakes: { window: { autostart: false } },
  });
  const app = session.openByUser(home);
  await ready(app);
  await icons().toEqual(["mail"]);
  expect(await app.isVisible("mail")).toBe(false);
  expect(await app.isVisible("quakes")).toBe(null);
  // Closing the window right away must not quit before the website has its own.
  await app.settings("document.querySelector('[data-id=quakes]').click()");
  await click(app, "open");
  await app.closeSettings();
  await icons().toEqual(["mail", "quakes"]);
  await visible(app, "quakes").toBe(true);
});

test("a website that is still opening keeps Asomo running", async () => {
  const app = session.openByUser(createHome({ quakes: { window: { autostart: false } } }));
  await ready(app);
  await app.settings("document.querySelector('[data-id=quakes]').click()");
  await click(app, "open");
  await app.closeSettings();
  await visible(app, "quakes").toBe(true);
  await icons().toEqual(["quakes"]);
});

test("login without anything to open quits, and so does the button in General", async () => {
  const home = createHome({ quakes: { window: { autostart: false } } });
  expect(await session.launch(home).exited).toBe(0);
  const app = session.openByUser(home);
  await ready(app);
  await click(app, "show-general");
  // The answer never arrives, because Asomo is already closing.
  await app.settings("void document.getElementById('quit').click()").catch(() => {});
  expect(await app.exited).toBe(0);
});

test("the sidebar only selects a website and actions belong to its header", async () => {
  const app = session.openByUser(createHome({ mail: {}, chat: { window: { autostart: false } } }));
  await ready(app);
  await app.settings("document.querySelector('[data-id=chat]').click()");
  await title(app).toBe("chat");
  await text(app, "domain").toBe("chat.test");
  expect(await app.isVisible("chat")).toBe(null);
  expect(await app.settings("document.querySelectorAll('#applications button').length")).toBe(2);
  await expect
    .poll(() => app.settings("document.querySelector('.brand img').naturalWidth"), eventually)
    .toBeGreaterThan(0);
  const shown = (id: string) => app.settings(`document.getElementById("${id}").checkVisibility()`);
  expect(await shown("name")).toBe(false);
  expect(await shown("edit")).toBe(false);
  expect(await shown("open")).toBe(true);
  await click(app, "more");
  expect(await shown("edit")).toBe(true);
  await click(app, "edit");
  expect(await shown("edit")).toBe(false);
  expect(await app.settings("document.activeElement.id")).toBe("name");
  await fill(app, "name", "Trabajo");
  await click(app, "fold");
  expect(await shown("name")).toBe(false);
  await click(app, "more");
  await click(app, "remove");
  expect(await app.settings("document.activeElement.id")).toBe("keep");
  await text(app, "consequence").toContain("Tu sesión se conserva porque la comparte con mail.");
  await text(app, "consequence").toContain("Se perderán los cambios sin guardar.");
  await click(app, "keep");
  expect(await shown("confirmation")).toBe(false);
  expect(await app.settings("document.activeElement.id")).toBe("more");
  await click(app, "save");
  await title(app).toBe("Trabajo");
  expect(await app.isVisible("chat")).toBe(null);
});

test("the keyboard keeps its place in the list", async () => {
  const app = session.launch(createHome({ mail: {}, chat: {} }));
  await icons().toEqual(["chat", "mail"]);
  await session.current().choose("mail", "settings");
  await ready(app);
  await app.settings(
    "{ const it = document.querySelector('[data-id=chat]'); it.focus(); it.click(); }",
  );
  await title(app).toBe("chat");
  expect(await app.settings("document.activeElement.dataset.id")).toBe("chat");
});

test("the settings page cannot reach anything but Asomo", async () => {
  const app = session.launch(createHome({ mail: {} }));
  await icons().toEqual(["mail"]);
  await session.current().choose("mail", "settings");
  await ready(app);
  expect(await app.settings("typeof require + typeof process")).toBe("undefinedundefined");
  const read = (url: string) =>
    app.settings(`fetch("${url}").then(({ status }) => status, () => "blocked")`);
  expect(await read("https://mail.test/")).toBe("blocked");
  expect(await read("file:///etc/hosts")).toBe("blocked");
  expect(await app.evaluate("mail", "typeof asomo")).toBe("undefined");
  expect(await app.evaluate("mail", "fetch('asomo://settings/').catch(() => 'blocked')")).toBe(
    "blocked",
  );
});
