# Spec · Agente que cuida el gemelo solo

## Problema

El gemelo depende de unas quince fuentes y servicios. Si una se cae, los datos se quedan viejos o un cambio rompe la web, hoy solo se nota entrando a mirar. Había un vigilante diario, pero no avisaba y no miraba las fuentes ni las bases de datos. Los ficheros de datos se generaban a mano y los PR de los agentes esperaban a que alguien los fusionara.

## Solución

1. **Vigilancia cada hora** (GitHub Actions, sin IA): páginas, API propias, fuentes externas, base de datos y antigüedad de los datos. Mira el contenido, no solo el código 200, y prueba tres veces antes de dar algo por caído.
2. **Avisos:** una issue por problema, asignada al dueño para que GitHub mande el email. No se repite mientras siga abierta y se cierra sola cuando se arregla.
3. **Bases de datos:**
   - los datos de OpenStreetMap (15 minutos y contenedores) se regeneran cada lunes;
   - el carril bici lo sube cada mes una tarea programada en un ordenador normal, porque Open Data BCN responde 403 a los servidores de GitHub; se avisa si pasa de 90 días;
   - solo se publican si pasan los controles; si no, se queda el fichero anterior y se avisa;
   - D1 crea su tabla sola si falta y borra lo que pasa de 7 días en cada escritura.
4. **Fusión automática:** los PR de los agentes (ramas `claude/…`, del dueño, en este repositorio) se fusionan si pasa la CI. Después se comprueban la CI de main, el despliegue y la web; si algo se rompe, se revierte solo y se avisa.
5. **Mejoras:** una rutina semanal elige una mejora pequeña, escribe su spec, la programa con TDD y abre un PR.

## Límites

Un PR que toque `.github/`, `.claude/`, dependencias o el propio código de vigilancia no se fusiona solo: son las piezas que frenan un error, y un agente no debe poder quitarlas sin que nadie lo vea. Se deja un comentario y espera.

## Fuera de alcance

- Borrar reportes ciudadanos: son de quien los envía.
- Escribir en la base de datos de la API de residuos: tiene su propia lógica, aquí solo se vigila.
- Avisos por Telegram.

## Tareas

1. **Reglas:** `shared/vigilancia.js`. *Test:* cada comprobación acepta una respuesta buena y explica qué falla en una mala; `decidirAvisos` no duplica issues ni cierra las ajenas; `validarDatos` rechaza caídas y subidas bruscas; `puedeFusionar` rechaza forks, otros autores y ficheros protegidos.
2. **Vigilancia:** `scripts/vigilar.mjs` y `.github/workflows/vigilancia.yml`. *Prueba:* contra la web publicada. Depende de la 1.
3. **Datos:** `scripts/actualizar-datos.mjs` y `.github/workflows/datos.yml`. *Prueba:* ejecución real en local. Depende de la 1.
4. **Fusión:** `scripts/autofusion.mjs` y `.github/workflows/autofusion.yml`. *Prueba:* con un PR real, cuando esté en main. Depende de las 1 y 2.
