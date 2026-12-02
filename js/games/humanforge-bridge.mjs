/*
 * ARBEST GTA — HumanForge bridge V25
 * Builds a compact set of fully clothed adult civilian avatars with
 * MakeHuman/MPFB photo-based skins, hair, clothes and a Mixamo-compatible rig.
 *
 * HumanForge runtime code: MIT. MakeHuman / MPFB2 base assets: CC0 1.0
 * according to the upstream project's asset notice.
 * This module only generates visual civilian/player body models and locomotion rigs.
 */

const HUMAN_ASSET_BASES = [
  'https://cdn.jsdelivr.net/gh/abdulrehman043/humanforge@v0.5.0/assets/human',
  'https://fastly.jsdelivr.net/gh/abdulrehman043/humanforge@v0.5.0/assets/human',
  'https://gcore.jsdelivr.net/gh/abdulrehman043/humanforge@v0.5.0/assets/human',
  'https://raw.githubusercontent.com/abdulrehman043/humanforge/v0.5.0/assets/human',
  'https://cdn.statically.io/gh/abdulrehman043/humanforge/v0.5.0/assets/human',
  'https://raw.githack.com/abdulrehman043/humanforge/v0.5.0/assets/human'
];
const HUMANFORGE_MODULE =
  'https://esm.sh/humanforge@0.8.1/human?external=three';
const HUMANFORGE_EXPORT_MODULE =
  'https://esm.sh/humanforge@0.8.1/human/export?external=three';

let HUMAN_MANIFEST_URL = '';
let currentStage = 'initialisation';
let lastResourceFailure = null;
const intentionalProbeImages = new WeakSet();

function humanErrorText(error) {
  if (error instanceof Error) return error.message || error.name;
  if (error && typeof error === 'object') {
    const target = error.target || error.currentTarget || null;
    const url = target && (target.currentSrc || target.src || target.href);
    if (error.type) return 'Événement ' + error.type + (url ? ' sur ' + url : '');
    if (error.message) return String(error.message);
    if (url) return 'Échec de chargement : ' + url;
  }
  return String(error || 'Erreur inconnue');
}

// Image/resource error events do not always reject with an Error object. Keep
// the failed URL so the game can display the actual blocked/missing asset.
if (typeof document !== 'undefined') {
  document.addEventListener('error', event => {
    const target = event && event.target;
    if (target && intentionalProbeImages.has(target)) return;
    const url = target && (target.currentSrc || target.src || target.href);
    if (!url) return;
    lastResourceFailure = String(url);
    if (typeof window !== 'undefined') window.__GTA_HUMAN_LAST_RESOURCE_ERROR__ = lastResourceFailure;
    console.error('[GTA HumanForge] Ressource impossible à charger :', lastResourceFailure);
  }, true);
}

async function preflightHumanManifest(assetBase) {
  currentStage = 'vérification du manifeste HumanForge sur ' + assetBase;
  const manifestUrl = assetBase.replace(/\/$/, '') + '/manifest.json';
  let response;
  try {
    response = await fetch(manifestUrl, { mode: 'cors', cache: 'no-store' });
  } catch (error) {
    throw new Error('Manifeste inaccessible (' + manifestUrl + ') : ' + humanErrorText(error));
  }
  if (!response.ok) {
    throw new Error('Manifeste HTTP ' + response.status + ' : ' + manifestUrl);
  }
  const text = await response.text();
  try {
    const manifest = JSON.parse(text);
    if (!manifest || typeof manifest !== 'object') throw new Error('manifeste vide');
    return manifest;
  } catch (error) {
    throw new Error('Manifeste JSON invalide (' + manifestUrl + ') : ' + humanErrorText(error));
  }
}

function probeHumanImage(url, timeoutMs = 7000) {
  return new Promise(resolve => {
    const image = new Image();
    let done = false;
    const finish = ok => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      resolve(!!ok);
    };
    intentionalProbeImages.add(image);
    image.crossOrigin = 'anonymous';
    image.onload = () => finish(true);
    image.onerror = () => finish(false);
    const timer = setTimeout(() => finish(false), timeoutMs);
    image.src = url;
  });
}

