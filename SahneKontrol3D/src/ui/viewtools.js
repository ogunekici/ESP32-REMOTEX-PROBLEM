// ui/viewtools.js — 3D görünüm üstündeki araç çubuğu (#viewTools)
import { store, emit, DEFAULT_VIEW } from '../state.js';
import { $, esc } from '../dom.js';
import { svg } from './icons.js';

const CAMS = [['perspektif', 'Perspektif', '1'], ['ust', 'Üst', '2'], ['on', 'Ön', '3'], ['yan', 'Yan', '4'], ['yuru', 'Yürü', '5']];
const TOGGLES = [
  ['beams', 'Işınlar', 'Hacimsel ışın konileri'],
  ['realLights', 'Gerçek ışık', 'Zemin ve duvarlarda gerçek aydınlatma (daha yavaş)'],
  ['coverage', 'Kapsama', 'Hoparlör kapsama konileri'],
  ['spl', 'SPL', 'Zeminde ses basıncı (dB) ısı haritası'],
  ['labels', 'Etiket', 'Nesne adları'],
  ['grid', 'Izgara', 'Zemin ızgarası (1 m)'],
];

export function createViewTools(ctx, act) {
  const root = $('viewTools');
  const view = () => store.project.view || (store.project.view = { ...DEFAULT_VIEW });
  root.innerHTML = `
    <div class="vt-grp" role="group" aria-label="Kamera">
      ${CAMS.map(([id, l, k]) => `<button class="vt-b" data-cam="${id}" title="${esc(l)} görünüm (${k})${id === 'yuru' ? ' — W A S D ile yürüyün, fareyle bakın' : ''}">${esc(l)}</button>`).join('')}
    </div>
    <div class="vt-grp" role="group" aria-label="Düzenleme">
      <button class="vt-b" data-mode="translate" title="Taşı (G)">${svg('move')}Taşı</button>
      <button class="vt-b" data-mode="rotate" title="Döndür (R)">${svg('rotate')}Döndür</button>
      <button class="vt-b" data-aim title="Seçili ışık / hoparlörü tıklanan noktaya yönelt">${svg('aim')}Yönelt</button>
    </div>
    <div class="vt-grp" role="group" aria-label="Görünüm">
      ${TOGGLES.map(([k, l, t]) => `<button class="vt-b" data-tog="${k}" title="${esc(t)}">${esc(l)}</button>`).join('')}
      <label class="vt-h" data-splh title="SPL haritası dinleyici kulak yüksekliği (m)">Kulak <input type="number" min="0" max="5" step="0.1" data-v="splHeight"> m</label>
    </div>
    <div class="vt-grp env" role="group" aria-label="Ortam">
      <label class="vt-s" title="Sis yoğunluğu — ışınların görünürlüğü">Sis <input type="range" min="0" max="1" step="0.01" data-v="haze"></label>
      <label class="vt-s" title="Ortam (salon) ışığı">Ortam <input type="range" min="0" max="1" step="0.01" data-v="ambient"></label>
      <label class="vt-s" title="Görüntü kalitesi (düşük: daha akıcı)">Kalite
        <select data-v="quality"><option value="dusuk">Düşük</option><option value="normal">Normal</option><option value="yuksek">Yüksek</option></select></label>
    </div>`;

  function sync() {
    const v = view();
    for (const b of root.querySelectorAll('[data-cam]')) b.classList.toggle('on', b.dataset.cam === act.cam);
    const mode = act.mode;
    for (const b of root.querySelectorAll('[data-mode]')) b.classList.toggle('on', b.dataset.mode === mode);
    for (const b of root.querySelectorAll('[data-tog]')) { const on = !!v[b.dataset.tog]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
    for (const el of root.querySelectorAll('[data-v]')) {
      if (el === document.activeElement && el.type !== 'range') continue;
      const val = v[el.dataset.v] ?? DEFAULT_VIEW[el.dataset.v];
      el.value = val;
    }
    root.querySelector('[data-splh]').hidden = !v.spl;
  }

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.cam) act.camera(b.dataset.cam);
    else if (b.dataset.mode) act.setMode(b.dataset.mode);
    else if (b.hasAttribute('data-aim')) act.aim();
    else if (b.dataset.tog) { const v = view(); v[b.dataset.tog] = !v[b.dataset.tog]; emit('view-changed'); }
    b.blur(); // kısayollar (Boşluk vb.) düğmeyi tekrar tetiklemesin
  });
  root.addEventListener('input', (e) => {
    const el = e.target.closest('[data-v]'); if (!el) return;
    const k = el.dataset.v, v = view();
    if (el.type === 'range') v[k] = +el.value;
    else if (el.type === 'number') { const n = parseFloat(el.value); if (!Number.isFinite(n)) return; v[k] = Math.max(0, Math.min(5, n)); }
    else v[k] = el.value;
    emit('view-changed');
  });
  root.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT') e.target.blur(); });

  /** Sahne modülündeki dönüştürme kipini izle (kısayol/sahne içi değişiklikler). */
  function poll() {
    const m = ctx.scene?.getTransformMode?.() ?? null;
    if (m !== act.mode) { act.mode = m; sync(); }
  }

  sync();
  return { sync, poll };
}
