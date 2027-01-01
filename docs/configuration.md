# Configuración por aplicación

El lector busca `$XDG_CONFIG_HOME/asomo/`. Si la variable está vacía o contiene una ruta relativa, utiliza `~/.config/asomo/`. También admite una carpeta explícita para las pruebas. Si no hay ninguna configuración, crea una vacía.

## Ventana de configuración

Se abre al abrir Asomo, aunque ya esté en marcha, y con **Configuración…** en el menú de cualquier icono. No aparece cuando Asomo se inicia con el equipo. Pulsa **Añadir web** para escribir la dirección. Asomo sugiere un nombre que puedes cambiar.

Elige una web en la barra lateral para ver sus ajustes. El botón de la cabecera dice **Abrir** si está cerrada o **Mostrar** si ya está en ejecución. En el menú **⋯** puedes elegir **Editar web…** para cambiar el nombre, la dirección o el icono, o **Quitar de Asomo…** para eliminarla. Antes de quitarla, Asomo te pide confirmación y te indica qué pasará con tu sesión.

En **Cuenta** eliges si una web tiene su propia sesión, que es lo habitual, o usa la misma que otra. Los archivos llaman perfil a la sesión.

Escribe en los mismos archivos que se describen aquí y conserva los comentarios y las opciones que no muestra. Los cambios se aplican al guardar: la web cambiada se cierra y se vuelve a cargar, y las demás no se tocan. Si solo cambia lo que hace al iniciar Asomo, no se recarga. Las imágenes elegidas se copian a `icons/`.

Si pasas a otra web o cierras la ventana con cambios sin guardar, pregunta antes qué hacer con ellos. **Salir de Asomo** los descarta.

Al quitar una web se borran su archivo, la copia de su icono y su sesión, con todos los datos guardados. La sesión se conserva si otra web también la usa. Ocurre lo mismo con la sesión anterior cuando una web pasa a usar otra.

**General** permite iniciar Asomo al encender el equipo, en cuanto entras en tu usuario. Crea `~/.config/autostart/asomo.desktop`, que leen los escritorios habituales. Si mueves la carpeta de Asomo, desactívalo y vuelve a activarlo. Los paquetes corrigen la ruta al abrirse. Ese inicio usa la opción `--background`: no muestra la configuración y, si ninguna web debe abrirse, termina. Si prefieres iniciarlo desde tu compositor, ejecuta `bash scripts/launch.sh --background` tras compilar.

También permite mostrar Asomo en el menú de aplicaciones. Crea `~/.local/share/applications/asomo.desktop` y copia su icono a `~/.local/share/asomo/`. Al desactivarlo, borra ambos. Con el `.deb` la opción no aparece, porque el paquete ya lo pone en el menú.

Los cambios hechos a mano en los archivos se aplican al reiniciar Asomo.

## Archivos de ejemplo

El [conjunto de ejemplo](../examples/config) se usa directamente en las pruebas. Teams y Outlook comparten el perfil de trabajo. Teams solicita arrancar oculto y Outlook hereda el inicio visible.

| Archivo                                                   | Contenido                                                                        |
| --------------------------------------------------------- | -------------------------------------------------------------------------------- |
| [config.toml](../examples/config/config.toml)             | Preferencias generales y valores de ventana en `[defaults]`                      |
| [profiles.toml](../examples/config/profiles.toml)         | Una sección por perfil, por ejemplo `[profiles.work]`, con `persistent` booleano |
| [apps/teams.toml](../examples/config/apps/teams.toml)     | Aplicación con preferencias propias                                              |
| [apps/outlook.toml](../examples/config/apps/outlook.toml) | Aplicación que hereda las preferencias generales                                 |

Se requieren ambos archivos generales y el directorio `apps/`, que puede estar vacío. Para añadir una aplicación, crea un archivo regular con extensión `.toml` directamente en ese directorio. La identidad viene de `app.id` y se conserva al renombrar el archivo.

## Una aplicación mínima

```toml
[app]
id = "outlook"
name = "Outlook"
url = "https://outlook.cloud.microsoft"

[profile]
name = "work"
```

Usa identificadores de aplicación únicos y nombres de perfil que comiencen por una letra minúscula ASCII y solo contengan letras minúsculas ASCII, dígitos, guiones o guiones bajos. El perfil debe existir. Las URL deben usar HTTPS sin usuario ni contraseña. Evita incluir datos de sesión o credenciales en las rutas y parámetros.

## Varias sesiones

Un perfil es una sesión del navegador. Las aplicaciones con el mismo perfil comparten cuenta y las de perfiles distintos quedan aisladas. Para abrir un segundo Teams, añade otro perfil a `profiles.toml`.

```toml
[profiles.client]
persistent = true
```

Después crea `apps/teams-client.toml` con otra identidad y ese perfil.

