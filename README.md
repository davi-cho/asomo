# Asomo

English · [Español](README.es.md)

Asomo turns websites such as Teams, Outlook or Gmail into applications that minimize to the system tray. Each one has its own window, icon and notifications. With [several sessions](docs/configuration.md#varias-sesiones) you can open the same website with different accounts.

**Prototype for Linux.** It is tested on Hyprland, KDE Plasma and GNOME. Other desktops use the same generic mode as KDE and have not been tested yet.

![OpenStreetMap opened with Asomo on Ubuntu, with the menu of its icon and the icons of two more websites in the top bar](docs/images/website.webp)

![Website settings in Asomo with notices and permissions](docs/images/settings.png)

## Install

Download the package for your distribution from [Releases](https://github.com/davi-cho/asomo/releases). You can also [build it yourself](docs/development.md#crear-los-paquetes).

- **Ubuntu and Debian:** `sudo apt install ./Asomo-amd64.deb`. It appears in the application menu.
- **Other distributions:** make `Asomo-x86_64.AppImage` executable and open it. Once you have added a website, you can add Asomo to the application menu from **General**. To update, replace the file. If you move it, open it once and it will fix its own shortcuts.

On Ubuntu 24.04 and later, use the `.deb`. By default, the system blocks the sandbox that keeps websites apart from the rest of the computer, and only an installed package can ask for permission. Without that sandbox, Asomo does not open.

## Run from source

You need Node.js 24 or later, Bash and a graphical session.

```bash
npx --yes pnpm@12.30.1 install --frozen-lockfile
node --run start
```

The first time, the settings open so that you can add a website.

To open it without a terminal, add it to the application menu from **General**. If you move the folder, turn that option off and on again.

Asomo uses `electron44` if it is installed. Otherwise, the npm package downloads and verifies its own copy the first time. Set `ASOMO_ELECTRON` to use another executable.

## Use

In **Settings**, select a website in the sidebar and click **Open** or **Show**. Use the **⋯** menu in the header to change the name, address or icon, or to remove the website from Asomo.

| Action                   | Result                                                           |
| ------------------------ | ---------------------------------------------------------------- |
| Open Asomo               | Show the settings, even if it was already running                |
| Left click on the icon   | Show or hide the window. If it is covered, bring it to the front |
| Close the window         | Hide it and keep the icon, unless you configure it otherwise     |
| Right click → Mute       | Turn notifications off or on. The red dot keeps working          |
| Right click → Reload     | Load the website again                                           |
| Right click → Settings…  | Add, change or remove websites                                   |
| Right click → Close      | Close the application and remove its icon                        |
| Right click → Quit Asomo | Close every application                                          |
| Click on a notification  | Show the window that sent it                                     |

**On GNOME**, the icons need the [AppIndicator](https://extensions.gnome.org/extension/615/appindicator-support/) extension, which Ubuntu already includes. With it, a click opens the menu and a double click shows or hides the window. If a window is already open, the launcher focuses it. To reach the settings, right click on the launcher.

Without a tray, windows open visible and close normally. Asomo quits when the last one closes.

## Limitations

- Sharing the screen needs Wayland. It does not share the sound of the computer.
- Links that open another window go to the default browser, which uses its own sessions. Signing in through a pop-up window may fail.
- Camera, microphone, screen and downloads are [turned on for each application](docs/configuration.md#permisos). Recording clips in Teams works. Real calls have not been tested yet.
- Only the notifications requested by the page arrive. Those created by a service worker on its own are lost, and the mail ones from Outlook are [not solved](docs/learnings.md#avisos-de-outlook).
- The look of the windows is changed by editing files.

## Documentation

The rest of the documentation is in Spanish.

- [Configuration](docs/configuration.md): applications, sessions and preferences.
- [Architecture](docs/architecture.md): parts, window rules and desktops.
- [Development](docs/development.md): set up, test and commit.
- [Learnings](docs/learnings.md): tests done and open problems.
- [Decisions](docs/decisions/index.md): why each option was chosen.

## License

[MIT](LICENSE)
