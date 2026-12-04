import { activeProfile, readText } from './config.js';

export const ROOT = 'sdmc:/switch';
export const CATALOG = ROOT + '/hypermap64/catalogo.json';
const directoryType = 0o040000;
const fileType = 0o100000;
const pendingPorts = [
  { id: 'spaghettify', name: 'Mario Kart 64 · SpaghettiKart', file: 'spaghettify.cfg.json' },
  { id: 'ship', name: 'Star Fox 64 · Starship', file: 'starship.cfg.json' },
];

function isType(fs, path, type) {
  try {
    return (fs.statSync(path)?.mode & 0o170000) === type;
  } catch {
    return false;
  }
}

function exists(fs, path) {
  return isType(fs, path, fileType) || isType(fs, path + '.selector-anterior', fileType);
}

function simpleName(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 96 &&
    value === value.trim() && value !== '.' && value !== '..' &&
    !/[\\/:*?"<>|\u0000-\u001f]/.test(value);
}

export function loadCatalog(fs, profiles, root = ROOT) {
  const entries = new Map();
  const customEntries = [];
  const problems = [];
  let folders = [];
  if (isType(fs, root, directoryType)) {
    try {
      folders = (fs.readDirSync(root) ?? []).filter(simpleName);
    } catch {
      problems.push('No se pudo listar /switch/. Se comprobarán las rutas conocidas.');
    }
  }

  function add(id, name, path, custom = false, detection = false) {
    const key = path.toLowerCase();
    if (entries.has(key)) return;
    const entry = { id, name, path, custom, detection, profile: profiles[id] };
    refreshEntry(fs, entry);
    entries.set(key, entry);
  }

  const registered = Object.entries(profiles).map(([id, profile]) => ({ id, ...profile }));
  for (const { id, file, name, optional } of [...registered, ...pendingPorts]) {
    const detection = !Object.hasOwn(profiles, id);
    const candidates = [id, ...folders.filter(name => name.toLowerCase() !== id.toLowerCase()), ''];
    const installed = candidates.filter(folder => {
      const dir = folder ? root + '/' + folder : root;
      const path = dir + '/' + file;
      return isType(fs, dir, directoryType) &&
        (detection || optional ? isType(fs, path, fileType) : exists(fs, path));
    });
    for (const folder of installed) {
      const dir = folder ? root + '/' + folder : root;
      const label = installed.length > 1 ? name + ' · ' + (folder || 'switch') : name;
      add(id, label, dir + '/' + file, false, detection);
    }
    if (!installed.length && !detection && !optional) {
      customEntries.push([id, name, root + '/' + id + '/' + file, false]);
    }
  }

  try {
    const catalog = readText(fs, root + '/hypermap64/catalogo.json');
    if (catalog !== null) {
      const parsed = JSON.parse(catalog);
      if (parsed.version !== 1 || !Array.isArray(parsed.ports)) {
        throw new Error('Formato de catálogo inválido.');
      }
      for (const row of parsed.ports) {
        if (!Object.hasOwn(profiles, row?.compatibilidad) ||
            !simpleName(row.nombre) || !simpleName(row.carpeta) ||
            !simpleName(row.configuracion) || !row.configuracion.toLowerCase().endsWith('.json')) {
          problems.push('Hay una entrada inválida en el catálogo.');
          continue;
        }
        add(row.compatibilidad, row.nombre, root + '/' + row.carpeta + '/' + row.configuracion, true);
      }
    }
  } catch (error) {
    problems.push('Catálogo: ' + error.message);
  }

  for (const entry of customEntries) add(...entry);
  return { games: [...entries.values()], warning: problems[0] || '' };
}

export function refreshEntry(fs, game) {
  try {
    if (game.detection) {
      const config = JSON.parse(new TextDecoder().decode(fs.readFileSync(game.path)));
      const controls = config.CVars?.gControllers;
      if (!controls?.Port1?.Buttons || !controls.ButtonMappings) {
        throw new Error('El formato de controles de esta instalación no se reconoce.');
      }
      game.error = '';
      return;
    }
    const source = readText(fs, game.path);
    if (source === null) throw new Error('No se encontró la configuración. Abre el port una vez.');
    const config = JSON.parse(source);
    if (game.custom && (!Number.isInteger(game.profile.configVersion) ||
        config.ConfigVersion !== game.profile.configVersion)) {
      throw new Error('La versión de configuración no coincide con la familia registrada.');
    }
    game.mode = activeProfile(config, game.profile);
    game.error = '';
  } catch (error) {
    game.mode = undefined;
    game.error = error.message;
  }
}
