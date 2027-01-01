import type {
  ApplicationForm,
  ApplicationState,
  SettingsBridge,
  SettingsState,
} from "../core/settings.js";

declare const asomo: SettingsBridge;

const switches = [
  "notifications",
  "restoreOnClick",
  "titleBadge",
  "microphone",
  "camera",
  "screen",
  "clipboard",
  "downloads",
] as const;

function find<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

const form = find<HTMLFormElement>("form");
const start = form.elements.namedItem("start") as HTMLSelectElement;
const autostart = find<HTMLInputElement>("autostart");
const menuEntry = find<HTMLInputElement>("menu-entry");
const language = find<HTMLSelectElement>("language");
const session = find<HTMLSelectElement>("session");
const actions = find("actions");
const more = find("more");
const details = find("details");
const confirmation = find<HTMLDialogElement>("confirmation");
const saveButton = find<HTMLButtonElement>("save");
let state: SettingsState = await asomo.state();
let selected: ApplicationState | undefined;
let icon: ApplicationForm["icon"] = "keep";
/** What the form had when it was opened, to know what changed. */
let saved: ApplicationForm;
let named = false;
let problem = "";
let justSaved = false;
let saving = false;
/** Counts the changes in General, to recognise answers that are already old. */
let presses = 0;
let savedTimer: ReturnType<typeof setTimeout> | undefined;
/** Where the user was going when the unsaved changes got in the way. */
let next: (() => void) | undefined;

function input(name: string) {
  return form.elements.namedItem(name) as HTMLInputElement;
}

function list(applications: readonly ApplicationState[]) {
  const names = applications.map(({ name }) => name);
  return new Intl.ListFormat(state.language).format(names);
}

function text(key: string, name = "") {
  return (state.texts[key] ?? key).replaceAll("{name}", () => name);
}

function draw(canvas: HTMLCanvasElement, pixels?: Uint8Array) {
  const context = canvas.getContext("2d");
  context?.clearRect(0, 0, 32, 32);
  canvas.classList.toggle("unknown", !pixels);
  if (!pixels) return;
  const image = new ImageData(32, 32);
  for (let i = 0; i < pixels.length; i += 4) {
    const [alpha = 0, red = 0, green = 0, blue = 0] = pixels.subarray(i, i + 4);
    image.data.set([red, green, blue, alpha], i);
  }
  context?.putImageData(image, 0, 0);
}

function changed(except?: keyof ApplicationForm) {
  const form = read();
  return (Object.keys(form) as (keyof ApplicationForm)[]).some(
    (key) => key !== except && form[key] !== saved[key],
  );
}

/** The bar only appears when there is something to decide or to tell. */
function updateBar() {
  const dirty = changed();
  const adding = selected === undefined;
  const reloads = selected?.running && changed("start");
  find("message").textContent = problem || (next ? text("unsaved") : "");
  find("message").classList.toggle("error", problem !== "");
  let hint = "";
  if (reloads) hint = text("reload_hint");
  else if (justSaved) hint = text("saved");
  else if (dirty && !adding && !next && !problem) hint = text("pending");
  find("hint").textContent = hint;
  saveButton.disabled = saving;
  saveButton.hidden = !dirty && !adding;
  find("discard").hidden = adding ? state.applications.length === 0 : !dirty;
  find("bar").hidden = !dirty && !adding && !problem && !justSaved;
}

function showStatus() {
  if (!selected) return;
  const status = find("subtitle");
  status.textContent = text(selected.running ? "running" : "closed");
  status.classList.toggle("running", selected.running);
  find("open-label").textContent = text(selected.running ? "show" : "open");
}

/** Without a tray, what the texts say about the icons would not be true. */
function showTray() {
  find("no-tray").hidden = state.tray;
  find("picture").toggleAttribute("hidden", !state.tray);
  find("added").hidden = !state.tray || !selected?.running;
  if (!selected && state.applications.length === 0) {
    find("subtitle").textContent = state.tray ? text("welcome_help") : "";
  }
  showStatus();
}

/** Explains a mistake next to the field that has it. */
function showMistake(field: "url" | "name", message: string) {
  details.hidden = false;
  find(`${field}-error`).textContent = message;
  input(field).setAttribute("aria-invalid", "true");
  input(field).focus();
}

