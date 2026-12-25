// Vignettes rondes 3D animées (style Hevy) pour exCircle().
// Utilise un UNIQUE contexte WebGL partagé hors-écran (112x112) pour capturer 4 frames clés
// par exercice et les animer en boucle dans un <img> (zéro surcharge GPU, compatible mobile).
import { TTF3D_BASE_URL, TTF3D_FALLBACK_URL, idFor3D } from './map3d.js';

const SEX_KEY = 'liftbook_3d_sex';
const FRAME_COUNT = 4;
const FRAME_MS = 320;
const THUMB_PX = 112;

const frameCache = new Map();     // `${clipId}:${sex}` -> string[] (dataURLs)
const inflight = new Map();       // `${clipId}:${sex}` -> Promise<string[] | null>
let queue = Promise.resolve();
let sharedCanvas = null;
let sharedPlayer = null;
let bundlePromise = null;
let catalogPromise = null;
let activeBaseUrl = TTF3D_BASE_URL;

function getSex() {
  try { return localStorage.getItem(SEX_KEY) === 'female' ? 'female' : 'male'; }
  catch { return 'male'; }
}

function loadBundle() {
  if (!bundlePromise) bundlePromise = import('../../assets/vendor/player3d-bundle.js');
  return bundlePromise;
}

function loadCatalog() {
  if (!catalogPromise) {
    catalogPromise = (async () => {
      for (const base of [TTF3D_BASE_URL, TTF3D_FALLBACK_URL]) {
        try {
          const res = await fetch(`${base}/catalog.json`);
          if (!res.ok) continue;
          const list = await res.json();
          activeBaseUrl = base;
          const map = new Map();
          for (const item of list) map.set(item.id, item);
          return map;
        } catch {}
      }
      catalogPromise = null;
      return null;
    })();
  }
  return catalogPromise;
}

function nextFrame() {
  return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
}

async function ensurePlayer() {
  if (sharedPlayer) return sharedPlayer;
  const [{ ExercisePlayer }, catalog] = await Promise.all([loadBundle(), loadCatalog()]);
  if (!catalog) return null;
  sharedCanvas = document.createElement('canvas');
  sharedCanvas.width = THUMB_PX;
  sharedCanvas.height = THUMB_PX;
  sharedCanvas.style.cssText = `position:fixed;left:-9999px;top:-9999px;width:${THUMB_PX}px;height:${THUMB_PX}px;pointer-events:none;opacity:0;`;
  document.body.append(sharedCanvas);
  sharedPlayer = new ExercisePlayer(sharedCanvas, {
    data: activeBaseUrl,
    accent: 0xff5a4e,
    background: 0xf4f6f8,
  });
  return sharedPlayer;
}

function renderClipFrames(clipId, sex) {
  const key = `${clipId}:${sex}`;
  if (frameCache.has(key)) return Promise.resolve(frameCache.get(key));
  if (inflight.has(key)) return inflight.get(key);

  const p = new Promise(resolve => {
    queue = queue.then(async () => {
      if (frameCache.has(key)) { resolve(frameCache.get(key)); return; }
      try {
        const [player, catalog] = await Promise.all([ensurePlayer(), loadCatalog()]);
        if (!player || !catalog) { resolve(null); return; }
        const ex = catalog.get(clipId);
        if (!ex) { resolve(null); return; }
        const shares = (ex.muscles || []).map(m => 0.85 * (m.share ?? 1));
        await player.load(clipId, sex, shares);
        player.pause();
        const total = Math.max(1, player.frames || ex.frames || 60);
        const urls = [];
        for (let i = 0; i < FRAME_COUNT; i++) {
          const f = Math.floor((i / FRAME_COUNT) * total);
          player.seek(f);
          await nextFrame();
          urls.push(sharedCanvas.toDataURL('image/jpeg', 0.82));
        }
        frameCache.set(key, urls);
        resolve(urls);
      } catch {
        resolve(null);
      }
    });
  });

  inflight.set(key, p);
  p.finally(() => inflight.delete(key));
  return p;
}

/**
 * Remplace progressivement la silhouette SVG d'un `.excircle` par une miniature 3D animée
 * dès qu'elle entre dans le viewport.
 */
export function attachThumb3D(circleEl, exerciseName, size) {
  const clipId = idFor3D(exerciseName);
  if (!clipId) return;

  let started = false;
  let timer = null;
  let idx = 0;
  let frames = null;
  let img = null;

  function startAnim() {
    if (timer || !frames || frames.length < 2 || !img) return;
    timer = setInterval(() => {
      if (!circleEl.isConnected) { stopAnim(); return; }
      idx = (idx + 1) % frames.length;
      img.src = frames[idx];
    }, FRAME_MS);
  }

  function stopAnim() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  async function load() {
    if (started) return;
    started = true;
    const sex = getSex();
    const urls = await renderClipFrames(clipId, sex);
    if (!urls || !urls.length || !circleEl.isConnected) return;
    frames = urls;
    img = document.createElement('img');
    img.src = urls[0];
    img.alt = '';
    img.style.cssText = `width:${size}px;height:${size}px;object-fit:cover;border-radius:50%;display:block;`;
    circleEl.style.overflow = 'hidden';
    circleEl.style.background = '#f4f6f8';
    circleEl.replaceChildren(img);
    startAnim();
  }

  if (typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver(entries => {
      const visible = entries.some(e => e.isIntersecting);
      if (visible) {
        if (!started) load();
        else startAnim();
      } else {
        stopAnim();
      }
      if (!circleEl.isConnected) {
        stopAnim();
        io.disconnect();
      }
    }, { rootMargin: '120px' });
    io.observe(circleEl);
  } else {
    load();
  }
}
