import { changePlayers, changeProfile } from './config.js';
import { loadCatalog, refreshEntry } from './catalog.js';
import { drawController } from './controllers.js';

function readEmbedded(name) {
  return JSON.parse(new TextDecoder().decode(Switch.readFileSync('romfs:/' + name)));
}

const modes = [
  { id: 'hyperkin', label: 'Hyperkin N64' },
  { id: 'pro', label: 'Switch Pro / Joy-Con' },
];
const buttonIds = { B: 0, A: 1, Y: 2, X: 3, Up: 12, Down: 13, Left: 14, Right: 15 };
const n64Buttons = ['L', 'R', 'Z'];
const shoulderIds = { L: 4, R: 5, ZL: 6, ZR: 7 };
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
let editor;
const playerLabels = { keep: 'Keep current', pro: 'Switch Pro', hyperkin: 'Hyperkin N64', custom: 'Custom', unavailable: 'Unavailable' };
const choices = ['keep', 'hyperkin', 'pro'];
let previous = new Set();
let released = false;
let status = '';
let failed = false;
let redraw = true;
let lastRuntimeError;
let firstMenu = true;

function selectedMode(game) {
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

function drawPlayers(game) {
  const { index, pending } = editor;
  label(game.name, 72, 204, colors.light, 25, 648);
  label('Player ' + (index + 1), 804, 205, colors.light, 25);
  game.players.forEach((mode, i) => {
    const y = 222 + i * 79;
    const focused = i === index;
    box(64, y, 676, 68, focused ? colors.frame : colors.row);
    if (focused) box(64, y, 5, 68, colors.violet);
    label('Player ' + (i + 1), 84, y + 28, colors.light, 24);
    label('Current · ' + playerLabels[mode], 84, y + 52, colors.muted, 18);
    const value = playerLabels[pending[i]];
    label(focused && mode !== 'unavailable' ? '←   ' + value + '   →' : value,
      447, y + 42, pending[i] === 'keep' ? colors.muted : colors.green, 23, 270);
  });
  const selected = pending[index] === 'keep' ? game.players[index] : pending[index];
  if (!editor.capture) label(playerLabels[selected], 804, 254, colors.green, 28);
  if (editor.capture) {
    const { values } = editor.capture;
    label('Hyperkin · Press N64 ' + n64Buttons[values.length], 804, 255, colors.green, 26);
    n64Buttons.forEach((name, i) => {
      label('N64 ' + name, 804, 325 + i * 65, colors.light, 22);
      label(values[i] ?? (i === values.length ? 'Press now' : 'Waiting'), 994, 325 + i * 65,
        i === values.length ? colors.yellow : colors.muted, 22);
    });
  } else if (selected === 'pro' || selected === 'hyperkin') {
    drawController(ctx, selected, 804, 280, 403, 224);
    label(selected === 'pro' ? (game.profile.proHint ?? 'Switch Pro') : 'N64 C buttons · No gyro',
      804, 528, colors.muted, 19, 405);
  } else {
    label(selected === 'custom' ? 'Choose a profile or keep your bindings.' : 'Port missing from the configuration.',
      804, 326, colors.muted, 21, 400);
  }
  const hint = editor.capture ? 'Press and release one button at a time on the same N64 controller.'
    : 'Press a shoulder button to see its Switch input. Connect controllers in player order.';
  label(status || editor.input || hint,
    49, 603, failed ? colors.red : colors.muted, 22, 1178);
  box(48, 626, 1184, 1, colors.frame);
  const calibrate = game.profile.calibrateShoulders ? 'Y  Calibrate N64     ' : '';
  label(editor.capture ? 'B  Cancel calibration'
    : '↑↓  Player     ←→  Profile     ' + calibrate + 'X  Copy to all     A  Save changes     B  Cancel',
    49, 666, colors.muted, 22);
}

function captureShoulder(edge, inputs) {
  const { capture, index } = editor;
  if (edge('B')) {
    editor.capture = undefined;
    status = '';
    return;
  }
  if (!inputs.length) {
    capture.ready = true;
    return;
  }
  if (!capture.ready) return;
  capture.ready = false;
  const { pad, held } = inputs[0];
  if (inputs.length !== 1 || held.length !== 1) {
    status = 'Multiple inputs detected. Release all buttons and try again.';
  } else if (capture.pad !== undefined && capture.pad !== pad) {
    status = 'Use the same controller for all three buttons.';
  } else if (capture.values.includes(held[0])) {
    const prior = n64Buttons[capture.values.indexOf(held[0])];
    status = 'Duplicate Switch input ' + held[0] + ' on N64 ' + prior + ' and ' + n64Buttons[capture.values.length] + '. Retry or press B.';
  } else {
    status = '';
    capture.pad = pad;
    capture.values.push(held[0]);
    if (capture.values.length === n64Buttons.length) {
      editor.captures[index] = capture.values;
      editor.pending[index] = 'hyperkin';
      editor.capture = undefined;
      status = 'Player ' + (index + 1) + ' · N64 L / R / Z → ' + capture.values.join(' / ') + '   ·   A to save';
    }
  }
}

function editPlayers(game, edge) {
  const { index, pending } = editor;
  const count = pending.length;
  if (edge('B')) {
    editor = undefined;
  } else if (edge('Up') || edge('Down')) {
    editor.index = (index + (edge('Up') ? -1 : 1) + count) % count;
  } else if (edge('A')) {
    if (pending.every(mode => mode === 'keep')) {
      status = 'No changes selected.';
      return;
    }
    game.players = changePlayers(Switch, game.path, game.profile, pending, editor.captures);
    editor = undefined;
    status = 'Player profiles saved. Reopen the game.';
    return;
  } else if (game.players[index] !== 'unavailable') {
    if (edge('Y') && game.profile.calibrateShoulders) {
      editor.capture = { values: [], ready: !editor.input };
    } else if (edge('Left') || edge('Right')) {
      const next = choices.indexOf(pending[index]) + (edge('Left') ? -1 : 1);
      pending[index] = choices[(next + choices.length) % choices.length];
    } else if (edge('X')) {
      editor.pending = game.players.map(mode => mode === 'unavailable' ? 'keep' : pending[index]);
    }
  }
}

function drawSingleProfile(game) {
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
      const proHint = 'X → C↓   Y → C←   Right stick → C buttons';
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
  if (editor) {
    drawPlayers(catalog.games[row]);
    ctx.restore();
    return;
  }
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
      : game.players ? game.players.map((mode, i) => 'P' + (i + 1) + ' ' + playerLabels[mode]).join('   ·   ')
      : selected ? modeLabel(game, selected) : 'Custom configuration';
    label(game.error ? 'Configuration unavailable' : detail,
      84, y + 51, game.error ? colors.red : colors.muted, 17, 615);
  }

  const game = catalog.games[row];
  if (game?.players) {
    label('Local multiplayer', 804, 205, colors.light, 25);
    game.players.forEach((mode, i) => {
      const y = 250 + i * 62;
      label('P' + (i + 1), 804, y, colors.violet, 21);
      label(playerLabels[mode], 888, y, colors.light, 22);
    });
    label('A  Configure players', 804, 528, colors.green, 21);
  } else {
    drawSingleProfile(game);
  }

  const selected = selectedMode(game);
  const message = status || game?.error || catalog.warning || (game?.detection
    ? 'A profile for this port is still pending.' : 'Close the game before applying a profile.');
  label(message, 49, 603, failed || (!status && game?.error) ? colors.red : colors.muted, 22, 1178);
  box(48, 626, 1184, 1, colors.frame);
  label(game?.players ? '↑↓  Port        A  Configure players        X  Refresh        B  Exit'
    : selected && !game.error ? 'D-pad  Select        A  Apply        X  Refresh        B  Exit'
    : 'D-pad  Select        X  Refresh        B  Exit', 49, 666, colors.muted, 23);
  ctx.restore();
}

