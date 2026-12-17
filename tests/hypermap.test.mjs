import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { changePlayers, changeProfile, playerModes } from '../romfs/config.js';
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
      assert.equal(Buttons['16ButtonMappingIds'], 'P0-B16-SDLB10,');
      assert.equal(Buttons['8192ButtonMappingIds'], 'P0-B8192-SDLA4-ADP,P0-B8192-SDLA5-ADP,');
      assert.deepEqual(RightStick, stick);
    } else {
      assert.equal(Buttons['8ButtonMappingIds'], 'P0-B8-SDLA3-ADN,P0-B8-KB328,');
      assert.equal(RightStick.UpAxisDirectionMappingIds, '');
    }
  }
});

function multiplayerFixture() {
  const controls = { ButtonMappings: {}, AxisDirectionMappings: {} };
  for (let i = 0; i < 4; i++) {
    const stickId = 'P' + i + '-S1-D2-SDLA3-ADN';
    const extra = 'P' + i + '-B64-SDLB7';
    controls['Port' + (i + 1)] = {
      Buttons: { '8ButtonMappingIds': 'P' + i + '-B8-KB328,', '64ButtonMappingIds': extra + ',' },
      RightStick: { UpAxisDirectionMappingIds: stickId + ',', DeadzonePercentage: 10 + i },
      LeftStick: { SensitivityPercentage: 100 - i },
      RumbleMappingIds: 'P' + i + ',',
    };
    controls.ButtonMappings[extra] = { Bitmask: 64, SDLControllerButton: 7 };
    controls.AxisDirectionMappings[stickId] = { SDLControllerAxis: 3, AxisDirection: -1 };
  }
  return JSON.stringify({ CVars: { gRemix: {}, gControllers: controls, gLowResModePending: 0 } });
}

const smash = profiles['BattleShip-Remix'];
const smashPath = ROOT + '/sm64/BattleShip.cfg.json';

test('Smash Remix maps Hyperkin L/Z and Pro R/ZR independently on every player', () => {
  const device = fakeSwitch([ROOT], { [smashPath]: multiplayerFixture() });
  for (const modes of [['hyperkin', 'pro', 'pro', 'hyperkin'], ['pro', 'hyperkin', 'hyperkin', 'pro']]) {
    assert.deepEqual(changePlayers(device, smashPath, smash, modes), modes);
    const controls = JSON.parse(device.files.get(smashPath)).CVars.gControllers;
    modes.forEach((mode, i) => {
      const buttons = controls['Port' + (i + 1)].Buttons;
      const prefix = 'P' + i + '-B';
      assert.equal(buttons['16ButtonMappingIds'], prefix + '16-SDLB10,');
      const mappings = controls.ButtonMappings;
      assert.equal(mappings[prefix + '16-SDLB10'].SDLControllerButton, 10);
      if (mode === 'hyperkin') {
        assert.equal(buttons['32ButtonMappingIds'], prefix + '32-SDLA5-ADP,');
        assert.equal(buttons['8192ButtonMappingIds'], prefix + '8192-SDLB9,');
        assert.equal(mappings[prefix + '32-SDLA5-ADP'].SDLControllerAxis, 5);
        assert.equal(mappings[prefix + '32-SDLA5-ADP'].AxisDirection, 1);
        assert.equal(mappings[prefix + '8192-SDLB9'].SDLControllerButton, 9);
        assert.ok(!mappings[prefix + '32-SDLB9']);
        assert.ok(!mappings[prefix + '8192-SDLA5-ADP']);
      } else {
        assert.equal(buttons['32ButtonMappingIds'], prefix + '32-SDLB9,');
        assert.equal(mappings[prefix + '32-SDLB9'].SDLControllerButton, 9);
        const z = [4, 5].map(axis => prefix + '8192-SDLA' + axis + '-ADP');
        assert.equal(buttons['8192ButtonMappingIds'], z.join(',') + ',');
        z.forEach((id, n) => {
          assert.equal(mappings[id].Bitmask, 8192);
          assert.equal(mappings[id].SDLControllerAxis, 4 + n);
          assert.equal(mappings[id].AxisDirection, 1);
        });
        assert.ok(!mappings[prefix + '8192-SDLB9']);
        assert.ok(!mappings[prefix + '32-SDLA5-ADP']);
      }
    });
  }
});

