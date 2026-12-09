# Spec · Capa de carriles bici

## Problema

El gemelo no tiene nada de bici. El planificador de rutas da un tiempo en bici con una cuenta fija (distancia × 1,25 a 16 km/h), sin saber por dónde hay carril. Tampoco se puede ver qué barrios tienen buena red y cuáles se quedan lejos.

Open Data BCN publica la red de carriles bici como GeoJSON (CC BY 4.0, dataset `carril-bici`). Comprobado el 2 de diciembre de 2026: 448 tramos y unos 238 km, de los cuales 117 km son bidireccionales y 121 km unidireccionales. El tipo y el nombre vienen en el campo `TOOLTIP` (por ejemplo, «Carril bici unidireccional Carrer de Sants (tram Arizala - Riera Blanca)»). El fichero llega en Latin-1, así que hay que leerlo con esa codificación o salen «Esc�cia» en vez de «Escòcia».

## Solución

1. **Capa «Carril bici» en el mapa:**
   - tramos coloreados por tipo (bidireccional y unidireccional);
   - chip para encender y apagar la capa, como las demás;
   - al pinchar un tramo, su nombre, tipo y longitud;
   - pie con la fuente: Open Data BCN (CC BY 4.0).
2. **Huecos de la red:**
   - un panel con los km de carril y el % de superficie a más de 300 m de un carril, por distrito;
   - en el mapa, opcionalmente, las celdas de 100 m que quedan a más de 300 m.
3. **Rutas en bici sobre la red:** el modo bici del planificador calcula el camino por los carriles y da:
   - el tiempo, a 16 km/h por carril y a 12 km/h fuera;
   - los km por carril y el % del recorrido.

   El recorrido se dibuja en el mapa. Se mantienen los recargos por lluvia y viento. Sin datos de carriles, vuelve a la cuenta de ahora.

## Fuera de alcance

- Bicing en tiempo real y los aforadores de ciclistas (se pueden añadir después con otra spec).
- El sentido de los carriles unidireccionales: para la ruta se tratan como de doble sentido, porque casi siempre van por pares en las dos aceras. Se avisa en la ficha de la ruta.
- Calles 30 y zonas de prioridad invertida, que no están en este dataset.
- La Escena 3D.

## Tareas (cada una funciona de principio a fin)

1. **Datos de la red:**
   - en `shared/bici.js`, `tipoCarril(tooltip)` → `'bidireccional' | 'unidireccional' | 'otro'` y `longitudM(coords)` → metros de una polilínea lon/lat;
   - `scripts/build-carril-bici.mjs` descarga el GeoJSON, lo lee en Latin-1 y escribe `public/data/carril-bici.json` como `{ fuente, fecha, tramos: [{ id, nombre, tipo, m, coords }] }`, con las coordenadas redondeadas a 5 decimales.

   *Test:* `tipoCarril` reconoce los dos tipos sin importar mayúsculas y devuelve `'otro'` con un texto vacío; `longitudM` de 0,01° de latitud da 1.112 m ± 2 m. Sin dependencias.
2. **Capa en el mapa:** fuente y capa de líneas `bici-carril` en `MapTwin.jsx`, con la clave `bici` en `layers` de `App.jsx`, apagada por defecto, y su chip «Carril bici». Lleva colores por tipo, la ficha al pinchar y el texto de la fuente en el pie, como los árboles. *Prueba:* en el navegador, la capa aparece al encender el chip y la ficha de un tramo de la Diagonal dice su tipo y su longitud. Depende de la tarea 1.
3. **Cálculo de huecos:** en `shared/bici.js`, `cobertura(tramos, distritos, { celda: 100, umbral: 300 })` → `{ distritos: [{ nombre, km, pctLejos }], celdasLejos: [[lon, lat], …] }`. Las celdas son de 100 m dentro de cada distrito y su distancia es la del centro de la celda al tramo más cercano. El script de la tarea 1 también lee los límites de los distritos de `public/data/drenaje.json` (ya generados por `scripts/build-drenaje.mjs`) y guarda el resultado en `public/data/carril-bici-cobertura.json`. *Test:* con un distrito cuadrado de 1 km y un carril que lo cruza por el centro, los km son 1 y el % de celdas lejos es el de las dos franjas de más de 300 m (≈ 40 %); sin carriles, el 100 %. Depende de la tarea 1.
4. **Panel de huecos:** pestaña «Bici» en el panel lateral con la tabla por distrito (km de carril y % lejos), ordenada de peor a mejor, y un botón para pintar en el mapa las celdas lejos. *Prueba:* en el navegador, la tabla tiene los 10 distritos y la suma de km cuadra con el total de la red. Depende de las tareas 2 y 3.
5. **Grafo y ruta:** en `shared/bici.js`:
   - `grafoCarriles(tramos, { unir: 15 })` une en un solo nodo los extremos que están a menos de 15 m;
   - `rutaBici(grafo, origen, destino)` → `{ coords, mCarril, mFuera, minutos }` o `null` si no hay red.

   Las ramas de entrada y salida a la red son en línea recta × 1,3 a 12 km/h, y el camino por la red usa Dijkstra a 16 km/h. Si ir directo fuera de la red es más rápido, lo hace directo.

   *Test:* dos carriles en L unidos en la esquina se recorren seguidos; un origen a 200 m de la red entra en ella en diagonal, con entre 260 y 330 m fuera de carril (a 12 km/h fuera y 16 km/h dentro, compensa no ir al punto más cercano); dos carriles separados 40 m no se unen; con un grafo vacío devuelve `null`. Depende de la tarea 1.
6. **Planificador:** en `shared/engine.js`, el modo bici usa `rutaBici` cuando tiene los tramos y añade a sus motivos «X km por carril bici (Y %)» y «carriles unidireccionales tomados en los dos sentidos». Se mantienen la lluvia y el viento. El recorrido se dibuja en la capa `route` del mapa. *Test:* con un grafo de prueba, el tiempo baja frente a la cuenta fija si casi todo es carril, y sin tramos el resultado es el de antes. *Prueba:* en el navegador, una ruta de Sants a la Sagrada Família dibuja el recorrido. Depende de la tarea 5.
