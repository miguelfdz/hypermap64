import { applyEdits, findNodeAtLocation, modify, parseTree } from './json-edit.js';

const SWITCH_GUID = '0000000053776974636820436f6e7400';
const CONTROLLERS_PATH = ['CVars', 'gSettings', 'Controllers'];

function playerControls(config, game, index = 0) {
  const controllers = game?.controllerKey ? config.CVars?.[game.controllerKey] : config.CVars?.gSettings?.Controllers;
  const port = controllers?.['Port' + (index + 1)];
  if (!port?.Buttons || !controllers.ButtonMappings || !controllers.AxisDirectionMappings ||
      (!game?.controllerKey && !port.RightStick) ||
      Object.values(port.Buttons).some(ids => typeof ids !== 'string')) {
    throw new Error('Unexpected Player ' + (index + 1) + ' configuration format.');
  }
  return { controls: controllers, port };
}

// Profiles use P0 as a template. Only the mapping IDs change between ports.
function playerButtons(profile, index) {
  return Object.fromEntries(Object.entries(profile.buttons).map(([id, binding]) =>
    [id.replace(/^P0-/, 'P' + index + '-'), binding]));
}

function buttonBit(id, index) {
  const match = /^P(\d+)-B(\d+)-SDL/.exec(id);
  return match && Number(match[1]) === index ? match[2] : null;
}

export function activeProfile(config, game, index = 0) {
  const { port } = playerControls(config, game, index);
  return ['pro', 'hyperkin'].find(mode => {
    const profile = game[mode];
    if (!profile) return false;
    const expected = playerButtons(profile, index);
    const managed = new Set(Object.values(expected).map(b => b.Bitmask + 'ButtonMappingIds'));
    const ids = Object.entries(port.Buttons)
      .filter(([key]) => !game.preserveOtherButtons || managed.has(key))
      .flatMap(([key, value]) => value.split(',').filter(id => buttonBit(id, index))
        .map(id => expected[id]?.Bitmask + 'ButtonMappingIds' === key ? id : 'unknown'));
    return Object.keys(expected).sort().join(',') === ids.sort().join(',');
  });
}

export function applyProfile(config, game, mode, savedGyro, index = 0) {
  const { controls, port } = playerControls(config, game, index);
  const profile = game[mode];
  const bindings = playerButtons(profile, index);
  const buttons = port.Buttons;
  const mappingsByBit = new Map();
  for (const [id, binding] of Object.entries(bindings)) {
    const key = binding.Bitmask + 'ButtonMappingIds';
    if (!mappingsByBit.has(key)) mappingsByBit.set(key, []);
    mappingsByBit.get(key).push(id);
  }
  const buttonKeys = game.preserveOtherButtons
    ? mappingsByBit.keys()
    : new Set([...Object.keys(buttons), ...mappingsByBit.keys()]);
  for (const key of buttonKeys) {
    const other = (buttons[key] || '').split(',').filter(id => id && !buttonBit(id, index));
    const ids = [...(mappingsByBit.get(key) || []), ...other];
    buttons[key] = ids.length ? ids.join(',') + ',' : '';
  }
  for (const id of Object.keys(controls.ButtonMappings)) {
    const bit = buttonBit(id, index);
    if (bit && (!game.preserveOtherButtons || mappingsByBit.has(bit + 'ButtonMappingIds'))) {
      delete controls.ButtonMappings[id];
    }
  }
  Object.assign(controls.ButtonMappings, bindings);
  if (profile.rightStick) {
    Object.assign(controls.AxisDirectionMappings, profile.stickDefinitions);
    for (const key of Object.keys(port.RightStick)) {
      if (key.endsWith('MappingIds')) port.RightStick[key] = '';
    }
    Object.assign(port.RightStick, profile.rightStick);
  }

  if (game.proGyro && port.Gyro) {
    delete port.Gyro.SelectorPreviousMappingId;
    if (mode === 'hyperkin') delete port.Gyro.GyroMappingId;
  }
  if (mode === 'pro' && savedGyro) {
    const { id, mapping } = savedGyro;
    (controls.GyroMappings ??= {})[id] = mapping;
    (port.Gyro ??= {}).GyroMappingId = id;
  }

  for (const path of game.cameraKeys ?? []) {
    const keys = path.split('.');
    const name = keys.pop();
    let target = config;
    for (const key of keys) target = target[key] ??= {};
    if (Object.hasOwn(profile.camera, path)) target[name] = profile.camera[path];
    else delete target[name];
  }
}