test('Hyperkin default matches the measured ZR / R / L calibration on all four ports', () => {
  const source = multiplayerFixture();
  const apply = captures => {
    const device = fakeSwitch([ROOT], { [smashPath]: source });
    changePlayers(device, smashPath, smash, Array(4).fill('hyperkin'), captures);
    return JSON.parse(device.files.get(smashPath));
  };
  assert.deepEqual(apply(), apply(Array(4).fill(['ZR', 'R', 'L'])));
});

test('upgrading an older Smash Hyperkin preset preserves its Pro stick backup', () => {
  const source = multiplayerFixture();
  const device = fakeSwitch([ROOT], { [smashPath]: source });
  const buttons = { ...smash.pro.buttons };
  for (const id of ['P0-B8192-SDLA4-ADP', 'P0-B8-SDLB3', 'P0-B2-SDLB2']) delete buttons[id];
  const legacy = { ...smash, hyperkin: { buttons } };
  changePlayers(device, smashPath, legacy, ['hyperkin', 'hyperkin', 'keep', 'keep']);
  changePlayers(device, smashPath, smash, ['hyperkin', 'pro', 'keep', 'keep']);
  changePlayers(device, smashPath, smash, ['pro', 'keep', 'keep', 'keep']);
  const restored = JSON.parse(device.files.get(smashPath)).CVars.gControllers;
  for (const key of ['Port1', 'Port2']) {
    assert.deepEqual(restored[key].RightStick, JSON.parse(source).CVars.gControllers[key].RightStick);
  }
});

test('mixed profiles keep per-player controls and restore independent stick backups', () => {
  const source = multiplayerFixture();
  const device = fakeSwitch([ROOT], { [smashPath]: source });
  const save = choices => changePlayers(device, smashPath, smash, choices);
  const read = () => JSON.parse(device.files.get(smashPath)).CVars.gControllers;
  const original = read();
  const mixed = ['hyperkin', 'pro', 'pro', 'hyperkin'];
  assert.deepEqual(save(mixed), mixed);
  assert.equal(device.files.get(smashPath + '.selector-anterior'), source);
  const controls = read();
  for (let i = 0; i < 4; i++) {
    const key = 'Port' + (i + 1);
    const port = controls[key];
    assert.deepEqual(port.LeftStick, original[key].LeftStick);
    assert.equal(port.RumbleMappingIds, original[key].RumbleMappingIds);
    assert.equal(port.Buttons['64ButtonMappingIds'], original[key].Buttons['64ButtonMappingIds']);
    assert.ok(port.Buttons['8ButtonMappingIds'].includes('P' + i + '-B8-KB328,'));
    assert.equal(port.RightStick.DeadzonePercentage, 10 + i);
    for (const value of Object.values(port.Buttons)) {
      for (const id of value.split(',').filter(Boolean)) {
        assert.ok(id.startsWith('P' + i + '-'));
        if (id.includes('-SDL')) assert.ok(controls.ButtonMappings[id]);
      }
    }
    if (mixed[i] === 'hyperkin') {
      assert.equal(port.RightStick.UpAxisDirectionMappingIds, '');
      delete controls.AxisDirectionMappings['P' + i + '-S1-D2-SDLA3-ADN'];
    }
  }
  device.files.set(smashPath, JSON.stringify({ CVars: { gControllers: controls } }));
  save(mixed);
  assert.deepEqual(save(['keep', 'keep', 'hyperkin', 'pro']), ['hyperkin', 'pro', 'hyperkin', 'pro']);
  assert.deepEqual(read().Port1, controls.Port1);
  assert.deepEqual(read().Port2, controls.Port2);
  assert.deepEqual(read().Port4.RightStick, original.Port4.RightStick);
  save(Array(4).fill('pro'));
  assert.deepEqual(read().AxisDirectionMappings, original.AxisDirectionMappings);
  for (let i = 1; i <= 4; i++) assert.deepEqual(read()['Port' + i].RightStick, original['Port' + i].RightStick);
});

