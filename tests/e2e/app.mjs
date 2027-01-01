// Starts the real application with local pages and lets the tests inspect it.
import { app, BrowserWindow, desktopCapturer, dialog, shell } from "electron";

// Electron would open a dialog, which nobody can answer here.
process.on("uncaughtException", (error) => {
  console.error(error);
  app.exit(70);
});

app.commandLine.appendSwitch("use-fake-device-for-media-stream");

const pixel =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
const visits = new Map();

app.on("session-created", (session) => {
  session.protocol.handle("https", async ({ url }) => {
    const { host, pathname } = new URL(url);
    if (pathname === "/slow.png") {
      await new Promise((resolve) => setTimeout(resolve, 500));
      return new Response(Buffer.from(pixel, "base64"), {
        headers: { "Content-Type": "image/png" },
      });
    }
    if (pathname === "/") visits.set(host, (visits.get(host) ?? 0) + 1);
    // Behaves like a network that is not ready at startup.
    if (host === "flaky.test" && visits.get(host) === 1) return Response.error();
    if (new URL(url).pathname === "/worker.js") {
      return new Response("", { headers: { "Content-Type": "text/javascript" } });
    }
    if (new URL(url).pathname === "/ask-microphone") {
      // Like the Teams recorder, it gives up when the permission is already denied.
      const script = `navigator.permissions.query({ name: "microphone" })
          .then(({ state }) => state === "denied"
            ? Promise.reject({ name: "denied" })
            : navigator.mediaDevices.getUserMedia({ audio: true }))
          .then(() => "allowed", ({ name }) => name)
          .then((result) => parent.postMessage(result, "*"))`;
      return new Response(`<script>${script}</script>`, {
        headers: { "Content-Type": "text/html" },
      });
    }
    return new Response(`<title>Local</title><h1>${new URL(url).host}</h1>`, {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  });
});

function find(id) {
  return BrowserWindow.getAllWindows().find((window) => window.getTitle().endsWith(`[${id}]`));
}

// The tests must not open the real browser.
const links = [];
shell.openExternal = async (url) => {
  links.push(url);
};

// Stands in for the system dialog. Sharing a page works without a real screen.
let dialogs = 0;
let choice = null;
desktopCapturer.getSources = async () => {
  dialogs++;
  if (!choice) throw new Error("cancelled");
  const { processId, routingId } = find(choice).webContents.mainFrame;
  return [{ id: `web-contents-media-stream://${processId}:${routingId}`, name: choice }];
};

// Stands in for the questions to the user, which are refused unless a test says otherwise.
const questions = [];
let answer = 1;
dialog.showMessageBox = async (_window, { message }) => {
  questions.push(message);
  // Without an answer, the question stays open.
  await new Promise((resolve) => answer !== null && setTimeout(resolve, 50));
  return { response: answer };
};

let chosenFile = null;
dialog.showErrorBox = (title) => console.error(`Error box: ${title}`);
dialog.showOpenDialog = async () => ({ filePaths: chosenFile ? [chosenFile] : [] });

const settingsPage = () =>
  BrowserWindow.getAllWindows().find((it) => it.webContents.getURL().startsWith("asomo:"));

const commands = {
  chooseFile: (path) => {
    chosenFile = path;
  },
  settings: (code) => settingsPage()?.webContents.executeJavaScript(code, true) ?? null,
  settingsOpen: () => settingsPage() !== undefined,
  closeSettings: () => settingsPage().close(),
  visits: (host) => visits.get(host) ?? 0,
  // A real crash waits for the core dump of the system, which can take minutes.
  crash: (id) => void process.kill(find(id).webContents.getOSProcessId(), "SIGKILL"),
  dialogs: () => dialogs,
  questions: () => questions,
  answerQuestions: (button) => {
    answer = button;
  },
  chooseScreen: (id) => {
    choice = id;
  },
  links: () => links,
  isVisible: (id) => find(id)?.isVisible() ?? null,
  // Without a compositor, windows do not take the focus from each other.
  blur: (id) => find(id).blur(),
  pressClose: (id) => find(id).close(),
  navigate: (id, url) => find(id).loadURL(url),
  evaluate: (id, code) => find(id).webContents.executeJavaScript(code, true),
};

process.on("message", async ({ call, name, args }) => {
  try {
    process.send({ call, value: await commands[name](...args) });
  } catch (error) {
    process.send({ call, error: String(error) });
  }
});

await import("../../dist/main.js");
