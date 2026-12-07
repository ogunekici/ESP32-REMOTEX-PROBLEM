// scene3d.js — 3D görünüm (three.js). İnce cephe: ayrıntılar src/scene/*.js içinde.
//   room.js     mekân (zemin, duvar, tavan, gökyüzü, ızgara, ortam ışığı)
//   bodies.js   armatür / hoparlör / dekor gövdeleri
//   objects.js  nesne kayıtları, ışın, havuz, parıltı, lazer, hazer, etiket, seçim çerçevesi
//   lights.js   sabit gerçek SpotLight havuzu
//   sound.js    hoparlör kapsaması, SPL ısı haritası, lejant
//   camera.js   kamera, görünümler, yürüme modu, kalıcılık
//   interact.js seçim, taşıma/döndürme, hedefleme, sürükle-bırak, ekleme
import * as THREE from 'three';
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import * as state from './state.js';
import { $ } from './dom.js';
import * as acoustics from './acoustics.js';
import { Room } from './scene/room.js';
import { Objects } from './scene/objects.js';
import { SpotPool } from './scene/lights.js';
import { SplMap } from './scene/sound.js';
import { CameraRig } from './scene/camera.js';
import { Interact } from './scene/interact.js';
import { setAnisotropy } from './scene/textures.js';

const { store, on, DEFAULT_VIEW } = state;
const PIXEL_RATIO = { dusuk: 1, normal: 1.5, yuksek: 2 };