```toml
[app]
id = "teams-client"
name = "Teams · Cliente"
url = "https://teams.cloud.microsoft"

[profile]
name = "client"
```

Cada una tendrá su ventana y su icono. El nombre aparece en la bandeja, y puedes [elegir otra imagen](#iconos-de-la-bandeja) para distinguirlas. El aislamiento está probado con páginas locales y con dos Teams reales.

## Preferencias

Los ajustes de `[window]` prevalecen sobre `[defaults]`, incluso si el valor individual es `false`. Si ambos omiten una opción, se aplican los valores siguientes.

| Opción         | Valor inicial | Valores admitidos    |
| -------------- | ------------- | -------------------- |
| `start_hidden` | `false`       | `true`, `false`      |
| `close_action` | `"hide"`      | `"hide"`, `"close"`  |
| `decoration`   | `"native"`    | `"native"`, `"none"` |

Además, cada aplicación admite `autostart = false` en su sección `[window]` para que no se abra al iniciar Asomo. Se abre después desde la ventana de configuración.

Cada aplicación tiene la bandeja activada por defecto. Con `enabled = false` en `[tray]`, se fuerza el inicio visible y el cierre normal. Si la bandeja está configurada pero deja de funcionar, se aplican las [reglas de ventana](architecture.md#reglas-de-ventana).

La sección opcional `[desktop]` de `config.toml` elige cómo se integra Asomo con el escritorio.

| `backend`    | Comportamiento                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------ |
| `"auto"`     | Valor inicial. Detecta Hyprland y GNOME, y usa el modo genérico en los demás casos               |
| `"hyprland"` | Consulta siempre `hyprctl`. Si falla, trata la ventana como si estuviera en el escritorio activo |
| `"generic"`  | Oculta la ventana si tiene el foco. Si no, la trae delante, aunque esté en otro escritorio       |

La persistencia se aplica mediante particiones de Electron. Las sesiones reales se conservaron al reiniciar. Falta comprobar qué ocurre cuando caducan.

## Idioma

Los menús, ventanas y avisos propios de Asomo usan el idioma del sistema, o inglés si no está traducido. Se puede elegir otro en **General**, y se aplica al momento. También puedes añadir `language` al principio de `config.toml`, antes de cualquier sección.

```toml
language = "es"
```

Hay español (`es`) e inglés (`en`). El idioma de cada web se elige en la propia web.

Para añadir uno, copia `locales/en.toml` con el código del idioma, por ejemplo `locales/fr.toml`, y traduce los textos. No hace falta cambiar el código. Los textos que falten aparecen en inglés, y las pruebas avisan de ellos.

## Iconos de la bandeja

Sin configurar nada, cada aplicación muestra el icono de su web. Hasta que carga, o si no tiene, aparece un dibujo generado a partir de `app.id`. Para usar otra imagen, por ejemplo para distinguir dos cuentas, indícala en `[tray]`.

```toml
[tray]
icon = "../icons/mail.png"
```

Admite una ruta relativa al archivo TOML, una ruta absoluta o una URL HTTPS sin redirecciones. Puede ser PNG, JPG, WebP, SVG o ICO, de hasta 2 MB. Si no se puede cargar, se conserva el dibujo y la terminal indica el motivo. Los ejemplos descargan sus iconos de servidores de Microsoft al arrancar.

## Notificaciones e indicador

Los tres ajustes están desactivados por defecto. Los ejemplos de Teams y Outlook activan los tres.

```toml
[notifications]
desktop = true
restore_on_click = true
title_badge = true
```

Con `desktop`, la página principal puede enviar avisos al escritorio mientras la ventana siga abierta, incluso oculta. Debe coincidir con el origen de `app.url` (esquema, dominio y puerto). Las páginas de otros dominios y los trabajadores en segundo plano sin ventana quedan fuera.

Con `desktop` y `restore_on_click`, al pulsar un aviso creado por la página mediante `new Notification()`, Asomo muestra su ventana y solicita el foco. En Hyprland intenta traerla al escritorio activo. La aplicación web decide qué mensaje abrir. Si desactivas `restore_on_click`, la web sigue recibiendo el clic.

Los avisos llegan a nombre de `asomo`. Para que muestren otro, añade `app_name` a la misma sección.

```toml
[notifications]
desktop = true
app_name = "WhatsApp Business"
```

Con `app_name`, Asomo envía los avisos de la página directamente al escritorio. La imagen del aviso puede faltar si su servidor no permite leerla desde la página. Los avisos de descargas siguen a nombre de `asomo`.

Si `desktop` está activado, el menú del icono permite silenciar los avisos de la aplicación hasta que los reactives o cierres Asomo. La web no lo sabe, así que no pide activar los avisos. Los sonidos que reproduce la propia web se siguen oyendo.

Con `title_badge`, Asomo añade un punto rojo al icono cuando el título de la página comienza por un contador positivo como `(3)` o `(99+)`. El punto desaparece al quitar el prefijo o bajar a cero. Si la web usa otro formato, el indicador puede faltar. Consulta [qué avisos llegan](learnings.md#avisos).

## Permisos

Todos los permisos están desactivados por defecto. El ejemplo de Teams permite todos. El de Outlook solo permite las descargas.

```toml
[permissions]
microphone = true
camera = true
screen = true
downloads = true
```

Cada opción admite `true` o `false`. Con el micrófono o la cámara activados, Asomo no vuelve a preguntar, así que actívalos solo en webs de confianza. Una llamada con vídeo necesita ambos dispositivos.

Si una web visible pide el micrófono o la cámara y están desactivados, Asomo ofrece activarlos. Al aceptar, lo guarda en el archivo de la aplicación y la web continúa sin recargarse. Al rechazar, no vuelve a preguntar hasta que la página se cargue de nuevo. Algunas webs consultan antes el permiso y, si está desactivado, no llegan a pedirlo. En ese caso hay que activarlo en la configuración.

Los permisos solo se aplican mientras la ventana está en el origen de `app.url`. El micrófono, la cámara y la pantalla valen también para las páginas de otros dominios incrustadas a las que la aplicación ceda el dispositivo. Por ejemplo, Teams graba los clips en una página de SharePoint. Todavía no se pueden filtrar esos dominios.

Con `screen`, la web puede pedir compartir la pantalla. El diálogo del sistema pregunta cada vez qué pantalla o ventana compartir, y cancelarlo no comparte nada. Necesita Wayland, PipeWire y el portal de tu escritorio, por ejemplo `xdg-desktop-portal-hyprland`. El sonido del equipo no se comparte.

Con `clipboard = true`, la web puede leer el portapapeles, por ejemplo con un botón «Pegar». Pegar con el teclado no lo necesita. Actívalo solo donde haga falta: la web podría leer cualquier cosa que hayas copiado, como una contraseña. Las páginas incrustadas de otros dominios no lo reciben.

Si una web pide algo bloqueado, la terminal lo indica una vez con una línea que empieza por `Blocked` y, si existe, el nombre de la opción.

Las descargas van a la carpeta de descargas del sistema, sin reemplazar archivos existentes. Al terminar llega un aviso y, al pulsarlo, se abre la carpeta. Los archivos adjuntos se pueden subir siempre.

La pantalla completa, copiar al portapapeles, mantener la pantalla encendida y conservar el almacenamiento de la web están permitidos sin configurar nada.

## Barra de título

Con `native`, Electron solicita el marco estándar. El escritorio decide qué controles muestra. En Hyprland puede no aparecer la X. Para pedir una ventana sin marco solo en Teams, añade esta opción a la sección `[window]` existente de `apps/teams.toml`.

```toml
[window]
decoration = "none"
```

Para aplicarlo a todas las aplicaciones, cambia `decoration` en `[defaults]` de `config.toml`. Reinicia Asomo para aplicar los cambios. Ambos modos respetan `close_action` cuando Electron recibe una solicitud de cierre. Usa el atajo de cierre de tu escritorio o el menú de la bandeja si no hay barra. Los menús «Cerrar» y «Recargar» actúan siempre, aunque la web tenga cambios sin guardar o una llamada en curso.

## Ejecución normal

`node --run start` compila y abre todas las aplicaciones registradas. Para leer otra carpeta, define `ASOMO_CONFIG_DIR`. Cambiar esta variable solo cambia la ruta de los TOML. Las particiones se identifican por nombre de perfil dentro de la misma instalación de Asomo.

Asomo guarda los datos de Electron en `$XDG_DATA_HOME/asomo/electron/` o, por defecto, `~/.local/share/asomo/electron/`. Las aplicaciones del mismo perfil comparten sesión. Con `persistent = false` la partición se mantiene en memoria. Para probar algo sin tocar tus webs, define `XDG_CONFIG_HOME` y `XDG_DATA_HOME` con carpetas temporales.

Asomo confirma cada icono por separado antes de permitir el inicio oculto. El menú «Cerrar» cierra la ventana y retira ese icono incluso con `close_action = "hide"`. Cerrar la última aplicación termina Asomo.

## Errores de carga

Si una web no carga al arrancar, por ejemplo porque aún no hay red, Asomo lo intenta de nuevo a los 2 segundos y va espaciando los intentos hasta uno por minuto. También la vuelve a cargar si su proceso se cierra de forma inesperada.

Una opción desconocida, un tipo incorrecto, una referencia de perfil inexistente o una identidad duplicada interrumpen la carga completa. El error identifica el archivo y, en los fallos de validación, el campo o sección correspondiente. Si falta un archivo, revisa la ruta indicada.

[Volver al proyecto](../README.es.md)
