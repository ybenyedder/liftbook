// Carte interactive 3D pour Liftbook Web (propulsée par TalktoFit 3D Exercises + Three.js).
// Charge le bundle player3d et le catalogue à la demande ; fallback vers la silhouette SVG.
import { h, icon, figureSvg } from '../ui.js';
import { L10n } from '../search.js';
import { TTF3D_BASE_URL, TTF3D_FALLBACK_URL, idFor3D } from './map3d.js';

const SEX_KEY = 'liftbook_3d_sex';
let catalogPromise = null;
let bundlePromise = null;
let activeBaseUrl = TTF3D_BASE_URL;

function getSex() {
  try { return localStorage.getItem(SEX_KEY) === 'female' ? 'female' : 'male'; }
  catch { return 'male'; }
}

function setSex(sex) {
  try { localStorage.setItem(SEX_KEY, sex); } catch {}
}

function loadBundle() {
  if (!bundlePromise) {
    bundlePromise = import('../../assets/vendor/player3d-bundle.js');
  }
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
      throw new Error('catalog_unavailable');
    })();
  }
  return catalogPromise;
}

function css3d() {
  if (document.getElementById('css-3d-card')) return;
  const st = h('style', { id: 'css-3d-card' });
  st.textContent = `
.ex3d-card { padding:0 !important; overflow:hidden; }
.ex3d-stage { position:relative; width:100%; height:250px; background:#101012; overflow:hidden; touch-action:none; }
.ex3d-stage canvas { width:100%; height:100%; display:block; }
.ex3d-badge { position:absolute; left:10px; top:10px; padding:4px 9px; border-radius:999px;
  background:rgba(17,17,19,.72); color:#d4d4d8; font-size:10.5px; font-weight:600; pointer-events:none; }
.ex3d-ctrls { position:absolute; left:10px; bottom:10px; display:flex; gap:6px; }
.ex3d-pill { padding:6px 10px; border-radius:999px; background:rgba(28,28,31,.82); color:#fff;
  font-size:11.5px; font-weight:600; border:none; cursor:pointer; }
.ex3d-pill.on { background:var(--accent); color:#fff; }
.ex3d-play { position:absolute; right:10px; bottom:10px; width:38px; height:38px; border-radius:50%;
  background:rgba(28,28,31,.82); color:#fff; display:flex; align-items:center; justify-content:center;
  border:none; cursor:pointer; }
.ex3d-spin { position:absolute; inset:0; display:flex; align-items:center; justify-content:center;
  pointer-events:none; }
.ex3d-spin::after { content:''; width:26px; height:26px; border-radius:50%;
  border:2.5px solid rgba(255,255,255,.18); border-top-color:var(--accent); animation:ex3d-rot .75s linear infinite; }
@keyframes ex3d-rot { to { transform:rotate(360deg); } }
.ex3d-mistakes { display:flex; gap:8px; overflow-x:auto; padding:10px 12px; scrollbar-width:none; }
.ex3d-mistakes::-webkit-scrollbar { display:none; }
.ex3d-mchip { flex:0 0 auto; padding:6px 12px; border-radius:999px; border:1px solid var(--line2);
  background:var(--card2); color:var(--mut); font-size:12px; font-weight:600; cursor:pointer; }
.ex3d-mchip.good { border-color:var(--accent); color:var(--accent); background:rgba(47,111,237,.16); }
.ex3d-mchip.bad { border-color:var(--red); color:var(--red); background:rgba(239,68,68,.16); }
`;
  document.head.append(st);
}

function fallbackDemoCard(muscle, onRetry) {
  let playing = true;
  const pulse = h('div', { class: 'pulse' }, figureSvg(muscle, 140, { variant: 'dark' }));
  const playBtn = h('button', {
    class: 'demo-play',
    onclick: () => {
      playing = !playing;
      pulse.classList.toggle('paused', !playing);
      playBtn.replaceChildren(icon(playing ? 'pause' : 'play_arrow', { size: 19 }));
    },
  }, icon('pause', { size: 19 }));
  const box = h('div', { class: 'demo-box' }, pulse, playBtn);
  if (onRetry) {
    box.append(h('button', {
      class: 'ex3d-pill',
      style: { position: 'absolute', left: '10px', bottom: '10px' },
      onclick: onRetry,
    }, L10n.s('Retry 3D', 'Réessayer 3D')));
  }
  return h('div', { class: 'card' }, box);
}

/**
 * Construit la carte 3D interactive (ou fallback SVG si l'exercice n'a pas de clip 3D).
 * Nettoie automatiquement le contexte WebGL quand le noeud quitte le DOM.
 */