function frame() {
  const pressed = new Set();
  const inputs = [];
  for (const pad of navigator.getGamepads()) {
    if (!pad) continue;
    if (editor) {
      const held = Object.keys(shoulderIds).filter(name => pad.buttons[shoulderIds[name]]?.pressed);
      if (held.length) inputs.push({ pad: pad.index, held });
    }
    for (const [name, index] of Object.entries(buttonIds)) {
      if (pad.buttons[index]?.pressed) pressed.add(name);
    }
  }
  if (pressed.size === 0) released = true;
  const edge = name => released && pressed.has(name) && !previous.has(name);
  if (editor) {
    const input = inputs.length ? 'Switch input   ' + inputs.map(({ pad, held }) =>
      'Pad ' + (pad + 1) + ' · ' + held.join(' + ')).join('     /     ') : '';
    if (input !== editor.input) {
      editor.input = input;
      if (input && !failed) status = '';
      redraw = true;
    }
    if (editor.capture) {
      captureShoulder(edge, inputs);
      if (edge('B')) redraw = true;
    } else if ([...pressed].some(edge)) {
      status = '';
      failed = false;
      try {
        editPlayers(catalog.games[row], edge);
      } catch (error) {
        status = error.message;
        failed = true;
      }
      redraw = true;
    }
  } else {
    handleCatalog(edge);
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

function handleCatalog(edge) {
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
  if (!selectedGame?.players && selectedGame?.profile?.hyperkin && selectedGame.profile.pro && (edge('Left') || edge('Right'))) {
    modeIndex = 1 - modeIndex;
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
      if (game.players) {
        editor = { index: 0, captures: [], pending: game.players.map(() => 'keep') };
        failed = false;
        status = '';
        redraw = true;
        return;
      }
      game.mode = changeProfile(Switch, game.path, game.profile, mode.id, game.id === 'soh');
      status = modeLabel(game, mode) + ' applied. Reopen the game.';
      failed = false;
    } catch (error) {
      status = error.message;
      failed = true;
    }
    redraw = true;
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
