// =====================================================================
// state.js — SahneKontrol 3D çekirdeği: proje veri modeli, olaylar,
// geri al / yinele, anahtar (keyframe) değerlendirme, kaydet / aç.
// Bu dosya three.js İÇERMEZ; saf mantıktır. Ayrıntılar: ARCHITECTURE.md
// =====================================================================
import { BUILTIN_MODELS, AREA_TEMPLATES } from './library.js';
import { clamp, downloadFile, safeName, toast } from './dom.js';

export const PROJECT_VERSION = 2;

// ---------------------------------------------------------------------
// Parametreler (DMX kanal anlamları). Bir modelin `params` dizisi bu
// anahtarlardan oluşur; dizideki sıra = DMX kanal sırası.
// ---------------------------------------------------------------------
export const PARAMS = {
  dim:     { label: 'Parlaklık', def: 0 },
  r:       { label: 'Kırmızı',   def: 255 },
  g:       { label: 'Yeşil',     def: 255 },
  b:       { label: 'Mavi',      def: 255 },
  w:       { label: 'Beyaz',     def: 0 },
  a:       { label: 'Amber',     def: 0 },
  uv:      { label: 'UV',        def: 0 },
  strobe:  { label: 'Flaş',      def: 0 },   // 0 = kapalı, 1..255 = 1..20 Hz
  pan:     { label: 'Pan',       def: 128 }, // 128 = orta
  tilt:    { label: 'Tilt',      def: 128 }, // 128 = orta (ışın ekseni boyunca)
  zoom:    { label: 'Zoom',      def: 128 }, // model.zoom [min,max] derece arası
  pattern: { label: 'Desen',     def: 0 },   // lazer deseni
  speed:   { label: 'Hız',       def: 128 }, // lazer / efekt hızı
  output:  { label: 'Çıkış',     def: 0 },   // duman / hazer çıkışı
};
export const COLOR_PARAMS = ['r', 'g', 'b', 'w', 'a', 'uv'];

// ---------------------------------------------------------------------
// Olay sistemi
// ---------------------------------------------------------------------
// Olay adları:
//  'project-loaded'   tüm proje değişti (aç, yeni, geri al) → her şeyi yeniden kur
//  'area-changed'     alan (oda) ayarları değişti
//  'objects-changed'  nesne eklendi / silindi / sıra değişti
//  'object-changed'   {id} tek nesnenin konum/dönüş/ad/adres vb. değişti
//  'keys-changed'     {id} bir nesnenin anahtarları değişti
//  'selection-changed'
//  'time'             oynatma kafası değişti (sık!)
//  'show-changed'     süre / bpm / yakalama
//  'models-changed'   özel modeller değişti
//  'view-changed'     görünüm ayarları (sis, ışın, kapsama...) değişti
//  'playstate'        oynat / duraklat
const listeners = new Map();
export function on(type, fn) {
  if (!listeners.has(type)) listeners.set(type, []);
  listeners.get(type).push(fn);
  return () => { const a = listeners.get(type); const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); };
}
export function emit(type, detail) {
  for (const fn of (listeners.get(type) || []).slice()) {
    try { fn(detail); } catch (e) { console.error(`[olay ${type}]`, e); }
  }
  if (!NO_SAVE_EVENTS.has(type)) scheduleAutosave();
}
const NO_SAVE_EVENTS = new Set(['time', 'selection-changed', 'playstate']);

// ---------------------------------------------------------------------
// Uygulama durumu (kaydedilmeyen çalışma durumu + proje)
// ---------------------------------------------------------------------
export const store = {
  project: null,
  sel: { ids: [], key: null },  // seçili nesne id'leri, seçili anahtar (nesne referansı)
  time: 0,
  playing: false,
  loop: false,
  master: 255,
  blackout: false,
  audio: null,       // HTMLAudioElement | null (timeline.js yükler)
  audioName: '',
  peaks: null,       // Float32Array | null — 0..1 normalleştirilmiş tepe değerleri
  peaksRate: 100,    // saniyedeki tepe sayısı
};