test('unavailable ports stay untouched and invalid selections do not write', () => {
  const config = JSON.parse(multiplayerFixture());
  delete config.CVars.gControllers.Port3;
  const source = JSON.stringify(config);
  const device = fakeSwitch([ROOT], { [smashPath]: source });
  assert.deepEqual(playerModes(config, smash), ['custom', 'custom', 'unavailable', 'custom']);
  for (const choices of [[], ['pro', 'bad', 'keep', 'keep'], Array(4).fill('hyperkin')]) {
    assert.throws(() => changePlayers(device, smashPath, smash, choices), /Player 3|Invalid player/);
    assert.deepEqual([...device.files], [[smashPath, source]]);
  }
  changePlayers(device, smashPath, smash, Array(4).fill('keep'));
  assert.deepEqual([...device.files], [[smashPath, source]]);
  assert.deepEqual(changePlayers(device, smashPath, smash, ['keep', 'pro', 'keep', 'keep']),
    ['custom', 'pro', 'unavailable', 'custom']);
});

test('a compatible two-player port only edits declared players and rejects a swapped backup', () => {
  const profile = { ...smash, maxPlayers: 2 };
  const source = multiplayerFixture();
  const path = ROOT + '/another-port.cfg.json';
  const device = fakeSwitch([ROOT], { [path]: source });
  assert.deepEqual(changePlayers(device, path, profile, ['pro', 'hyperkin']), ['pro', 'hyperkin']);
  const saved = device.files.get(path);
  const controls = JSON.parse(saved).CVars.gControllers;
  const initial = JSON.parse(source).CVars.gControllers;
  assert.deepEqual(controls.Port3, initial.Port3);
  assert.deepEqual(controls.Port4, initial.Port4);
  device.files.set(path + '.selector-stick-pro-p2', JSON.stringify({
    mappings: { UpAxisDirectionMappingIds: ['P0-S1-D2-SDLA3-ADN'] }, definitions: {},
  }));
  assert.throws(() => changePlayers(device, path, profile, ['hyperkin', 'pro']), /Invalid stick backup for Player 2/);
  assert.equal(device.files.get(path), saved);
  assert.ok(!device.files.has(path + '.selector-stick-pro'));
});

test('calibration stays with the slot and survives switching to Pro and back', () => {
  const source = multiplayerFixture();
  const device = fakeSwitch([ROOT], { [smashPath]: source });
  const save = (mode, inputs) => changePlayers(device, smashPath, smash,
    ['keep', mode, 'keep', 'keep'], [null, inputs]);
  assert.throws(() => save('hyperkin', ['ZR', 'ZR', 'L']), /Invalid Hyperkin/);
  assert.equal(device.files.get(smashPath), source);
  save('hyperkin', ['ZL', 'ZR', 'L']);
  const read = () => JSON.parse(device.files.get(smashPath)).CVars.gControllers;
  const calibrated = read();
  assert.equal(calibrated.ButtonMappings['P1-B8192-SDLB9'].SDLControllerButton, 9);
  assert.equal(calibrated.ButtonMappings['P1-B16-SDLA5-ADP'].SDLControllerAxis, 5);
  assert.equal(calibrated.ButtonMappings['P1-B32-SDLA4-ADP'].SDLControllerAxis, 4);
  save('pro');
  assert.equal(read().Port2.Buttons['16ButtonMappingIds'], 'P1-B16-SDLB10,');
  assert.deepEqual(read().Port2.RightStick, JSON.parse(source).CVars.gControllers.Port2.RightStick);
  save('hyperkin');
  assert.deepEqual(read(), calibrated);
});

