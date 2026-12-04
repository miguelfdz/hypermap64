import { changeProfile } from './config.js';
import { loadCatalog, refreshEntry } from './catalog.js';

function readEmbedded(name) {
  return JSON.parse(new TextDecoder().decode(Switch.readFileSync('romfs:/' + name)));
}

const profiles = readEmbedded('profiles.json');
const { version } = readEmbedded('build-info.json');
const modes = [
  { id: 'hyperkin', label: 'Hyperkin N64' },
  { id: 'pro', label: 'Switch Pro / Joy-Con' },
];
const ctx = screen.getContext('2d');
const buttonIds = { B: 0, A: 1, X: 3, Up: 12, Down: 13, Left: 14, Right: 15 };
const colors = {
  bg: '#141322', panel: '#201f34', row: '#2b2942', frame: '#393553', violet: '#ad98fd',
  light: '#f5f2ff', muted: '#b8b2cd', blue: '#78aefc', green: '#6fe2b2',
  yellow: '#f8cd61', red: '#ff969c',
};

let catalog = loadCatalog(Switch, profiles);
let row = 0;
let modeIndex = 0;
let previous = new Set();
let released = false;
let status = '';
let failed = false;
let redraw = true;
let lastRuntimeError;

function report(error) {
  const detail = error?.stack || String(error);
  if (detail === lastRuntimeError) return;
  lastRuntimeError = detail;
  console.printErr('[HyperMap 64] ' + detail + '\n');
  status = 'Error de la app. Revisa /switch/nxjs-debug.log.';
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

function label(text, x, y, color = colors.light, size = 23, bold = false, maxWidth = 1100) {
  ctx.fillStyle = color;
  ctx.font = (bold ? 'bold ' : '') + size + 'px sans-serif';
  ctx.fillText(text, x, y, maxWidth);
}

function disk(x, y, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function controller() {
  ctx.save();
  ctx.translate(818, 287);
  ctx.fillStyle = '#77718e';
  ctx.beginPath();
  ctx.moveTo(15, 15);
  ctx.bezierCurveTo(50, -6, 290, -6, 325, 15);
  ctx.bezierCurveTo(357, 40, 350, 109, 346, 147);
  ctx.bezierCurveTo(340, 178, 316, 170, 300, 142);
  ctx.lineTo(263, 109);
  ctx.lineTo(219, 109);
  ctx.lineTo(193, 177);
  ctx.bezierCurveTo(178, 205, 161, 205, 146, 177);
  ctx.lineTo(118, 109);
  ctx.lineTo(77, 109);
  ctx.lineTo(39, 142);
  ctx.bezierCurveTo(25, 169, 1, 175, -5, 148);
  ctx.bezierCurveTo(-9, 108, -17, 40, 15, 15);
  ctx.fill();
  box(42, 60, 47, 15, '#242337');
  box(58, 44, 15, 47, '#242337');
  disk(168, 57, 8, '#e76b7b');
  disk(169, 111, 23, '#3d3a51');
  disk(169, 108, 12, '#bab5cc');
  disk(270, 79, 15, colors.blue);
  disk(243, 94, 14, colors.green);
  for (const [x, y] of [[301, 28], [301, 66], [282, 47], [320, 47]]) disk(x, y, 8, colors.yellow);
  ctx.restore();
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
  label('HyperMap 64', 72, 91, colors.light, 51, true);
  label('Perfiles para mandos N64 en ports de Switch', 74, 130, colors.muted, 23);
  label('v' + version + ' · miguelfdz', 1014, 91, colors.muted, 20, false, 216);

  box(48, 168, 708, 392, colors.panel);
  box(780, 168, 452, 392, colors.panel);
  label('Ports', 72, 204, colors.light, 25, true);
  label((row + 1) + ' / ' + catalog.games.length, 652, 204, colors.muted, 19, false, 78);
  const first = Math.min(Math.max(0, row - 3), Math.max(0, catalog.games.length - 4));
  for (const [index, game] of catalog.games.slice(first, first + 4).entries()) {
    const active = index + first === row;
    const y = 222 + index * 79;
    box(64, y, 676, 68, active ? colors.frame : colors.row);
    if (active) box(64, y, 5, 68, colors.violet);
    label(game.name, 84, y + 27, colors.light, 26, active, 504);
    const selected = modes.find(mode => mode.id === game.mode);
    label(game.error ? 'Configuración no disponible' : selected?.label || 'Configuración personalizada',
      84, y + 51, game.error ? colors.red : colors.muted, 17, false, 615);
  }

  label('Perfil a aplicar', 803, 205, colors.light, 25, true);
  for (const [i, mode] of modes.entries()) {
    const selected = i === modeIndex;
    const x = 799 + 210 * i;
    box(x, 226, 202, 49, selected ? colors.violet : colors.row);
    label(mode.label, x + 12, 257, selected ? colors.bg : colors.light, 20, selected, 180);
  }
  controller();
  const hyperkin = modes[modeIndex].id === 'hyperkin';
  label(hyperkin ? 'Botones C originales · Sin giroscopio' : 'Stick derecho y controles por movimiento',
    806, 528, hyperkin ? colors.yellow : colors.green, 20, false, 405);

  const message = status || catalog.games[row]?.error || catalog.warning || 'Cierra el juego antes de aplicar un perfil.';
  label(message, 49, 603, failed || (!status && catalog.games[row]?.error) ? colors.red : colors.muted, 22, false, 1178);
  box(48, 626, 1184, 1, colors.frame);
  label('Cruceta  Elegir        A  Aplicar        X  Actualizar        B  Salir', 49, 666, colors.muted, 23);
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
  if (edge('Left') || edge('Right')) {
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
  if (edge('A')) {
    const game = catalog.games[row];
    const mode = modes[modeIndex];
    try {
      refreshEntry(Switch, game);
      if (game.error) throw new Error(game.error);
      game.mode = changeProfile(Switch, game.path, game.profile, mode.id, game.id === 'soh');
      status = mode.label + ' aplicado. Vuelve a abrir el juego.';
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
  }
}

requestAnimationFrame(frame);