export const DEFAULT_VIEW = {
  haze: 0.35,        // 0..1 ışın görünürlüğü (sis)
  beams: true,       // hacimsel ışın konileri
  realLights: true,  // zemin/duvar aydınlatması (gerçek SpotLight)
  maxLights: 24,     // en fazla gerçek ışık sayısı (performans)
  coverage: false,   // hoparlör kapsama konileri
  spl: false,        // zemin SPL (dB) ısı haritası
  splHeight: 1.2,    // dinleyici kulak yüksekliği (m)
  labels: false,     // nesne etiketleri (kalabalık olmasın diye varsayılan kapalı)
  grid: true,        // zemin ızgarası
  ambient: 0.25,     // ortam ışığı 0..1 (salon ışıkları)
  quality: 'normal', // 'dusuk' | 'normal' | 'yuksek'
};

export function emptyProject() {
  return {
    version: PROJECT_VERSION,
    name: 'Yeni Proje',
    area: {
      template: 'bos',
      width: 20, depth: 14, height: 6,
      floor: 'parke',          // 'parke' | 'beton' | 'hali' | 'cim' | 'mermer' | 'siyah' | 'beyaz' | 'karo'
      wallColor: '#3a3d45',
      walls: true,             // duvarlar görünsün mü (açık alan için false)
      ceiling: false,          // tavan görünsün mü
      outdoor: false,          // açık hava (gökyüzü)
    },
    objects: [],
    models: [],                // kullanıcının eklediği özel modeller (BUILTIN_MODELS ile aynı şema)
    show: { duration: 60, bpm: 120, snap: '0.1' },
    view: { ...DEFAULT_VIEW },
    camera: null,              // {pos:[x,y,z], target:[x,y,z]} — scene3d yazar/okur
    nextId: 1,
  };
}

// ---------------------------------------------------------------------
// Modeller
// ---------------------------------------------------------------------
const FALLBACK_MODEL = {
  id: '?', kind: 'prop', category: 'Diğer', name: 'Bilinmeyen model',
  params: [], power: 0, weight: 0, body: { shape: 'box', size: [0.4, 0.4, 0.4] }, color: '#888888',
};
let modelIndex = null;
function reindexModels() {
  modelIndex = new Map();
  for (const m of BUILTIN_MODELS) modelIndex.set(m.id, m);
  for (const m of (store.project?.models || [])) modelIndex.set(m.id, { ...m, custom: true });
}
export function getModel(id) {
  if (!modelIndex) reindexModels();
  return modelIndex.get(id) || { ...FALLBACK_MODEL, id };
}
export function allModels() {
  if (!modelIndex) reindexModels();
  return [...modelIndex.values()];
}
/** Özel model ekle / güncelle (aynı id varsa değiştirir). Çağıran pushUndo() yapar. */
export function saveCustomModel(model) {
  const p = store.project;
  const i = p.models.findIndex(m => m.id === model.id);
  const clean = JSON.parse(JSON.stringify(model)); delete clean.custom;
  if (i >= 0) p.models[i] = clean; else p.models.push(clean);
  reindexModels();
  emit('models-changed');
  emit('objects-changed');
}
export function deleteCustomModel(id) {
  const p = store.project;
  p.models = p.models.filter(m => m.id !== id);
  reindexModels();
  emit('models-changed');
  emit('objects-changed');
}

// ---------------------------------------------------------------------
// Nesneler
// ---------------------------------------------------------------------
// Nesne şeması:
// { id, model, name, pos:[x,y,z] (metre, y yukarı, zemin y=0, alan merkezi x=z=0),
//   rot:[rx,ry,rz] (derece, sıra 'YXZ'), addr (DMX başlangıç, 1..512), universe (1..),
//   keys:[{t, v:{param:0..255}, fade:'lin'|'step'}],   // ışıklar
//   level: dB (hoparlör seviye ayarı, varsayılan 0 → model.spl - 10 dB program seviyesi),
//   size:[w,h,d] (ölçeklenebilir dekor), color:'#rrggbb' (dekor rengi), hidden:false, locked:false }
export function objById(id) { return store.project.objects.find(o => o.id === id) || null; }
export function selectedObjects() { return store.sel.ids.map(objById).filter(Boolean); }
export function primarySelected() { const s = selectedObjects(); return s[s.length - 1] || null; }