async function resolveHumanPackage(humanApi) {
  const failures = [];
  for (const assetBase of HUMAN_ASSET_BASES) {
    try {
      await preflightHumanManifest(assetBase);
      currentStage = 'chargement du corps humain depuis ' + assetBase;
      const pkg = await humanApi.loadHumanPackage(assetBase);
      const catalog = humanApi.getHumanCatalog(pkg, { gender: 'any' });
      const allSkinIds = idsFromCatalog(catalog, 'skin.tone');
      if (!allSkinIds.length) throw new Error('Le catalogue HumanForge ne contient aucune teinte de peau');

      currentStage = 'vérification des textures de peau (' + assetBase + ')';
      const checks = await Promise.all(allSkinIds.map(async id => {
        const url = assetBase.replace(/\/$/, '') + '/skins/' + encodeURIComponent(id) + '_2k.webp';
        return { id, ok: await probeHumanImage(url) };
      }));
      const workingSkinIds = checks.filter(item => item.ok).map(item => item.id);
      if (!workingSkinIds.length) {
        const tried = allSkinIds.slice(0, 5).map(id => assetBase + '/skins/' + id + '_2k.webp').join(' ; ');
        throw new Error('Aucune texture 2K de peau accessible sur ce miroir. Exemples testés : ' + tried);
      }

      HUMAN_MANIFEST_URL = assetBase.replace(/\/$/, '') + '/manifest.json';
      lastResourceFailure = null;
      if (typeof window !== 'undefined') {
        window.__GTA_HUMAN_ASSET_BASE__ = assetBase;
        window.__GTA_HUMAN_SKINS_AVAILABLE__ = workingSkinIds.slice();
      }
      console.info('[GTA HumanForge V25] Miroir utilisé :', assetBase,
        '| teintes réellement accessibles :', workingSkinIds.length, '/', allSkinIds.length);
      return { pkg, catalog, skinIds: workingSkinIds, assetBase };
    } catch (error) {
      const detail = humanErrorText(error);
      failures.push(assetBase + ' → ' + detail);
      console.warn('[GTA HumanForge V25] Miroir écarté :', assetBase, detail);
    }
  }
  throw new Error('Aucun miroir HumanForge ne fournit les textures nécessaires. ' + failures.join(' || '));
}


// Six clearly different everyday adult civilian profiles. The final skin,
// hairstyle, outfit and shoe IDs are resolved against HumanForge's real catalog
// at runtime, avoiding hard-coded IDs that may not exist in a given asset pack.
const CIVILIAN_LOOKS = [
  { gender: 0.06, age: 0.23, muscle: 0.43, weight: 0.45, height: 0.52, african: 0, asian: 0, caucasian: 1, hairColor: '#34241c' },
  { gender: 0.94, age: 0.25, muscle: 0.36, weight: 0.48, height: 0.47, african: 0, asian: 1, caucasian: 0, hairColor: '#211a17' },
  { gender: 0.05, age: 0.38, muscle: 0.58, weight: 0.56, height: 0.58, african: 1, asian: 0, caucasian: 0, hairColor: '#171312' },
  { gender: 0.95, age: 0.31, muscle: 0.40, weight: 0.53, height: 0.49, african: 1, asian: 0, caucasian: 0, hairColor: '#241a16' },
  { gender: 0.07, age: 0.49, muscle: 0.45, weight: 0.60, height: 0.51, african: 0, asian: 1, caucasian: 0, hairColor: '#24201b' },
  { gender: 0.93, age: 0.42, muscle: 0.37, weight: 0.51, height: 0.50, african: 0, asian: 0, caucasian: 1, hairColor: '#76502d' }
];

/**
 * The game still uses Three.js r128's classic GLTFLoader. Newer Three.js
 * exporters can write EXT_texture_webp, which r128 does not understand.
 * Bake every decoded avatar texture to an ordinary PNG canvas before export.
 */
