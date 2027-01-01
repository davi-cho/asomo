import { readdirSync, readFileSync } from "node:fs";
import { parse } from "smol-toml";

/** The entry of the .deb, with the same texts as the one that the settings create. */
const entry = {};
const settings = { Exec: "/opt/Asomo/asomo" };
for (const file of readdirSync("locales")) {
  const language = file.slice(0, -".toml".length);
  const texts = parse(readFileSync(`locales/${file}`, "utf8"));
  // The entry without a language is for everyone else.
  const suffix = language === "en" ? "" : `[${language}]`;
  entry[`GenericName${suffix}`] = texts.menu_generic_name;
  entry[`Comment${suffix}`] = texts.menu_comment;
  entry[`Keywords${suffix}`] = texts.menu_keywords;
  settings[`Name${suffix}`] = texts.settings;
}

export default {
  appId: "asomo",
  productName: "Asomo",
  directories: { output: "release" },
  // Without this, it prepares automatic updates when the clone comes from GitHub.
  publish: null,
  files: ["dist", "locales", "ui", "package.json", "LICENSE"],
  linux: {
    target: ["AppImage", "deb"],
    category: "Network",
    icon: "ui/icon.svg",
    executableName: "asomo",
    syncDesktopName: true,
    synopsis: entry.GenericName,
    description: entry.Comment,
    // Without the version, updating means replacing the file.
    // biome-ignore lint/suspicious/noTemplateCurlyInString: electron-builder fills it in.
    artifactName: "${productName}-${arch}.${ext}",
    desktop: {
      entry: { ...entry, SingleMainWindow: "true", Actions: "settings;" },
      desktopActions: { settings },
    },
  },
  deb: {
    // The default list lacks the last two. It also recommends a library that Asomo does not use.
    depends: [
      "libgtk-3-0",
      "libnotify4",
      "libnss3",
      "libxss1",
      "libxtst6",
      "xdg-utils",
      "libatspi2.0-0",
      "libuuid1",
      "libsecret-1-0",
      "libgbm1",
      "libasound2t64 | libasound2",
    ],
    recommends: [],
  },
  // The default one needs libfuse2, which current distributions no longer include.
  toolsets: { appimage: "1.0.3" },
  electronFuses: {
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    onlyLoadAppFromAsar: true,
  },
};
