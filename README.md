<p align="center">
  <img src="docs/images/hypermap64-icon.png" alt="HyperMap 64 app icon" width="112" height="112">
</p>

<h1 align="center">HyperMap 64</h1>

<p align="center">
  Switch between an N64 controller connected through a <strong>Hyperkin adapter</strong><br>
  and a <strong>Nintendo Switch Pro Controller</strong> directly on your Switch.
</p>

<p align="center">
  <a href="https://github.com/miguelfdz/hypermap64/releases/tag/v2.1.0"><strong>Download v2.1.0 for Switch</strong></a>
  ·
  <a href="#build-from-source">Build the English NRO</a>
</p>

| Hyperkin N64 | Switch Pro |
| --- | --- |
| ![Ghostship selected with the Hyperkin N64 profile highlighted](docs/images/ghostship-hyperkin.png) | ![Ghostship selected with the Switch Pro profile highlighted](docs/images/ghostship-switch-pro.png) |

## Supported ports

The links below point to Switch builds. Controller support depends on the configuration format of the installed build.

| Game | Port | Profiles | Configuration file |
| --- | --- | --- | --- |
| The Legend of Zelda: Ocarina of Time | [Ship of Harkinian](https://github.com/timschneeb/Shipwright-Switch) | Hyperkin N64 and Switch Pro | `shipofharkinian.json` |
| The Legend of Zelda: Majora’s Mask | [2 Ship 2 Harkinian](https://github.com/reflex909/2ship2harkinian-Switch) | Hyperkin N64 and Switch Pro | `2ship2harkinian.json` |
| Super Mario 64 | [Ghostship](https://github.com/HarbourMasters/Ghostship) · [Switch build](https://github.com/Parm-1/ghostship-deko3d) | Hyperkin N64 and Switch Pro | `ghostship.cfg.json` |
| Smash Remix | [BattleShip-Remix](https://github.com/lucasliet/BattleShip-remix) | Hyperkin N64 and Switch Pro | `BattleShip.cfg.json` |

Ghostship and BattleShip-Remix use the `CVars.gControllers` configuration format. The two Zelda ports also offer a shared **Switch Pro / Joy-Con** profile. The game determines which motion sensor to use when multiple controllers are connected.

### Local multiplayer in Smash Remix · v2.2.0 preview

[Build this branch](#build-from-source) for the four-player editor. The published v2.1.0 download only changes Player 1. This preview has been tested with a Switch configuration file. The Hyperkin preset uses the measured Switch inputs for N64 L, R and Z. In-game verification is pending.

![HyperMap 64 editor preview with Hyperkin N64 on Players 1 and 4 and Switch Pro on Players 2 and 3](docs/images/smash-remix-players.png)

1. Close BattleShip-Remix. Highlight **Smash Remix** in HyperMap 64 and press **A**.
2. Use **↑/↓** to select a player and **←/→** to cycle through **Keep current**, **Hyperkin N64** and **Switch Pro**. Each row starts on **Keep current**. The smaller label shows the saved profile. **Custom** means the button bindings differ from both presets.
3. Optionally press **X** to copy the highlighted choice to all available players. Adjust individual rows afterward. Missing ports stay unavailable.
4. Press **A** to save all changes together or **B** to discard them. Connect the controllers in player order and reopen the game.

Profiles follow player slots. HyperMap 64 does not identify a physical adapter automatically. If two controllers trade places, check the order in the game. HyperMap 64 looks for `/switch/BattleShip-Remix/BattleShip.cfg.json`. In renamed folders it checks for `CVars.gRemix` to distinguish Remix from the original BattleShip port.

### Calibrate the Hyperkin shoulder buttons

If R shields or Z taunts in Smash Remix, highlight the Hyperkin player's row and press **Y** on a Joy-Con or Pro Controller. Press and release **L**, **R**, then **Z** on the same physical N64 controller. Follow the prompts, leave other players on **Keep current**, and press **A** to save. **B** cancels calibration. The editor shows Switch inputs and cannot distinguish two buttons that send the same input. Duplicate inputs are rejected.

![Example of the Hyperkin calibration prompts with two inputs recorded](docs/images/hyperkin-calibration.png)

Calibration follows the player slot and applies only to Hyperkin. **Copy to all** copies the profile choice and leaves each player's calibration independent. Recalibrate after changing adapters if needed.

### Coming soon

| Game | Port | Status |
| --- | --- | --- |
| Mario Kart 64 | SpaghettiKart | Detected via `spaghettify.cfg.json`. Profile validation pending. |
| Star Fox 64 | Starship | Detected via `starship.cfg.json`. Profile validation pending. |

## Install and switch profiles

1. Copy `hypermap64.nro` to `/switch/` on your microSD card.
2. Launch the game port once to generate its controller configuration, then close it completely.
3. Open **HyperMap 64** in the Homebrew Menu. Press **↑/↓** to choose a port. For Smash Remix, press **A** to configure players. For single-player games, use **←/→** to choose a profile and **A** to apply it. Use **X** to refresh the catalog and **B** to exit.
4. Reopen the game with the controllers in the desired order.

HyperMap 64 finds known configuration files in `/switch/` and its immediate subfolders. If a port is installed in more than one folder, the catalog shows each installation separately. Ports with pending profiles appear when their configuration is found and are read-only.

If the app closes when launched from **Album**, try holding **R** while launching a title to open the Homebrew Menu. Diagnostic output is available in `/switch/nxjs-debug.log`.

## Controller mappings and backups

- **Hyperkin N64.** The adapter sends the four C buttons as right-stick directions. HyperMap 64 maps those directions back to the original N64 C buttons.
- **Switch Pro in Ghostship.** X activates C Down, Y activates C Left, ZL activates Z, and + activates Start. The right stick also acts as the four C buttons.
- **Switch Pro in Smash Remix.** R maps to N64 R. Both ZR and ZL map to N64 Z. L maps to N64 L. X activates C Up, Y activates C Left, + activates Start and the right stick acts as the four C buttons.
- **Hyperkin N64 in Smash Remix.** The default uses Switch **ZR → N64 L**, **R → N64 R** and **L → N64 Z**. Saved calibrations take priority. Use **Y** if your adapter reports different inputs. When upgrading from an earlier build, select the profile again for each affected player and press **A**. **Keep current** preserves the old assignments.
- **Motion controls in Zelda.** Hyperkin disables gyro input. Switching back to Switch Pro / Joy-Con restores the saved calibration when available.

| File suffix | What it saves |
| --- | --- |
| `.selector-anterior` | Previous game configuration |
| `.selector-hyperkin` | Hyperkin shoulder calibration by player slot |
| `.selector-gyro-pro` | Saved Zelda gyro calibration |
| `.selector-stick-pro` | Player 1 analog right-stick bindings for Ghostship and BattleShip-Remix (compatible with v2.1.0) |
| `.selector-stick-pro-p2` through `.selector-stick-pro-p4` | Individual Pro right-stick bindings for Players 2–4 |

## Register a compatible variant

Start with [the example catalog](catalogo.ejemplo.json) and save it as `/switch/hypermap64/catalogo.json`. Each entry uses `nombre` for the display name, `carpeta` for the immediate subfolder, `configuracion` for the JSON filename, and `compatibilidad` for the port family. Press **X** in the app to refresh the catalog.

Variants must share their family's configuration format, SDL indices, and camera options. HyperMap 64 checks the registered variant's structure and `ConfigVersion`.

## Adding multiplayer ports

Single-player profiles use the existing menu by default. For compatible ports with a shared `ButtonMappings` table and separate `Port1` through `Port4` entries, use BattleShip-Remix in `romfs/profiles.json` as a template. Set `maxPlayers` to 2–4, specify `controllerKey`, enable `toggleRightStick` and provide both button profiles using P0 IDs. The editor generates each player's IDs and stores separate stick backups. Check the game's SDL mappings and controller routing before enabling it. Games with different mapping formats need a separate adapter.

## Build from source

Requires Node.js 22 and npm.

```sh
npm ci
npm test
npm run build
```

The build produces `hypermap64.nro` with its runtime included. HyperMap 64 uses [nx.js](https://github.com/TooTallNate/nx.js) and [jsonc-parser](https://github.com/microsoft/node-jsonc-parser).

Developed by **miguelfdz**.