async function normalizeTexturesForLegacyLoader(root) {
  const textureSlots = [
    'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap',
    'aoMap', 'alphaMap', 'bumpMap', 'displacementMap', 'lightMap',
    'clearcoatMap', 'clearcoatRoughnessMap', 'clearcoatNormalMap',
    'sheenColorMap', 'sheenRoughnessMap', 'specularColorMap',
    'specularIntensityMap', 'transmissionMap', 'thicknessMap'
  ];
  const seen = new Set();
  let converted = 0;

  const canvasFromImage = async image => {
    if (!image) throw new Error('Texture humaine sans image décodée');
    if (typeof image.decode === 'function' && image.complete === false) {
      try { await image.decode(); } catch (_) {}
    }
    const width = image.naturalWidth || image.videoWidth || image.width || 0;
    const height = image.naturalHeight || image.videoHeight || image.height || 0;
    if (!width || !height) throw new Error('Dimensions de texture humaine invalides');
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(width, 2048);
    canvas.height = Math.min(height, 2048);
    const ctx = canvas.getContext('2d', { willReadFrequently: false });
    if (!ctx) throw new Error('Canvas 2D indisponible pour convertir une texture humaine');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  };

  const jobs = [];
  root.traverse(object => {
    if (!object || !object.isMesh || !object.material) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material) continue;
      for (const slot of textureSlots) {
        const texture = material[slot];
        if (!texture || !texture.isTexture || seen.has(texture)) continue;
        seen.add(texture);
        jobs.push((async () => {
          const image = texture.image || (texture.source && texture.source.data);
          // HumanForge's web pack uses regular decoded images (including WebP).
          // Unsupported procedural/data textures are left untouched and will
          // produce a clear export error rather than a silently broken avatar.
          if (!image || Array.isArray(image) || !(
            image instanceof HTMLImageElement || image instanceof HTMLCanvasElement ||
            (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) ||
            (typeof OffscreenCanvas !== 'undefined' && image instanceof OffscreenCanvas)
          )) return;
          const pngCanvas = await canvasFromImage(image);
          texture.image = pngCanvas;
          if (texture.source && typeof texture.source === 'object') texture.source.data = pngCanvas;
          texture.userData = Object.assign({}, texture.userData, { mimeType: 'image/png' });
          texture.needsUpdate = true;
          converted++;
        })());
      }
    }
  });
  await Promise.all(jobs);
  return converted;
}

let sharedBuildPromise = null;

function idsFromCatalog(catalog, key) {
  const entry = Array.isArray(catalog) ? catalog.find(item => item && item.key === key) : null;
  return entry && Array.isArray(entry.options)
    ? entry.options.map(option => option && option.id).filter(Boolean)
    : [];
}

function pickId(ids, index, preferred) {
  if (!Array.isArray(ids) || !ids.length) return undefined;
  if (preferred && ids.includes(preferred)) return preferred;
  return ids[((index % ids.length) + ids.length) % ids.length];
}

