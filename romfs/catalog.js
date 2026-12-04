import { activeProfile, readText } from './config.js';

export const ROOT = 'sdmc:/switch';
export const CATALOG = ROOT + '/hypermap64/catalogo.json';
const directoryType = 0o040000;
const fileType = 0o100000;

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

  function add(id, name, path, custom = false) {
    const key = path.toLowerCase();
    if (entries.has(key)) return;
    const entry = { id, name, path, custom, profile: profiles[id] };
    refreshEntry(fs, entry);
    entries.set(key, entry);
  }

  for (const [id, profile] of Object.entries(profiles)) {
    const candidates = [id, ...folders.filter(name => name.toLowerCase() !== id.toLowerCase()), ''];
    const installed = candidates.filter(folder => {
      const dir = folder ? root + '/' + folder : root;
      return isType(fs, dir, directoryType) && exists(fs, dir + '/' + profile.file);
    });
    for (const folder of installed) {
      const dir = folder ? root + '/' + folder : root;
      const name = installed.length > 1 ? profile.name + ' · ' + (folder || 'switch') : profile.name;
      add(id, name, dir + '/' + profile.file);
    }
    if (!installed.length) {
      customEntries.push([id, profile.name, root + '/' + id + '/' + profile.file, false]);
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
    const source = readText(fs, game.path);
    if (source === null) throw new Error('No se encontró la configuración. Abre el port una vez.');
    const config = JSON.parse(source);
    if (game.custom && config.ConfigVersion !== game.profile.configVersion) {
      throw new Error('La versión de configuración no coincide con la familia registrada.');
    }
    game.mode = activeProfile(config, game.profile);
    game.error = '';
  } catch (error) {
    game.mode = undefined;
    game.error = error.message;
  }
}
