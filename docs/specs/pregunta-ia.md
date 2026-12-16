# Spec · Pregunta al gemelo (IA)

## Problema

El gemelo tiene ya muchas capas: aire, alertas, bici, 15 minutos, sol, tráfico... Para contestar «¿cómo está el aire en Gràcia?» hay que saber qué pestaña abrir y leer tablas. Los gemelos urbanos de 2026 añaden un asistente que contesta en lenguaje natural con los datos del propio gemelo (NVIDIA, UCL; agentes sobre MCP).

## Solución

1. **Pestaña «Pregunta»** con un cuadro de texto, preguntas de ejemplo y el hilo de preguntas y respuestas.
2. **Contexto:**
   - el navegador resume lo que el gemelo sabe en ese momento en un JSON compacto (`shared/pregunta.js`): tiempo, alertas, tráfico simulado, estaciones de aire, ciudad de 15 minutos por distrito, carriles bici por distrito y sol;
   - no lleva series ni textos largos;
   - no lleva ningún dato personal.
3. **`/api/pregunta`** (Pages Function):
   - recibe la pregunta y el contexto y llama a un modelo abierto en Cloudflare Workers AI (Llama 3.3 70B, como mucho 600 tokens de respuesta) con un sistema fijo;
   - corre en la misma cuenta de Cloudflare que el gemelo: sin proveedor externo ni claves de API, y con cuota gratuita diaria;
   - el sistema le pide contestar solo con esos datos, decir cuándo algo no está o es simulado y de cuándo es el dato;
4. **Control del gasto:**
   - solo con sesión iniciada (Clerk, como los reportes);
   - pregunta de 500 caracteres como máximo y contexto de 30.000 como máximo;
   - sin el binding de Workers AI (`AI`) en Cloudflare, la pestaña avisa de que no está activo.

## Fuera de alcance

- Herramientas o agentes que consulten APIs por su cuenta: todos los datos ya están en el navegador.
- Mover el mapa o encender capas desde la respuesta.
- Guardar las conversaciones.
- Un límite diario por usuario: necesitaría almacenamiento, y queda para otra spec si hace falta.

## Tareas

1. **Contexto y validación:** en `shared/pregunta.js`, `contextoGemelo(live, extras)` y `validarPregunta(p, contexto)`.

   *Test:*
   - el contexto lleva el tiempo, las alertas, el aire con su banda, los 15 minutos y la bici;
   - no lleva series y ocupa menos de 4.000 caracteres con datos de ejemplo;
   - no falla si faltan datos;
   - la validación rechaza preguntas vacías, de más de 500 caracteres o con más de 30.000 de contexto.

   Sin dependencias.
2. **Función:** `functions/api/pregunta.js`, con la sesión de Clerk, el binding `env.AI` y el aviso cuando se acaba la cuota. *Prueba:* se empaqueta con esbuild. Con el binding puesto, en el sitio desplegado, una pregunta sobre el aire devuelve una respuesta que cita la hora del dato. Depende de la tarea 1.
3. **Pestaña:** `src/PreguntaPanel.jsx`. *Prueba:* en el navegador, sin sesión pide iniciarla, y sin clave avisa de que no está activo. Depende de la tarea 2.
