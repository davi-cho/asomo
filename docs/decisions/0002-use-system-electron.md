# 0002 · Electron del sistema

Provisional · 23 de diciembre de 2026

## Contexto

Chromium externo aprovecha la sesión existente, pero la X pertenece al navegador. Qt WebEngine y Electron permiten gestionar la ventana. En las [pruebas iniciales](../learnings.md#motor) Electron consumió menos memoria que Qt durante la autenticación.

## Decisión

Probar una instancia de Asomo con una versión mantenida y compatible de Electron de la distribución. Usar ventanas independientes y perfiles propios. Empaquetar el motor junto a la aplicación queda como alternativa para sistemas sin un paquete compatible.

## Consecuencias

Compartir los binarios instalados evita distribuir otra copia. En desarrollo, si falta el paquete del sistema, se usa el Electron de npm. Hay que validar las actualizaciones y volver a iniciar sesión. Revisar la elección tras probar autenticación corporativa, avisos en segundo plano, llamadas y consumo con sesiones activas. Mantener el aislamiento del contenido remoto durante las pruebas.

El [AppImage](0006-package-as-appimage-and-deb.md) incluye su propio Electron.

[Decisiones](index.md)
