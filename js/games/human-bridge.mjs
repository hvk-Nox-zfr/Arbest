/*
 * ARBEST GTA — Ara 3D human bridge V28
 * Builds six deterministic, fully clothed adult civilian characters as GLB.
 * Character data is served by Ara 3D Gen's published ara3d-data CDN package.
 * Generator code: MIT. Base human assets: MakeHuman CC0 1.0.
 * This bridge only builds neutral civilian/player appearance models.
 */

const ARA3D_VERSION = '0.20.0';
const ARA3D_MODULE_URLS = [
  // createCharacterGLB is a byte-only API: it does not need the game's
  // Three.js r128 instance, so keep the generator isolated from the renderer.
  `https://esm.sh/ara3d@${ARA3D_VERSION}?bundle`,
  `https://cdn.jsdelivr.net/npm/ara3d@${ARA3D_VERSION}/+esm`
];

// V27 called this function but never defined it. Import the documented
// Ara API explicitly and try the second public ESM mirror only if the first
// one fails.
async function importAra3D() {
  const failures = [];
  for (const url of ARA3D_MODULE_URLS) {
    try {
      const module = await import(url);
      const api = (module && typeof module.createCharacterGLB === 'function')
        ? module
        : (module && module.default && typeof module.default.createCharacterGLB === 'function' ? module.default : null);
      if (api) return api;
      failures.push(url + ' : export createCharacterGLB absent');
    } catch (error) {
      failures.push(url + ' : ' + describeError(error));
    }
  }
  throw new Error('Impossible de charger Ara 3D Gen — ' + failures.join(' ; '));
}

function describeError(error) {
  if (error == null) return 'Erreur inconnue';
  if (typeof error === 'string') return error;
  if (error.message) return String(error.message);
  if (error.type) return 'Événement ' + String(error.type);
  try { return JSON.stringify(error); } catch (_) { return String(error); }
}

// Fixed seeds keep the same six different faces/outfits between launches.
// Ara's random-character input is deterministic: the same seed means the same look.
const CIVILIAN_SEEDS = [62011, 62039, 62071];

let sharedBuildPromise = null;

const CACHE_DB = 'arbest-gta-human-avatars-v28';
const CACHE_STORE = 'glb';
const CACHE_PREFIX = 'ara3d-0.20.0-low-idle-walk-run-sit-v28-';

function openAvatarCache() {
  return new Promise(resolve => {
    if (!('indexedDB' in globalThis)) return resolve(null);
    let request;
    try { request = indexedDB.open(CACHE_DB, 1); }
    catch (_) { return resolve(null); }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CACHE_STORE)) db.createObjectStore(CACHE_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
}

async function cacheGet(db, key) {
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(CACHE_STORE, 'readonly');
      const req = tx.objectStore(CACHE_STORE).get(key);
      req.onsuccess = () => resolve(req.result instanceof ArrayBuffer ? req.result : null);
      req.onerror = () => resolve(null);
    } catch (_) { resolve(null); }
  });
}

async function cachePut(db, key, buffer) {
  if (!db) return;
  await new Promise(resolve => {
    try {
      const tx = db.transaction(CACHE_STORE, 'readwrite');
      tx.objectStore(CACHE_STORE).put(buffer, key);
      tx.oncomplete = resolve;
      tx.onerror = resolve;
      tx.onabort = resolve;
    } catch (_) { resolve(); }
  });
}

async function asArrayBuffer(value) {
  if (value instanceof ArrayBuffer) return value;
  if (ArrayBuffer.isView(value)) {
    return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
  }
  if (typeof Blob !== 'undefined' && value instanceof Blob) return value.arrayBuffer();
  if (value && typeof value.arrayBuffer === 'function') return value.arrayBuffer();
  throw new Error('Ara 3D Gen n’a pas renvoyé de données GLB binaires');
}

function validateGLB(buffer, index) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 20) {
    throw new Error(`Modèle ${index + 1} : fichier GLB vide ou trop petit`);
  }
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546c67) {
    throw new Error(`Modèle ${index + 1} : signature GLB absente`);
  }
  if (view.getUint32(8, true) !== buffer.byteLength) {
    throw new Error(`Modèle ${index + 1} : longueur GLB incohérente`);
  }
}

/**
 * Builds three lighter but visibly distinct avatars. The GLB now contains the
 * actual mocap clips used by the game. IndexedDB stores each result so the next
 * play does not have to regenerate the same bodies and textures.
 */
export async function buildCivilianModels(onProgress, onModel) {
  if (sharedBuildPromise) return sharedBuildPromise;

  sharedBuildPromise = (async () => {
    const db = await openAvatarCache();
    const buffers = new Array(CIVILIAN_SEEDS.length);
    const missing = [];

    // Read cache before importing the generator: repeat visits avoid the heavy
    // module and all mesh/texture generation when every character is cached.
    for (let i = 0; i < CIVILIAN_SEEDS.length; i++) {
      const key = CACHE_PREFIX + CIVILIAN_SEEDS[i];
      const cached = await cacheGet(db, key);
      if (cached) {
        try { validateGLB(cached, i); buffers[i] = cached; }
        catch (_) { missing.push(i); }
      } else missing.push(i);
      if (buffers[i]) {
        if (typeof onProgress === 'function') onProgress(i + 1, CIVILIAN_SEEDS.length, 'cache');
        if (typeof onModel === 'function') await onModel(buffers[i], i, CIVILIAN_SEEDS.length);
      }
    }

    let api = null;
    if (missing.length) api = await importAra3D();

    for (const i of missing) {
      const seed = CIVILIAN_SEEDS[i];
      try {
        const result = await api.createCharacterGLB(
          { random: seed },
          {
            // Low detail is still 25–50k dressed triangles; Ara's docs say the
            // web-sized textures look the same as medium while downloading faster.
            detail: 'low',
            // Real mocap clips; no root motion because the game controller moves
            // the actor itself. The AnimationMixer handles pose only.
            animations: ['idle', 'walk', 'run', 'jump', 'sit_idle'],
            rootMotion: false,
            carry: 'none',
            onProgress: (label, fraction) => {
              if (typeof onProgress === 'function') onProgress(i + Math.max(0, Math.min(0.95, fraction || 0)), CIVILIAN_SEEDS.length, String(label || 'génération'));
            }
          }
        );
        const buffer = await asArrayBuffer(result);
        validateGLB(buffer, i);
        buffers[i] = buffer;
        await cachePut(db, CACHE_PREFIX + seed, buffer);
        console.info('[GTA Ara3D V28] Civil prêt :', i + 1, '/', CIVILIAN_SEEDS.length,
          'seed:', seed, 'taille:', Math.round(buffer.byteLength / 1024), 'Ko');
        if (typeof onModel === 'function') await onModel(buffer, i, CIVILIAN_SEEDS.length);
      } catch (error) {
        throw new Error(`Génération du civil ${i + 1} (seed ${seed}) : ${describeError(error)}`);
      }
      if (typeof onProgress === 'function') onProgress(i + 1, CIVILIAN_SEEDS.length, 'terminé');
    }

    if (!buffers.some(Boolean)) throw new Error('Ara 3D Gen n’a généré aucun personnage');
    return buffers.filter(Boolean);
  })().catch(error => {
    sharedBuildPromise = null;
    throw error;
  });

  return sharedBuildPromise;
}
