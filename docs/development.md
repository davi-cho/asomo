# Desarrollo

## Preparar el entorno

Con Node.js 24 o superior, desde la raíz del clon:

```bash
npx --yes pnpm@12.30.1 install --frozen-lockfile
node --run check
```

La instalación configura los hooks de Git con Lefthook.

| Orden                 | Qué hace                                                                        |
| --------------------- | ------------------------------------------------------------------------------- |
| `node --run check`    | Secretos, formato, documentación, tipos y pruebas rápidas. No necesita Electron |
| `node --run test:e2e` | Compila y prueba la aplicación real                                             |
| `node --run format`   | Aplica las correcciones seguras de Biome                                        |
| `node --run menu`     | Compila y añade Asomo al menú de aplicaciones. Con `-- --remove`, lo quita      |
| `node --run package`  | Compila y crea el AppImage y el `.deb` en `release/`                            |

## Pruebas

**De extremo a extremo** (`tests/e2e/`). Son las principales. Arrancan Asomo con Electron en modo headless, sin abrir ventanas en tu escritorio. Un bus D-Bus privado simula la bandeja y los avisos, un `hyprctl` falso informa de los espacios de trabajo y las páginas son locales. Necesitan `dbus-daemon` y `libnotify`. Cubren la bandeja, los cierres, las sesiones, los permisos, los avisos y los backends.

**Rápidas** (`*.test.ts`). Cubren las reglas del núcleo, los errores de configuración y los enlaces de la documentación.

El modo headless no comprueba el foco ni dónde coloca la ventana un compositor real. Eso y los servicios reales se prueban a mano, con perfiles temporales. Anota el resultado en [lo aprendido](learnings.md).

### Escritorios reales

`tests/desktop/` crea con Vagrant y libvirt máquinas con KDE Plasma (`kde`), GNOME (`gnome`) y Ubuntu 24.04 (`ubuntu`) que entran solas en la sesión. Ocupan hasta 7 GB cada una. Dentro no hay Node.js, así que compila antes en tu equipo.

```bash
node --run build
cd tests/desktop
vagrant up kde
```

Ábrela con `virt-manager` y ejecuta `bash ~/asomo/scripts/launch.sh` en su terminal. Para GNOME, cambia `kde` por `gnome`. Tiene instalada la extensión de los iconos, sin activar: `gnome-extensions enable ubuntu-appindicators@ubuntu.com`. Tras cada cambio, compila y usa `vagrant rsync kde`. `vagrant halt kde` la apaga y `vagrant destroy kde` la borra. No inicies sesión con cuentas reales.

## Crear los paquetes

```bash
node --run package
```

electron-builder descarga su propia copia de Electron y crea en `release/` el AppImage y el `.deb`. Se configura en `electron-builder.config.mjs`. El `.deb` necesita `ar`, del paquete `binutils`. En Arch y derivadas, también `libxcrypt-compat`.

Las pruebas de extremo a extremo no usan estos archivos, así que ábrelos en las máquinas de `tests/desktop/` antes de publicarlos. La de Ubuntu (`ubuntu`) conserva el bloqueo que impide abrir el AppImage.

## Publicar una versión

GitHub ejecuta las comprobaciones y crea los paquetes en cada cambio de `main` y en cada pull request (`.github/workflows/`). Los paquetes se descargan desde la página de la ejecución durante siete días.

1. Cambia `version` en `package.json` y haz commit.
2. Crea la etiqueta con el mismo número y súbela: `git tag v0.1.0` y `git push origin main v0.1.0`.
3. GitHub repite las comprobaciones y prepara un borrador de la versión con los dos paquetes.
4. Prueba esos paquetes en escritorios reales, revisa las notas y publica el borrador.
5. Actualiza el paquete de Arch: cambia `pkgver` en `packaging/aur/PKGBUILD`, ejecuta `updpkgsums` y `makepkg`, y guarda el resultado de `makepkg --printsrcinfo` en `.SRCINFO`.

El paquete de Arch, `asomo-bin`, instala los archivos del `.deb` publicado. Todavía no está en AUR.

## Hacer un cambio

1. Define el comportamiento esperado y qué ocurre si falta una capacidad del escritorio.
2. Añade una prueba de extremo a extremo si cambia lo que ve el usuario. Al corregir un fallo, reprodúcelo primero.
3. Evita interfaces y opciones para lo que todavía no se necesita. El núcleo no puede importar Electron ni módulos de escritorio, y Biome lo comprueba.
4. Actualiza la documentación afectada. Si la decisión es difícil de revertir, regístrala en [decisiones](decisions/index.md).
5. Ejecuta `node --run check` y `node --run test:e2e`, y revisa el diff.
6. Haz commits pequeños en inglés con Conventional Commits, por ejemplo `fix(tray): keep windows reachable`.

Al cambiar dependencias, versiona `pnpm-lock.yaml` y ejecuta `pnpm audit`. La excepción de KaTeX en `pnpm-workspace.yaml` corrige una dependencia transitiva de markdownlint.

## Seguridad

- Trata cada web como contenido no confiable. Mantén el aislamiento de contexto y la zona de pruebas de Chromium.
- No subas sesiones, credenciales, capturas de D-Bus ni mensajes. Secretlint revisa los patrones conocidos, pero no detecta todo.
- Si se publica una credencial real, revócala y sustitúyela.

[Volver al proyecto](../README.es.md)
