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

export function activeProfile(config, game, index = 0, ignoredBits = []) {
  const { port } = playerControls(config, game, index);
  return ['pro', 'hyperkin'].find(mode => {
    const profile = game[mode];
    if (!profile) return false;
    const expected = playerButtons(profile, index);
    for (const [id, binding] of Object.entries(expected)) {
      if (ignoredBits.includes(binding.Bitmask)) delete expected[id];
    }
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
  // Earlier builds let Hyperkin users customize L/R/Z. Recognize those
  // layouts only for right-stick recovery, never as a source of new bindings.
  const legacy = game.legacyShoulderBits?.every(bit => {
    const ids = port.Buttons[bit + 'ButtonMappingIds']?.split(',').filter(id => buttonBit(id, index));
    return ids?.length === 1;
  }) && activeProfile(config, game, index, game.legacyShoulderBits) === 'hyperkin';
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

export function playerModes(config, game) {
  return Array.from({ length: game.maxPlayers }, (_, index) => {
    if (!config.CVars?.[game.controllerKey]?.['Port' + (index + 1)]) return 'unavailable';
    return activeProfile(config, game, index) ?? 'custom';
  });
}

// Multiplayer ports share a mapping table. Stage all edits before replacing the game file once.
export function changePlayers(fs, path, game, choices) {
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
  for (const [index, mode] of choices.entries()) {
    if (mode === 'keep') continue;
    const snapshot = toggleRightStick(fs, path, config, game, mode, index);
    if (snapshot) snapshots.push(snapshot);
    applyProfile(config, game, mode, null, index);
  }
  const result = playerModes(config, game);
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