function configuredGyro(config) {
  const { controls, port } = playerControls(config);
  const gyro = port.Gyro;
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
  const mappings = playerControls(config).controls.GyroMappings ?? {};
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

function toggleRightStick(fs, path, config, game, mode, index = 0) {
  const { controls, port } = playerControls(config, game, index);
  const isRightStickGamepadMapping = id => id.startsWith('P' + index + '-S1-') && /-D\d+-SDL/.test(id);
  // The previous Smash preset swapped L/Z. Exclude Pro, which also binds ZL to Z.
  const legacy = game.legacyHyperkinShoulders?.every(template => {
    const id = template.replace(/^P0-/, 'P' + index + '-');
    const ids = port.Buttons[buttonBit(id, index) + 'ButtonMappingIds']?.split(',')
      .filter(value => buttonBit(value, index));
    return ids?.length === 1 && ids[0] === id;
  });
  const wasHyperkin = legacy || activeProfile(config, game, index) === 'hyperkin';
  const stick = port.RightStick ?? {};
  const snapshotPath = path + '.selector-stick-pro' + (index ? '-p' + (index + 1) : '');
  if (mode === 'hyperkin') {
    const mappings = {};
    const definitions = {};
    for (const [key, value] of Object.entries(stick)) {
      if (!key.endsWith('AxisDirectionMappingIds') || typeof value !== 'string') continue;
      const ids = value.split(',').filter(Boolean);
      const analog = ids.filter(isRightStickGamepadMapping);
      if (!analog.length) continue;
      mappings[key] = analog;
      for (const id of analog) {
        if (Object.hasOwn(controls.AxisDirectionMappings, id)) definitions[id] = controls.AxisDirectionMappings[id];
      }
      const remaining = ids.filter(id => !isRightStickGamepadMapping(id));
      stick[key] = remaining.length ? remaining.join(',') + ',' : '';
    }
    const previous = readText(fs, snapshotPath);
    if (Object.keys(mappings).length || !wasHyperkin) {
      return [snapshotPath, previous, JSON.stringify({ mappings, definitions }) + '\n'];
    }
  } else if (wasHyperkin) {
    const snapshot = readText(fs, snapshotPath);
    if (snapshot === null) return;
    const { mappings, definitions } = JSON.parse(snapshot);
    if (!Object.values(mappings).every(ids => Array.isArray(ids) && ids.every(isRightStickGamepadMapping)) ||
        !Object.keys(definitions).every(isRightStickGamepadMapping)) {
      throw new Error('Invalid stick backup for Player ' + (index + 1) + '.');
    }
    for (const [key, analog] of Object.entries(mappings)) {
      const ids = (stick[key] ?? '').split(',').filter(Boolean);
      stick[key] = [...new Set([...analog, ...ids])].join(',') + ',';
    }
    if (Object.keys(mappings).length) port.RightStick = stick;
    Object.assign(controls.AxisDirectionMappings, definitions);
  }
}

export function changeProfile(fs, path, game, mode, usesMappingFile) {
  if (!game?.[mode]) throw new Error('This profile is not available for the port yet.');
  const before = readText(fs, path);
  if (before === null) throw new Error('Game configuration not found.');
  const previous = JSON.parse(before);
  const config = JSON.parse(before);
  const gyroPath = path + '.selector-gyro-pro';
  const gyro = game.proGyro ? configuredGyro(previous) : null;
  if (mode === 'hyperkin' && gyro) {
    replaceText(fs, gyroPath, readText(fs, gyroPath), JSON.stringify(gyro) + '\n');
  }
  const savedGyro = mode === 'pro' && game.proGyro
    ? gyro ?? JSON.parse(readText(fs, gyroPath)) ?? game.proGyro : null;
  const snapshot = game.toggleRightStick && toggleRightStick(fs, path, config, game, mode);
  if (snapshot) replaceText(fs, ...snapshot);
  applyProfile(config, game, mode, savedGyro);
  const edited = updateChangedValues(before, previous, config);
  const updated = game.proGyro ? repairGyroDecimals(edited, config) : edited;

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

// Physical N64 L, R and Z in capture order. Translate Switch inputs to SDL.
const n64Shoulders = [32, 16, 8192];
const switchShoulders = { L: 'SDLB9', R: 'SDLB10', ZL: 'SDLA4-ADP', ZR: 'SDLA5-ADP' };

function calibratedProfile(game, inputs) {
  if (!inputs) return game;
  if (!game.calibrateShoulders || !Array.isArray(inputs) || inputs.length !== 3 ||
      new Set(inputs).size !== 3 || inputs.some(name => !Object.hasOwn(switchShoulders, name))) {
    throw new Error('Invalid Hyperkin calibration.');
  }
  const buttons = Object.fromEntries(Object.entries(game.hyperkin.buttons)
    .filter(([, binding]) => !n64Shoulders.includes(binding.Bitmask)));
  inputs.forEach((name, i) => {
    const Bitmask = n64Shoulders[i];
    const id = 'P0-B' + Bitmask + '-' + switchShoulders[name];
    buttons[id] = name.startsWith('Z')
      ? { Bitmask, ButtonMappingClass: 'SDLAxisDirectionToButtonMapping', SDLControllerAxis: name === 'ZL' ? 4 : 5, AxisDirection: 1 }
      : { Bitmask, ButtonMappingClass: 'SDLButtonToButtonMapping', SDLControllerButton: name === 'L' ? 9 : 10 };
  });
  return { ...game, hyperkin: { ...game.hyperkin, buttons } };
}

export function readCalibrations(fs, path, game) {
  if (!game.calibrateShoulders) return [];
  const saved = JSON.parse(readText(fs, path + '.selector-hyperkin') ?? '[]');
  if (!Array.isArray(saved)) throw new Error('Invalid Hyperkin calibration file.');
  return saved;
}

export function playerModes(config, game, calibrations = []) {
  return Array.from({ length: game.maxPlayers }, (_, index) => {
    if (!config.CVars?.[game.controllerKey]?.['Port' + (index + 1)]) return 'unavailable';
    return activeProfile(config, calibratedProfile(game, calibrations[index]), index) ?? 'custom';
  });
}

// Multiplayer ports share a mapping table. Stage all edits before replacing the game file once.
export function changePlayers(fs, path, game, choices, captures = []) {
  if (!game.controllerKey || !game.toggleRightStick || ![2, 3, 4].includes(game.maxPlayers) ||
      choices.length !== game.maxPlayers ||
      choices.some(mode => !['keep', 'hyperkin', 'pro'].includes(mode))) {
    throw new Error('Invalid player selection.');
  }
  const before = readText(fs, path);
  if (before === null) throw new Error('Game configuration not found.');
  const previous = JSON.parse(before);
  const config = JSON.parse(before);
  const snapshots = [];
  const calibrations = readCalibrations(fs, path, game);
  let calibrated = false;
  for (const [index, mode] of choices.entries()) {
    if (mode === 'keep') continue;
    const current = calibratedProfile(game, calibrations[index]);
    const snapshot = toggleRightStick(fs, path, config, current, mode, index);
    if (snapshot) snapshots.push(snapshot);
    if (mode === 'hyperkin' && captures[index]) {
      calibrations[index] = captures[index];
      calibrated = true;
    }
    applyProfile(config, calibratedProfile(game, calibrations[index]), mode, null, index);
  }
  if (calibrated) {
    const name = path + '.selector-hyperkin';
    snapshots.push([name, readText(fs, name), JSON.stringify(calibrations) + '\n']);
  }
  const result = playerModes(config, game, calibrations);
  const updated = updateChangedValues(before, previous, config);
  const written = [];
  try {
    for (const snapshot of snapshots) {
      replaceText(fs, ...snapshot);
      written.push(snapshot);
    }
    replaceText(fs, path, before, updated);
  } catch (error) {
    for (const [name, oldText, newText] of written.reverse()) {
      if (oldText === null) fs.removeSync(name);
      else replaceText(fs, name, newText, oldText);
    }
    throw error;
  }
  return result;
}