/** After any change, earlier messages no longer apply. */
function edited() {
  problem = "";
  next = undefined;
  justSaved = false;
  for (const field of ["url", "name"]) {
    find(`${field}-error`).textContent = "";
    input(field).removeAttribute("aria-invalid");
  }
  updateFields();
  updateBar();
}

function showList() {
  // The items are created again, which would lose the place of whoever uses the keyboard.
  const active = document.activeElement;
  const focused = active instanceof HTMLElement ? active.dataset.id : undefined;
  const items = state.applications.map((application) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.id = application.id;
    button.className = "item";
    button.classList.toggle("stopped", !application.running);
    if (application.id === selected?.id) button.setAttribute("aria-current", "true");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    draw(canvas, application.pixels);
    const label = document.createElement("span");
    label.className = "label";
    label.textContent = application.name;
    const heading = document.createElement("span");
    heading.className = "space";
    heading.append(label);
    button.title = application.name;
    button.append(canvas, heading);
    if (!application.running) {
      const closed = document.createElement("small");
      closed.textContent = text("closed");
      heading.append(closed);
    }
    button.addEventListener("click", () => {
      if (application.id !== selected?.id) leave(() => select(application.id));
    });
    const item = document.createElement("li");
    item.append(button);
    return item;
  });
  find("applications").replaceChildren(...items);
  if (focused) focusItem(focused);
  document.body.classList.toggle("empty", items.length === 0);
  find("sidebar").hidden = items.length === 0;
  find("add").setAttribute("aria-current", String(!selected && !form.hidden));
}

function focusItem(id: string) {
  const item = document.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
  item?.focus();
}

/** Goes somewhere else, once the user has decided what to do with the changes. */
function leave(action: () => void) {
  actions.hidePopover();
  confirmation.close();
  if (!hasUnsaved()) {
    action();
    return;
  }
  next = action;
  updateBar();
  saveButton.focus();
}

/** A new website is only an address, so leaving it halfway needs no question. */
function hasUnsaved() {
  return selected !== undefined && changed();
}

function others() {
  return state.applications.filter(({ id }) => id !== selected?.id);
}

/** The other websites that use the session of the selected one. */
function companions() {
  return others().filter((application) => application.session === selected?.session);
}

function showPanel(panel: "form" | "general") {
  form.hidden = panel !== "form";
  find("general").hidden = panel !== "general";
  find("show-general").setAttribute("aria-current", String(panel === "general"));
}

function select(id?: string) {
  if (id !== selected?.id || form.hidden) showTop();
  selected = state.applications.find((application) => application.id === id);
  const current = selected;
  icon = "keep";
  start.value = current?.start ?? "hidden";
  showPanel("form");
  named = current !== undefined;
  for (const name of ["name", "url", "notificationName"] as const) {
    input(name).value = current?.[name] ?? "";
  }
  for (const name of switches) {
    // These two only matter once the notices are on, so they are ready for that moment.
    const initial = name === "restoreOnClick" || name === "titleBadge";
    input(name).checked = current?.[name] ?? initial;
  }
  find("account").hidden = others().length === 0;
  // One option for each session, named after the websites that use it.
  const groups = Object.values(Object.groupBy(others(), (it) => it.session));
  const options = groups.map((group = []) => {
    const label = text("session_shared", list(group));
    return new Option(label, group[0]?.id);
  });
  session.replaceChildren(new Option(text("session_own"), ""), ...options);
  session.value = companions()[0]?.id ?? "";
  form.classList.toggle("adding", !current);
  const first = state.applications.length === 0;
  find("title").textContent = current?.name ?? text(first ? "welcome" : "add_site");
  find("title").title = current?.name ?? "";
  const domain = find("domain");
  domain.textContent = current ? (URL.parse(current.url)?.host ?? "") : "";
  domain.title = current?.url ?? "";
  more.title = text("site_options", current?.name);
  more.setAttribute("aria-label", more.title);
  find("subtitle").textContent = "";
  input("name").placeholder = current ? "" : text("suggest_name");
  find("added").textContent = "";
  showTray();
  find("discard").textContent = text(current ? "discard" : "cancel");
  saveButton.textContent = current ? text("save") : text(first ? "add_first" : "add");
  details.hidden = !!current;
  find("site-icon").hidden = !current?.customIcon;
  draw(find<HTMLCanvasElement>("icon"), current?.pixels);
  saved = read();
  edited();
  showList();
  if (!current) input("url").focus();
}

