# HyperMap 64

Selector de perfiles de control para ports nativos de Nintendo Switch. Autor: **miguelfdz**.

## Instalación

1. Copia `hypermap64.nro` a `/switch/` de la microSD.
2. Abre cada port al menos una vez para que cree su configuración. Ciérralo completamente antes de cambiar el perfil.
3. Abre **HyperMap 64** en Homebrew Menu. Usa la cruceta para elegir el port y el mando, **A** para aplicar y **B** para salir. **X** vuelve a leer el catálogo.
4. Abre el port con el mando elegido como jugador 1.

Esta versión desactiva JIT y usa el renderizador por CPU para reducir el consumo de memoria. Falta verificar la apertura desde **Álbum** en hardware. La entrada a Homebrew Menu manteniendo **R** al abrir un título sigue disponible si Álbum falla.

## Ports y mandos

| Familia | Archivo de configuración | Compatibilidad inicial |
| --- | --- | --- |
| `soh` | `shipofharkinian.json` | Ship of Harkinian (Ocarina of Time), Switch 9.3.0 |
| `2ship` | `2ship2harkinian.json` | 2 Ship 2 Harkinian (Majora’s Mask), Switch 5.0.1 |

HyperMap 64 busca esos archivos directamente en `/switch/` y en sus subcarpetas inmediatas. Si encuentra varias instalaciones, muestra la carpeta de cada una. Los botones C del Hyperkin deben llegar como direcciones del stick derecho. Hyperkin desactiva el giroscopio. Switch Pro / Joy-Con restaura la calibración guardada, si existe. El juego decide qué sensor leer cuando hay varios mandos conectados.

## Registrar otro port

Para registrar una variante compatible que use otro nombre de archivo, copia `catalogo.ejemplo.json` a `/switch/hypermap64/catalogo.json` y ajusta cada entrada. Usa el nombre directo de la carpeta dentro de `/switch/`, el nombre de su JSON y la familia que corresponda. Pulsa **X** en HyperMap 64 para incorporarla.

Antes de registrarla, confirma que comparte el esquema de configuración de la familia elegida, la misma interpretación de los botones SDL, los mismos identificadores de N64 y las mismas opciones de cámara. La app comprueba la estructura y `ConfigVersion` al cargar entradas de ese catálogo. Para un port con otro formato se necesita un perfil específico.

El selector guarda una copia del JSON anterior con el sufijo `.selector-anterior` y conserva la calibración Pro aparte con el sufijo `.selector-gyro-pro`. Si necesitas revertir manualmente, cierra el port y recupera el JSON previo.

## Compilar y probar

Requiere Node.js 22 y npm.

```sh
npm ci
npm test
npm run build
```

La compilación produce un `hypermap64.nro` con el runtime incluido. Usa [nx.js](https://github.com/TooTallNate/nx.js) y [jsonc-parser](https://github.com/microsoft/node-jsonc-parser). El NRO incluye sus avisos de licencia.
