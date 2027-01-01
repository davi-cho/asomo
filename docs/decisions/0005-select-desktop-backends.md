# 0005 · Backends de escritorio

Aceptada · 29 de diciembre de 2026

## Contexto

Asomo empieza en Hyprland y debe poder ampliarse a otros escritorios de Linux y, más adelante, a Windows o macOS. La bandeja usa D-Bus y Electron oculta y muestra las ventanas sin depender del compositor. Saber si una ventana está en otro espacio de trabajo sí requiere una consulta específica.

## Decisión

Elegir al arrancar una plataforma y, dentro de Linux, un backend de escritorio. `src/platform.ts` reúne las rutas de datos, la bandeja y la selección del backend. Cada backend es un archivo de `src/desktop/backends/` que implementa `DesktopBackend`. Las ventanas lo reciben al crearse y no conocen el compositor.

El modo `auto` detecta Hyprland por su variable de sesión. Si no reconoce el escritorio, usa el backend genérico. También consideramos importar cada adaptador desde las ventanas, pero obligaría a modificarlas con cada escritorio nuevo.

## Consecuencias

Para añadir un escritorio, crear su backend, incluirlo en `selectBackend` y en los valores admitidos por la configuración, y probarlo en una sesión real. Ampliar la interfaz solo cuando un escritorio necesite otra operación.

Con el backend genérico, el compositor decide dónde reaparece una ventana. Desde el 31 de diciembre de 2026 solo oculta la ventana que tiene el foco y trae las demás. Probado en KDE, evita que una ventana tapada o en otro espacio de trabajo necesite dos pulsaciones. Hyprland conserva su consulta, porque en mosaico se puede ver una ventana sin que tenga el foco. Desde el mismo día, `auto` detecta GNOME por `XDG_CURRENT_DESKTOP`. Su backend es el genérico más `windowsGrow`, que corrige un fallo de Electron. No tiene valor propio en la configuración, porque nadie necesita forzarlo.

Windows y macOS terminan con un error explícito hasta que tengan plataforma propia. Al añadir la segunda, revisar el contrato, que hoy se deriva de Linux.

[Decisiones](index.md)
