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

test('detects installations and validates custom catalog paths and versions', () => {
  const folders = [ROOT, ROOT + '/soh', ROOT + '/otra-copia', ROOT + '/mi-port', ROOT + '/incompatible'];
  const source = fixture(profiles.soh);
  const device = fakeSwitch(folders, {
    [ROOT + '/soh/shipofharkinian.json']: source,
    [ROOT + '/otra-copia/shipofharkinian.json']: source,
    [ROOT + '/mi-port/config.json']: source,
    [ROOT + '/incompatible/config.json']: source.replace('"ConfigVersion": 7', '"ConfigVersion": 88'),
    [CATALOG]: JSON.stringify({ version: 1, ports: [
      { nombre: 'My port', carpeta: 'mi-port', configuracion: 'config.json', compatibilidad: 'soh' },
      { nombre: 'Incompatible', carpeta: 'incompatible', configuracion: 'config.json', compatibilidad: 'soh' },
      { nombre: 'Invalid', carpeta: '..', configuracion: 'config.json', compatibilidad: 'soh' },
    ] }),
  });
  const { games, warning } = loadCatalog(device, profiles);
  assert.equal(games.filter(x => !x.error).length, 3);
  assert.equal(games.filter(x => x.name.includes('Ocarina') && !x.error).length, 2);
  assert.match(games.find(x => x.name === 'Incompatible').error, /version/);
  assert.match(warning, /invalid/);
  assert.equal(games.find(x => x.name === 'My port').mode, 'pro');
});

