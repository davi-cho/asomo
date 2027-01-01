# Asomo

- Lee [la guía de desarrollo](docs/development.md) y las [decisiones](docs/decisions/index.md) relevantes antes de cambiar el diseño.
- Mantén el núcleo independiente de Electron, el compositor y el acceso al sistema. Añade adaptadores cuando haya una operación concreta que aislar.
- Escribe identificadores en inglés y documentación en español. `README.md` está en inglés y `README.es.md` dice lo mismo en español: cambia los dos a la vez. Usa comentarios y docstrings breves en inglés solo para aclarar decisiones poco evidentes.
- Prueba los cambios de comportamiento y cubre los fallos corregidos con casos de regresión. Ejecuta `node --run check` y `node --run test:e2e`, y revisa el diff antes de terminar. Indica qué quedó sin verificar.
- Usa perfiles temporales y datos sintéticos. No guardes sesiones, credenciales ni mensajes en el repositorio. Mantén las pruebas de escritorio reversibles.
- Para los commits, sigue Conventional Commits 1.0.0 con un asunto breve en inglés. Añade ámbito si ayuda y cuerpo solo cuando aclare el cambio.
