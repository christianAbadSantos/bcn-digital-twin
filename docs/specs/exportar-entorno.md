# Spec · Exportar el entorno en 3D (alternativa a Cadmapper)

## Problema

Para empezar un proyecto, arquitectos y urbanistas necesitan el entorno de la parcela en 3D: edificios, relieve, calles y árboles. Cadmapper y TopoExport lo dan, pero las versiones gratuitas solo cubren 1 km² y no traen árboles. Joel pasó una herramienta gratuita que da recortes 5 veces más grandes y detecta árboles en imagen de satélite.

El gemelo ya tiene esos datos cargados: OpenStreetMap con la altura de cada edificio, el relieve de 5 m del ICGC y los 146.849 árboles del inventario municipal.

## Solución

Un botón **Exportar entorno 3D** en el mapa del gemelo:

1. **Zona:** un cuadrado centrado en el mapa, de 250 m a 2 km de lado (hasta 4 km², cuatro veces la versión gratuita de Cadmapper). Se mueve con el mapa.
2. **Capas:**
   - edificios extruidos con su altura de OSM y apoyados en el relieve;
   - relieve en malla, con un paso de 5 a 10 m según el tamaño;
   - calles como líneas;
   - árboles del inventario municipal, a partir de su posición real.
3. **Formatos:**
   - **DXF** para AutoCAD y Rhino: capas EDIFICIOS, TERRENO, CALLES y ARBOLES, con 3DFACE y polilíneas;
   - **OBJ** para Blender, Rhino y SketchUp: un objeto por capa;
   - **STL** binario para impresión 3D: solo mallas (las calles, que son líneas, no van).
4. **Coordenadas:** locales en metros desde la esquina suroeste, o UTM 31N ETRS89 (EPSG:25831) para que encaje con la cartografía oficial.
5. **Atribución:** © OpenStreetMap (ODbL), ICGC (CC BY 4.0) y Open Data BCN, dentro del fichero.

## Fuera de alcance

- La detección de árboles por satélite: se usa el inventario real, más fiable pero solo para el arbolado viario de Barcelona.
- La textura con la ortofoto.
- Zonas fuera del área de Barcelona que ya carga el gemelo.

## Tareas

1. **Geometría pura** (`shared/entorno.js`): extruir edificios, malla de terreno, árboles de baja resolución, recorte de polígonos y líneas al rectángulo, y UTM 31N. *Tests:* un cubo da 12 triángulos cerrados; el recorte deja la parte de dentro; UTM en el meridiano central da E = 500 000.
2. **Exportadores:** `aOBJ`, `aSTL` y `aDXF`. *Tests:* el OBJ tiene un objeto por capa e índices que empiezan en 1; el STL ocupa 84 + 50·n bytes; el DXF tiene HEADER, TABLES con las capas, ENTITIES con 3DFACE y EOF.
3. **Datos** (`src/entornoDatos.js`): teselas z14 de OSM y DEM del rectángulo, y árboles de `trees.bin`. Se reutiliza la descarga del worker de teselas, sacada a `src/teselas.js`.
4. **Interfaz:** botón y panel en el mapa, rectángulo de la zona, capas, formato, origen de coordenadas y descarga con progreso. *Prueba:* de extremo a extremo, descargando un DXF y un OBJ de Sant Antoni.