export async function buildCivilianModels(onProgress) {
  if (sharedBuildPromise) return sharedBuildPromise;

  sharedBuildPromise = (async () => {
    currentStage = 'import des modules HumanForge';
    const [humanApi, exportApi] = await Promise.all([
      import(HUMANFORGE_MODULE),
      import(HUMANFORGE_EXPORT_MODULE)
    ]);
    if (!humanApi || typeof humanApi.loadHumanPackage !== 'function' ||
        typeof humanApi.HumanAvatar !== 'function' ||
        typeof humanApi.getHumanCatalog !== 'function' ||
        !exportApi || typeof exportApi.exportHumanGLB !== 'function') {
      throw new Error('API HumanForge incomplète : chargement du corps ou export GLB absent');
    }

    const resolved = await resolveHumanPackage(humanApi);
    const { pkg, skinIds, assetBase } = resolved;
    const glbBuffers = [];

    const toArrayBuffer = async value => {
      if (value instanceof ArrayBuffer) return value;
      if (ArrayBuffer.isView(value)) return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
      if (typeof Blob !== 'undefined' && value instanceof Blob) return await value.arrayBuffer();
      if (value && typeof value.arrayBuffer === 'function') return await value.arrayBuffer();
      throw new Error('exportHumanGLB n’a pas renvoyé un fichier GLB binaire');
    };
    const assertGLB = buffer => {
      const view = new DataView(buffer);
      if (buffer.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67) {
        throw new Error('Fichier exporté invalide : signature GLB absente');
      }
      if (view.getUint32(8, true) !== buffer.byteLength) {
        throw new Error('Fichier GLB tronqué ou de longueur incohérente');
      }
    };

    for (let i = 0; i < CIVILIAN_LOOKS.length; i++) {
      const look = CIVILIAN_LOOKS[i];
      const genderCatalog = humanApi.getHumanCatalog(pkg, { gender: look.gender > 0.5 ? 'female' : 'male' });
      const hairIds = idsFromCatalog(genderCatalog, 'hair.style');
      const eyeIds = idsFromCatalog(genderCatalog, 'eyes.color');
      const outfitIds = idsFromCatalog(genderCatalog, 'outfit.style');
      const shoeIds = idsFromCatalog(genderCatalog, 'shoes.style');
      if (!outfitIds.length) {
        console.warn('[GTA HumanForge V25] Profil ignoré : aucun vêtement disponible pour le genre du profil', i + 1);
        if (typeof onProgress === 'function') onProgress(i + 1, CIVILIAN_LOOKS.length);
        continue;
      }

      const preferredHair = ['short02', 'bob02', 'short03', 'long01', 'short01', 'ponytail01'][i];
      const baseClothes = [pickId(outfitIds, i), pickId(shoeIds, i)].filter(Boolean);
      const fullClothes = baseClothes.slice();
      const candidateSkins = skinIds.slice(i % skinIds.length).concat(skinIds.slice(0, i % skinIds.length));
      let avatar = null;
      let chosenSkin = null;
      let lastConfigError = null;

      currentStage = 'application des textures et vêtements du profil ' + (i + 1);
      for (const skinId of candidateSkins) {
        // First pass: full look. Each candidate texture has already passed an
        // anonymous CORS image probe on the exact asset mirror selected above.
        const candidate = new humanApi.HumanAvatar(pkg);
        const fullConfig = {
          ...look,
          skin: skinId,
          eyes: pickId(eyeIds, i),
          hair: pickId(hairIds, i, preferredHair),
          clothes: fullClothes
        };
        try {
          await candidate.setConfig(fullConfig);
          avatar = candidate;
          chosenSkin = skinId;
          break;
        } catch (fullError) {
          lastConfigError = fullError;
          console.warn('[GTA HumanForge V25] Look complet refusé, nouvelle teinte essayée :', skinId, fullError);
        }

        // Second pass for this skin: keep real clothing, but leave optional
        // hair/eye overrides to HumanForge defaults if one wardrobe texture is missing.
        const clothedFallback = new humanApi.HumanAvatar(pkg);
        try {
          await clothedFallback.setConfig({ ...look, skin: skinId, clothes: baseClothes });
          avatar = clothedFallback;
          chosenSkin = skinId;
          break;
        } catch (fallbackError) {
          lastConfigError = fallbackError;
          console.warn('[GTA HumanForge V25] Look habillé de secours refusé :', skinId, fallbackError);
        }
      }

      if (!avatar) {
        console.warn('[GTA HumanForge V25] Profil non exporté : aucune teinte testée n’a permis de générer un personnage habillé.', i + 1, lastConfigError);
        if (typeof onProgress === 'function') onProgress(i + 1, CIVILIAN_LOOKS.length);
        continue;
      }

      currentStage = 'conversion des textures du profil ' + (i + 1);
      const convertedTextures = await normalizeTexturesForLegacyLoader(avatar.group);
      avatar.group.updateMatrixWorld(true);
      currentStage = 'export GLB du profil ' + (i + 1);
      const result = await exportApi.exportHumanGLB(avatar);
      const buffer = await toArrayBuffer(result);
      assertGLB(buffer);
      glbBuffers.push(buffer);
      console.info('[GTA HumanForge V25] Profil exporté :', i + 1,
        '| peau :', chosenSkin, '| miroir :', assetBase,
        '| textures PNG :', convertedTextures, '| GLB :', buffer.byteLength);
      if (typeof onProgress === 'function') onProgress(i + 1, CIVILIAN_LOOKS.length);
    }

    if (!glbBuffers.length) {
      throw new Error('Aucun avatar habillé n’a pu être généré. Dernière étape : ' + currentStage +
        (lastResourceFailure ? ' — ressource : ' + lastResourceFailure : ''));
    }
    return glbBuffers;
  })().catch(error => {
    sharedBuildPromise = null;
    const detail = humanErrorText(error);
    throw new Error((currentStage ? currentStage + ' — ' : '') + detail +
      (lastResourceFailure && !detail.includes(lastResourceFailure) ? ' — dernière ressource en échec : ' + lastResourceFailure : ''));
  });

  return sharedBuildPromise;
}