export function select(ids, additive = false) {
  ids = (Array.isArray(ids) ? ids : [ids]).filter(id => id != null && objById(id));
  if (additive) {
    const set = new Set(store.sel.ids);
    for (const id of ids) { if (set.has(id)) set.delete(id); else set.add(id); }
    store.sel.ids = [...set];
  } else store.sel.ids = ids;
  if (store.sel.key && !selectedObjects().some(o => o.keys?.includes(store.sel.key))) store.sel.key = null;
  emit('selection-changed');
}
export function selectKey(obj, key) {
  store.sel.ids = [obj.id];
  store.sel.key = key;
  emit('selection-changed');
}

function nameFor(model) {
  const base = model.short || model.name;
  const n = store.project.objects.filter(o => o.model === model.id).length + 1;
  return `${base} ${n}`;
}

/** Model kanal sayısı (DMX ayak izi). */
export function footprint(model) { return (model.params || []).length; }

/** Belirli evrende n kanallık ilk boş adres. */
export function nextFreeAddr(n, universe = 1, ignoreId = null) {
  if (n <= 0) return 1;
  const used = new Uint8Array(514);
  for (const o of store.project.objects) {
    if (o.id === ignoreId || (o.universe || 1) !== universe) continue;
    const fp = footprint(getModel(o.model));
    for (let i = 0; i < fp; i++) if (o.addr + i <= 513) used[o.addr + i] = 1;
  }
  for (let a = 1; a + n - 1 <= 512; a++) {
    let ok = true;
    for (let i = 0; i < n; i++) if (used[a + i]) { ok = false; a += i; break; }
    if (ok) return a;
  }
  return -1; // evren dolu
}

/** Adres çakışması olan nesne id'leri. */
export function addrConflicts() {
  const bad = new Set(), owner = new Map();
  for (const o of store.project.objects) {
    const fp = footprint(getModel(o.model));
    for (let i = 0; i < fp; i++) {
      const ch = o.addr + i, key = (o.universe || 1) * 1000 + ch;
      if (ch > 512 || ch < 1) bad.add(o.id);
      if (owner.has(key) && owner.get(key) !== o.id) { bad.add(o.id); bad.add(owner.get(key)); } else owner.set(key, o.id);
    }
  }
  return bad;
}

/** Nesne ekle. Çağıran pushUndo() yapar. Döner: yeni nesne. */
export function addObject(modelId, props = {}) {
  const o = makeObject(modelId, props);
  emit('objects-changed');
  return o;
}
/** Olay yaymadan nesne oluşturup projeye ekler (toplu işlemler için). */
function makeObject(modelId, props = {}) {
  const p = store.project, model = getModel(modelId);
  const o = {
    id: p.nextId++,
    model: modelId,
    name: nameFor(model),
    pos: [0, model.kind === 'light' ? Math.min(p.area.height - 0.5, model.defaultHeight ?? 4) : (model.defaultHeight ?? 0), 0],
    rot: (model.defaultRot || [0, 0, 0]).slice(),
    keys: [],
  };
  const fp = footprint(model);
  if (fp > 0) {
    let uni = 1, a = nextFreeAddr(fp, 1);
    while (a < 0 && uni < 64) { uni++; a = nextFreeAddr(fp, uni); }
    o.addr = a < 0 ? 1 : a;
    o.universe = uni;
  }
  if (model.kind === 'speaker') {
    o.level = 0;
    if (model.lineArray) { o.boxes = model.defaultBoxes ?? model.boxes ?? 4; o.splay = model.defaultSplay ?? model.splay ?? 2; }
  }
  if (model.kind === 'prop') {
    if (model.scalable) o.size = (model.body?.size || [1, 1, 1]).slice();
    if (model.color) o.color = model.color;
  }
  Object.assign(o, JSON.parse(JSON.stringify(props)));
  p.objects.push(o);
  return o;
}

/** Nesneleri sil. Çağıran pushUndo() yapar. */
export function removeObjects(ids) {
  const set = new Set(ids);
  store.project.objects = store.project.objects.filter(o => !set.has(o.id));
  store.sel.ids = store.sel.ids.filter(id => !set.has(id));
  store.sel.key = null;
  emit('objects-changed');
  emit('selection-changed');
}

