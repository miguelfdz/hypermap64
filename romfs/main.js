import { activeProfile, changeProfile, findConfig, readText } from './config.js';

const profiles = JSON.parse(new TextDecoder().decode(Switch.readFileSync('romfs:/profiles.json')));
const games = [
  { id: '2ship', name: "Majora’s Mask" },
  { id: 'soh', name: 'Ocarina of Time' },
];
const modes = [
  { id: 'pro', name: 'Switch Pro' },
  { id: 'hyperkin', name: 'Hyperkin N64' },
];
const ctx = screen.getContext('2d');
const width = screen.width;
const height = screen.height;
const button = { B: 0, A: 1, Up: 12, Down: 13, Left: 14, Right: 15 };
const previous = new Set();
let gameIndex = 0;
let modeIndex = 0;
let released = false;
let message = '';
let failed = false;

function refresh(game) {
  try {
    game.path = findConfig(Switch, profiles[game.id], game.id);
    game.mode = activeProfile(JSON.parse(readText(Switch, game.path)), profiles[game.id]);
    game.error = '';
  } catch (error) {
    game.path = '';
    game.mode = undefined;
    game.error = error.message;
  }
}

for (const game of games) refresh(game);

function drawText(text, x, y, size = 26, color = '#e9eff6', bold = false, maxWidth = width - 140) {
  ctx.fillStyle = color;
  ctx.font = (bold ? 'bold ' : '') + size + 'px sans-serif';
  ctx.fillText(text, x, y, maxWidth);
}

function draw() {
  const scale = Math.min(width / 1280, height / 720);
  ctx.fillStyle = '#101722';
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.translate((width - 1280 * scale) / 2, (height - 720 * scale) / 2);
  ctx.scale(scale, scale);
  drawText('Selector de controles', 76, 107, 50, '#f5f7fa', true);
  drawText('Cierra el juego antes de cambiar su perfil.', 78, 156, 26, '#b7c8d7');
  for (let index = 0; index < games.length; index++) {
    const game = games[index];
    const y = 215 + index * 144;
    drawText(game.name, 80, y + 31, 31, '#f5f7fa', true);
    const selectedMode = modes.find(mode => mode.id === game.mode);
    drawText(game.error ? 'Configuración no disponible' : 'Activo: ' + (selectedMode?.name || 'Personalizado'),
      81, y + 75, 23, '#b7c8d7');
    for (let column = 0; column < modes.length; column++) {
      const x = 520 + column * 344;
      const focused = index === gameIndex && column === modeIndex;
      ctx.fillStyle = focused ? '#acf0d0' : '#252f3f';
      ctx.fillRect(x, y, 310, 99);
      drawText(modes[column].name, x + 26, y + 62, 31, focused ? '#122b23' : '#e9eff6', focused, 264);
    }
  }
  const status = message || games[gameIndex].error;
  if (status) drawText(status, 80, 568, 25, failed || !message ? '#ffc3a7' : '#acf0d0', false, 1120);
  drawText('Cruceta  Elegir      A  Aplicar      B  Salir', 80, 657, 26, '#b7c8d7');
  ctx.restore();
}

function frame() {
  const pressed = new Set();
  for (const pad of navigator.getGamepads()) {
    if (!pad) continue;
    for (const [name, index] of Object.entries(button)) {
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
    gameIndex = 1 - gameIndex;
    message = '';
  }
  if (edge('Left') || edge('Right')) {
    modeIndex = 1 - modeIndex;
    message = '';
  }
  if (edge('A')) {
    const game = games[gameIndex];
    const mode = modes[modeIndex];
    refresh(game);
    try {
      if (!game.path) throw new Error(game.error);
      game.mode = changeProfile(Switch, game.path, profiles[game.id], mode.id, game.id === 'soh');
      message = mode.name + ' aplicado. Ya puedes volver a abrir el juego.';
      failed = false;
    } catch (error) {
      message = error.message;
      failed = true;
    }
  }
  previous.clear();
  for (const name of pressed) previous.add(name);
  draw();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
