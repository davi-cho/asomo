# Asomo

[English](README.md) · Español

Asomo convierte webs como Teams, Outlook o Gmail en aplicaciones que se minimizan a la bandeja del escritorio. Cada una tiene su ventana, su icono y sus avisos. Con [varias sesiones](docs/configuration.md#varias-sesiones) puedes abrir la misma web con cuentas distintas.

**Prototipo para Linux.** Se prueba en Hyprland, KDE Plasma y GNOME. Los demás escritorios usan el mismo modo genérico que KDE, sin probar todavía.

![OpenStreetMap abierto con Asomo en Ubuntu, con el menú de su icono y los iconos de otras dos webs en la barra superior](docs/images/website.webp)

![Configuración de una web en Asomo con sus avisos y permisos](docs/images/settings-es.png)

## Instalar

Descarga el paquete de tu distribución desde [Releases](https://github.com/davi-cho/asomo/releases). También puedes [crearlo tú](docs/development.md#crear-los-paquetes).

- **Ubuntu y Debian:** `sudo apt install ./Asomo-amd64.deb`. Aparece en el menú de aplicaciones.
- **Otras distribuciones:** permite que se ejecute `Asomo-x86_64.AppImage` y ábrelo. Cuando hayas añadido una web, en **General** puedes ponerlo en el menú de aplicaciones. Para actualizar, sustituye el archivo. Si lo mueves, ábrelo una vez y corregirá sus accesos.

En Ubuntu 24.04 y posteriores usa el `.deb`. El sistema bloquea por defecto el aislamiento que separa las webs del resto del equipo, y solo un paquete instalado puede pedir permiso. Sin ese aislamiento, Asomo no se abre.

## Ejecutar desde el código

Necesitas Node.js 24 o superior, Bash y una sesión gráfica.

```bash
npx --yes pnpm@12.30.1 install --frozen-lockfile
node --run start
```

La primera vez se abre la configuración para que añadas una web.

Para abrirlo sin terminal, ponlo en el menú de aplicaciones desde **General**. Si mueves la carpeta, desactívalo y vuelve a activarlo.

Asomo usa `electron44` si está instalado. Si no, el paquete npm descarga y verifica su propia copia la primera vez. `ASOMO_ELECTRON` permite indicar otro ejecutable.

## Usar

En **Configuración**, selecciona una web en la barra lateral y pulsa **Abrir** o **Mostrar**. En el menú **⋯** de la cabecera puedes cambiar el nombre, la dirección y el icono, o quitar la web de Asomo.

| Acción                        | Resultado                                                         |
| ----------------------------- | ----------------------------------------------------------------- |
| Abrir Asomo                   | Mostrar la configuración, también si ya estaba abierto            |
| Clic izquierdo en el icono    | Mostrar u ocultar la ventana. Si está tapada, traerla delante     |
| Cerrar la ventana             | Ocultarla y conservar el icono, salvo que configures lo contrario |
| Clic derecho → Silenciar      | Quitar o devolver los avisos. El punto rojo sigue funcionando     |
| Clic derecho → Recargar       | Volver a cargar la web                                            |
| Clic derecho → Configuración… | Añadir, cambiar o quitar webs                                     |
| Clic derecho → Cerrar         | Cerrar la aplicación y retirar su icono                           |
| Clic derecho → Salir de Asomo | Cerrar todas las aplicaciones                                     |
| Clic en un aviso              | Mostrar la ventana que lo envió                                   |

**En GNOME**, los iconos necesitan la extensión [AppIndicator](https://extensions.gnome.org/extension/615/appindicator-support/), que Ubuntu ya incluye. Con ella, un clic abre el menú y el doble clic muestra u oculta la ventana. Si ya hay una ventana abierta, el lanzador la enfoca. Para llegar a la configuración, usa el clic derecho en él.

Sin bandeja, las ventanas se abren visibles y se cierran normalmente. Asomo termina al cerrar la última.

## Limitaciones

- Compartir pantalla necesita Wayland. No comparte el sonido del equipo.
- Los enlaces que abren otra ventana van al navegador predeterminado, que usa sus propias sesiones. Los inicios de sesión en una ventana emergente pueden fallar.
- Cámara, micrófono, pantalla y descargas se [activan por aplicación](docs/configuration.md#permisos). Grabar clips en Teams funciona. Faltan pruebas con llamadas reales.
- Solo llegan los avisos que pide la página. Los que crea un service worker por su cuenta se pierden y los de correo de Outlook están [sin resolver](docs/learnings.md#avisos-de-outlook).
- El aspecto de las ventanas se cambia editando archivos.

## Documentación

- [Configuración](docs/configuration.md): aplicaciones, sesiones y preferencias.
- [Arquitectura](docs/architecture.md): piezas, reglas de ventana y escritorios.
- [Desarrollo](docs/development.md): preparar el entorno, probar y hacer commits.
- [Lo aprendido](docs/learnings.md): pruebas realizadas y problemas abiertos.
- [Decisiones](docs/decisions/index.md): por qué se eligió cada opción.

## Licencia

[MIT](LICENSE)