function showTop() {
  form.querySelector(".page")?.scrollTo(0, 0);
}

function confirmSaved() {
  justSaved = true;
  updateBar();
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => {
    justSaved = false;
    updateBar();
  }, 2500);
}

/** What saving does to the session, if anything. */
function describeAccount() {
  if (!selected || session.value === saved.shareWith) return undefined;
  if (!session.value) return text("session_new");
  const chosen = others().find(({ id }) => id === session.value)?.session;
  const names = list(others().filter((it) => it.session === chosen));
  if (saved.shareWith) return text("session_switched", names);
  return text("session_lost", names);
}

function updateFields() {
  const accountHelp = describeAccount();
  find("session-help").textContent = accountHelp ?? text("session_help");
  find("session-help").classList.toggle("warning", accountHelp !== undefined);
  find("start-help").textContent = start.value === "none" ? text("start_none_help") : "";
  find("icon-help").textContent = icon === "site" ? text("icon_pending") : "";
  find("icon-help").classList.remove("error");
  for (const row of document.querySelectorAll<HTMLElement>(".notice")) {
    row.hidden = !input("notifications").checked;
  }
}

/** Suggests "Teams" for teams.cloud.microsoft until the user writes a name. */
function suggestName() {
  if (named) return;
  const typed = input("url")
    .value.trim()
    .replace(/^https?:\/\//i, "");
  const parts = (URL.parse(`https://${typed}`)?.hostname ?? typed).split(".");
  // Skips what says nothing about the website, such as "www" or a language.
  while (parts.length > 2 && /^(www|web|app|m|[a-z]{2})$/.test(parts[0] ?? "")) parts.shift();
  const [site = ""] = parts;
  const name = site.charAt(0).toUpperCase() + site.slice(1);
  const taken = new Set(state.applications.map((it) => it.name.toLowerCase()));
  let free = name;
  for (let copy = 2; taken.has(free.toLowerCase()); copy++) free = `${name} ${copy}`;
  input("name").value = free;
}

function read(): ApplicationForm {
  const checked = Object.fromEntries(switches.map((name) => [name, input(name).checked]));
  return {
    ...(checked as Pick<ApplicationForm, (typeof switches)[number]>),
    name: input("name").value,
    url: input("url").value,
    notificationName: input("notificationName").value,
    shareWith: session.value,
    icon,
    start: start.value as ApplicationForm["start"],
  };
}

/** "Español" for "es", so that everyone can recognise their own language. */
function ownName(id: string) {
  const name = new Intl.DisplayNames([id], { type: "language" }).of(id) ?? id;
  return name.charAt(0).toLocaleUpperCase(id) + name.slice(1);
}

async function refresh() {
  const before = presses;
  state = await asomo.state();
  find("menu-entry-row").hidden = state.menuEntry === undefined;
  document.documentElement.lang = state.language;
  for (const element of document.querySelectorAll<HTMLElement>("[data-text]")) {
    element.textContent = text(element.dataset.text ?? "");
  }
  // The user has changed something since. That change refreshes the page again.
  if (before !== presses) return;
  autostart.checked = state.autostart;
  menuEntry.checked = state.menuEntry ?? false;
  const options = state.languages.map((id) => new Option(ownName(id), id));
  language.replaceChildren(new Option(text("language_system"), ""), ...options);
  language.value = state.chosenLanguage ?? "";
}

form.addEventListener("input", ({ target }) => {
  if (target === input("name")) named = input("name").value !== "";
  if (target === input("url")) suggestName();
  edited();
});
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (saving || saveButton.hidden) return;
  const adding = selected === undefined;
  const waiting = next;
  edited();
  if (!input("url").value.trim()) {
    showMistake("url", text("error_url"));
    return;
  }
  saving = true;
  updateBar();
  const result = await asomo.save(read(), selected?.id);
  saving = false;
  if ("problem" in result) {
    if (!result.field) problem = result.problem;
    updateBar();
    if (result.field) showMistake(result.field, result.problem);
    return;
  }
  await refresh();
  // The user may have chosen where to go while it was being saved.
  const destination = next ?? waiting;
  select(result.id);
  if (adding) {
    find("added").textContent = text("added", selected?.name);
    showTop();
    focusItem(result.id);
  } else confirmSaved();
  destination?.();
});
find("show-general").addEventListener("click", () => {
  leave(() => {
    selected = undefined;
    showPanel("general");
    showList();
  });
});
autostart.addEventListener("change", async () => {
  presses++;
  const result = await asomo.setAutostart(autostart.checked);
  find("general-message").textContent = result?.problem ?? "";
  await refresh();
});
menuEntry.addEventListener("change", async () => {
  presses++;
  const result = await asomo.setMenuEntry(menuEntry.checked);
  find("general-message").textContent = result?.problem ?? "";
  await refresh();
});
language.addEventListener("change", async () => {
  presses++;
  const result = await asomo.setLanguage(language.value || undefined);
  await refresh();
  showList();
  find("general-message").textContent = result?.problem ?? "";
});
find("quit").addEventListener("click", () => asomo.quit());
find("add").addEventListener("click", () => leave(() => select()));
find("discard").addEventListener("click", () => {
  const destination = next;
  select(selected?.id ?? state.applications[0]?.id);
  destination?.();
});
find("open").addEventListener("click", () => selected && asomo.open(selected.id));
find("edit").addEventListener("click", () => {
  actions.hidePopover();
  details.hidden = false;
  showTop();
  input("name").focus();
  input("name").select();
});
find("fold").addEventListener("click", () => {
  details.hidden = true;
  more.focus();
});
find("site-icon").addEventListener("click", () => {
  icon = "site";
  draw(find<HTMLCanvasElement>("icon"));
  find("site-icon").hidden = true;
  edited();
  find("choose-icon").focus();
});
find("choose-icon").addEventListener("click", async () => {
  const chosen = await asomo.chooseIcon();
  if (!chosen) return;
  if ("problem" in chosen) {
    find("icon-help").textContent = chosen.problem;
    find("icon-help").classList.add("error");
    return;
  }
  icon = "chosen";
  draw(find<HTMLCanvasElement>("icon"), chosen.pixels);
  find("site-icon").hidden = false;
  edited();
});
find("remove").addEventListener("click", () => {
  actions.hidePopover();
  more.focus();
  const session = companions().length
    ? text("remove_keeps_session", list(companions()))
    : text("remove_erases_session");
  find("question").textContent = text("remove_question", selected?.name);
  find("consequence").textContent = hasUnsaved() ? `${session} ${text("remove_unsaved")}` : session;
  confirmation.showModal();
});
find("keep").addEventListener("click", () => confirmation.close());
find("confirm-remove").addEventListener("click", async () => {
  if (!selected || !confirmation.open) return;
  confirmation.close();
  const result = await asomo.remove(selected.id);
  if (result) {
    problem = result.problem;
    updateBar();
    return;
  }
  await refresh();
  const [first] = state.applications;
  select(first?.id);
  if (first) focusItem(first.id);
});

asomo.onChange(async () => {
  await refresh();
  const current = state.applications.find((application) => application.id === selected?.id);
  if (current && icon === "keep") draw(find<HTMLCanvasElement>("icon"), current.pixels);
  if (current && selected) {
    // A website may have been allowed to use these from its own window.
    for (const name of ["microphone", "camera"] as const) {
      if (current[name] === selected[name]) continue;
      input(name).checked = current[name];
      saved = { ...saved, [name]: current[name] };
    }
    const { running, microphone, camera } = current;
    selected = { ...selected, running, microphone, camera };
  }
  showTray();
  if (!form.hidden) updateBar();
  showList();
});
// The user may come back after installing what was missing.
window.addEventListener("focus", async () => {
  if (state.tray) return;
  state = await asomo.state();
  showTray();
});
asomo.onSelect((id) => {
  if (id !== selected?.id) leave(() => select(id));
});
window.addEventListener("beforeunload", (event) => {
  if (!hasUnsaved()) return;
  event.preventDefault();
  leave(() => window.close());
});

await refresh();
select(location.hash.slice(1) || state.applications[0]?.id);
