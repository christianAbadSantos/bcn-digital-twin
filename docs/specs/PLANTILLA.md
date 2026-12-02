# Spec · <Nombre de la funcionalidad>

<!--
Cómo se trabaja con specs en este proyecto:

1. /spec <idea> en Claude Code: entrevista, esta plantilla rellena y tareas.
2. La spec se guarda en docs/specs/<nombre-corto>.md y va a main antes que el código.
3. Cada tarea se convierte en una issue «[agente] …» que enlaza a la spec.
4. El agente «Issues → PR» programa cada tarea con TDD y abre un PR. Tú revisas y fusionas.

Reglas para las tareas:
- Cada una funciona de principio a fin y cabe en un PR pequeño (una tarde de trabajo como mucho).
- Cada una dice cómo se prueba: un test de Vitest para la lógica (shared/ → tests/) o una prueba en el navegador para la interfaz.
- Si una tarea necesita otra, lo dice: «Depende de la tarea N».
- La lógica pura va en shared/; la interfaz solo la usa.
-->

## Problema

Qué falta hoy, a quién le afecta y de dónde sale la idea (enlace, referencia, petición).

## Solución

Qué se ve y qué se puede hacer cuando esté hecho. Concreto: pantallas, botones, datos, formatos, números.

1. **…**
2. **…**

## Fuera de alcance

- Lo que no se hace ahora y por qué.

## Tareas (cada una funciona de principio a fin)

1. **<Nombre>:** `funcion(entrada)` → salida. *Test:* caso que tiene que cumplirse; caso límite.
2. **<Nombre>:** … *Test:* … Depende de la tarea 1.
3. **Interfaz:** dónde va y qué enseña. *Prueba:* de extremo a extremo en el navegador.