test('an unreadable directory does not block the catalog', () => {
  const unreadable = ROOT + '/unreadable-directory';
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

test('detects Harbour Masters ports without applying Zelda profiles or modifying their files', () => {
  const ghost = ROOT + '/Super Mario 64/ghostship.cfg.json';
  const kart = ROOT + '/spaghetti/spaghettify.cfg.json';
  const star = ROOT + '/starship.cfg.json';
  const backup = ROOT + '/sm64/ghostship.cfg.json.selector-anterior';
  const source = fixture(profiles.soh);
  const legacy = JSON.stringify({ CVars: { gControllers: JSON.parse(source).CVars.gSettings.Controllers } });
  const input = {
    [ghost]: legacy,
    [kart]: legacy,
    [star]: '{}',
    [backup]: source,
    [CATALOG]: JSON.stringify({ version: 1, ports: [
      { nombre: 'Ghostship as Zelda', carpeta: 'Super Mario 64',
        configuracion: 'ghostship.cfg.json', compatibilidad: 'soh' },
    ] }),
  };
  const device = fakeSwitch([ROOT, ROOT + '/Super Mario 64', ROOT + '/spaghetti', ROOT + '/sm64'], input);
  const { games } = loadCatalog(device, profiles);
  const detected = games.filter(game => game.detection);
  assert.equal(detected.length, 2);
  const mario = games.find(game => game.path === ghost);
  assert.equal(mario?.name, 'Super Mario 64 · Ghostship');
  assert.equal(mario.error, '');
  assert.ok(mario.profile.pro && mario.profile.hyperkin);
  assert.equal(detected.find(game => game.path === kart)?.error, '');
  assert.match(detected.find(game => game.path === star)?.error ?? '', /format/);
  assert.ok(detected.every(game => game.profile === undefined && game.mode === undefined));
  assert.deepEqual(Object.fromEntries(device.files), input);
});

for (const id of ['2ship', 'soh']) {
  const profile = profiles[id];
  test('switches between Hyperkin and Pro in ' + id, () => {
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

test('Ghostship maps the Pro buttons and preserves stick, rumble, and extra bindings', () => {
  const path = ROOT + '/sm64/ghostship.cfg.json';
  const controls = JSON.parse(fixture(profiles.soh)).CVars.gSettings.Controllers;
  controls.Port1.Buttons['64ButtonMappingIds'] = 'P0-B64-SDLB7,';
  controls.ButtonMappings['P0-B64-SDLB7'] = { Bitmask: 64, SDLControllerButton: 7 };
  controls.RumbleMappings = { P0: { HighFrequencyIntensity: 50 } };
  const source = { CVars: { gControllers: structuredClone(controls) } };
  const device = fakeSwitch([ROOT, ROOT + '/sm64'], { [path]: JSON.stringify(source) });
  assert.equal(changeProfile(device, path, profiles.ghostship, 'pro', false), 'pro');
  const updated = JSON.parse(device.files.get(path)).CVars.gControllers;
  assert.equal(updated.Port1.Buttons['32768ButtonMappingIds'], 'P0-B32768-SDLB1,');
  assert.equal(updated.Port1.Buttons['16384ButtonMappingIds'], 'P0-B16384-SDLB0,');
  assert.equal(updated.Port1.Buttons['4ButtonMappingIds'], 'P0-B4-SDLA3-ADP,P0-B4-SDLB3,');
  assert.equal(updated.Port1.Buttons['2ButtonMappingIds'], 'P0-B2-SDLA2-ADN,P0-B2-SDLB2,');
  assert.equal(updated.Port1.Buttons['8192ButtonMappingIds'], 'P0-B8192-SDLA4-ADP,');
  assert.equal(updated.Port1.Buttons['64ButtonMappingIds'], 'P0-B64-SDLB7,');
  assert.deepEqual(updated.ButtonMappings['P0-B64-SDLB7'], controls.ButtonMappings['P0-B64-SDLB7']);
  assert.deepEqual(updated.Port1.RightStick, controls.Port1.RightStick);
  assert.deepEqual(updated.GyroMappings, controls.GyroMappings);
  assert.deepEqual(updated.RumbleMappings, controls.RumbleMappings);
  const stickSetting = updated.Port1.RightStick;
  stickSetting.Deadzone = 29;
  stickSetting.LeftAxisDirectionMappingIds += 'P0-S1-D0-KB4,';
  updated.AxisDirectionMappings['P0-S1-D0-KB4'] = { KeyboardScancode: 4 };
  device.files.set(path, JSON.stringify({ CVars: { gControllers: updated } }));
  for (const mode of ['hyperkin', 'hyperkin', 'pro', 'hyperkin', 'pro']) {
    assert.equal(changeProfile(device, path, profiles.ghostship, mode, false), mode);
    const next = JSON.parse(device.files.get(path)).CVars.gControllers;
    assert.deepEqual(next.RumbleMappings, controls.RumbleMappings);
    assert.equal(next.Port1.RightStick.Deadzone, 29);
    if (mode === 'hyperkin') {
      assert.equal(next.Port1.Buttons['8192ButtonMappingIds'], 'P0-B8192-SDLB9,');
      assert.equal(next.Port1.Buttons['32ButtonMappingIds'], 'P0-B32-SDLA5-ADP,');
      assert.equal(next.Port1.Buttons['16ButtonMappingIds'], 'P0-B16-SDLB10,');
      assert.equal(next.Port1.Buttons['4ButtonMappingIds'], 'P0-B4-SDLA3-ADP,');
      assert.equal(next.Port1.Buttons['2ButtonMappingIds'], 'P0-B2-SDLA2-ADN,');
      assert.equal(next.Port1.RightStick.LeftAxisDirectionMappingIds, 'P0-S1-D0-KB4,');
      assert.equal(next.Port1.RightStick.RightAxisDirectionMappingIds, '');
      for (const id of Object.keys(next.AxisDirectionMappings).filter(id => /^P0-S1-D\d+-SDL/.test(id))) {
        delete next.AxisDirectionMappings[id];
      }
      device.files.set(path, JSON.stringify({ CVars: { gControllers: next } }));
    } else {
      assert.deepEqual(next, updated);
    }
  }
});
test('Smash Remix switches Player 1 while keeping other players and widescreen intact', () => {
  const dir = ROOT + '/BattleShip-Remix';
  const path = dir + '/BattleShip.cfg.json';
  const profile = profiles['BattleShip-Remix'];
  const stick = { UpAxisDirectionMappingIds: 'P0-S1-D2-SDLA3-ADN,', DeadzonePercentage: 20 };
  const controls = {
    Port1: { Buttons: { '8ButtonMappingIds': 'P0-B8-KB328,' }, RightStick: stick },
    Port2: { Buttons: { '8ButtonMappingIds': 'P1-B8-SDLB3,' } },
    ButtonMappings: { 'P1-B8-SDLB3': { Bitmask: 8, SDLControllerButton: 3 } },
    AxisDirectionMappings: { 'P0-S1-D2-SDLA3-ADN': { SDLControllerAxis: 3, AxisDirection: -1 } },
  };
  const source = JSON.stringify({ CVars: { gControllers: controls, gEnhancements: { Widescreen: 1 }, gLowResModePending: 0 } });
  const device = fakeSwitch([ROOT, dir], { [path]: source, [ROOT + '/BattleShip.cfg.json']: source });
  const { games } = loadCatalog(device, profiles);
  assert.equal(games.find(game => game.path === path).error, '');
  assert.match(games.find(game => game.path === ROOT + '/BattleShip.cfg.json').error, /identify/);
  assert.deepEqual(profile.hyperkin.buttons, profiles.ghostship.hyperkin.buttons);
  for (const mode of ['pro', 'hyperkin', 'hyperkin', 'pro']) {
    assert.equal(changeProfile(device, path, profile, mode, false), mode);
    const { gControllers: next, gEnhancements, gLowResModePending } = JSON.parse(device.files.get(path)).CVars;
    assert.equal(gEnhancements.Widescreen, 1);
    assert.equal(gLowResModePending, 0);
    assert.deepEqual(next.Port2, controls.Port2);
    assert.deepEqual(next.ButtonMappings['P1-B8-SDLB3'], controls.ButtonMappings['P1-B8-SDLB3']);
    const { Buttons, RightStick } = next.Port1;
    assert.match(Buttons['8ButtonMappingIds'], /P0-B8-KB328,/);
    if (mode === 'pro') {
      assert.match(Buttons['8ButtonMappingIds'], /P0-B8-SDLB3,/);
      assert.match(Buttons['2ButtonMappingIds'], /P0-B2-SDLB2,/);
      assert.equal(Buttons['16ButtonMappingIds'], 'P0-B16-SDLA5-ADP,');
      assert.equal(Buttons['8192ButtonMappingIds'], 'P0-B8192-SDLA4-ADP,');
      assert.deepEqual(RightStick, stick);
    } else {
      assert.equal(Buttons['8ButtonMappingIds'], 'P0-B8-SDLA3-ADN,P0-B8-KB328,');
      assert.equal(RightStick.UpAxisDirectionMappingIds, '');
    }
  }
});

test('the English menu detects a port, applies profiles, and exits with B', async () => {
  const path = ROOT + '/soh/shipofharkinian.json';
  const ghost = ROOT + '/sm64/ghostship.cfg.json';
  const kart = ROOT + '/spaghettify.cfg.json';
  const legacy = JSON.stringify({ CVars: { gControllers: JSON.parse(fixture(profiles.soh)).CVars.gSettings.Controllers } });
  const device = fakeSwitch([ROOT, ROOT + '/soh', ROOT + '/sm64'], {
    [path]: fixture(profiles.soh),
    [ghost]: legacy,
    [ROOT + '/sm64/BattleShip.cfg.json']: JSON.stringify({ CVars: { ...JSON.parse(legacy).CVars, gRemix: {} } }),
    [kart]: legacy,
    'romfs:/profiles.json': JSON.stringify(profiles),
    'romfs:/build-info.json': '{"version":"2.0.0"}',
  });
  device.exit = () => { device.exited = true; };
  globalThis.Switch = device;
  const labels = [];
  const context = Object.fromEntries(['fillRect', 'save', 'restore', 'translate', 'scale',
    'beginPath', 'arc', 'fill', 'moveTo', 'lineTo', 'bezierCurveTo', 'closePath', 'stroke'].map(method => [method, () => {}]));
  context.createLinearGradient = () => ({ addColorStop() {} });
  Object.defineProperty(context, 'font', {
    set(value) {
      assert.match(value, /^\d+(?:\.\d+)?px sans-serif$/, 'nx.js reloads the font when a different weight is requested');
    },
  });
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
  assert.ok(labels.includes('Loading catalog…'));
  tick();
  tick();
  assert.ok(labels.includes('HyperMap 64'));
  assert.ok(labels.includes('Ocarina of Time'));
  assert.ok(labels.includes('START'));
  tick(1);
  assert.ok(labels.some(text => text.includes('Hyperkin N64 applied')));
  tick();
  tick(15);
  assert.ok(labels.includes('⌂'));
  tick();
  tick(1);
  assert.ok(labels.some(text => text.includes('Switch Pro / Joy-Con applied')));
  tick();
  tick(13);
  assert.ok(labels.some(text => text.includes('X → C↓')));
  tick();
  tick(1);
  assert.ok(labels.some(text => text.includes('Switch Pro applied')));
  assert.ok(device.files.has(ghost + '.selector-anterior'));
  tick();
  tick(14);
  assert.ok(labels.includes('N64 C buttons · No gyro'));
  tick();
  tick(1);
  assert.ok(labels.some(text => text.includes('Hyperkin N64 applied')));
  tick();
  tick(15);
  tick();
  tick(1);
  assert.ok(labels.some(text => text.includes('Switch Pro applied')));
  tick();
  tick(13);
  assert.ok(labels.some(text => text.includes('X → C↑')));
  tick();
  tick(14);
  tick();
  tick(1);
  assert.ok(device.files.has(ROOT + '/sm64/BattleShip.cfg.json.selector-stick-pro'));
  tick();
  tick(13);
  assert.ok(labels.includes('Profile pending'));
  tick();
  tick(1);
  assert.equal(device.files.get(kart), legacy);
  assert.ok(!device.files.has(kart + '.selector-anterior'));
  tick();
  tick(0);
  assert.equal(device.exited, true);
});
