# Spec · Ciudad de 15 minutos

## Problema

La «ciudad de 15 minutos» es la idea de que lo básico del día a día esté a un paseo de casa: el colegio, el centro de salud, la compra, un parque y una biblioteca. Barcelona la usa en el debate de las superilles y los ejes verdes, pero el gemelo no puede contestar la pregunta más simple: ¿en qué barrios se cumple y en cuáles no?

## Solución

1. **Datos:** los servicios de OpenStreetMap dentro del término municipal, descargados por un script con la API Overpass, en 5 categorías:
   - educación: `amenity=school`, `kindergarten`;
   - salud: `amenity=clinic`, `doctors`, `hospital` (las farmacias no, son demasiado densas y lo esconderían todo);
   - compra: `shop=supermarket`, `greengrocer` y `amenity=marketplace`;
   - verde: `leisure=park`, `playground`;
   - cultura: `amenity=library`.
2. **Minutos a pie** desde cada celda de 100 m de la ciudad hasta el servicio más cercano de cada categoría: la distancia en línea recta × 1,3 de rodeo, a 4,8 km/h (80 m por minuto). Si no hay ninguno a menos de 2,5 km, cuenta como «más de 30 min».
3. **Capa «Ciudad de 15 minutos»** en el mapa: las celdas coloreadas por los minutos de la categoría elegida, o por la peor de todas, que es la que dice si la celda cumple. Al pinchar una celda salen los minutos de cada categoría.
4. **Pestaña «15 min»:**
   - el % de la superficie de cada distrito que tiene las 5 categorías a 15 minutos o menos, de peor a mejor;
   - la categoría que más falla en cada distrito;
   - el selector de categoría de la capa.

## Fuera de alcance

- Las rutas a pie reales por la red de aceras. Se usa el factor de rodeo, como en la ruta A→B.
- El tamaño o la calidad de cada servicio: un parque pequeño cuenta igual que la Ciutadella.
- La población: el % es de superficie, no de vecinos.

## Tareas (cada una funciona de principio a fin)

1. **Categorías y minutos:** en `shared/ciudad15.js`, `categoria15(tags)` → `'educacion' | 'salud' | 'compra' | 'verde' | 'cultura' | null`, y `minutosAPie(m)`. *Test:* school es educación, pharmacy es `null`, park es verde, supermarket es compra; 800 m son 13 min. Sin dependencias.
2. **Accesibilidad:** `accesibilidad(servicios, distritos, { celda })` → `{ celdas: [[lon, lat, ...minutos por categoría]], distritos: [{ nombre, pct15, falla }] }`. *Test:* en un distrito cuadrado de 1 km con un servicio de cada categoría en el centro, la celda del centro está a 0–1 min y la celda de la esquina a unos 10–11 min, con el 100 % a 15 min. Si falta la salud, el distrito queda al 0 % y la categoría que falla es salud. Un servicio a 3 km da `null`. Depende de la tarea 1.
3. **Datos:** `scripts/build-ciudad15.mjs` descarga de Overpass, con un espejo de reserva, y escribe `public/data/ciudad15.json`. *Prueba:* al ejecutarlo salen los 10 distritos y unas 10.000 celdas. Depende de la tarea 2.
4. **Capa en el mapa:** la clave `c15` en `layers`, con su chip; celdas coloreadas y ficha al pinchar. *Prueba:* en el navegador, el centro sale en verde y la montaña de Collserola en rojo. Depende de la tarea 3.
5. **Pestaña 15 min:** la tabla de distritos y el selector de categoría. *Prueba:* en el navegador, al cambiar a «cultura» el mapa se recolorea. Depende de la tarea 4.
