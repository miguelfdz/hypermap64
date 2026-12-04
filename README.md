# HyperMap 64

Cambia entre un mando de Nintendo 64 con adaptador **Hyperkin** y un **Switch Pro** directamente desde tu Nintendo Switch. Elige el port, aplica el perfil y vuelve a abrir el juego.

[Descargar HyperMap 64 v2.0.8](https://github.com/miguelfdz/hypermap64/releases/tag/v2.0.8)

| Perfil Hyperkin N64 | Perfil Switch Pro |
| --- | --- |
| ![Selector de Ghostship con el perfil Hyperkin N64 seleccionado](docs/images/ghostship-hyperkin.png) | ![Selector de Ghostship con el perfil Switch Pro seleccionado](docs/images/ghostship-switch-pro.png) |

*Vistas de la interfaz de HyperMap 64 v2.0.8.*

## Ports compatibles

### Probados en Nintendo Switch

| Juego | Port | Mandos probados | Configuración |
| --- | --- | --- | --- |
| The Legend of Zelda: Ocarina of Time | Ship of Harkinian | Hyperkin N64 y Switch Pro | `shipofharkinian.json` |
| The Legend of Zelda: Majora’s Mask | 2 Ship 2 Harkinian | Hyperkin N64 y Switch Pro | `2ship2harkinian.json` |
| Super Mario 64 | Ghostship | Hyperkin N64 y Switch Pro | `ghostship.cfg.json` |

La compatibilidad corresponde a las compilaciones probadas. En Ghostship se usa el formato de configuración `CVars.gControllers`. Los Zelda ofrecen un perfil compartido **Switch Pro / Joy-Con**. El juego elige el sensor activo cuando hay varios mandos conectados.

### Coming soon

| Juego | Port | Estado |
| --- | --- | --- |
| Mario Kart 64 | SpaghettiKart | Detecta `spaghettify.cfg.json`. Perfil pendiente de validar. |
| Star Fox 64 | Starship | Detecta `starship.cfg.json`. Perfil pendiente de validar. |

## Instalación y uso

1. Descarga `hypermap64.nro` desde la release y cópialo a `/switch/` en la microSD.
2. Abre el port al menos una vez para que genere su JSON. Cierra el juego por completo antes de cambiar de perfil.
3. Abre **HyperMap 64** desde Homebrew Menu. Usa **↑/↓** para elegir el port, **←/→** para elegir el mando y **A** para aplicar. Pulsa **X** para actualizar el catálogo o **B** para salir.
4. Vuelve a abrir el port con el mando elegido como jugador 1.

HyperMap 64 busca los JSON conocidos en `/switch/` y sus subcarpetas inmediatas. Si detecta varias instalaciones del mismo port, muestra la carpeta de cada copia. Los ports de **Coming soon** aparecen en el catálogo cuando se encuentra su JSON y el selector solo lo lee.

Si HyperMap 64 se cierra al abrirlo desde **Álbum**, prueba a abrir Homebrew Menu manteniendo **R** al iniciar un título. El registro de diagnóstico se guarda en `/switch/nxjs-debug.log`.

## Mapeo y copias de seguridad

- **Hyperkin N64.** El adaptador envía los botones C como direcciones del stick derecho. El perfil traduce esas direcciones a los cuatro botones C de N64.
- **Switch Pro en Ghostship.** A, B, L, R y la cruceta se corresponden con los del N64. X activa C abajo, Y activa C izquierda, ZL activa Z y + activa Start. El stick derecho también acciona los cuatro botones C.
- **Giroscopio en los Zelda.** El perfil Hyperkin lo desactiva. Al volver a Switch Pro / Joy-Con, el selector restaura la calibración guardada cuando existe.
- **Archivos de respaldo.** El selector guarda la configuración anterior como `.selector-anterior`. También conserva la calibración de los Zelda en `.selector-gyro-pro` y las asignaciones analógicas del stick derecho de Ghostship en `.selector-stick-pro`.

## Registrar una variante compatible

Usa [`catalogo.ejemplo.json`](catalogo.ejemplo.json) como plantilla y guárdala en `/switch/hypermap64/catalogo.json`. Indica la carpeta inmediata dentro de `/switch/`, el nombre del JSON y la familia compatible. Pulsa **X** para actualizar el catálogo.

Las variantes deben compartir con su familia el formato de configuración, los índices SDL y las opciones de cámara. HyperMap 64 verifica la estructura y `ConfigVersion` de las variantes registradas. Los ports con un formato propio requieren un perfil específico.

## Compilar y probar

Requiere Node.js 22 y npm.

```sh
npm ci
npm test
npm run build
```

La compilación genera `hypermap64.nro` con el runtime incluido. El proyecto usa [nx.js](https://github.com/TooTallNate/nx.js) y [jsonc-parser](https://github.com/microsoft/node-jsonc-parser).

Desarrollado por **miguelfdz**.
