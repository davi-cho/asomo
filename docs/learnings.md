# Lo aprendido

Resultados que explican el diseño actual y problemas abiertos. Salvo que se indique otra fecha, las pruebas son del 23 de diciembre de 2026 en CachyOS con Hyprland 0.57, Noctalia 5.8, Chromium 159 y Electron 44.11.2.

## Bandeja

- **Un icono nativo por proceso no basta.** Noctalia [descarta como duplicados](https://github.com/noctalia-dev/noctalia/blob/v5.8.0/src/dbus/tray/tray_service.cpp#L1811) los iconos con el mismo PID y ruta. Asomo publica cada uno en su propia ruta y conexión D-Bus.
- **La bandeja puede consultar un icono mientras se cierra.** `dbus-next` lanza una excepción al responder por una conexión que se está cerrando, y eso podía cerrar Asomo. Lo descubrieron las pruebas de extremo a extremo el 29 de diciembre.
- **Que el icono esté registrado no garantiza que se vea.** El usuario puede tenerlo oculto en su barra.
- **Los iconos de las webs no suelen ser PNG.** El 30 de diciembre, WhatsApp usaba WebP, y USGS e IGN, un ICO sin PNG dentro, que `nativeImage` no lee en Linux. Algunos, como el de GitHub, son negros y apenas se ven en una barra oscura.

## KDE Plasma

Probado el 31 de diciembre de 2026 con Plasma 6.3 en una [máquina virtual](development.md#escritorios-reales), con páginas locales. Funcionaron en Wayland la bandeja y su menú, los avisos y su clic, el punto rojo, las descargas, los enlaces externos, compartir pantalla, el inicio automático, los escritorios virtuales y reiniciar la barra. En X11 se probaron la bandeja, su menú y el bloqueo de compartir pantalla.

- **Pedir el foco no basta para traer una ventana.** En Wayland, KDE solo marca su botón en la barra de tareas. Ocultarla y mostrarla de nuevo sí funciona, y conserva si estaba maximizada.
- **El menú de la bandeja quita el foco a la ventana** y lo devuelve justo después de avisar de la opción elegida. Por eso se espera un momento antes de decidir.
- **Ocultar una ventana con un diálogo abierto deja el diálogo suelto** detrás de las demás. Asomo no la oculta mientras pregunta algo.
- **El diálogo para compartir pantalla ofrece recordar la elección**, pero volvió a preguntar cada vez.
- **Los avisos sin nombre propio interpretan el formato HTML del texto.** Los envía Electron. Con `app_name`, Asomo lo escapa.
- **KDE solo relee el menú de aplicaciones cuando cambia la carpeta.** Si se reescribe `asomo.desktop` por dentro, sigue usando la orden anterior. Asomo sustituye el archivo por uno nuevo.

## GNOME

Probado el 31 de diciembre de 2026 con GNOME 48 en Wayland y una [máquina virtual](development.md#escritorios-reales), con páginas locales. Con la extensión AppIndicator funcionaron los iconos y su menú, los avisos y su clic, el punto rojo, las descargas, los enlaces externos, compartir pantalla, el micrófono, el inicio automático y los escritorios virtuales. Sin ella, las webs se abren como ventanas normales.

- **La extensión escribe los iconos registrados de otra forma**, `:1.93@/ruta` en lugar de `:1.93/ruta`. Asomo no se reconocía, abría las ventanas a la vista y se registraba de nuevo cada 3 segundos.
- **Electron agranda la ventana cada vez que se oculta y se muestra.** Suma la sombra que dibuja, unos 44 píxeles, hasta que GNOME la maximiza. Se reproduce con un programa mínimo, sin Asomo. `src/electron/keep-size.ts` lo mide y lo descuenta. La primera vez se ve el ajuste.
- **GNOME puede recordar un tamaño distinto del que informa Electron** y aplicarlo al cambiar el foco. Se evita cambiando el tamaño de verdad, aunque sea un píxel.
- **El lanzador enfoca la ventana abierta** en lugar de ejecutar la orden otra vez. Por eso la entrada del menú ofrece «Configuración…».
- **Una ventana que se oculta maximizada puede restaurarse medio fuera de la pantalla.** En Wayland, la aplicación no elige su posición.

## Motor

- **Chromium externo no permite cancelar el cierre de la ventana.** Por eso Asomo usa ventanas propias.
- **Electron consumió menos que Qt WebEngine.** Con Teams y Outlook en la pantalla de autenticación, unos 355 MiB frente a 1.100 MiB de PSS, en dos ejecuciones por motor. Falta medir sesiones iniciadas.
- **Microsoft no incluye Electron** entre los [navegadores compatibles con Teams](https://learn.microsoft.com/en-us/microsoftteams/teams-client-system-requirements). WebRTC funcionó con dispositivos simulados y, el 30 de diciembre, grabar un clip funcionó con cámara y micrófono reales. Compartir pantalla desde Teams también funcionó ese día con el diálogo real de Hyprland.
- **El permiso de pantalla llega como `media` sin tipos.** La captura antigua, con `chromeMediaSource`, llega igual y no pasa por el selector de Electron. En Wayland la detiene el portal del sistema. En X11 nada la detendría, así que allí compartir pantalla está bloqueado.
- **Teams graba los clips en una página incrustada de SharePoint.** Esa página consulta el permiso y, si está denegado, se rinde sin llegar a pedirlo. Por eso el micrófono y la cámara valen también para las páginas incrustadas.
- **La ubicación y la inactividad no funcionan en Electron.** El 30 de diciembre, con el permiso concedido, la ubicación agotó el tiempo de espera sin GeoClue instalado. En Hyprland, Electron midió 0 segundos de inactividad mientras `hypridle` sí la detectaba, y una web creería que el usuario siempre está activo. Por eso no tienen opción.
- **Una página puede cancelar su cierre sin que se vea.** Si usa `beforeunload`, Electron no pregunta y la ventana sigue abierta. Asomo cierra igualmente.
- **Una ventana que nace oculta se cree visible** salvo con `paintWhenInitiallyHidden: false`. Una página oculta tampoco termina `Image.decode()`, así que las imágenes de los avisos se leen con `onload`.

## Avisos

- **Los avisos de página llegan**, también con la ventana oculta. Teams real los emitió y actualizó el punto rojo.
- **Los de un service worker se pierden.** `showNotification()` se resuelve sin entregar nada porque Electron 44 [deja vacía esa función](https://github.com/electron/electron/blob/44-x-y/shell/browser/notifications/platform_notification_service.h#L34-L39). Tampoco ofrece Web Push. Chromium sí entregó ambos tipos. Desde el 30 de diciembre, Asomo convierte en avisos de página los que la página pide con `registration.showNotification()`. Pierden sus botones, y el service worker no recibe el clic. Los que el service worker crea por su cuenta siguen perdiéndose.

### Avisos de Outlook

Investigación aparcada el 29 de diciembre, sin causa confirmada. En Asomo, Outlook tenía el permiso concedido pero no vimos que creara avisos de correo. En Chromium llegaron al principio y después no pudimos reproducirlos de forma fiable, así que el fallo puede no ser de Asomo.

Para retomarla:

1. En Chromium habitual, comprobar el permiso del sitio, el estilo «Explorador» tras recargar, el filtro de contactos favoritos y No molestar.
2. Dejar la pestaña sin foco, enviar un correo desde otra cuenta y confirmar que llega sin leer al buzón esperado. Observar solo los metadatos de `Notify` en D-Bus.
3. Repetir en Asomo y comparar. Las trazas de diagnóstico se retiraron.

## Por comprobar

- Renovación de una sesión corporativa al caducar. El inicio de sesión, dos Teams a la vez y conservar las sesiones al reiniciar funcionaron el 30 de diciembre.
- Abrir enlaces de Teams y Outlook en el navegador real. Desde WhatsApp funcionó el 30 de diciembre.
- Cancelar el diálogo real al compartir pantalla.
- Llamadas reales con micrófono y cámara, y descargas reales de Teams y WhatsApp.
- WhatsApp Web: formato del título. El acceso y los avisos funcionaron el 30 de diciembre.
- Traer una ventana real desde otro escritorio de Hyprland y con varios monitores.
- Clic en un aviso real de Teams.
- Otros compositores y GNOME en X11. En KDE y GNOME, varios monitores, llamadas y una tarjeta gráfica real.

[Volver al proyecto](../README.es.md)
