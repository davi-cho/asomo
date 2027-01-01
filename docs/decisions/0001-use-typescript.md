# 0001 · TypeScript estricto

Aceptada · 23 de diciembre de 2026

## Contexto

Las ventanas, la bandeja y los perfiles comparten estado. Un error de transición podría dejar una ventana oculta sin forma de recuperarla.

## Decisión

Usar TypeScript estricto en un único proyecto. Frente a JavaScript sin tipos, permite representar estados y detectar operaciones incompatibles antes de ejecutar. Un núcleo Rust añadiría otra cadena de compilación y una frontera entre lenguajes.

## Consecuencias

Podemos probar las reglas con Vitest sin sesión gráfica. Los tipos desaparecen en ejecución, así que los datos externos necesitan validación. Reconsiderar un componente nativo si una medición o una integración concreta lo justifica.

[Decisiones](index.md)