/** Kopyala (anahtarlar dahil). offset metre. Yeni adres verilir. Çağıran pushUndo() yapar. */
export function duplicateObjects(ids, offset = [0.5, 0, 0.5]) {
  const out = [];
  for (const id of ids) {
    const src = objById(id); if (!src) continue;
    const c = JSON.parse(JSON.stringify(src));
    delete c.id; delete c.name;
    c.pos = [src.pos[0] + offset[0], src.pos[1] + offset[1], src.pos[2] + offset[2]];
    const model = getModel(src.model);
    const o = makeObject(src.model, c);
    if (footprint(model) > 0) { const a = nextFreeAddr(footprint(model), o.universe || 1, o.id); if (a > 0) o.addr = a; }
    out.push(o);
  }
  emit('objects-changed');
  return out;
}

/** Bir nesneyi n adet, aralık [dx,dy,dz] ile çoğalt (dizi). Çağıran pushUndo() yapar. */
export function arrayObjects(id, count, step) {
  const src = objById(id); if (!src) return [];
  const out = [];
  for (let i = 1; i < count; i++) out.push(...duplicateObjects([id], [step[0] * i, step[1] * i, step[2] * i]));
  return out;
}

/** Nesne alanlarını güncelle (pos/rot/size dizileri tümden değiştirilir). Çağıran pushUndo() yapar. */
export function updateObject(id, patch) {
  const o = objById(id); if (!o) return null;
  for (const [k, v] of Object.entries(patch)) o[k] = Array.isArray(v) ? v.slice() : v;
  emit('object-changed', { id });
  return o;
}

// ---------------------------------------------------------------------
// Anahtarlar (keyframe) ve değerlendirme
// ---------------------------------------------------------------------
export function defaultValues(model) {
  const v = {};
  for (const p of model.params || []) v[p] = model.defaults?.[p] ?? PARAMS[p]?.def ?? 0;
  return v;
}
export function sortKeys(o) { o.keys.sort((a, b) => a.t - b.t); }
export function findKey(o, t, eps = 0.03) { return (o.keys || []).find(k => Math.abs(k.t - t) < eps) || null; }

/** t anındaki parametre değerleri (0..255 tam sayı). */
export function evalObject(o, t, model = getModel(o.model)) {
  const P = model.params || [], k = o.keys || [];
  if (!P.length) return {};
  if (!k.length) return defaultValues(model);
  const fill = (v) => { const out = {}; for (const p of P) out[p] = v[p] ?? model.defaults?.[p] ?? PARAMS[p]?.def ?? 0; return out; };
  if (t <= k[0].t) return fill(k[0].v);
  if (t >= k[k.length - 1].t) return fill(k[k.length - 1].v);
  let lo = 0, hi = k.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (k[m].t <= t) lo = m; else hi = m; }
  const a = k[lo], b = k[hi];
  if (a.fade === 'step' || b.t <= a.t) return fill(a.v);
  const u = (t - a.t) / (b.t - a.t), va = fill(a.v), vb = fill(b.v), out = {};
  for (const p of P) out[p] = (p === 'strobe' || p === 'pattern') ? va[p] : Math.round(va[p] + (vb[p] - va[p]) * u);
  return out;
}

/** t anında anahtar yaz (varsa günceller). Çağıran pushUndo() yapar. */
export function setKey(o, t, v, fade) {
  t = Math.round(Math.max(0, t) * 1000) / 1000;
  o.keys = o.keys || [];
  let k = o.keys.find(x => Math.abs(x.t - t) < 0.0005);
  const vals = {};
  for (const p of getModel(o.model).params || []) if (v[p] != null) vals[p] = clamp(Math.round(v[p]), 0, 255);
  if (k) { k.v = { ...k.v, ...vals }; if (fade) k.fade = fade; }
  else { k = { t, v: vals, fade: fade || 'lin' }; o.keys.push(k); sortKeys(o); }
  emit('keys-changed', { id: o.id });
  return k;
}
export function deleteKey(o, key) {
  o.keys = (o.keys || []).filter(k => k !== key);
  if (store.sel.key === key) store.sel.key = null;
  emit('keys-changed', { id: o.id });
}
/** [t0,t1] aralığındaki anahtarları sil. */
export function clearKeys(o, t0, t1) {
  o.keys = (o.keys || []).filter(k => k.t < t0 - 0.0005 || k.t > t1 + 0.0005);
  if (store.sel.key && !o.keys.includes(store.sel.key) && store.sel.ids.includes(o.id)) store.sel.key = null;
  emit('keys-changed', { id: o.id });
}

