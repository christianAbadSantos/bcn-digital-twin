# Spec · Calidad del aire

## Problema

El gemelo tiene tráfico, lluvia y viento, pero no dice nada del aire que se respira. Es lo primero que se pregunta cuando hay un episodio de contaminación, y el tráfico simulado no sirve para contestarlo.

La Generalitat publica las medidas de su red de vigilancia (XVPCA) en la API abierta de datos de Catalunya (dataset `tasf-thgu`, con CORS abierto):
- en Barcelona tiene 9 estaciones: 6 de fondo y 3 de tráfico;
- cada fila es una estación, un contaminante y un día, con los valores horarios en `h01` … `h24`, en µg/m³;
- los contaminantes son NO₂, O₃, PM10, PM2.5, SO₂, CO, NO y NOx.

Comprobado el 9 de diciembre de 2026: el último dato era del 7 de diciembre a las 4:00. Llega con uno o dos días de retraso, así que hay que decir siempre de qué hora es.

## Solución

1. **Capa «Calidad del aire (real)» en el mapa:**
   - un círculo por estación, coloreado según el índice europeo de calidad del aire (EAQI de la Agencia Europea de Medio Ambiente), de *Buena* a *Extremadamente desfavorable*;
   - al pinchar una estación, su nombre, si es de fondo o de tráfico, la hora del dato, el índice y el valor de cada contaminante con su banda.
2. **Pestaña «Aire»:**
   - la hora del último dato, avisando si tiene más de 3 h de antigüedad;
   - el índice de la ciudad, que es la peor estación;
   - una tabla con las estaciones de peor a mejor y los valores de NO₂, O₃, PM10 y PM2.5 coloreados por banda;
   - la evolución de las últimas 48 h del contaminante que manda.
3. **Avisos** cuando una estación pasa a *Desfavorable* o peor, o cuando se superan los umbrales legales horarios:
   - NO₂ por encima de 200 µg/m³ (valor límite horario);
   - O₃ por encima de 180 µg/m³ (umbral de información).
4. **Fuente** en el panel *Fuentes*, como las demás: real, con su hora y un dato de muestra.

### Índice europeo (EAQI, bandas en µg/m³)

| Banda | NO₂ (1 h) | O₃ (1 h) | SO₂ (1 h) | PM10 (24 h) | PM2.5 (24 h) |
|---|---|---|---|---|---|
| Buena | 0–40 | 0–50 | 0–100 | 0–20 | 0–10 |
| Razonablemente buena | 40–90 | 50–100 | 100–200 | 20–40 | 10–20 |
| Regular | 90–120 | 100–130 | 200–350 | 40–50 | 20–25 |
| Desfavorable | 120–230 | 130–240 | 350–500 | 50–100 | 25–50 |
| Muy desfavorable | 230–340 | 240–380 | 500–750 | 100–150 | 50–75 |
| Extremadamente desfavorable | > 340 | > 380 | > 750 | > 150 | > 75 |

Las partículas usan la media de las últimas 24 h, o de las horas que haya si son menos de 24 (con un mínimo de 6). El índice de una estación es la peor banda de sus contaminantes.

## Fuera de alcance

- La previsión (CALIOPE, Copernicus) y los mapas de concentración interpolados entre estaciones.
- Las estaciones fuera del término municipal.
- El índice catalán ICQA: se usa el europeo, que es el que se ve en el resto de Europa.

## Tareas (cada una funciona de principio a fin)

1. **Lectura de los datos:** en `shared/aire.js`, `aMedidas(filas)` → `[{ estacion, lat, lon, tipo, contaminante, t, valor }]`. Pasa cada `hNN` a una medida con hora (h01 es la hora que acaba a la 1:00) y descarta las horas vacías. *Test:* una fila con `h01` y `h02` da dos medidas a la 1:00 y a las 2:00; una fila sin horas no da nada; el nombre «Barcelona (Eixample)» se queda en «Eixample». Sin dependencias.
2. **Índice:**
   - `bandaEAQI(contaminante, valor)` → 0…5, o `null` si el contaminante no cuenta;
   - `estadoEstaciones(medidas)` → por estación, la última hora con datos, el valor de cada contaminante (las partículas en media de 24 h), su banda, la banda de la estación y el contaminante que manda;
   - `avisosAire(estaciones)` → avisos.

   *Test:* NO₂ 40 es *Buena* y 41 *Razonablemente buena*; la media de PM10 de 24 h con un pico de 1 h no salta de banda; la estación toma la peor banda; NO₂ 210 da aviso de valor límite; CO no cuenta para el índice. Depende de la tarea 1.
3. **Datos en vivo:** `src/useAire.js` pide las filas de Barcelona de los últimos 3 días a la API de la Generalitat cada 30 min. Devuelve las estaciones, la hora del dato, el estado de carga y la entrada de *Fuentes*. *Prueba:* en el navegador, la entrada aparece en *Fuentes* con el nº de estaciones y la hora del último dato. Depende de la tarea 2.
4. **Capa en el mapa:** fuente y capa `aire-dot` en `MapTwin.jsx`, con la clave `aire` en `layers` y su chip, encendida por defecto. Lleva colores por banda, la ficha al pinchar y la fuente en el pie del mapa. *Prueba:* en el navegador salen las 9 estaciones y la ficha de Eixample enseña NO₂ y la hora. Depende de la tarea 3.
5. **Pestaña y avisos:** pestaña «Aire» con el índice de la ciudad, la tabla y la evolución de 48 h. Los avisos se añaden a las alertas del gemelo. *Prueba:* en el navegador, con un valor forzado de NO₂ de 250 en una estación, sale el aviso en *Alertas*. Depende de las tareas 3 y 4.
