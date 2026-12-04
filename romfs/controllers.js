function outline(ctx, fill, edge, draw) {
  ctx.beginPath();
  draw();
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (edge) {
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = edge;
    ctx.stroke();
  }
}

function shade(ctx, top, bottom, from, to) {
  const paint = ctx.createLinearGradient(0, from, 0, to);
  paint.addColorStop(0, top);
  paint.addColorStop(1, bottom);
  return paint;
}

function circle(ctx, x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
}

function text(ctx, value, x, y, color, size) {
  ctx.fillStyle = color;
  ctx.font = 'bold ' + size + 'px sans-serif';
  ctx.fillText(value, x, y);
}

function cap(ctx, x, y, radius, top, bottom, name, color = '#ffffff') {
  circle(ctx, x, y + 2, radius + 2, '#131722');
  circle(ctx, x, y, radius, shade(ctx, top, bottom, y - radius, y + radius));
  const size = name.length > 1 ? radius * 0.66 : Math.max(8, radius * 0.91);
  text(ctx, name, x, y + size * 0.34, color, size);
}

function dpad(ctx, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  const arm = size * 0.31;
  outline(ctx, shade(ctx, '#515865', '#272b34', -size, size), '#161a22', () => {
    ctx.moveTo(-arm, -size);
    ctx.lineTo(arm, -size);
    ctx.lineTo(arm, -arm);
    ctx.lineTo(size, -arm);
    ctx.lineTo(size, arm);
    ctx.lineTo(arm, arm);
    ctx.lineTo(arm, size);
    ctx.lineTo(-arm, size);
    ctx.lineTo(-arm, arm);
    ctx.lineTo(-size, arm);
    ctx.lineTo(-size, -arm);
    ctx.lineTo(-arm, -arm);
  });
  ctx.restore();
}

