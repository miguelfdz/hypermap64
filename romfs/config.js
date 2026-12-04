const SWITCH_GUID = '0000000053776974636820436f6e7400';
const isGamepadButton = id => /^P0-B\d+-SDL/.test(id);

function port1(config) {
  const controllers = config.CVars?.gSettings?.Controllers;
  if (!controllers?.Port1?.Buttons || !controllers.ButtonMappings ||
      !controllers.Port1.RightStick || !controllers.AxisDirectionMappings) {
    throw new Error('La configuración del puerto 1 no tiene el formato esperado.');
  }
  return controllers;
}

export function activeProfile(config, game) {
  const controls = port1(config);
  const ids = Object.values(controls.Port1.Buttons)
    .flatMap(value => value.split(',').filter(isGamepadButton)).sort().join(',');
  return ['pro', 'hyperkin'].find(mode => Object.keys(game[mode].buttons).sort().join(',') === ids);
}

export function applyProfile(config, game, mode) {
  const controls = port1(config);
  const profile = game[mode];
  const buttons = controls.Port1.Buttons;
  const mappingsByBit = new Map();
  for (const [id, binding] of Object.entries(profile.buttons)) {
    const key = binding.Bitmask + 'ButtonMappingIds';
    if (!mappingsByBit.has(key)) mappingsByBit.set(key, []);
    mappingsByBit.get(key).push(id);
  }
  for (const key of new Set([...Object.keys(buttons), ...mappingsByBit.keys()])) {
    const other = (buttons[key] || '').split(',').filter(id => id && !isGamepadButton(id));
    const ids = [...(mappingsByBit.get(key) || []), ...other];
    buttons[key] = ids.length ? ids.join(',') + ',' : '';
  }
  for (const id of Object.keys(controls.ButtonMappings)) {
    if (isGamepadButton(id)) delete controls.ButtonMappings[id];
  }
  Object.assign(controls.ButtonMappings, profile.buttons);
  Object.assign(controls.AxisDirectionMappings, profile.stickDefinitions);
  for (const key of Object.keys(controls.Port1.RightStick)) {
    if (key.endsWith('MappingIds')) controls.Port1.RightStick[key] = '';
  }
  Object.assign(controls.Port1.RightStick, profile.rightStick);

  for (const path of game.cameraKeys) {
    const keys = path.split('.');
    const name = keys.pop();
    let target = config;
    for (const key of keys) target = target[key] ??= {};
    if (Object.hasOwn(profile.camera, path)) target[name] = profile.camera[path];
    else delete target[name];
  }
}

export function withoutPartialMapping(text) {
  return (text.match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g) || []).filter(line => {
    const guid = line.trimStart().split(',', 1)[0].toLowerCase();
    return guid.length !== 32 || guid.slice(0, 4) + '0000' + guid.slice(8) !== SWITCH_GUID;
  }).join('');
}

const backupPath = path => path + '.selector-anterior';
const fileExists = (fs, path) => fs.statSync(path) !== null;

export function readText(fs, path) {
  const backup = backupPath(path);
  if (!fileExists(fs, path)) {
    if (!fileExists(fs, backup)) return null;
    fs.renameSync(backup, path);
  }
  return new TextDecoder().decode(fs.readFileSync(path));
}

export function replaceText(fs, path, previous, updated) {
  if (updated === previous) return;
  const backup = backupPath(path);
  const stage = path + '.selector-temporal';
  fs.writeFileSync(stage, updated);
  if (fileExists(fs, backup)) fs.removeSync(backup);
  fs.renameSync(path, backup);
  try {
    fs.renameSync(stage, path);
  } catch (error) {
    fs.renameSync(backup, path);
    throw error;
  }
}

export function findConfig(fs, game, gameId, root = 'sdmc:/switch') {
  const exists = path => fileExists(fs, path) || fileExists(fs, backupPath(path));
  const preferred = root + '/' + gameId + '/' + game.file;
  if (exists(preferred)) return preferred;
  if (!fileExists(fs, root)) throw new Error('No se encontró la carpeta /switch de la microSD.');
  const found = ['', ...fs.readDirSync(root)
    .filter(name => (fs.statSync(root + '/' + name)?.mode & 0o170000) === 0o040000)]
    .map(name => [root, name, game.file].filter(Boolean).join('/')).filter(exists);
  if (found.length > 1) throw new Error('Hay más de una configuración en /switch. Usa /switch/' + gameId + '.');
  if (found.length === 0) throw new Error('No se encontró ' + game.file + ' en /switch.');
  return found[0];
}

export function changeProfile(fs, path, game, mode, usesMappingFile) {
  const before = readText(fs, path);
  if (before === null) throw new Error('No se encontró la configuración del juego.');
  const config = JSON.parse(before);
  applyProfile(config, game, mode);
  const updated = JSON.stringify(config, null, 4) + '\n';

  const sdlPath = path.slice(0, path.lastIndexOf('/') + 1) + 'usergamepadmappings.txt';
  const sdl = usesMappingFile ? readText(fs, sdlPath) : null;
  const updatedSdl = sdl === null ? null : withoutPartialMapping(sdl);
  if (sdl !== null) replaceText(fs, sdlPath, sdl, updatedSdl);
  try {
    replaceText(fs, path, before, updated);
  } catch (error) {
    if (sdl !== null) replaceText(fs, sdlPath, updatedSdl, sdl);
    throw error;
  }
  return activeProfile(config, game);
}