export function exercise3DCard(exerciseName, muscle, { showMistakes = false } = {}) {
  css3d();
  const clipId = idFor3D(exerciseName);
  if (!clipId) return fallbackDemoCard(muscle, null);

  const host = h('div');
  let player = null;
  let disposed = false;
  let observer = null;

  function cleanup() {
    disposed = true;
    if (observer) { observer.disconnect(); observer = null; }
    if (player) { try { player.dispose(); } catch {} player = null; }
  }

  function mount() {
    disposed = false;
    const canvas = h('canvas');
    const spin = h('div', { class: 'ex3d-spin' });
    const badge = h('div', { class: 'ex3d-badge' }, L10n.s('3D · Drag to rotate', '3D · Glisser pour tourner'));

    let playing = true;
    let slow = false;
    let sex = getSex();
    let activeMistake = null;
    let currentEx = null;

    const speedBtn = h('button', {
      class: 'ex3d-pill',
      onclick: () => {
        slow = !slow;
        speedBtn.textContent = slow ? '0.5×' : '1×';
        speedBtn.classList.toggle('on', slow);
        if (player) player.speed = slow ? 0.5 : 1;
      },
    }, '1×');

    const sexBtn = h('button', {
      class: 'ex3d-pill',
      onclick: async () => {
        sex = sex === 'male' ? 'female' : 'male';
        setSex(sex);
        sexBtn.textContent = sex === 'male' ? L10n.s('Male', 'Homme') : L10n.s('Female', 'Femme');
        if (player && currentEx) {
          spin.style.display = 'flex';
          try {
            const shares = (currentEx.muscles || []).map(m => 0.8 * (m.share ?? 1));
            await player.load(clipId, sex, shares);
            if (activeMistake) player.compare(activeMistake, true);
          } catch {}
          spin.style.display = 'none';
        }
      },
    }, sex === 'male' ? L10n.s('Male', 'Homme') : L10n.s('Female', 'Femme'));

    const playBtn = h('button', {
      class: 'ex3d-play',
      onclick: () => {
        playing = !playing;
        playBtn.replaceChildren(icon(playing ? 'pause' : 'play_arrow', { size: 19 }));
        if (player) { if (playing) player.play(); else player.pause(); }
      },
    }, icon('pause', { size: 19 }));

    const stage = h('div', { class: 'ex3d-stage' },
      canvas,
      spin,
      badge,
      h('div', { class: 'ex3d-ctrls' }, speedBtn, sexBtn),
      playBtn,
    );

    const mistakesRow = h('div', { class: 'ex3d-mistakes', style: { display: 'none' } });
    const card = h('div', { class: 'card ex3d-card' }, stage, mistakesRow);
    host.replaceChildren(card);

    // Surveille le démontage DOM pour libérer le contexte WebGL
    observer = new MutationObserver(() => {
      if (!host.isConnected) cleanup();
    });
    if (document.body) observer.observe(document.body, { childList: true, subtree: true });

    (async () => {
      try {
        const [{ ExercisePlayer }, catalog] = await Promise.all([loadBundle(), loadCatalog()]);
        if (disposed || !host.isConnected) return;
        const ex = catalog.get(clipId);
        if (!ex) throw new Error('clip_not_found');
        currentEx = ex;

        player = new ExercisePlayer(canvas, {
          data: activeBaseUrl,
          accent: 0xff5a4e,
          background: 0x101012,
          onMuscle: idx => {
            if (idx > 0 && ex.muscles && ex.muscles[idx - 1]) {
              badge.textContent = ex.muscles[idx - 1].name;
            } else {
              badge.textContent = L10n.s('3D · Drag to rotate', '3D · Glisser pour tourner');
            }
          },
        });
        const shares = (ex.muscles || []).map(m => 0.8 * (m.share ?? 1));
        await player.load(clipId, sex, shares);
        if (disposed || !host.isConnected) { cleanup(); return; }
        spin.style.display = 'none';

        if (showMistakes && ex.mistakes && ex.mistakes.length) {
          mistakesRow.style.display = 'flex';
          const renderChips = () => {
            mistakesRow.replaceChildren(
              h('button', {
                class: 'ex3d-mchip' + (!activeMistake ? ' good' : ''),
                onclick: () => {
                  activeMistake = null;
                  if (player) player.compare(null);
                  renderChips();
                },
              }, L10n.s('Good form', 'Bonne forme')),
              ...ex.mistakes.map(m => h('button', {
                class: 'ex3d-mchip' + (activeMistake && activeMistake.id === m.id ? ' bad' : ''),
                onclick: () => {
                  activeMistake = (activeMistake && activeMistake.id === m.id) ? null : m;
                  if (player) player.compare(activeMistake ? { id: activeMistake.id, region: activeMistake.region } : null, true);
                  renderChips();
                },
              }, `⚠ ${m.label}`)),
            );
          };
          renderChips();
        }
      } catch {
        if (disposed) return;
        cleanup();
        host.replaceChildren(fallbackDemoCard(muscle, () => mount()));
      }
    })();
  }

  mount();
  return host;
}
