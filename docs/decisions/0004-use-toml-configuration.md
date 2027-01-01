# 0004 · Configuración TOML

Aceptada · 23 de diciembre de 2026

## Contexto

Queremos ajustar el comportamiento por aplicación desde un editor, antes de desarrollar una interfaz de preferencias.

## Decisión

Usar TOML para agrupar perfiles, valores generales y ajustes individuales. Permite comentarios y secciones con nombre. También consideramos JSON, compatible directamente con Node.js, y YAML, que ya utiliza Lefthook.

## Consecuencias

El lector usa smol-toml y Zod para validar los [archivos de configuración](../configuration.md). Cada aplicación se declara en un archivo y referencia un perfil central por nombre. Los ajustes individuales prevalecen sobre los globales. Revisar el formato si los casos reales requieren una estructura difícil de editar. Las credenciales quedan fuera de estos archivos.

[Decisiones](index.md)