export function initScene(container, ctx) {
  // ------------------------------------------------------------------
  // renderer
  // ------------------------------------------------------------------
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: false });
  } catch (e) {
    console.error('WebGL başlatılamadı', e);
    container.innerHTML = '<div class="sk-nogl">3D görünüm başlatılamadı: bu bilgisayarda WebGL desteklenmiyor veya devre dışı.<br>Ekran kartı sürücülerini güncelleyip tarayıcıda donanım hızlandırmayı açın.</div>';
    const noop = () => {};
    return { update: noop, setCameraView: noop, focusSelection: noop, screenshot: async () => null, setTransformMode: noop, getTransformMode: () => null, startAim: noop, addFromLibrary: noop, pickPoint: () => null, stats: () => ({ fps: 0, objects: 0, realLights: 0, beams: 0 }) };
  }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x07080b, 1);
  renderer.domElement.classList.add('sk-canvas');
  renderer.domElement.tabIndex = -1;
  container.appendChild(renderer.domElement);
  setAnisotropy(renderer.capabilities.getMaxAnisotropy());

  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.className = 'sk-labels';
  container.appendChild(labelRenderer.domElement);

  const scene = new THREE.Scene();
  // görünüm ayarları önbelleği (her karede nesne oluşturmamak için); view-changed / project-loaded ile yenilenir
  let viewCache = null;
  const view = () => viewCache || (viewCache = { ...DEFAULT_VIEW, ...(store.project?.view || {}) });

  // ortak bağlam (alt modüller için)
  const S = { scene, renderer, state, store, container, view };
  S.room = new Room(scene);
  S.spots = new SpotPool(scene);
  S.rig = new CameraRig(renderer.domElement, S);
  S.camera = () => S.rig.camera;
  S.objects = new Objects(S);
  S.spl = new SplMap(scene, $('legend'));
  S.isDragging = () => S.ui?.dragging;
  S.ui = new Interact(S);
  S.onModeChange = () => { infoTimer = 0; };
  const objects = S.objects, rig = S.rig, ui = S.ui;

  const infoEl = $('viewInfo');
  let fps = 60, fpsAcc = 0, fpsN = 0, infoTimer = 0, wallTime = 0;
  let splText = '';
  let curView = view();

  // ------------------------------------------------------------------
  // boyut / kalite
  // ------------------------------------------------------------------
  let W = 1, H = 1;
  function applyQuality() {
    const q = view().quality;
    const pr = Math.min(window.devicePixelRatio || 1, PIXEL_RATIO[q] || 1.5);
    if (renderer.getPixelRatio() !== pr) renderer.setPixelRatio(pr);
  }
  function resize() {
    W = Math.max(1, container.clientWidth); H = Math.max(1, container.clientHeight);
    applyQuality();
    renderer.setSize(W, H, false);
    labelRenderer.setSize(W, H);
    rig.setAspect(W / H);
  }
  new ResizeObserver(resize).observe(container);
  resize();

  // ------------------------------------------------------------------
  // görünüm ayarları
  // ------------------------------------------------------------------
  function applyView() {
    viewCache = null;
    const v = view(), prev = curView; curView = v;
    S.room.setView(v);
    S.spots.resize(v.maxLights);
    S.spots.enabled = v.realLights !== false;
    objects.applyView(v);
    labelRenderer.domElement.style.display = v.labels ? '' : 'none';
    applyQuality();
    const splChanged = !!v.spl !== !!prev.spl || v.splHeight !== prev.splHeight;
    S.spl.setEnabled(v.spl, v.splHeight);
    if (v.spl && (splChanged || !S.spl.result)) scheduleSpl(10);
    if (!v.spl) splText = '';
  }
  function scheduleSpl(delay) { S.spl.schedule(() => store.project, state.getModel, delay); }

  // ------------------------------------------------------------------
  // olaylar
  // ------------------------------------------------------------------
  function fullRebuild() {
    viewCache = null;
    S.room.build(store.project.area);
    S.spots.clear();
    objects.rebuildAll();
    curView = view();
    applyView();
    rig.restore();
    ui.attach();
    scheduleSpl(50);
  }
  const isSpeaker = (id) => objects.entries.get(id)?.kind === 'speaker';
  on('project-loaded', fullRebuild);
  on('area-changed', () => {
    S.room.build(store.project.area);
    objects.updatePlatforms();
    for (const e of objects.speakers) objects.updateStand(e);
    scheduleSpl();
  });
  on('objects-changed', () => { objects.sync(); ui.attach(); scheduleSpl(); });
  on('object-changed', (d) => {
    const e = d && objects.entries.get(d.id);
    if (!e) { objects.sync(); ui.attach(); return; }
    if (e.o !== state.objById(d.id)) { objects.sync(); ui.attach(); return; }
    const wasPlat = e.body?.platform;
    objects.refresh(e);
    if (wasPlat || e.body?.platform) { objects.updatePlatforms(); for (const s of objects.speakers) objects.updateStand(s); }
    if (e.kind === 'speaker' || wasPlat) scheduleSpl();
    if (store.sel.ids.includes(e.id)) ui.attach();
  });
  on('keys-changed', (d) => { const e = d && objects.entries.get(d.id); if (e) e.ver++; });
  on('models-changed', () => {
    for (const e of objects.entries.values()) objects.refresh(e);
    objects.reindex(); ui.attach(); scheduleSpl();
  });
  on('view-changed', applyView);
  on('selection-changed', () => { objects.applySelection(); ui.attach(); });

  // ------------------------------------------------------------------
  // SPL: imleç altındaki dB
  // ------------------------------------------------------------------
  let splPending = null;
  S.onPointerMove = (e) => {
    if (!curView.spl) return;
    splPending = { x: e.clientX, y: e.clientY };
  };
  const splPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), splPt = new THREE.Vector3();
  function updateSplReadout() {
    if (!splPending || !curView.spl) return;
    const p = splPending; splPending = null;
    const ray = ui.setRay(p.x, p.y).ray;
    splPlane.constant = -(+curView.splHeight || 1.2);
    if (!ray.intersectPlane(splPlane, splPt)) { splText = ''; return; }
    const b = S.room.bounds;
    if (b.walls && (Math.abs(splPt.x) > b.hw || Math.abs(splPt.z) > b.hd)) { splText = ''; return; }
    let db = NaN;
    try { db = acoustics.splAt(store.project, state.getModel, splPt.x, splPt.y, splPt.z); } catch (err) { db = NaN; }
    splText = Number.isFinite(db) && db > 0 ? `SPL: ${db.toFixed(1)} dB (x ${splPt.x.toFixed(1)}, z ${splPt.z.toFixed(1)} m)` : '';
    infoTimer = 0;
  }

  // ------------------------------------------------------------------
  // bilgi satırı
  // ------------------------------------------------------------------
  function updateInfo() {
    if (!infoEl) return;
    let hint;
    if (ui.aiming) hint = 'Hedefleme: ışınların / hoparlörlerin yöneleceği noktaya tıklayın · Esc: vazgeç';
    else if (rig.mode !== 'orbit') hint = 'Yürüme: W A S D / oklar · Fare sürükle: bak · Shift: hızlı · Q/E: alçal/yüksel · Esc: çık';
    else hint = 'Sol tık: seç (Ctrl/Shift: çoklu) · Sol sürükle: döndür · Sağ sürükle: kaydır · Tekerlek: yakınlaştır';
    const n = store.project?.objects.length || 0;
    const parts = [hint, `${Math.round(fps)} fps`, `${n} nesne`, `${S.spots.active}/${S.spots.spots.length} gerçek ışık`, `${objects.beamCount} ışın`];
    if (splText) parts.push(splText);
    infoEl.textContent = parts.join('  ·  ');
  }

  // ------------------------------------------------------------------
  // ilk kurulum
  // ------------------------------------------------------------------
  if (store.project) fullRebuild();

  // ------------------------------------------------------------------
  // API
  // ------------------------------------------------------------------
  function render() {
    renderer.render(scene, rig.camera);
    if (curView.labels) labelRenderer.render(scene, rig.camera);
  }

  const api = {
    update(t, dt) {
      dt = Math.max(0, Math.min(0.1, +dt || 0));
      wallTime += dt;
      fpsAcc += dt; fpsN++;
      if (fpsAcc >= 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
      rig.update(dt);
      const pxScale = H * renderer.getPixelRatio() / (2 * Math.tan(rig.camera.fov * Math.PI / 360)) * 0.9;
      objects.frame(+t || 0, dt, rig.camera, pxScale, wallTime);
      S.spots.update(objects.lights, dt);
      updateSplReadout();
      render();
      infoTimer -= dt;
      if (infoTimer <= 0) { infoTimer = 0.5; updateInfo(); }
    },
    setCameraView(name) {
      if (!['perspektif', 'ust', 'on', 'yan', 'yuru'].includes(name)) name = 'perspektif';
      ui.cancelAim();
      rig.setView(name);
      infoTimer = 0;
    },
    getCameraView() { return rig.viewName; },
    focusSelection() {
      const sel = state.selectedObjects();
      const box = new THREE.Box3(), tmp = new THREE.Box3();
      const list = sel.length ? sel : store.project.objects;
      for (const o of list) {
        const e = objects.entries.get(o.id); if (!e || !e.visible) continue;
        e.group.updateMatrixWorld(true);
        tmp.copy(e.body.box).applyMatrix4(e.group.matrixWorld);
        box.union(tmp);
      }
      if (box.isEmpty()) { rig.setView('perspektif'); return; }
      rig.focusBox(box);
    },
    screenshot() {
      return new Promise((resolve) => {
        try {
          render();
          renderer.domElement.toBlob((b) => resolve(b), 'image/png');
        } catch (e) { console.error(e); resolve(null); }
      });
    },
    setTransformMode(mode) { ui.setMode(mode); },
    getTransformMode() { return ui.mode; },
    startAim() { if (rig.mode !== 'orbit') rig.exitWalk(false); return ui.startAim(); },
    cancelAim() { ui.cancelAim(); },
    isAiming() { return ui.aiming; },
    addFromLibrary(modelId, clientX, clientY) { return ui.addFromLibrary(modelId, clientX, clientY); },
    pickPoint(clientX, clientY) { return ui.pickPoint(clientX, clientY); },
    stats() { return { fps: Math.round(fps), objects: store.project?.objects.length || 0, realLights: S.spots.active, beams: objects.beamCount }; },
  };
  // testler / hata ayıklama için iç yapılar
  Object.defineProperty(api, '_internals', { value: S, enumerable: false });
  return api;
}