test('a failed game file replacement restores the game and stick backups', () => {
  const source = multiplayerFixture();
  const backup = smashPath + '.selector-stick-pro';
  const device = fakeSwitch([ROOT], { [smashPath]: source, [backup]: 'old' });
  const rename = device.renameSync.bind(device);
  device.renameSync = (from, to) => {
    if (from === smashPath + '.selector-temporal') throw new Error('write failed');
    rename(from, to);
  };
  assert.throws(() => changePlayers(device, smashPath, smash, Array(4).fill('hyperkin')), /write failed/);
  assert.equal(device.files.get(smashPath), source);
  assert.equal(device.files.get(backup), 'old');
  assert.ok(!device.files.has(backup + '-p2'));
});

test('the English menu detects a port, applies profiles, and exits with B', async () => {
  const path = ROOT + '/soh/shipofharkinian.json';
  const ghost = ROOT + '/sm64/ghostship.cfg.json';
  const kart = ROOT + '/spaghettify.cfg.json';
  const legacy = JSON.stringify({ CVars: { gControllers: JSON.parse(fixture(profiles.soh)).CVars.gSettings.Controllers } });
  const device = fakeSwitch([ROOT, ROOT + '/soh', ROOT + '/sm64'], {
    [path]: fixture(profiles.soh),
    [ghost]: legacy,
    [smashPath]: multiplayerFixture(),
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
    getGamepads: () => [{ index: 0, buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: keys.includes(i) })) }],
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
  const tap = key => { tick(); tick(key); };
  assert.ok(labels.includes('Local multiplayer'));
  tap(1);
  assert.ok(labels.includes('Player 4'));
  tick(4);
  assert.ok(labels.includes('Switch input   Pad 1 · L'));
  tick(6, 7);
  assert.ok(labels.includes('Switch input   Pad 1 · ZL + ZR'));
  assert.equal(device.files.get(smashPath), multiplayerFixture());
  tap(14);
  assert.ok(labels.some(text => text.includes('X → C↑')));
  tap(0);
  assert.equal(device.files.get(smashPath), multiplayerFixture());
  assert.ok(!device.exited);
  tap(1);
  tap(2);
  assert.ok(labels.includes('Hyperkin · Press N64 L'));
  tap(6);
  tap(6);
  assert.ok(labels.some(text => text.includes('Duplicate Switch input ZL')));
  tick(1);
  assert.equal(device.files.get(smashPath), multiplayerFixture());
  tap(7);
  tap(4);
  assert.ok(labels.some(text => text.includes('ZL / ZR / L')));
  assert.ok(!device.files.has(smashPath + '.selector-hyperkin'));
  tap(1);
  const calibrated = JSON.parse(device.files.get(smashPath)).CVars.gControllers.Port1.Buttons;
  assert.equal(calibrated['32ButtonMappingIds'], 'P0-B32-SDLA4-ADP,');
  assert.equal(calibrated['16ButtonMappingIds'], 'P0-B16-SDLA5-ADP,');
  assert.equal(calibrated['8192ButtonMappingIds'], 'P0-B8192-SDLB9,');
  const saved = device.files.get(smashPath);
  const game = loadCatalog(device, profiles).games.find(entry => entry.path === smashPath);
  assert.equal(game.players[0], 'hyperkin');
  tap(1);
  tap(15);
  tap(3);
  tap(13);
  tap(15);
  assert.equal(device.files.get(smashPath), saved);
  tap(1);
  assert.deepEqual(loadCatalog(device, profiles).games.find(entry => entry.path === smashPath).players,
    ['hyperkin', 'pro', 'hyperkin', 'hyperkin']);
  assert.ok(labels.includes('Player profiles saved. Reopen the game.'));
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