function stick(ctx, x, y, radius, octagonal) {
  circle(ctx, x, y, radius, '#242a35');
  if (octagonal) {
    outline(ctx, '#4b515e', '#151923', () => {
      for (let index = 0; index < 8; index++) {
        const angle = Math.PI / 8 + (index * Math.PI) / 4;
        const px = x + Math.cos(angle) * radius * 0.8;
        const py = y + Math.sin(angle) * radius * 0.8;
        if (index === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    });
  }
  const color = octagonal ? '#b4bbc6' : '#626b78';
  circle(ctx, x, y + 3, radius * 0.62, '#0f131a');
  circle(ctx, x, y, radius * 0.57, shade(ctx, color, '#343b47', y - radius / 2, y + radius / 2));
  ctx.beginPath();
  ctx.arc(x, y, radius * 0.43, 0, 2 * Math.PI);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.7;
  ctx.stroke();
}

function n64(ctx) {
  outline(ctx, '#363c4a', '#212633', () => {
    ctx.moveTo(32, 83);
    ctx.bezierCurveTo(58, 50, 104, 49, 134, 40);
    ctx.lineTo(279, 40);
    ctx.bezierCurveTo(322, 50, 364, 53, 391, 84);
    ctx.lineTo(382, 118);
    ctx.lineTo(39, 116);
  });

  outline(ctx, shade(ctx, '#c7c9d1', '#7b828f', 45, 367), '#404755', () => {
    ctx.moveTo(59, 73);
    ctx.bezierCurveTo(108, 57, 140, 58, 174, 56);
    ctx.bezierCurveTo(237, 52, 303, 51, 359, 73);
    ctx.bezierCurveTo(397, 87, 408, 112, 412, 154);
    ctx.bezierCurveTo(420, 196, 421, 250, 409, 286);
    ctx.bezierCurveTo(403, 309, 384, 312, 370, 295);
    ctx.bezierCurveTo(351, 276, 342, 245, 333, 218);
    ctx.bezierCurveTo(329, 203, 289, 211, 274, 224);
    ctx.bezierCurveTo(260, 235, 259, 267, 252, 294);
    ctx.bezierCurveTo(244, 337, 233, 378, 216, 385);
    ctx.bezierCurveTo(186, 397, 174, 352, 165, 311);
    ctx.bezierCurveTo(158, 280, 152, 238, 140, 225);
    ctx.bezierCurveTo(126, 209, 93, 205, 86, 216);
    ctx.bezierCurveTo(75, 244, 71, 275, 55, 296);
    ctx.bezierCurveTo(41, 314, 22, 310, 14, 286);
    ctx.bezierCurveTo(3, 251, 3, 207, 7, 171);
    ctx.bezierCurveTo(8, 125, 21, 91, 59, 73);
  });

  outline(ctx, shade(ctx, '#e7e8ec', '#a0a7b3', 26, 223), '#747b88', () => {
    ctx.moveTo(118, 56);
    ctx.bezierCurveTo(129, 24, 161, 19, 210, 17);
    ctx.bezierCurveTo(259, 17, 292, 24, 303, 56);
    ctx.bezierCurveTo(361, 65, 390, 85, 397, 126);
    ctx.bezierCurveTo(408, 168, 385, 192, 349, 202);
    ctx.bezierCurveTo(322, 210, 286, 208, 272, 225);
    ctx.bezierCurveTo(254, 244, 254, 276, 245, 311);
    ctx.bezierCurveTo(235, 353, 226, 378, 210, 379);
    ctx.bezierCurveTo(192, 379, 184, 352, 174, 312);
    ctx.bezierCurveTo(166, 276, 163, 247, 148, 229);
    ctx.bezierCurveTo(130, 207, 101, 213, 73, 203);
    ctx.bezierCurveTo(32, 192, 13, 168, 21, 128);
    ctx.bezierCurveTo(29, 89, 56, 69, 118, 56);
  });

  ctx.strokeStyle = '#87909c';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(119, 55);
  ctx.lineTo(134, 116);
  ctx.moveTo(302, 55);
  ctx.lineTo(286, 116);
  ctx.stroke();
  circle(ctx, 82, 140, 37, '#858d9a');
  dpad(ctx, 82, 140, 27);
  cap(ctx, 209, 154, 15, '#f87c71', '#af2e34', 'START');
  stick(ctx, 210, 232, 42, true);
  cap(ctx, 284, 151, 15, '#60b880', '#236d47', 'B');
  cap(ctx, 312, 178, 16, '#74a8ef', '#315faf', 'A');
  circle(ctx, 344, 125, 34, '#939aa7');
  text(ctx, 'C', 344, 130, '#333b4b', 15);
  for (const [x, y, arrow] of [[344, 98, '▲'], [319, 125, '◀'], [369, 125, '▶'], [344, 152, '▼']]) {
    cap(ctx, x, y, 12, '#fff17a', '#d19a22', arrow, '#30240b');
  }
}

const PRO_WIDTH_SCALE = 0.84;

function pro(ctx) {
  ctx.save();
  ctx.scale(PRO_WIDTH_SCALE, 1);
  outline(ctx, '#232731', '#090c12', () => {
    ctx.moveTo(35, 71);
    ctx.bezierCurveTo(51, 35, 85, 30, 122, 40);
    ctx.lineTo(278, 40);
    ctx.bezierCurveTo(317, 30, 346, 37, 365, 71);
    ctx.lineTo(355, 109);
    ctx.lineTo(46, 109);
  });
  outline(ctx, shade(ctx, '#68717d', '#292e37', 45, 239), '#151923', () => {
    ctx.moveTo(61, 60);
    ctx.bezierCurveTo(91, 44, 139, 50, 200, 50);
    ctx.bezierCurveTo(263, 50, 308, 45, 339, 60);
    ctx.bezierCurveTo(373, 78, 378, 120, 393, 198);
    ctx.bezierCurveTo(402, 237, 390, 258, 372, 262);
    ctx.bezierCurveTo(346, 269, 333, 244, 315, 210);
    ctx.bezierCurveTo(306, 193, 294, 185, 279, 185);
    ctx.lineTo(121, 185);
    ctx.bezierCurveTo(102, 185, 92, 195, 83, 211);
    ctx.bezierCurveTo(65, 245, 51, 270, 28, 262);
    ctx.bezierCurveTo(10, 258, 0, 233, 7, 198);
    ctx.bezierCurveTo(20, 126, 27, 77, 61, 60);
  });
  outline(ctx, shade(ctx, '#7e8793', '#3e4652', 50, 192), '#454d5b', () => {
    ctx.moveTo(62, 63);
    ctx.bezierCurveTo(99, 47, 142, 53, 200, 52);
    ctx.bezierCurveTo(255, 53, 302, 48, 337, 63);
    ctx.bezierCurveTo(367, 81, 371, 108, 355, 144);
    ctx.bezierCurveTo(347, 166, 323, 185, 279, 185);
    ctx.lineTo(121, 185);
    ctx.bezierCurveTo(80, 185, 52, 166, 45, 145);
    ctx.bezierCurveTo(29, 114, 35, 80, 62, 63);
  });

  ctx.restore();

  const xInShell = x => x * PRO_WIDTH_SCALE;
  stick(ctx, xInShell(91), 101, 31, false);
  dpad(ctx, xInShell(132), 155, 22);
  stick(ctx, xInShell(236), 151, 30, false);
  for (const [x, y, name] of [[163, 84, '−'], [226, 84, '+'], [176, 111, '□'], [216, 111, '⌂']]) {
    cap(ctx, xInShell(x), y, 8, '#5e6774', '#303641', name);
  }
  for (const [x, y, name] of [[305, 75, 'X'], [332, 99, 'A'], [305, 123, 'B'], [278, 99, 'Y']]) {
    cap(ctx, xInShell(x), y, 12, '#626b77', '#252b35', name);
  }
}

export function drawController(ctx, mode, x, y, width, height) {
  const hyperkin = mode === 'hyperkin';
  const baseWidth = hyperkin ? 420 : 400 * PRO_WIDTH_SCALE;
  const baseHeight = hyperkin ? 390 : 265;
  const scale = Math.min(width / baseWidth, height / baseHeight);
  ctx.save();
  ctx.translate(x + (width - baseWidth * scale) / 2, y + (height - baseHeight * scale) / 2);
  ctx.scale(scale, scale);
  ctx.textAlign = 'center';
  if (hyperkin) n64(ctx);
  else pro(ctx);
  ctx.restore();
}
