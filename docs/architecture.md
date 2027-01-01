# Arquitectura

Asomo gestiona una ventana y un icono por aplicación desde un único proceso principal. Las reglas son comunes. Lo que depende del sistema o del escritorio queda aislado.

| Capa           | Responsabilidad                                              | Código            |
| -------------- | ------------------------------------------------------------ | ----------------- |
| **Núcleo**     | Decidir cuándo abrir, ocultar, mostrar o cerrar              | `src/core/`       |
| **Motor**      | Ventanas, sesiones, permisos y avisos con Electron           | `src/electron/`   |
| **Plataforma** | Rutas de datos, bandeja y elección del backend de escritorio | `src/platform.ts` |
| **Escritorio** | Bandeja por D-Bus y consultas propias de cada escritorio     | `src/desktop/`    |

La ventana de configuración es una página local (`ui/` y `src/settings/`) sin acceso a la red ni a las sesiones de las webs. Pide los cambios al proceso principal, que valida y escribe los archivos en `src/config/`. Si el resultado no es válido, los deja como estaban.

Los textos están en `locales/`, un archivo por idioma, y se leen desde `src/texts.ts`.

`src/main.ts` lee la [configuración](configuration.md), elige la plataforma y conecta las capas.

## Reglas de ventana

Una ventana solo se oculta si su icono puede recuperarla. `src/core/window-policy.ts` decide y `src/electron/windows.ts` ejecuta.

| Situación                           | Con bandeja                     | Sin bandeja         |
| ----------------------------------- | ------------------------------- | ------------------- |
| Arrancar con `start_hidden = true`  | Abrir oculta                    | Abrir visible       |
| Pulsar el icono, ventana visible    | Ocultar                         | —                   |
| Pulsar el icono, ventana oculta     | Mostrar en el escritorio activo | —                   |
| Pulsar el icono, en otro escritorio | Traer al escritorio activo      | —                   |
| Pulsar el icono, ventana tapada     | Traer delante (no en Hyprland)  | —                   |
| Pulsar el icono, pregunta abierta   | Dejarla como está               | —                   |
| Cerrar con `close_action = "hide"`  | Ocultar                         | Cerrar              |
| La bandeja desaparece               | —                               | Mostrar las ocultas |

## Escritorios y sistemas

Electron oculta y muestra ventanas en cualquier escritorio. La bandeja usa StatusNotifierItem, un protocolo D-Bus independiente del compositor, aunque el escritorio debe ofrecer un lugar donde mostrarla. Solo hace falta un backend para saber si el usuario tiene la ventana delante.

- **Hyprland** consulta `hyprctl`.
- **GNOME** actúa como el genérico y además devuelve a cada ventana su tamaño al mostrarla, porque Electron la agranda.
- **Genérico** se usa en los demás escritorios. Solo oculta la ventana que tiene el foco. Si no lo tiene, puede estar tapada o en otro escritorio, así que la trae.

Si el escritorio no muestra iconos, como GNOME sin extensiones, la ventana de configuración lo avisa.

Otros escritorios se añaden como un backend más. Windows o macOS necesitarían su propia plataforma y, por ahora, producen un error al arrancar. La [decisión 0005](decisions/0005-select-desktop-backends.md) explica cómo ampliarlo.

## Contenido web

Cada ventana carga una URL HTTPS en un perfil separado del navegador habitual. Las páginas se ejecutan aisladas y sin acceso a Node.js. Los avisos, el micrófono, la cámara, la pantalla, leer el portapapeles y las descargas se conceden por aplicación y solo en el origen configurado. El micrófono, la cámara y la pantalla se extienden a las páginas incrustadas a las que la aplicación los ceda. La pantalla completa, copiar al portapapeles, mantener la pantalla encendida y el almacenamiento persistente se conceden siempre en ese origen. Una página de inicio de sesión en otro dominio no lo hereda.

Para restaurar la ventana al pulsar un aviso, un script de precarga escucha los clics reales en los avisos de la página. No guarda ni envía su contenido. También convierte en avisos de página los que esta pide mediante su service worker, porque Electron no los entrega.

Electron usa un único nombre de aplicación para todos los avisos del proceso. Si se configura `app_name`, el script sustituye los avisos de la página y `src/desktop/notifier.ts` los envía por D-Bus con ese nombre. En ese caso, el título, el texto y la imagen pasan por Asomo, que no los guarda.

Los enlaces que piden otra ventana se abren en el navegador predeterminado. Solo salen direcciones HTTP o HTTPS y solo desde una ventana visible, para que una página oculta no abra pestañas por su cuenta. La página no conserva ninguna conexión con la pestaña abierta, así que un inicio de sesión en una ventana emergente no puede devolverle el resultado.

El icono de la bandeja sale de la web o de la configuración. Como la imagen puede venir de fuera, se descifra en una página aparte y aislada, no en el proceso principal. Mientras hay mensajes sin leer no se cambia, porque algunas webs dibujan su propio contador encima.

Asomo se identifica como Chrome, sin mencionar Electron, para que webs como WhatsApp no lo rechacen por desconocido.

[Volver al proyecto](../README.es.md)
