import { changeProfile } from './config.js';
import { loadCatalog, refreshEntry } from './catalog.js';
import { drawController } from './controllers.js';

function readEmbedded(name) {
  return JSON.parse(new TextDecoder().decode(Switch.readFileSync('romfs:/' + name)));
}

const modes = [
  { id: 'hyperkin', label: 'Hyperkin N64' },
  { id: 'pro', label: 'Switch Pro / Joy-Con' },
];
const buttonIds = { B: 0, A: 1, X: 3, Up: 12, Down: 13, Left: 14, Right: 15 };
const colors = {
  bg: '#141322', panel: '#201f34', row: '#2b2942', frame: '#393553', violet: '#ad98fd',
  light: '#f5f2ff', muted: '#b8b2cd', green: '#6fe2b2',
  yellow: '#f8cd61', red: '#ff969c',
};

let ctx;
let profiles;
let version;
let catalog;
let row = 0;
let modeIndex = 0;
let previous = new Set();
let released = false;
let status = '';
let failed = false;
let redraw = true;
let lastRuntimeError;
let firstMenu = true;

function selectedMode(game) {
  if (game?.profile?.defaultMode) return modes.find(mode => mode.id === (game.choice ?? game.profile.defaultMode));
  return game?.profile?.[modes[modeIndex].id] ? modes[modeIndex] : modes.find(mode => game?.profile?.[mode.id]);
}

function modeLabel(game, mode) {
  return game.profile?.toggleRightStick && mode.id === 'pro' ? 'Switch Pro' : mode.label;
}

function trace(message) {
  console.printErr?.('[HyperMap 64] ' + message + '\n');
}

function report(error) {
  const detail = [String(error), error?.stack].filter(Boolean).join('\n');
  if (detail === lastRuntimeError) return;
  lastRuntimeError = detail;
  trace(detail);
  status = 'App error. Check /switch/nxjs-debug.log.';
  failed = true;
  redraw = true;
}

addEventListener('error', event => {
  event.preventDefault();
  report(event.error);
});
addEventListener('unhandledrejection', event => {
  event.preventDefault();
  report(event.reason);
});

