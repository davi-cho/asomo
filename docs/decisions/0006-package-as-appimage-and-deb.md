# 0006 · AppImage y .deb

Aceptada · 31 de diciembre de 2026

## Contexto

Ejecutar Asomo desde el código exige Node.js y una terminal. Para que lo use más gente hace falta un archivo que funcione en casi cualquier distribución.

Desde la versión 24.04, Ubuntu impide a los programas crear la zona de pruebas de Chromium si no tienen un perfil de AppArmor, y un AppImage no puede instalarlo.

## Decisión

Crear con electron-builder un AppImage para la mayoría de distribuciones y un `.deb` para Ubuntu y Debian. Ambos incluyen Electron 44, en la versión fijada en `package.json`. El `.deb` instala el perfil de AppArmor solo para Asomo. El AppImage no necesita libfuse2, que las distribuciones actuales ya no traen.

El lanzador del AppImage desactiva la zona de pruebas si el sistema no la permite, sin avisar. Como Asomo abre webs ajenas, en ese caso se niega a arrancar y recomienda el `.deb`.

Alternativas:

- **Flatpak.** Aísla mejor, pero complica la bandeja, `hyprctl` y el arranque automático.
- **Desactivar el bloqueo de Ubuntu.** Es un ajuste para todo el sistema, así que reduce la protección de los demás programas.
- **Paquetes hechos a mano.** Evitan unas 250 dependencias de desarrollo, pero hay que mantener el proceso.

## Consecuencias

Cada paquete ocupa unos 100 MB. Cada actualización de seguridad de Electron exige publicar una versión nueva, porque ninguno se actualiza solo.

El AppImage se monta en una carpeta distinta cada vez. Por eso las entradas del menú y del inicio apuntan al propio archivo, y el icono se copia. Al pasar al `.deb`, la entrada del menú se borra para que no tape la del paquete.

[Decisiones](index.md)
