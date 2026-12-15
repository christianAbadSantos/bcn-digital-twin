# Spec · Sol, sombra y calor

## Problema

En verano, en Barcelona, la diferencia entre ir por la acera al sol y por la acera a la sombra es lo que más se nota al andar. El gemelo ya tiene los edificios en 3D (alturas de OpenStreetMap, vía OpenFreeMap) y la temperatura real (Open-Meteo), pero el sol no aparece en ningún sitio: los edificios se iluminan siempre igual y no proyectan sombra.

Los gemelos urbanos de 2026 (SMART-TWIN en Würzburg, el gemelo climático de Singapur, el de Lovaina) están usando el modelo 3D precisamente para esto: ver dónde da el sol y dónde hace falta sombra.

## Solución

1. **Posición del sol** para cualquier día y hora en Barcelona (altura y acimut), con salida y puesta. Calculada en el navegador, sin API.
2. **Capa «Sol y sombra»** en el mapa:
   - la sombra que proyecta cada edificio a la hora elegida;
   - la luz de los edificios 3D sale del sol de esa hora, así que la fachada que le da el sol se ve clara y la otra, oscura.
3. **Pestaña «Sol»:**
   - día (hoy por defecto) y una barra para mover la hora;
   - altura y dirección del sol, salida, puesta y horas de luz;
   - el % de calle a la sombra en la zona que se ve en el mapa a esa hora;
   - la curva de ese % a lo largo del día, para ver cuándo conviene salir;
   - la temperatura de ahora, de Open-Meteo, con un aviso de calor si pasa de 30 °C.

## Fuera de alcance

- La sombra de los árboles y del relieve. Solo cuentan los edificios.
- La temperatura de superficie y los mapas de isla de calor por satélite.
- Rutas a pie por la sombra: pide la red de aceras, queda para otra spec.

## Tareas (cada una funciona de principio a fin)

1. **Posición del sol:** en `shared/sol.js`, `posicionSol(fecha, lat, lon)` → `{ altura, acimut }` en grados (acimut desde el norte, en el sentido de las agujas del reloj), y `salidaPuesta(fecha, lat, lon)` → `{ salida, puesta }`. *Test:* el 21 de junio de 2026 a mediodía solar en Barcelona la altura es de unos 72° y el acimut de 180°. En el equinoccio la altura a mediodía es de unos 48,6°. El 21 de junio sale el sol hacia las 4:18 UTC, ±3 min. A medianoche la altura es negativa. Sin dependencias.
2. **Sombra de un edificio:** `sombraEdificio(anillo, altura, sol)` → polígonos de sombra en lon/lat, y `enSombra(punto, sombras)`. *Test:* con un cuadrado de 10 m de lado y 10 m de altura y el sol al sur a 45°, un punto 5 m al norte está a la sombra, uno 5 m al sur no y uno 15 m al norte tampoco. Con el sol bajo el horizonte no hay sombra calculada (todo es de noche). Depende de la tarea 1.
3. **% de sombra:** `pctSombra(edificios, caja, sol, paso)` muestrea una rejilla en la caja, quita los puntos que caen dentro de un edificio y devuelve el % de los que quedan que están a la sombra. *Test:* una calle de 10 m entre dos bloques de 20 m con el sol a 30° queda entera a la sombra; con el sol a 80°, casi toda al sol. Depende de la tarea 2.
4. **Capa en el mapa:** la clave `sol` en `layers`, con su chip. Al moverse el mapa (zoom ≥ 14,5) lee los edificios de las teselas, dibuja sus sombras y pone la luz 3D en la dirección del sol. *Prueba:* en el navegador, a las 18:00 de junio las sombras van hacia el este. Depende de la tarea 2.
5. **Pestaña Sol:** día, hora, datos del sol, % de sombra en pantalla, curva del día y temperatura. *Prueba:* en el navegador, al mover la barra cambian las sombras y el %. Depende de las tareas 3 y 4.