function box(x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function label(text, x, y, color = colors.light, size = 23, maxWidth = 1100) {
  ctx.fillStyle = color;
  // nx.js only registers the regular weight of the system font.
  ctx.font = size + 'px sans-serif';
  ctx.fillText(text, x, y, maxWidth);
}

function draw() {
  const width = screen.width;
  const height = screen.height;
  const scale = Math.min(width / 1280, height / 720);
  box(0, 0, width, height, colors.bg);
  ctx.save();
  ctx.translate((width - 1280 * scale) / 2, (height - 720 * scale) / 2);
  ctx.scale(scale, scale);

  box(48, 48, 5, 92, colors.violet);
  label('HyperMap 64', 72, 91, colors.light, 51);
  label('N64 controller profiles for Switch ports', 74, 130, colors.muted, 23);
  label('v' + version + ' · miguelfdz', 1014, 91, colors.muted, 20, 216);

  box(48, 168, 708, 392, colors.panel);
  box(780, 168, 452, 392, colors.panel);
  label('Ports', 72, 204, colors.light, 25);
  label((row + 1) + ' / ' + catalog.games.length, 652, 204, colors.muted, 19, 78);
  const first = Math.min(Math.max(0, row - 3), Math.max(0, catalog.games.length - 4));
  for (const [index, game] of catalog.games.slice(first, first + 4).entries()) {
    const active = index + first === row;
    const y = 222 + index * 79;
    box(64, y, 676, 68, active ? colors.frame : colors.row);
    if (active) box(64, y, 5, 68, colors.violet);
    label(game.name, 84, y + 27, colors.light, 26, 504);
    const selected = modes.find(mode => mode.id === game.mode);
    const detail = game.detection ? 'Detected · Profile pending'
      : selected ? modeLabel(game, selected) : 'Custom configuration';
    label(game.error ? 'Configuration unavailable' : detail,
      84, y + 51, game.error ? colors.red : colors.muted, 17, 615);
  }

  const game = catalog.games[row];
  const available = modes.filter(mode => game?.profile?.[mode.id]);
  const selected = selectedMode(game);
  label(available.length ? 'Select a profile' : 'Profile pending', 803, 205, colors.light, 25);
  for (const [i, mode] of available.entries()) {
    const x = 799 + 210 * i;
    const width = available.length === 1 ? 412 : 202;
    box(x, 226, width, 49, selected === mode ? colors.violet : colors.row);
    label(modeLabel(game, mode),
      x + 12, 257, selected === mode ? colors.bg : colors.light, 20, width - 22);
  }
  if (selected) {
    drawController(ctx, selected.id, 804, 284, 403, 224);
    if (game.profile?.toggleRightStick) {
      const hyperkin = selected.id === 'hyperkin';
      const proHint = game.id === 'BattleShip-Remix'
        ? 'X → C↑   Y → C←   Right stick → C buttons'
        : 'X → C↓   Y → C←   Right stick → C buttons';
      label(hyperkin ? 'N64 C buttons · No gyro' : proHint,
        806, 528, hyperkin ? colors.yellow : colors.green, 19, 405);
    } else {
      const hyperkin = selected.id === 'hyperkin';
      label(hyperkin ? 'Original C buttons · No gyro' : 'Right stick and motion controls',
        806, 528, hyperkin ? colors.yellow : colors.green, 20, 405);
    }
  } else {
    label('Configuration detected.', 803, 260, colors.muted, 20, 401);
  }

  const message = status || game?.error || catalog.warning || (game?.detection
    ? 'A profile for this port is still pending.' : 'Close the game before applying a profile.');
  label(message, 49, 603, failed || (!status && game?.error) ? colors.red : colors.muted, 22, 1178);
  box(48, 626, 1184, 1, colors.frame);
  label(selected && !game.error ? 'D-pad  Select        A  Apply        X  Refresh        B  Exit'
    : 'D-pad  Select        X  Refresh        B  Exit', 49, 666, colors.muted, 23);
  ctx.restore();
}

function frame() {
  const pressed = new Set();
  for (const pad of navigator.getGamepads()) {
    if (!pad) continue;
    for (const [name, index] of Object.entries(buttonIds)) {
      if (pad.buttons[index]?.pressed) pressed.add(name);
    }
  }
  if (pressed.size === 0) released = true;
  const edge = name => released && pressed.has(name) && !previous.has(name);
  if (edge('B')) {
    Switch.exit();
    return;
  }
  if (edge('Up') || edge('Down')) {
    row = (row + (edge('Up') ? -1 : 1) + catalog.games.length) % catalog.games.length;
    status = '';
    redraw = true;
  }
  const selectedGame = catalog.games[row];
  if (selectedGame?.profile?.hyperkin && selectedGame.profile.pro && (edge('Left') || edge('Right'))) {
    if (selectedGame.profile.defaultMode) {
      selectedGame.choice = selectedMode(selectedGame).id === 'pro' ? 'hyperkin' : 'pro';
    } else {
      modeIndex = 1 - modeIndex;
    }
    status = '';
    redraw = true;
  }
  if (edge('X')) {
    const selection = catalog.games[row]?.path;
    catalog = loadCatalog(Switch, profiles);
    row = Math.max(0, catalog.games.findIndex(game => game.path === selection));
    status = catalog.warning;
    failed = Boolean(status);
    redraw = true;
  }
  if (edge('A') && selectedMode(catalog.games[row])) {
    const game = catalog.games[row];
    const mode = selectedMode(game);
    try {
      refreshEntry(Switch, game);
      if (game.error) throw new Error(game.error);
      game.mode = changeProfile(Switch, game.path, game.profile, mode.id, game.id === 'soh');
      status = modeLabel(game, mode) + ' applied. Reopen the game.';
      failed = false;
    } catch (error) {
      status = error.message;
      failed = true;
    }
    redraw = true;
  }
  previous = pressed;
  requestAnimationFrame(frame);
  if (redraw) {
    redraw = false;
    draw();
    if (firstMenu) {
      firstMenu = false;
      trace('Menu rendered');
    }
  }
}

function start() {
  try {
    trace('Starting. Applet type: ' + (Switch.appletType?.() ?? 'unknown'));
    ctx = screen.getContext('2d');
    if (!ctx) throw new Error('2D screen unavailable');
    trace('Canvas available: ' + screen.width + 'x' + screen.height);
    box(0, 0, screen.width, screen.height, colors.bg);
    label('HyperMap 64', 48, 84);
    label('Loading catalog…', 48, 126, colors.muted);
    requestAnimationFrame(() => {
      try {
        profiles = readEmbedded('profiles.json');
        ({ version } = readEmbedded('build-info.json'));
        trace('Profiles loaded');
        catalog = loadCatalog(Switch, profiles);
        trace('Catalog loaded: ' + catalog.games.length + ' entries');
        requestAnimationFrame(frame);
      } catch (error) {
        showStartupError(error);
      }
    });
  } catch (error) {
    showStartupError(error);
  }
}

function showStartupError(error) {
  report(error);
  if (!ctx) return;
  box(0, 0, screen.width, screen.height, colors.bg);
  label('HyperMap 64', 48, 84);
  label('Startup error. Check /switch/nxjs-debug.log.', 48, 126, colors.red);
  label('Press + to exit', 48, 165, colors.muted);
}

start();
