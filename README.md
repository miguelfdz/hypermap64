<p align="center">
  <img src="docs/images/hypermap64-icon.png" alt="HyperMap 64 app icon" width="112" height="112">
</p>

<h1 align="center">HyperMap 64</h1>

<p align="center">
  Switch between an N64 controller connected through a <strong>Hyperkin adapter</strong><br>
  and a <strong>Nintendo Switch Pro Controller</strong> directly on your Switch.
</p>

<p align="center">
  <a href="https://github.com/miguelfdz/hypermap64/releases/tag/v2.0.9"><strong>Download v2.0.9 for Switch</strong></a>
  ·
  <a href="#build-from-source">Build the English NRO</a>
</p>

| Hyperkin N64 | Switch Pro |
| --- | --- |
| ![Ghostship selected with the Hyperkin N64 profile highlighted](docs/images/ghostship-hyperkin.png) | ![Ghostship selected with the Switch Pro profile highlighted](docs/images/ghostship-switch-pro.png) |

## Supported ports

### Tested on Nintendo Switch

| Game | Port | Controllers tested | Configuration file |
| --- | --- | --- | --- |
| The Legend of Zelda: Ocarina of Time | Ship of Harkinian | Hyperkin N64 and Switch Pro | `shipofharkinian.json` |
| The Legend of Zelda: Majora’s Mask | 2 Ship 2 Harkinian | Hyperkin N64 and Switch Pro | `2ship2harkinian.json` |
| Super Mario 64 | Ghostship | Hyperkin N64 and Switch Pro | `ghostship.cfg.json` |

Compatibility depends on the port build. Ghostship and BattleShip-Remix use the `CVars.gControllers` configuration format. The two Zelda ports also offer a shared **Switch Pro / Joy-Con** profile. The game determines which motion sensor to use when multiple controllers are connected.

### Smash Remix · v2.1.0 preview

[BattleShip-Remix](https://github.com/lucasliet/BattleShip-remix) supports **Switch Pro** and **Hyperkin N64** in the [source build](#build-from-source). The v2.0.9 download predates this feature. Both profiles have been checked against a Switch configuration file. Testing with the physical adapter is pending.

Open the port once and close it. HyperMap 64 looks for `/switch/BattleShip-Remix/BattleShip.cfg.json`. In renamed folders it checks for `CVars.gRemix` to distinguish Remix from the original BattleShip port.

### Coming soon

| Game | Port | Status |
| --- | --- | --- |
| Mario Kart 64 | SpaghettiKart | Detected via `spaghettify.cfg.json`. Profile validation pending. |
| Star Fox 64 | Starship | Detected via `starship.cfg.json`. Profile validation pending. |

## Install and switch profiles

1. Copy `hypermap64.nro` to `/switch/` on your microSD card.
2. Launch the game port once to generate its controller configuration, then close it completely.
3. Open **HyperMap 64** in the Homebrew Menu. Press **↑/↓** to choose a port, **←/→** to choose a profile, and **A** to apply it. Use **X** to refresh the catalog and **B** to exit.
4. Reopen the game with your selected controller as Player 1.

HyperMap 64 finds known configuration files in `/switch/` and its immediate subfolders. If a port is installed in more than one folder, the catalog shows each installation separately. Ports with pending profiles appear when their configuration is found and are read-only.

If the app closes when launched from **Album**, try holding **R** while launching a title to open the Homebrew Menu. Diagnostic output is available in `/switch/nxjs-debug.log`.

## Controller mappings and backups

- **Hyperkin N64.** The adapter sends the four C buttons as right-stick directions. HyperMap 64 maps those directions back to the original N64 C buttons.
- **Switch Pro in Ghostship.** X activates C Down, Y activates C Left, ZL activates Z, and + activates Start. The right stick also acts as the four C buttons.
- **Switch Pro in Smash Remix.** The default selection maps X to C Up, Y to C Left, ZL to Z, ZR to R and + to Start. The right stick also acts as the four C buttons. Select Hyperkin N64 for the adapter. Only Player 1 changes.
- **Motion controls in Zelda.** Hyperkin disables gyro input. Switching back to Switch Pro / Joy-Con restores the saved calibration when available.

| File suffix | What it saves |
| --- | --- |
| `.selector-anterior` | Previous game configuration |
| `.selector-gyro-pro` | Saved Zelda gyro calibration |
| `.selector-stick-pro` | Ghostship and BattleShip-Remix analog right-stick bindings for the Pro profile |

## Register a compatible variant

Start with [the example catalog](catalogo.ejemplo.json) and save it as `/switch/hypermap64/catalogo.json`. Each entry uses `nombre` for the display name, `carpeta` for the immediate subfolder, `configuracion` for the JSON filename, and `compatibilidad` for the port family. Press **X** in the app to refresh the catalog.

Variants must share their family's configuration format, SDL indices, and camera options. HyperMap 64 checks the registered variant's structure and `ConfigVersion`.

## Build from source

Requires Node.js 22 and npm.

```sh
npm ci
npm test
npm run build
```

The build produces `hypermap64.nro` with its runtime included. HyperMap 64 uses [nx.js](https://github.com/TooTallNate/nx.js) and [jsonc-parser](https://github.com/microsoft/node-jsonc-parser).

Developed by **miguelfdz**.
