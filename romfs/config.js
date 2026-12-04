import { applyEdits, findNodeAtLocation, modify, parseTree } from './json-edit.js';

const SWITCH_GUID = '0000000053776974636820436f6e7400';
const isGamepadButton = id => /^P0-B\d+-SDL/.test(id);
const CONTROLLERS_PATH = ['CVars', 'gSettings', 'Controllers'];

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

export function applyProfile(config, game, mode, savedGyro) {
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

  if (controls.Port1.Gyro) {
    delete controls.Port1.Gyro.SelectorPreviousMappingId;
    if (mode === 'hyperkin') delete controls.Port1.Gyro.GyroMappingId;
  }
  if (mode === 'pro' && savedGyro) {
    const { id, mapping } = savedGyro;
    (controls.GyroMappings ??= {})[id] = mapping;
    (controls.Port1.Gyro ??= {}).GyroMappingId = id;
  }

  for (const path of game.cameraKeys) {
    const keys = path.split('.');
    const name = keys.pop();
    let target = config;
    for (const key of keys) target = target[key] ??= {};
    if (Object.hasOwn(profile.camera, path)) target[name] = profile.camera[path];
    else delete target[name];
  }
}

function configuredGyro(config) {
  const controls = port1(config);
  const gyro = controls.Port1.Gyro;
  const id = gyro?.GyroMappingId || gyro?.SelectorPreviousMappingId;
  const mapping = controls.GyroMappings?.[id];
  if (mapping?.GyroMappingClass === 'SDLGyroMapping' &&
      Number.isFinite(mapping.Sensitivity) && mapping.Sensitivity >= 0 && mapping.Sensitivity <= 1) {
    return { id, mapping };
  }
  return null;
}

function updateChangedValues(text, previous, next, path = []) {
  if (Object.is(previous, next)) return text;
  if (previous && next && typeof previous === 'object' && typeof next === 'object') {
    for (const key of new Set([...Object.keys(previous), ...Object.keys(next)])) {
      text = updateChangedValues(text, previous[key], next[key], [...path, key]);
    }
    return text;
  }
  return applyEdits(text, modify(text, path, next, {
    formattingOptions: { insertSpaces: true, tabSize: 4 },
  }));
}

function repairGyroDecimals(text, config) {
  const mappings = port1(config).GyroMappings ?? {};
  const tree = parseTree(text);
  const repairs = [];
  for (const [id, mapping] of Object.entries(mappings)) {
    if (mapping.GyroMappingClass !== 'SDLGyroMapping') continue;
    for (const field of ['Sensitivity', 'NeutralPitch', 'NeutralRoll', 'NeutralYaw']) {
      const node = findNodeAtLocation(tree, [...CONTROLLERS_PATH, 'GyroMappings', id, field]);
      if (node?.type !== 'number') continue;
      const source = text.slice(node.offset, node.offset + node.length);
      if (/^-?\d+$/.test(source)) {
        repairs.push({ offset: node.offset + node.length, length: 0, content: '.0' });
      }
    }
  }
  return applyEdits(text, repairs);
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
  if (previous === null) {
    fs.renameSync(stage, path);
    return;
  }
  if (fileExists(fs, backup)) fs.removeSync(backup);
  fs.renameSync(path, backup);
  try {
    fs.renameSync(stage, path);
  } catch (error) {
    fs.renameSync(backup, path);
    throw error;
  }
}

export function changeProfile(fs, path, game, mode, usesMappingFile) {
  const before = readText(fs, path);
  if (before === null) throw new Error('No se encontró la configuración del juego.');
  const previous = JSON.parse(before);
  const config = JSON.parse(before);
  const gyroPath = path + '.selector-gyro-pro';
  const gyro = configuredGyro(previous);
  if (mode === 'hyperkin' && gyro) {
    replaceText(fs, gyroPath, readText(fs, gyroPath), JSON.stringify(gyro) + '\n');
  }
  const savedGyro = mode === 'pro' ? gyro ?? JSON.parse(readText(fs, gyroPath)) ?? game.proGyro : null;
  applyProfile(config, game, mode, savedGyro);
  const updated = repairGyroDecimals(updateChangedValues(before, previous, config), config);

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