export function snapT(t) {
  const s = store.project.show, beat = 60 / s.bpm;
  const q = s.snap === 'beat' ? beat : s.snap === 'half' ? beat / 2 : s.snap === 'quarter' ? beat / 4 : parseFloat(s.snap);
  if (!q) return Math.max(0, t);
  return Math.max(0, Math.round(t / q) * q);
}

// ---------------------------------------------------------------------
// Işık çıkışı hesabı (sahne, zaman çizelgesi ve listeler ortak kullanır)
// ---------------------------------------------------------------------
/** Kelvin → doğrusal olmayan sRGB [0..1] yaklaşık. */
export function kelvinToRGB(k) {
  const t = clamp(k, 1000, 40000) / 100;
  let r, g, b;
  if (t <= 66) { r = 255; g = 99.4708025861 * Math.log(t) - 161.1195681661; b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307; }
  else { r = 329.698727446 * Math.pow(t - 60, -0.1332047592); g = 288.1221695283 * Math.pow(t - 60, -0.0755148492); b = 255; }
  return [clamp(r, 0, 255) / 255, clamp(g, 0, 255) / 255, clamp(b, 0, 255) / 255];
}

/**
 * Bir ışığın t anındaki görsel çıkışı.
 * Döner: { color:[r,g,b] 0..1 (en parlak bileşen 1), level 0..1 (son parlaklık; master/karartma/flaş dahil),
 *          beam: derece (tam ışın açısı), pan: derece, tilt: derece, strobeOn: bool }
 */
export function lightOutput(model, v, t, opts = {}) {
  const P = model.params || [];
  const has = (p) => P.includes(p);
  let r, g, b;
  if (has('r') || has('g') || has('b') || has('w') || has('a') || has('uv')) {
    const k = (p) => (has(p) ? v[p] / 255 : 0);
    r = k('r'); g = k('g'); b = k('b');
    const w = k('w'), a = k('a'), uv = k('uv');
    const wc = model.cct ? kelvinToRGB(model.cct) : [1, 0.96, 0.9];
    r += w * wc[0] + a * 1.0 + uv * 0.28;
    g += w * wc[1] + a * 0.55 + uv * 0.02;
    b += w * wc[2] + a * 0.0 + uv * 0.85;
  } else {
    [r, g, b] = model.color3 || kelvinToRGB(model.cct || 3000);
  }
  const m = Math.max(r, g, b);
  let level = 0;
  if (m > 1e-4) { level = Math.min(1, m); r /= m; g /= m; b /= m; } else { r = g = b = 0; }
  const dimP = has('dim') ? 'dim' : has('output') ? 'output' : null;
  level *= dimP ? v[dimP] / 255 : 1;
  let strobeOn = true;
  if (has('strobe') && v.strobe > 0) {
    const hz = 1 + (v.strobe / 255) * 19;
    strobeOn = ((t * hz) % 1) < 0.3;
    if (!strobeOn) level = 0;
  }
  const master = opts.master ?? store.master, blackout = opts.blackout ?? store.blackout;
  level *= master / 255;
  if (blackout) level = 0;
  const beam = model.zoom ? model.zoom[0] + (model.zoom[1] - model.zoom[0]) * ((v.zoom ?? 128) / 255) : (model.beam || 25);
  const pan = has('pan') ? ((v.pan / 255) - 0.5) * (model.panRange || 540) : 0;
  const tilt = has('tilt') ? ((v.tilt / 255) - 0.5) * (model.tiltRange || 270) : 0;
  return { color: [r, g, b], level, beam, pan, tilt, strobeOn };
}

/** 512 kanallık evren dizisi (DMX izleme için). */
export function buildUniverse(universe = 1, t = store.time) {
  const u = new Uint8Array(512);
  if (store.blackout) return u;
  for (const o of store.project.objects) {
    if ((o.universe || 1) !== universe) continue;
    const model = getModel(o.model), P = model.params || [];
    if (!P.length) continue;
    const v = evalObject(o, t, model);
    P.forEach((p, i) => {
      const ch = o.addr - 1 + i;
      if (ch < 0 || ch > 511) return;
      u[ch] = p === 'dim' ? Math.round(v[p] * store.master / 255) : v[p];
    });
  }
  return u;
}

