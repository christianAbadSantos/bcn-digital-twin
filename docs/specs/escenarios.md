# Spec · Escenarios what-if

## Problema

El gemelo enseña cómo está la ciudad, pero no deja probar cómo podría estar. La pregunta de un técnico o de un vecino suele ser «¿y si...?»: ¿y si abrimos un CAP aquí?, ¿y si pintamos un carril bici por esta calle? Los gemelos urbanos de 2026 van por ahí: cambiar algo en el modelo y ver el antes y el después uno al lado del otro (EGU 2026, SMART-TWIN).

## Solución

Una pestaña «Escenarios» para colocar intervenciones en el mapa y ver su efecto con los modelos que el gemelo ya tiene. No hay números inventados: el «después» se calcula igual que el «antes».

1. **Nuevo servicio:** se elige una categoría de la ciudad de 15 minutos (colegio, salud, compra, verde, cultura) y se pincha en el mapa.
   - Se recalculan los minutos a pie de las celdas cercanas.
   - Se compara el % de la ciudad y de cada distrito con todo a 15 minutos, antes y después.
2. **Nuevo carril bici:** dos clics en el mapa, un tramo recto.
   - Se compara la superficie a más de 300 m de un carril (km²), antes y después.
   - Si hay una ruta A→B elegida en la pestaña Ruta, también se compara el tiempo en bici.
3. **En el mapa:**
   - las intervenciones (un punto o una línea);
   - las celdas que pasan a cumplir los 15 minutos, resaltadas.
4. **Lista de intervenciones**, cada una con su botón para quitarla, y un botón para borrar el escenario entero. El escenario no se guarda: es para probar.

## Fuera de alcance

- El tráfico (el modelo de tráfico del gemelo es simulado) y la calidad del aire.
- El coste de las intervenciones.
- Guardar o compartir escenarios.

## Tareas (cada una funciona de principio a fin)

1. **Distrito de cada celda:** `accesibilidad` devuelve también `dist` (el índice del distrito de cada celda), y `scripts/build-ciudad15.mjs` lo guarda. *Test:* en dos distritos cuadrados, las celdas del segundo tienen índice 1. Sin dependencias.
2. **Servicio nuevo:** en `shared/escenario.js`:
   - `conServicio(datos15, servicio)` → copia de las celdas con los minutos actualizados;
   - `resumen15(datos15)` → `{ pct15, distritos: [{ nombre, pct15 }] }`.

   *Test:*
   - una salud nueva en el centro de un distrito que no tenía hace que pase del 0 % al 100 %;
   - una celda a 3 km no cambia;
   - un servicio nunca empeora una celda.

   Depende de la tarea 1.
3. **Carril nuevo:** `sinCeldasLejos(celdasLejos, a, b, umbral)` → las celdas que siguen lejos. *Test:* una celda a 200 m del tramo sale de la lista; una a 400 m se queda; una a 200 m de la prolongación del tramo, pero no del tramo, se queda. Sin dependencias.
4. **Ruta en bici con el carril nuevo:** se añade el tramo a la red y se recalcula `rutaBici`. *Test:* un carril nuevo a lo largo de un trayecto sin red baja el tiempo. Depende de la tarea 3.
5. **Pestaña y mapa:** herramientas, lista, tarjetas de antes y después y capas `esc-*`. *Prueba:* en el navegador, un CAP nuevo en la Zona Franca sube el % de Sants-Montjuïc y resalta celdas. Depende de las tareas 2, 3 y 4.
