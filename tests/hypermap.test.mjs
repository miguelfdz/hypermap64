import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { changeProfile } from '../romfs/config.js';
import { loadCatalog, ROOT, CATALOG } from '../romfs/catalog.js';

const profiles = JSON.parse(readFileSync(new URL('../romfs/profiles.json', import.meta.url), 'utf8'));
const decoder = new TextEncoder();

function fixture(profile) {
  const { buttons, rightStick, stickDefinitions } = profile.pro;
  const refs = Object.fromEntries(Object.entries(buttons).map(([id, row]) =>
    [row.Bitmask + 'ButtonMappingIds', id + ',']));
  const doc = {
    ConfigVersion: profile.configVersion,
    CVars: { gSettings: { Controllers: {
      AxisDirectionMappings: stickDefinitions,
      ButtonMappings: buttons,
      GyroMappings: { P0: { ...profile.proGyro.mapping, NeutralPitch: 0.38 } },
      Port1: { Buttons: refs, RightStick: rightStick, Gyro: { GyroMappingId: 'P0' } },
    } } },
  };
  return JSON.stringify(doc, null, 4).replace(/^{/, '{\n    "NumberToKeep": 9223372036854775807,');
}

function fakeSwitch(folders, input) {
  const files = new Map(Object.entries(input));
  return {
    files,
    statSync(path) {
      if (folders.includes(path)) return { mode: 0o040755 };
      return files.has(path) ? { mode: 0o100644 } : null;
    },
    readDirSync(path) { return folders.filter(p => p.startsWith(path + '/')).map(p => p.slice(path.length + 1)); },
    readFileSync(path) { return decoder.encode(files.get(path)); },
    writeFileSync(path, text) { files.set(path, text); },
    removeSync(path) { files.delete(path); },
    renameSync(from, to) {
      assert.ok(files.has(from));
      assert.ok(!files.has(to));
      files.set(to, files.get(from));
      files.delete(from);
    },
  };
}

test('registra copias detectadas y variantes declaradas, con validación de versión y ruta', () => {
  const folders = [ROOT, ROOT + '/soh', ROOT + '/otra-copia', ROOT + '/mi-port', ROOT + '/incompatible'];
  const source = fixture(profiles.soh);
  const device = fakeSwitch(folders, {
    [ROOT + '/soh/shipofharkinian.json']: source,
    [ROOT + '/otra-copia/shipofharkinian.json']: source,
    [ROOT + '/mi-port/config.json']: source,
    [ROOT + '/incompatible/config.json']: source.replace('"ConfigVersion": 7', '"ConfigVersion": 88'),
    [CATALOG]: JSON.stringify({ version: 1, ports: [
      { nombre: 'Mi port', carpeta: 'mi-port', configuracion: 'config.json', compatibilidad: 'soh' },
      { nombre: 'Incompatible', carpeta: 'incompatible', configuracion: 'config.json', compatibilidad: 'soh' },
      { nombre: 'Inválido', carpeta: '..', configuracion: 'config.json', compatibilidad: 'soh' },
    ] }),
  });
  const { games, warning } = loadCatalog(device, profiles);
  assert.equal(games.filter(x => !x.error).length, 3);
  assert.equal(games.filter(x => x.name.includes('Ocarina') && !x.error).length, 2);
  assert.match(games.find(x => x.name === 'Incompatible').error, /versión/);
  assert.match(warning, /inválida/);
  assert.equal(games.find(x => x.name === 'Mi port').mode, 'pro');
});

test('una carpeta ilegible no bloquea el catálogo', () => {
  const unreadable = ROOT + '/carpeta-ilegible';
  const alternate = ROOT + '/otra-copia';
  const path = alternate + '/shipofharkinian.json';
  const device = fakeSwitch([ROOT, unreadable, alternate], { [path]: fixture(profiles.soh) });
  const statSync = device.statSync;
  device.statSync = candidate => {
    if (candidate === unreadable) throw new Error('simulated stat error');
    return statSync(candidate);
  };
  const catalog = loadCatalog(device, profiles);
  assert.equal(catalog.games.find(game => game.path === path)?.mode, 'pro');
});

for (const [id, profile] of Object.entries(profiles)) {
  test('alterna Hyperkin y Pro en ' + id, () => {
    const path = ROOT + '/' + id + '/' + profile.file;
    const device = fakeSwitch([ROOT], { [path]: fixture(profile) });
    for (const mode of ['hyperkin', 'pro', 'hyperkin', 'pro']) {
      assert.equal(changeProfile(device, path, profile, mode, id === 'soh'), mode);
      const text = device.files.get(path);
      assert.ok(text.includes('9223372036854775807'));
      assert.match(text, /"Sensitivity": 1\.0/);
      const controls = JSON.parse(text).CVars.gSettings.Controllers;
      assert.equal(controls.Port1.Gyro?.GyroMappingId, mode === 'pro' ? 'P0' : undefined);
      assert.equal(controls.GyroMappings.P0.NeutralPitch, 0.38);
    }
    assert.ok(device.files.has(path + '.selector-anterior'));
  });
}
test('el menú detecta y selecciona un port, aplica el perfil y sale con B', async () => {
  const path = ROOT + '/soh/shipofharkinian.json';
  const device = fakeSwitch([ROOT, ROOT + '/soh'], {
    [path]: fixture(profiles.soh),
    'romfs:/profiles.json': JSON.stringify(profiles),
    'romfs:/build-info.json': '{"version":"2.0.0"}',
  });
  device.exit = () => { device.exited = true; };
  globalThis.Switch = device;
  const labels = [];
  const context = Object.fromEntries(['fillRect', 'save', 'restore', 'translate', 'scale',
    'beginPath', 'arc', 'fill', 'moveTo', 'lineTo', 'bezierCurveTo', 'closePath', 'stroke'].map(method => [method, () => {}]));
  context.createLinearGradient = () => ({ addColorStop() {} });
  context.fillText = text => labels.push(text);
  globalThis.screen = { width: 1280, height: 720, getContext: () => context };
  let next;
  globalThis.requestAnimationFrame = callback => { next = callback; };
  const events = new EventTarget();
  globalThis.addEventListener = events.addEventListener.bind(events);
  let keys = [];
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    getGamepads: () => [{ buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: keys.includes(i) })) }],
  }});
  await import('../romfs/main.js');
  const tick = (...pressed) => { keys = pressed; next(); };
  assert.ok(labels.includes('Cargando catálogo…'));
  tick();
  tick();
  assert.ok(labels.includes('HyperMap 64'));
  assert.ok(labels.includes('Ocarina of Time'));
  assert.ok(labels.includes('START'));
  tick(1);
  assert.ok(labels.some(text => text.includes('Hyperkin N64 aplicado')));
  tick();
  tick(15);
  assert.ok(labels.includes('⌂'));
  tick();
  tick(1);
  assert.ok(labels.some(text => text.includes('Switch Pro / Joy-Con aplicado')));
  tick();
  tick(0);
  assert.equal(device.exited, true);
});