// ---------------------------------------------------------------------
// Geri al / yinele
// ---------------------------------------------------------------------
const undoStack = [], redoStack = [];
let lastUndoPush = 0;
/** Kullanıcı kaynaklı her değişiklikten ÖNCE çağırın. force=false iken 500 ms içindeki tekrarlar birleştirilir (kaydırıcılar). */
export function pushUndo(force = true) {
  const now = performance.now();
  if (!force && now - lastUndoPush < 500) { lastUndoPush = now; return; }
  lastUndoPush = now;
  undoStack.push(JSON.stringify(store.project));
  if (undoStack.length > 100) undoStack.shift();
  redoStack.length = 0;
}
export function canUndo() { return undoStack.length > 0; }
export function canRedo() { return redoStack.length > 0; }
export function undo() {
  if (!undoStack.length) { toast('Geri alınacak işlem yok'); return false; }
  redoStack.push(JSON.stringify(store.project));
  restore(undoStack.pop());
  return true;
}
export function redo() {
  if (!redoStack.length) { toast('Yinelenecek işlem yok'); return false; }
  undoStack.push(JSON.stringify(store.project));
  restore(redoStack.pop());
  return true;
}
function restore(json) {
  const keepCam = store.project?.camera;
  store.project = JSON.parse(json);
  store.project.camera = keepCam;
  store.sel.ids = store.sel.ids.filter(id => objById(id));
  store.sel.key = null;
  reindexModels();
  emit('project-loaded');
}
export function clearHistory() { undoStack.length = 0; redoStack.length = 0; }

// ---------------------------------------------------------------------
// Proje yükleme / şablon / doğrulama / eski sürüm (v1, 2D) aktarımı
// ---------------------------------------------------------------------
/** Projeyi değiştirir ve 'project-loaded' yayar. */
export function setProject(p, { keepHistory = false } = {}) {
  store.project = p;
  store.sel = { ids: [], key: null };
  if (!keepHistory) clearHistory();
  reindexModels();
  store.time = clamp(store.time, 0, p.show.duration);
  emit('project-loaded');
  emit('selection-changed');
}

/** Alan şablonu uygula: alan ayarları + şablondaki nesneler. Mevcut nesneler korunur mu? (replace=true ise silinir) */
export function applyTemplate(templateId, { replace = true } = {}) {
  const tpl = AREA_TEMPLATES.find(t => t.id === templateId);
  if (!tpl) return false;
  const p = store.project;
  p.area = { ...emptyProject().area, ...JSON.parse(JSON.stringify(tpl.area || {})), template: tpl.id };
  if (replace) { p.objects = []; p.nextId = 1; p.name = tpl.name || p.name; }
  for (const spec of tpl.objects || []) {
    const { model, keys, ...rest } = spec;
    const o = makeObject(model, rest);
    if (Array.isArray(keys)) { o.keys = JSON.parse(JSON.stringify(keys)); sortKeys(o); }
  }
  if (tpl.show) Object.assign(p.show, tpl.show);
  store.sel = { ids: [], key: null };
  emit('project-loaded');
  emit('selection-changed');
  return true;
}

/** Herhangi bir JSON'u geçerli v2 projesine çevirir; geçersizse hata fırlatır. */
export function normalizeProject(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Geçersiz dosya');
  if (!raw.version && Array.isArray(raw.fixtures)) return migrateV1(raw);
  if (!Array.isArray(raw.objects)) throw new Error('Proje nesne listesi bulunamadı');
  const base = emptyProject();
  const p = {
    ...base, ...raw,
    version: PROJECT_VERSION,
    area: { ...base.area, ...(raw.area || {}) },
    show: { ...base.show, ...(raw.show || {}) },
    view: { ...base.view, ...(raw.view || {}) },
    models: Array.isArray(raw.models) ? raw.models.filter(m => m && m.id && m.kind) : [],
  };
  p.show.duration = clamp(+p.show.duration || 60, 5, 7200);
  p.show.bpm = clamp(+p.show.bpm || 120, 30, 300);
  const num = (x, d = 0) => (Number.isFinite(+x) ? +x : d);
  p.objects = raw.objects.filter(o => o && o.model).map(o => {
    const c = { ...o };
    c.id = num(o.id, 0);
    c.name = String(o.name ?? 'Nesne');
    c.pos = [0, 1, 2].map(i => num(o.pos?.[i]));
    c.rot = [0, 1, 2].map(i => num(o.rot?.[i]));
    if (o.addr != null) c.addr = clamp(Math.round(num(o.addr, 1)), 1, 512);
    if (o.universe != null) c.universe = clamp(Math.round(num(o.universe, 1)), 1, 64);
    c.keys = Array.isArray(o.keys) ? o.keys.filter(k => k && Number.isFinite(+k.t) && k.v).map(k => ({ t: +k.t, v: { ...k.v }, fade: k.fade === 'step' ? 'step' : 'lin' })) : [];
    c.keys.sort((a, b) => a.t - b.t);
    if (o.size) c.size = [0, 1, 2].map(i => Math.max(0.01, num(o.size[i], 1)));
    return c;
  });
  // yinelenen / eksik id'leri düzelt
  const seen = new Set(); let next = 1;
  for (const o of p.objects) next = Math.max(next, o.id + 1);
  for (const o of p.objects) { if (!o.id || seen.has(o.id)) o.id = next++; seen.add(o.id); }
  p.nextId = Math.max(num(raw.nextId, 1), next);
  return p;
}

