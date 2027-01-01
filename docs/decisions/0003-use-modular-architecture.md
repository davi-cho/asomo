# 0003 · Núcleo y adaptadores

Aceptada · 23 de diciembre de 2026

## Contexto

La disponibilidad de la bandeja y el control de los escritorios cambian según el entorno. En Hyprland se pudo [restaurar Teams en el escritorio activo](../learnings.md).

## Decisión

Separar las reglas de visibilidad de las operaciones concretas de Electron y el escritorio. Frente a una implementación específica para Hyprland, esta separación permite probar las reglas sin compositor. Mantener un solo paquete mientras los módulos compartan ciclo de entrega.

## Consecuencias

Los adaptadores deben indicar qué operaciones admiten. Si se pierde la bandeja, la aplicación necesita una vía para recuperar las ventanas ocultas. Biome comprueba algunas importaciones directas. La revisión de código cubre las dependencias indirectas.

[Decisiones](index.md)