/** SahneKontrol v1 (2D) show dosyasını 3D projeye aktarır. */
function migrateV1(s) {
  const p = emptyProject();
  p.name = s.name || 'Aktarılan Show';
  p.area = { ...p.area, width: 16, depth: 10, height: 6 };
  p.show = { duration: +s.duration || 60, bpm: +s.bpm || 120, snap: s.snap ?? '0.1' };
  const map = { rgb: 'par-led-rgb', rgbw: 'led-strip-rgbw', dimmer: 'dimmer-spot', relay: 'dimmer-spot', moving: 'mh-wash' };
  let id = 1;
  for (const f of s.fixtures || []) {
    const model = map[f.type]; if (!model) continue;
    const keys = (f.keys || []).map(k => {
      const v = { ...k.v };
      if (f.type === 'relay') { v.dim = (v.on ?? 0) > 127 ? 255 : 0; delete v.on; }
      return { t: +k.t || 0, v, fade: f.type === 'relay' ? 'step' : (k.fade === 'step' ? 'step' : 'lin') };
    });
    p.objects.push({
      id: id++, model, name: f.name || model,
      pos: [((+f.x || 0.5) - 0.5) * 16, f.type === 'rgbw' ? 0.1 : 4.5, ((+f.y || 0.5) - 0.5) * 9],
      rot: f.type === 'rgbw' ? [180, 0, 0] : [0, +f.rot || 0, 0],
      addr: clamp(+f.addr || 1, 1, 512), universe: 1, keys,
    });
  }
  p.nextId = id;
  return p;
}

export function serialize() { return JSON.stringify(store.project, null, 1); }

export function saveToFile() {
  downloadFile(safeName(store.project.name) + '.sk3d.json', serialize(), 'application/json');
  toast('Proje kaydedildi', 'ok');
}

export async function loadFromFile(file) {
  const text = await file.text();
  const p = normalizeProject(JSON.parse(text));
  pushUndo(true);
  setProject(p, { keepHistory: true });
  toast('Açıldı: ' + file.name, 'ok');
}

// ---------------------------------------------------------------------
// Otomatik kayıt (tarayıcı belleği)
// ---------------------------------------------------------------------
const LS_KEY = 'sahnekontrol3d-proje';
let saveTimer = 0;
function scheduleAutosave() {
  if (!store.project) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(LS_KEY, JSON.stringify(store.project)); } catch (e) { /* kota / gizli mod */ }
  }, 600);
}
export function loadAutosave() {
  try {
    const s = localStorage.getItem(LS_KEY);
    if (!s) return null;
    return normalizeProject(JSON.parse(s));
  } catch (e) { return null; }
}

// ---------------------------------------------------------------------
// Zaman
// ---------------------------------------------------------------------
/** Oynatma kafasını taşı (müzik de senkronlanır). */
export function setTime(t, { syncAudio = true } = {}) {
  store.time = clamp(t, 0, store.project.show.duration);
  if (syncAudio && store.audio && Number.isFinite(store.audio.duration)) {
    try { store.audio.currentTime = Math.min(store.time, store.audio.duration); } catch (e) { /* yok say */ }
  }
  emit('time');
}
