// =====================================================================
// timeline.js — Zaman çizelgesi (canvas) + müzik yükleme / dalga formu.
// API: initTimeline(canvas, ctx) → { draw(), loadMusic(file), scrollToTime(t), ... }
//
// Çizim iki katmanlıdır:
//  • statik katman (ekran dışı canvas): cetvel, ızgara, satırlar, renk çubukları,
//    anahtarlar, dalga formu. Yalnızca içerik / kaydırma / yakınlaştırma değişince çizilir.
//  • dinamik katman (her karede, ucuz): canlı renk kutucukları, seçim dikdörtgeni,
//    oynatma kafası. Oynatma sırasında yalnızca bu katman yenilenir.
// =====================================================================
import { $, clamp, fmtTime, toast } from './dom.js';
import {
  store, on, emit, getModel, PARAMS, objById, selectedObjects, primarySelected, select, selectKey,
  setKey, evalObject, sortKeys, snapT, pushUndo, setTime, lightOutput, addrConflicts,
} from './state.js';

// ---- yerleşim sabitleri (CSS px) ----
const GUT = 170;        // sol kolon (ad / adres)
const RUL = 26;         // cetvel yüksekliği
const ROW = 26;         // satır yüksekliği
const WAVE = 46;        // dalga formu satırı
const BAR_PAD = 6;      // renk çubuğu dikey boşluk
const KEY_R = 5;        // anahtar elmas yarıçapı
const SB = 5;           // kaydırma çubuğu kalınlığı
const PPS_MAX = 1500;   // en fazla piksel / saniye
const PEAKS_RATE = 100; // saniyedeki tepe sayısı
const MIN_H = 120;      // panel en az yükseklik
const DEF_H = 250;
const LS_H = 'sahnekontrol3d-tl-h';
const FONT = 'system-ui,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
const MONO = 'ui-monospace,"Cascadia Mono",Consolas,monospace';

const C = {
  bg: '#111419', row: '#13161c', rowAlt: '#15181e', rowSel: '#18243a', sep: '#1c2028',
  gMin: 'rgba(255,255,255,.028)', gMid: 'rgba(255,255,255,.06)', gMaj: 'rgba(255,255,255,.11)',
  gut: '#171a21', gutSel: '#1c2a40', ruler: '#1b1f27', rulerLine: '#2b313d',
  text: '#c9cfda', textSel: '#e8f2ff', muted: '#8c94a5', dim: '#5d6575',
  acc: '#4da3ff', warn: '#ffb648', err: '#ff5d5d', play: '#ff4d4d', end: 'rgba(224,17,95,.65)',
  wavePeak: '#2e5d9c', waveRms: '#5ea6f5', waveBg: '#0e1116',
  keyLin: '#d5dbe6', keyStep: '#ffb648', keyLine: '#0a0c10',
};

const LABEL_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200];
const LABEL_DIV = { 0.1: 2, 0.2: 4, 0.5: 5, 1: 5, 2: 4, 5: 5, 10: 5, 15: 3, 30: 6, 60: 4, 120: 4, 300: 5, 600: 5, 900: 3, 1800: 6, 3600: 4, 7200: 4 };

const pad2 = (n) => String(n).padStart(2, '0');
const round3 = (t) => Math.round(t * 1000) / 1000;

/** Cetvel etiketi: mm:ss (adım < 1 sn ise ondalıklı, ≥ 1 saat ise s:dd:ss). */
function fmtRuler(t, step) {
  const unit = step < 0.1 - 1e-9 ? 100 : step < 1 - 1e-9 ? 10 : 1;
  const n = Math.round(Math.max(0, t) * unit), secs = Math.floor(n / unit), frac = n % unit;
  const h = Math.floor(secs / 3600), m = Math.floor(secs / 60) % 60, s = secs % 60;
  let out = (h ? h + ':' + pad2(m) : pad2(m)) + ':' + pad2(s);
  if (unit > 1) out += '.' + String(frac).padStart(unit === 100 ? 2 : 1, '0');
  return out;
}
/** Süre: d:ss */
function fmtDur(sec) {
  const n = Math.round(Math.max(0, sec || 0)), h = Math.floor(n / 3600), m = Math.floor(n / 60) % 60, s = n % 60;
  return h ? `${h}:${pad2(m)}:${pad2(s)}` : `${m}:${pad2(s)}`;
}
/** keys dizisinde k.t >= t olan ilk indeks. */
function lowerBound(keys, t) {
  let lo = 0, hi = keys.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (keys[m].t < t) lo = m + 1; else hi = m; }
  return lo;
}
function fillVals(model, v) {
  const out = {};
  for (const p of model.params || []) out[p] = v?.[p] ?? model.defaults?.[p] ?? PARAMS[p]?.def ?? 0;
  return out;
}
function isAudioFile(f) {
  return !!f && ((f.type || '').startsWith('audio/') || /\.(mp3|wav|wave|ogg|oga|opus|m4a|aac|flac|weba|webm)$/i.test(f.name || ''));
}
function diamond(p, x, cy, r) { p.moveTo(x, cy - r); p.lineTo(x + r, cy); p.lineTo(x, cy + r); p.lineTo(x - r, cy); p.closePath(); }
function roundRect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

export function initTimeline(canvas, ctx) {
  const g = canvas.getContext('2d');
  const wrap = canvas.parentElement || document.body;
  const layer = document.createElement('canvas');   // statik katman
  const lc = layer.getContext('2d');

  // ---- görünüm durumu ----
  let W = 0, H = 0, DPR = window.devicePixelRatio || 1, sizeDirty = true;
  let pps = 20, scrollX = 0, scrollY = 0, fitted = false;
  let dirty = true, dyn = true;
  let rows = [], rowIndex = new Map(), rowSig = new Map();
  let conflicts = null;
  let colorCache = new WeakMap();
  const keySel = new Map();            // seçili anahtar → sahibi nesne (çoklu seçim)
  let hoverKey = null, hoverBtn = null;
  let drag = null;
  let ownSel = false;                  // seçim değişikliği bu modülden mi?
  let movingKeys = false;              // anahtar sürükleme olayı yayılıyor (değerler değişmedi)
  let lastMaster = -1, lastBlackout = null, lastTime = -1;
  let lastWheel = 0;
  let lastDur = store.project?.show.duration ?? 60;
  let btns = [], hbar = null, vbar = null;
  let waveCols = new Float32Array(0), rmsCols = new Float32Array(0);
  const nameCache = new Map();

  // ---- müzik durumu ----
  let musicGen = 0, musicUrl = null, waveRms = null;
  const music = { busy: false, progress: 0, partial: null, partialRms: null, partialMax: 0, failed: false };

  // ---- yardımcılar ----
  const dur = () => store.project?.show.duration || 60;
  const top = () => RUL + (store.audio ? WAVE : 0);
  const trackH = () => Math.max(0, H - top());
  const viewSec = () => Math.max(1e-6, (W - GUT) / pps);
  const t2x = (t) => GUT + (t - scrollX) * pps;
  const x2t = (x) => (x - GUT) / pps + scrollX;
  const rowY = (i) => top() + i * ROW - scrollY;
  const markDirty = () => { dirty = true; };
  const isSelKey = (k) => keySel.has(k) || k === store.sel.key;
  const fitRaw = () => Math.max(1, W - GUT - 40) / dur();   // sağda 'SON' etiketi için boşluk
  const ppsMin = () => Math.min(4, fitRaw() * 0.8);
  const ownEmit = (fn) => { ownSel = true; try { fn(); } finally { ownSel = false; } };

  function clampScroll() {
    pps = clamp(pps, ppsMin(), PPS_MAX);
    scrollX = clamp(scrollX, 0, Math.max(0, dur() - viewSec() * 0.9));
    scrollY = clamp(scrollY, 0, Math.max(0, rows.length * ROW - trackH() + 4));
  }
  function fitAll() {
    if (W <= GUT) { fitted = false; return; }
    pps = clamp(fitRaw(), ppsMin(), PPS_MAX); scrollX = 0; fitted = true;
    clampScroll(); markDirty();
  }
  function zoomAt(x, factor) {
    x = clamp(x, GUT, Math.max(GUT, W));
    const t = x2t(x);
    pps = clamp(pps * factor, ppsMin(), PPS_MAX);
    scrollX = t - (x - GUT) / pps;
    clampScroll(); markDirty();
  }
  /** Tüm show (eski süre) görünür durumdaysa yeni süreye göre yeniden sığdır. */
  function durationChanged() {
    const d = dur();
    if (Math.abs(d - lastDur) < 1e-6) return;
    if (W > GUT && viewSec() >= lastDur * 0.95) fitAll();
    lastDur = d;
  }
  function scrollToTime(t) {
    if (!store.project || W <= GUT || !Number.isFinite(t)) return;
    const x = t2x(t);
    if (x < GUT + 4 || x > W - 12) { scrollX = t - viewSec() * 0.3; clampScroll(); markDirty(); }
  }
  function revealRow(id) {
    const i = rowIndex.get(id);
    if (i == null || H <= 0) return;
    const y = i * ROW, th = trackH();
    if (y < scrollY) scrollY = y;
    else if (y + ROW > scrollY + th) scrollY = y + ROW - th + 2;
    else return;
    clampScroll(); markDirty();
  }

  function rebuildRows() {
    rows = []; rowIndex = new Map();
    for (const o of store.project?.objects || []) {
      if (getModel(o.model).kind !== 'light') continue;
      rowIndex.set(o.id, rows.length); rows.push(o);
    }
    rowSig = new Map(rows.map(o => [o.id, sigOf(o)]));
    conflicts = null;
    clampScroll(); markDirty(); dyn = true;
  }
  const sigOf = (o) => `${o.name}|${o.addr}|${o.universe}|${o.hidden ? 1 : 0}|${o.model}`;

  function getConflicts() {
    if (!conflicts) { try { conflicts = addrConflicts(); } catch (e) { conflicts = new Set(); } }
    return conflicts;
  }

  /** Bir anahtarın görsel rengi (master/karartma hariç; programlanan değer). Önbellekli. */
  function keyStyle(model, k) {
    let s = colorCache.get(k);
    if (s && s.v === k.v && s.m === model) return s;
    const vals = fillVals(model, k.v);
    const out = lightOutput(model, vals, 0, { master: 255, blackout: false });
    const r = Math.round(out.color[0] * 255), gg = Math.round(out.color[1] * 255), b = Math.round(out.color[2] * 255);
    const a = 0.1 + 0.85 * clamp(out.level, 0, 1);
    s = {
      v: k.v, m: model, level: out.level, pan: vals.pan ?? 128, strobe: vals.strobe || 0,
      css: `rgba(${r},${gg},${b},${a.toFixed(3)})`, half: `rgba(${r},${gg},${b},${(a * 0.4).toFixed(3)})`, rgb: `rgb(${r},${gg},${b})`,
    };
    colorCache.set(k, s);
    return s;
  }

  function fitText(c, text, maxW) {
    const key = c.font + '|' + maxW + '|' + text;
    let s = nameCache.get(key);
    if (s != null) return s;
    s = text;
    if (c.measureText(s).width > maxW) {
      let lo = 0, hi = text.length;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (c.measureText(text.slice(0, m) + '…').width <= maxW) lo = m; else hi = m - 1; }
      s = text.slice(0, lo) + '…';
    }
    if (nameCache.size > 3000) nameCache.clear();
    nameCache.set(key, s);
    return s;
  }

  // =================================================================
  // Boyut
  // =================================================================
  function resize() {
    const d = window.devicePixelRatio || 1;
    if (!sizeDirty && d === DPR) return;
    sizeDirty = false; DPR = d;
    if (!W || !H) { W = canvas.clientWidth; H = canvas.clientHeight; }
    const bw = Math.max(1, Math.round(W * DPR)), bh = Math.max(1, Math.round(H * DPR));
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
    if (layer.width !== bw || layer.height !== bh) { layer.width = bw; layer.height = bh; }
    if ((!fitted || refit) && W > GUT) fitAll();
    refit = false;
    clampScroll(); dirty = dyn = true;
  }
  let refit = false;
  /** Görünüm tam "sığdır" durumundaysa genişlik değişince yeniden sığdırılır. */
  const atFit = () => W > GUT && scrollX <= 1e-6 && Math.abs(pps - fitRaw()) <= fitRaw() * 0.01;
  function setSize(w, h) {
    if (w === W && h === H) return;
    if (w !== W && atFit()) refit = true;
    W = w; H = h; sizeDirty = true;
  }
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver((ents) => { const r = ents[ents.length - 1].contentRect; setSize(r.width, r.height); }).observe(canvas);
  } else {
    window.addEventListener('resize', () => setSize(canvas.clientWidth, canvas.clientHeight));
  }
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Zaman çizelgesi: ışık satırları, anahtarlar ve oynatma kafası');

  // =================================================================
  // Statik katman
  // =================================================================
  function renderStatic() {
    dirty = false;
    const c = lc;
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    c.fillStyle = C.bg; c.fillRect(0, 0, W, H);
    if (!store.project || W <= 0 || H <= 0) return;
    const T = top(), th = H - T, D = dur();
    const t0 = x2t(GUT), t1 = x2t(W), xEnd = t2x(D);
    const i0 = Math.max(0, Math.floor(scrollY / ROW)), i1 = Math.min(rows.length - 1, Math.floor((scrollY + th) / ROW));
    const selIds = new Set(store.sel.ids);

    // ---- satırlar ----
    c.save(); c.beginPath(); c.rect(GUT, T, W - GUT, th); c.clip();
    for (let i = i0; i <= i1; i++) {
      c.fillStyle = selIds.has(rows[i].id) ? C.rowSel : (i & 1 ? C.rowAlt : C.row);
      c.fillRect(GUT, rowY(i), W - GUT, ROW);
    }
    drawGrid(c, T, H, t0, t1);
    c.fillStyle = C.sep;
    for (let i = i0; i <= i1; i++) c.fillRect(GUT, rowY(i) + ROW - 1, W - GUT, 1);
    for (let i = i0; i <= i1; i++) drawRow(c, rows[i], rowY(i), t0, t1, D);
    if (xEnd < W) {
      c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(Math.max(GUT, xEnd), T, W, th);
      if (xEnd >= GUT) { c.fillStyle = C.end; c.fillRect(Math.round(xEnd), T, 1, th); }
    }
    if (!rows.length) drawEmpty(c, T);
    c.restore();

    // ---- dalga formu ----
    if (store.audio) drawWave(c, t0, t1, xEnd);

    // ---- cetvel ----
    drawRuler(c, t0, t1, xEnd);

    // ---- sol kolon ----
    drawGutter(c, T, th, i0, i1, selIds);

    // ---- kaydırma çubukları ----
    drawScrollbars(c, T, th, D);
  }

  function drawGrid(c, y0, y1, t0, t1) {
    const s = store.project.show;
    const beatMode = s.snap === 'beat' || s.snap === 'half' || s.snap === 'quarter';
    const pMin = new Path2D(), pMid = new Path2D(), pMaj = new Path2D();
    const line = (p, x) => { p.rect(Math.round(x), y0, 1, y1 - y0); };
    if (beatMode) {
      const beat = 60 / s.bpm, bar = beat * 4;
      let step = s.snap === 'quarter' ? beat / 4 : s.snap === 'half' ? beat / 2 : beat;
      while (step * pps < 7) step *= 2;
      const n0 = Math.ceil(t0 / step - 1e-9), n1 = Math.floor(t1 / step + 1e-9);
      for (let n = Math.max(0, n0); n <= n1; n++) {
        const t = n * step, x = t2x(t);
        const onBar = Math.abs(t / bar - Math.round(t / bar)) < 1e-6;
        const onBeat = Math.abs(t / beat - Math.round(t / beat)) < 1e-6;
        line(onBar ? pMaj : onBeat ? pMid : pMin, x);
      }
    } else {
      const lstep = labelStep(), minor = lstep / (LABEL_DIV[lstep] || 5);
      const step = minor * pps >= 9 ? minor : lstep;
      const n0 = Math.ceil(t0 / step - 1e-9), n1 = Math.floor(t1 / step + 1e-9);
      for (let n = Math.max(0, n0); n <= n1; n++) {
        const t = n * step, x = t2x(t);
        line(Math.abs(t / lstep - Math.round(t / lstep)) < 1e-6 ? pMid : pMin, x);
      }
    }
    c.fillStyle = C.gMin; c.fill(pMin);
    c.fillStyle = C.gMid; c.fill(pMid);
    c.fillStyle = C.gMaj; c.fill(pMaj);
  }
  function labelStep() {
    for (const s of LABEL_STEPS) if (s * pps >= 64) return s;
    return LABEL_STEPS[LABEL_STEPS.length - 1];
  }

  function drawRow(c, o, y, t0, t1, D) {
    const keys = o.keys || [], n = keys.length;
    if (!n) return;
    const model = getModel(o.model);
    const by = y + BAR_PAD, bh = ROW - 2 * BAR_PAD, cy = y + ROW / 2;
    const hasPan = (model.params || []).includes('pan');
    const j0 = Math.max(0, lowerBound(keys, t0) - 1), j1 = Math.min(n - 1, lowerBound(keys, t1));

    // ilk anahtardan önceki bölüm (değer = ilk anahtar; soluk)
    if (j0 === 0 && keys[0].t > 0) {
      const xa = Math.max(GUT, t2x(0)), xb = Math.min(W, t2x(keys[0].t));
      if (xb > xa) { c.fillStyle = keyStyle(model, keys[0]).half; c.fillRect(xa, by, xb - xa, bh); }
    }
    // renk çubukları (piksel başına en fazla bir dolgu)
    let drawnTo = -1e9;
    const strobeP = new Path2D();
    let strobeAny = false;
    const panP = hasPan ? new Path2D() : null;
    const panY = (v) => by + bh - (v / 255) * bh;
    let panStarted = false;
    for (let j = j0; j <= j1; j++) {
      const a = keys[j], b = keys[j + 1];
      const x0 = t2x(a.t), x1 = t2x(b ? b.t : Math.max(D, a.t));
      if (x1 < GUT || x0 > W) continue;
      const xa = Math.max(GUT, x0), xb = Math.min(W, x1);
      const sa = keyStyle(model, a);
      const step = a.fade === 'step' || !b;
      if (xb - xa < 1.5) {
        // çok dar bölümler birleştirilir
        const s0 = Math.max(xa, drawnTo);
        if (xb - s0 >= 1) { c.fillStyle = sa.css; c.fillRect(s0, by, xb - s0, bh); drawnTo = xb; }
      } else {
        const sb = !step ? keyStyle(model, b) : sa;
        if (!step && sb.css !== sa.css && xb - xa >= 3) {
          const gr = c.createLinearGradient(x0, 0, x1, 0);
          gr.addColorStop(0, sa.css); gr.addColorStop(1, sb.css);
          c.fillStyle = gr;
        } else c.fillStyle = sa.css;
        c.fillRect(xa, by, xb - xa, bh);
        drawnTo = xb;
      }
      if (sa.strobe > 0 && xb - xa >= 2) { strobeP.moveTo(xa, by + 1.5); strobeP.lineTo(xb, by + 1.5); strobeAny = true; }
      if (panP) {
        const ya = panY(sa.pan);
        if (!panStarted) { panP.moveTo(x0, ya); panStarted = true; } else panP.lineTo(x0, ya);
        if (b && !step) panP.lineTo(x1, panY(keyStyle(model, b).pan));
        else panP.lineTo(x1, ya);
      }
    }
    if (strobeAny) {
      c.save(); c.setLineDash([2, 3]); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 1.5; c.stroke(strobeP); c.restore();
    }
    if (panP && panStarted) { c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1; c.stroke(panP); }

    // anahtarlar
    const s = lowerBound(keys, x2t(GUT - 8)), e = lowerBound(keys, x2t(W + 8));
    const linP = new Path2D(), stepP = new Path2D();
    const special = [];
    let lastX = -1e9;
    for (let j = s; j < e; j++) {
      const k = keys[j];
      if (k === hoverKey || isSelKey(k)) { special.push(k); continue; }
      const x = t2x(k.t);
      if (x - lastX < 2.5) continue;     // çok sık anahtarlar: üst üste çizme
      lastX = x;
      diamond(k.fade === 'step' ? stepP : linP, x, cy, KEY_R);
    }
    c.lineWidth = 1; c.strokeStyle = C.keyLine;
    c.fillStyle = C.keyLin; c.fill(linP); c.stroke(linP);
    c.fillStyle = C.keyStep; c.fill(stepP); c.stroke(stepP);
    for (const k of special) {
      const x = t2x(k.t), sel = isSelKey(k), p = new Path2D();
      diamond(p, x, cy, KEY_R + 1.5);
      c.fillStyle = k.fade === 'step' ? (sel ? '#ffd890' : '#ffc870') : '#ffffff';
      c.fill(p);
      c.lineWidth = sel ? 2 : 1; c.strokeStyle = sel ? C.acc : C.keyLine; c.stroke(p);
    }
  }

  function drawEmpty(c, T) {
    const hasObjects = (store.project.objects || []).length > 0;
    const cx = GUT + (W - GUT) / 2, cy = T + Math.min(60, (H - T) / 2);
    c.textAlign = 'center';
    c.fillStyle = C.muted; c.font = `600 13px ${FONT}`;
    c.fillText(hasObjects ? 'Projede henüz ışık yok' : 'Henüz ışık eklenmedi', cx, cy - 8);
    c.fillStyle = C.dim; c.font = `12px ${FONT}`;
    c.fillText('Kütüphaneden bir ışığı 3D alana sürükleyin — her ışık burada bir satır olur.', cx, cy + 12);
    c.fillText(hasObjects ? 'Hoparlör ve dekorların zaman çizelgesi satırı yoktur.' : 'Satıra çift tıklayarak o ana anahtar eklersiniz.', cx, cy + 30);
    c.textAlign = 'left';
  }

  function drawWave(c, t0, t1, xEnd) {
    const y0 = RUL, mid = y0 + WAVE / 2, amp = WAVE / 2 - 4;
    c.fillStyle = C.waveBg; c.fillRect(GUT, y0, W - GUT, WAVE);
    c.save(); c.beginPath(); c.rect(GUT, y0, W - GUT, WAVE); c.clip();
    drawGrid(c, y0, y0 + WAVE, t0, t1);
    const pk = store.peaks || music.partial;
    const rms = store.peaks ? waveRms : music.partialRms;
    const norm = store.peaks ? 1 : 1 / Math.max(1e-6, music.partialMax);
    if (pk && pk.length) {
      const rate = store.peaks ? (store.peaksRate || PEAKS_RATE) : PEAKS_RATE, n = pk.length;
      const done = store.peaks ? n : Math.floor(n * music.progress);
      const xa = Math.max(GUT, Math.floor(t2x(0))), xb = Math.min(W, Math.ceil(t2x(done / rate)));
      const cols = Math.max(0, xb - xa);
      if (waveCols.length < cols + 1) { waveCols = new Float32Array(cols + 64); rmsCols = new Float32Array(cols + 64); }
      for (let x = 0; x < cols; x++) {
        const ta = x2t(xa + x), tb = x2t(xa + x + 1);
        let ia = Math.floor(ta * rate), ib = Math.floor(tb * rate);
        if (ib <= ia) ib = ia + 1;
        let m = 0, r = 0;
        for (let i = Math.max(0, ia); i < ib && i < done; i++) {
          if (pk[i] > m) m = pk[i];
          if (rms && rms[i] > r) r = rms[i];
        }
        waveCols[x] = Math.min(1, m * norm); rmsCols[x] = Math.min(1, r * norm);
      }
      if (cols > 0) {
        const env = (arr, color) => {
          c.beginPath(); c.moveTo(xa, mid);
          for (let x = 0; x < cols; x++) c.lineTo(xa + x + 0.5, mid - Math.max(0.5, arr[x] * amp));
          c.lineTo(xa + cols, mid);
          for (let x = cols - 1; x >= 0; x--) c.lineTo(xa + x + 0.5, mid + Math.max(0.5, arr[x] * amp));
          c.closePath(); c.fillStyle = color; c.fill();
        };
        env(waveCols, C.wavePeak);
        if (rms) env(rmsCols, C.waveRms);
      }
    }
    if (!store.peaks) {
      c.fillStyle = C.muted; c.font = `11px ${FONT}`;
      const msg = music.busy ? `Dalga formu hazırlanıyor… %${Math.round(music.progress * 100)}`
        : music.failed ? 'Dalga formu çıkarılamadı — müzik yine de çalınabilir' : '';
      if (msg) c.fillText(msg, GUT + 12, mid + 4);
    }
    if (xEnd < W) {
      c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(Math.max(GUT, xEnd), y0, W, WAVE);
      if (xEnd >= GUT) { c.fillStyle = C.end; c.fillRect(Math.round(xEnd), y0, 1, WAVE); }
    }
    c.restore();
    c.fillStyle = C.rulerLine; c.fillRect(0, y0 + WAVE - 1, W, 1);
  }

  function drawRuler(c, t0, t1, xEnd) {
    c.fillStyle = C.ruler; c.fillRect(GUT, 0, W - GUT, RUL);
    c.save(); c.beginPath(); c.rect(GUT, 0, W - GUT, RUL); c.clip();
    const s = store.project.show;
    const lstep = labelStep(), div = LABEL_DIV[lstep] || 5, minor = lstep / div;
    const ticks = new Path2D(), big = new Path2D();
    if (minor * pps >= 5) {
      const n0 = Math.ceil(t0 / minor - 1e-9), n1 = Math.floor(t1 / minor + 1e-9);
      for (let n = Math.max(0, n0); n <= n1; n++) if (n % div) ticks.rect(Math.round(t2x(n * minor)), RUL - 4, 1, 4);
    }
    c.font = `10px ${MONO}`; c.fillStyle = C.muted;
    const n0 = Math.max(0, Math.floor(t0 / lstep) - 1), n1 = Math.ceil(t1 / lstep);
    for (let n = n0; n <= n1; n++) {
      const t = n * lstep, x = t2x(t);
      big.rect(Math.round(x), RUL - 9, 1, 9);
      c.fillText(fmtRuler(t, lstep), Math.round(x) + 4, 11);
    }
    c.fillStyle = '#3a4252'; c.fill(ticks);
    c.fillStyle = '#4a5366'; c.fill(big);
    // vuruş tabanlı yakalamada ölçü numaraları
    if (s.snap === 'beat' || s.snap === 'half' || s.snap === 'quarter') {
      const bar = (60 / s.bpm) * 4;
      let bstep = 1;
      while (bar * bstep * pps < 26) bstep *= 2;
      c.font = `600 9px ${MONO}`; c.fillStyle = '#6fb4ff';
      // yalnızca show süresi içindeki ölçüler; 'SON' etiketiyle çakışan numara yazılmaz
      const b0 = Math.max(0, Math.floor(t0 / bar / bstep) * bstep);
      const b1 = Math.min(Math.ceil(t1 / bar), Math.floor((s.duration - 1e-6) / bar));
      for (let b = b0; b <= b1; b += bstep) {
        const x = Math.round(t2x(b * bar)), label = String(b + 1);
        c.fillRect(x, RUL - 6, 1, 6);
        if (x + 3 + c.measureText(label).width < xEnd - 2) c.fillText(label, x + 3, RUL - 3);
      }
    }
    if (xEnd < W) {
      c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(Math.max(GUT, xEnd), 0, W, RUL);
      if (xEnd >= GUT) {
        c.fillStyle = C.end; c.fillRect(Math.round(xEnd), 0, 1, RUL);
        c.font = `600 9px ${FONT}`; c.fillStyle = '#ff7aa8';
        const lw = c.measureText('SON').width, xe = Math.round(xEnd);
        c.fillText('SON', xe + 4 + lw <= W - 2 ? xe + 4 : xe - 4 - lw, RUL - 4);
      }
    }
    c.restore();
    c.fillStyle = C.rulerLine; c.fillRect(0, RUL - 1, W, 1);
  }

  function drawGutter(c, T, th, i0, i1, selIds) {
    c.fillStyle = C.gut; c.fillRect(0, 0, GUT, H);
    // köşe: başlık + yakınlaştırma düğmeleri
    c.fillStyle = C.ruler; c.fillRect(0, 0, GUT, RUL);
    c.font = `700 10px ${FONT}`; c.fillStyle = C.muted;
    c.fillText('IŞIKLAR', 10, 17);
    const tw = c.measureText('IŞIKLAR').width;
    c.font = `10px ${MONO}`; c.fillStyle = C.dim;
    c.fillText(String(rows.length), 10 + tw + 6, 17);
    btns = [
      { id: 'out', label: '−', tip: 'Uzaklaştır (Ctrl + tekerlek)' },
      { id: 'in', label: '+', tip: 'Yakınlaştır (Ctrl + tekerlek)' },
      { id: 'fit', label: '↔', tip: 'Tüm show’u sığdır' },
    ];
    let bx = GUT - 8 - 20 * btns.length - 4 * (btns.length - 1);
    for (const b of btns) {
      Object.assign(b, { x: bx, y: 4, w: 20, h: 18 });
      roundRect(c, b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, 4);
      c.fillStyle = hoverBtn === b.id ? '#2a3344' : '#20252f'; c.fill();
      c.strokeStyle = hoverBtn === b.id ? C.acc : '#323947'; c.lineWidth = 1; c.stroke();
      c.fillStyle = C.text; c.font = `600 12px ${FONT}`; c.textAlign = 'center';
      c.fillText(b.label, b.x + b.w / 2, b.y + 13);
      c.textAlign = 'left';
      bx += 24;
    }
    // müzik satırı
    if (store.audio) {
      c.fillStyle = '#14171d'; c.fillRect(0, RUL, GUT, WAVE);
      c.fillStyle = C.acc; c.font = `13px ${FONT}`; c.fillText('♫', 10, RUL + 20);
      c.fillStyle = C.text; c.font = `600 12px ${FONT}`;
      c.fillText(fitText(c, store.audioName || 'Müzik', GUT - 36), 26, RUL + 20);
      c.fillStyle = C.dim; c.font = `10px ${FONT}`;
      const d = store.audio.duration;
      const sub = music.busy ? `Çözümleniyor… %${Math.round(music.progress * 100)}`
        : (Number.isFinite(d) ? fmtDur(d) : '') + (music.failed ? ' · dalga formu yok' : '');
      c.fillText(sub, 26, RUL + 35);
      c.fillStyle = C.rulerLine; c.fillRect(0, RUL + WAVE - 1, GUT, 1);
    }
    // satır adları
    c.save(); c.beginPath(); c.rect(0, T, GUT, th); c.clip();
    const conf = rows.length ? getConflicts() : null;
    for (let i = i0; i <= i1; i++) {
      const o = rows[i], y = rowY(i), sel = selIds.has(o.id);
      if (sel) { c.fillStyle = C.gutSel; c.fillRect(0, y, GUT, ROW); c.fillStyle = C.acc; c.fillRect(0, y, 3, ROW); }
      c.fillStyle = C.sep; c.fillRect(0, y + ROW - 1, GUT, 1);
      const addr = o.addr != null ? `${o.universe || 1}.${String(o.addr).padStart(3, '0')}` : '—';
      c.font = `10px ${MONO}`;
      const aw = c.measureText(addr).width;
      const bad = conf && conf.has(o.id);
      c.fillStyle = bad ? C.err : C.dim;
      c.fillText(addr, GUT - 8 - aw, y + 17);
      c.font = `${o.hidden ? 'italic ' : ''}${sel ? '600 ' : ''}12px ${FONT}`;
      c.fillStyle = o.hidden ? C.dim : sel ? C.textSel : C.text;
      c.fillText(fitText(c, String(o.name ?? ''), GUT - 30 - aw - 10), 28, y + 17);
    }
    c.restore();
    c.fillStyle = C.rulerLine; c.fillRect(GUT - 1, 0, 1, H);
  }

  function drawScrollbars(c, T, th, D) {
    hbar = vbar = null;
    const vs = viewSec(), span = Math.max(D, scrollX + vs);
    if (vs < D * 0.999 || scrollX > 0) {
      const x = GUT + 4, w = W - GUT - 16, y = H - SB - 2;
      const tw = Math.max(24, w * Math.min(1, vs / span)), tx = x + (w - tw) * (scrollX / Math.max(1e-6, span - vs));
      hbar = { x, y, w, h: SB, tx, tw, span };
      c.fillStyle = 'rgba(0,0,0,.35)'; roundRect(c, x, y, w, SB, 2.5); c.fill();
      c.fillStyle = drag?.mode === 'hthumb' ? '#7d8aa3' : '#525c70'; roundRect(c, tx, y, tw, SB, 2.5); c.fill();
    }
    const total = rows.length * ROW;
    if (total > th) {
      const y = T + 4, h = th - 8 - (hbar ? SB + 4 : 0), x = W - SB - 2;
      const thh = Math.max(20, h * th / total), ty = y + (h - thh) * (scrollY / Math.max(1, total - th + 4));
      vbar = { x, y, w: SB, h, ty, th: thh, total };
      c.fillStyle = 'rgba(0,0,0,.35)'; roundRect(c, x, y, SB, h, 2.5); c.fill();
      c.fillStyle = drag?.mode === 'vthumb' ? '#7d8aa3' : '#525c70'; roundRect(c, x, ty, SB, thh, 2.5); c.fill();
    }
  }

  // =================================================================
  // Dinamik katman + kare çizimi
  // =================================================================
  function drawDynamic() {
    const c = g;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(layer, 0, 0);
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (!store.project) return;
    const T = top();
    // canlı renk kutucukları
    if (rows.length) {
      const i0 = Math.max(0, Math.floor(scrollY / ROW)), i1 = Math.min(rows.length - 1, Math.floor((scrollY + H - T) / ROW));
      c.save(); c.beginPath(); c.rect(0, T, GUT, H - T); c.clip();
      for (let i = i0; i <= i1; i++) {
        const o = rows[i], y = rowY(i) + 7, model = getModel(o.model);
        let fill = '#000';
        try {
          const out = lightOutput(model, evalObject(o, store.time, model), store.time);
          const L = clamp(out.level, 0, 1);
          fill = `rgb(${Math.round(out.color[0] * L * 255)},${Math.round(out.color[1] * L * 255)},${Math.round(out.color[2] * L * 255)})`;
        } catch (e) { /* yok say */ }
        c.fillStyle = fill; c.fillRect(10, y, 12, 12);
        c.strokeStyle = '#3a4150'; c.lineWidth = 1; c.strokeRect(10.5, y + 0.5, 11, 11);
      }
      c.restore();
    }
    // seçim dikdörtgeni
    if (drag?.mode === 'marquee') {
      const xa = clamp(t2x(drag.ct0), GUT, W), xb = clamp(t2x(drag.ct1), GUT, W);
      const ya = clamp(drag.cy0 - scrollY + T, T, H), yb = clamp(drag.cy1 - scrollY + T, T, H);
      c.fillStyle = 'rgba(77,163,255,.12)'; c.fillRect(Math.min(xa, xb), Math.min(ya, yb), Math.abs(xb - xa), Math.abs(yb - ya));
      c.strokeStyle = 'rgba(77,163,255,.8)'; c.lineWidth = 1;
      c.strokeRect(Math.min(xa, xb) + 0.5, Math.min(ya, yb) + 0.5, Math.abs(xb - xa), Math.abs(yb - ya));
    }
    // oynatma kafası
    const px = t2x(store.time);
    if (px >= GUT - 0.5 && px <= W + 0.5) {
      const x = Math.round(px) + 0.5;
      c.strokeStyle = C.play; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(x, 2); c.lineTo(x, H); c.stroke();
      c.fillStyle = C.play;
      c.beginPath(); c.moveTo(x - 6, 1); c.lineTo(x + 6, 1); c.lineTo(x + 6, RUL - 12); c.lineTo(x, RUL - 5); c.lineTo(x - 6, RUL - 12); c.closePath(); c.fill();
    }
  }

  function draw() {
    if (!store.project) return;
    resize();
    if (W <= 0 || H <= 0) return;
    if (store.master !== lastMaster || store.blackout !== lastBlackout) { lastMaster = store.master; lastBlackout = store.blackout; dyn = true; }
    if (store.time !== lastTime) { lastTime = store.time; dyn = true; }
    if (store.playing) dyn = true;      // flaş (strobe) kutucuklarda yanıp söner
    if (drag && drag.edge && drag.last) edgePan();
    if (!dirty && !dyn) return;
    if (dirty) renderStatic();
    dyn = false;
    drawDynamic();
  }

  // =================================================================
  // İsabet testi
  // =================================================================
  function pos(e) { const r = canvas.getBoundingClientRect(); return { mx: e.clientX - r.left, my: e.clientY - r.top }; }
  function keyAt(o, i, mx, my) {
    const cy = rowY(i) + ROW / 2;
    if (Math.abs(my - cy) > KEY_R + 4) return null;
    const keys = o.keys || [];
    let best = null, bd = KEY_R + 3;
    for (let j = lowerBound(keys, x2t(mx - KEY_R - 3)); j < keys.length; j++) {
      const k = keys[j], d = Math.abs(t2x(k.t) - mx);
      if (t2x(k.t) > mx + KEY_R + 3) break;
      if (d < bd || (d === bd && isSelKey(k))) { best = k; bd = d; }
    }
    return best;
  }
  function hitTest(mx, my) {
    if (!store.project || mx < 0 || my < 0 || mx > W || my > H) return { zone: 'none' };
    if (my < RUL && mx < GUT) {
      const b = btns.find(b => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
      return b ? { zone: 'btn', id: b.id, tip: b.tip } : { zone: 'corner' };
    }
    if (hbar && mx >= GUT && my >= hbar.y - 3) return { zone: 'hbar' };
    if (vbar && mx >= vbar.x - 3 && my >= top()) return { zone: 'vbar' };
    if (my < RUL) return { zone: 'ruler' };
    const T = top();
    if (my < T) return { zone: mx < GUT ? 'wavegut' : 'wave' };
    const i = Math.floor((my - T + scrollY) / ROW), o = rows[i];
    if (!o) return { zone: mx < GUT ? 'gutter-empty' : 'empty' };
    if (mx < GUT) return { zone: 'gutter', o, i };
    const k = keyAt(o, i, mx, my);
    return k ? { zone: 'key', o, k, i } : { zone: 'row', o, i };
  }

  // =================================================================
  // Seçim yardımcıları
  // =================================================================
  function ownerOf(k) {
    for (const o of selectedObjects()) if (o.keys?.includes(k)) return o;
    for (const o of rows) if (o.keys?.includes(k)) return o;
    return null;
  }
  /** keySel → store.sel (sahip nesneler seçilir, birincil anahtar = primary). */
  function commitKeySel(primary, keepIds) {
    const ids = new Set(keepIds ? store.sel.ids : []);
    for (const o of keySel.values()) ids.add(o.id);
    store.sel.ids = [...ids];
    store.sel.key = primary && keySel.has(primary) ? primary : (keySel.size ? [...keySel.keys()].pop() : null);
    ownEmit(() => emit('selection-changed'));
  }
  function pruneKeySel() {
    if (!keySel.size) return;
    const live = new Set(store.project?.objects || []), cache = new Map();
    for (const [k, o] of keySel) {
      if (!live.has(o)) { keySel.delete(k); continue; }
      let ks = cache.get(o);
      if (!ks) { ks = new Set(o.keys || []); cache.set(o, ks); }
      if (!ks.has(k)) keySel.delete(k);
    }
  }
  function syncKeySelFromStore() {
    const k = store.sel.key;
    if (!k) { keySel.clear(); return; }
    if (!keySel.has(k)) { keySel.clear(); const o = ownerOf(k); if (o) keySel.set(k, o); }
    const ids = new Set(store.sel.ids);
    for (const [kk, o] of keySel) if (!ids.has(o.id)) keySel.delete(kk);
  }
  function getSelectedKeys() {
    pruneKeySel();
    const out = [...keySel].map(([key, obj]) => ({ obj, key }));
    if (store.sel.key && !keySel.has(store.sel.key)) { const o = ownerOf(store.sel.key); if (o) out.push({ obj: o, key: store.sel.key }); }
    return out;
  }
  function groupByObj(list) {
    const m = new Map();
    for (const { obj, key } of list) { if (!m.has(obj)) m.set(obj, new Set()); m.get(obj).add(key); }
    return m;
  }
  /** Seçili anahtarları sil (çoklu seçim + store.sel.key). Döner: silinen sayısı. */
  function deleteSelectedKeys() {
    const list = getSelectedKeys();
    if (!list.length) return 0;
    pushUndo(true);
    const by = groupByObj(list);
    for (const [o, set] of by) o.keys = (o.keys || []).filter(k => !set.has(k));
    keySel.clear(); store.sel.key = null; hoverKey = null;
    for (const o of by.keys()) emit('keys-changed', { id: o.id });
    ownEmit(() => emit('selection-changed'));
    hideTip(); markDirty();
    return list.length;
  }
  function setKeysFade(fade) {
    const list = getSelectedKeys();
    if (!list.length) return;
    pushUndo(true);
    for (const { key } of list) key.fade = fade;
    for (const o of groupByObj(list).keys()) emit('keys-changed', { id: o.id });
    markDirty();
  }
  function addKeyAt(o, t) {
    if (!o) return null;
    t = clamp(t, 0, dur());
    pushUndo(true);
    const keys = o.keys || [];
    const prev = keys[lowerBound(keys, t + 0.0005) - 1];
    const k = setKey(o, t, evalObject(o, t), prev?.fade || 'lin');
    keySel.clear(); keySel.set(k, o);
    ownEmit(() => selectKey(o, k));
    setTime(k.t);
    markDirty();
    return k;
  }
  function selectRowKeys(o) {
    keySel.clear();
    for (const k of o.keys || []) keySel.set(k, o);
    commitKeySel(null, false);
    markDirty();
  }

  // =================================================================
  // İpucu (tooltip)
  // =================================================================
  const tip = document.createElement('div');
  tip.className = 'tl-tip'; tip.hidden = true;
  wrap.appendChild(tip);
  function placeTip(mx, my) {
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = mx + 14, y = my + 16;
    if (x + tw > W - 4) x = Math.max(4, mx - tw - 12);
    if (y + th > H - 4) y = my - th - 10;
    tip.style.left = Math.round(x) + 'px'; tip.style.top = Math.round(y) + 'px';
  }
  function hideTip() { if (!tip.hidden) tip.hidden = true; tip.dataset.for = ''; }
  function fmtVal(p, v, model) {
    if (p === 'dim' || p === 'output') return Math.round(v / 2.55) + '%';
    if (p === 'pan') return `${v} (${Math.round(((v / 255) - 0.5) * (model.panRange || 540))}°)`;
    if (p === 'tilt') return `${v} (${Math.round(((v / 255) - 0.5) * (model.tiltRange || 270))}°)`;
    if (p === 'strobe') return v > 0 ? (1 + (v / 255) * 19).toFixed(1) + ' Hz' : 'kapalı';
    return String(v);
  }
  function showKeyTip(o, k, mx, my) {
    const model = getModel(o.model), st = keyStyle(model, k), vals = fillVals(model, k.v);
    const sig = `${o.id}|${k.t}|${k.fade}|${JSON.stringify(k.v)}|${keySel.size}`;
    if (tip.dataset.for !== sig) {
      tip.dataset.for = sig;
      tip.replaceChildren();
      const head = document.createElement('div'); head.className = 'tl-tip-h';
      const chip = document.createElement('span'); chip.className = 'chip';
      chip.style.background = st.rgb; chip.style.opacity = String(0.25 + 0.75 * clamp(st.level, 0, 1));
      const nm = document.createElement('b'); nm.textContent = String(o.name ?? '');
      head.append(chip, nm);
      const line = document.createElement('div'); line.className = 'tl-tip-t';
      line.textContent = `${fmtTime(k.t)} · ${k.fade === 'step' ? 'Anlık geçiş' : 'Yumuşak geçiş'}`;
      const grid = document.createElement('div'); grid.className = 'tl-tip-grid';
      for (const p of model.params || []) {
        const a = document.createElement('span'); a.className = 'k'; a.textContent = PARAMS[p]?.label || p;
        const b = document.createElement('span'); b.className = 'v'; b.textContent = fmtVal(p, vals[p], model);
        grid.append(a, b);
      }
      tip.append(head, line, grid);
      if (keySel.size > 1 && keySel.has(k)) {
        const f = document.createElement('div'); f.className = 'tl-tip-f';
        f.textContent = `${keySel.size} anahtar seçili — birlikte sürüklenir`;
        tip.append(f);
      }
    }
    placeTip(mx, my);
  }
  function showTextTip(text, mx, my) {
    if (tip.dataset.for !== 'txt|' + text) { tip.dataset.for = 'txt|' + text; tip.replaceChildren(); tip.textContent = text; }
    placeTip(mx, my);
  }

  // =================================================================
  // Sağ tık menüsü
  // =================================================================
  const menu = document.createElement('div');
  menu.className = 'tl-menu'; menu.hidden = true; menu.tabIndex = -1; menu.setAttribute('role', 'menu');
  document.body.appendChild(menu);
  let menuOpen = false;
  function openMenu(cx, cy, title, items) {
    menu.replaceChildren();
    if (title) { const hd = document.createElement('div'); hd.className = 'hd'; hd.textContent = title; menu.append(hd); }
    for (const it of items) {
      if (it === 'sep') { const s = document.createElement('div'); s.className = 'sep'; menu.append(s); continue; }
      const b = document.createElement('button');
      b.type = 'button'; b.setAttribute('role', 'menuitem'); b.textContent = it.label;
      if (it.check) b.classList.add('chk');
      if (it.danger) b.classList.add('danger');
      if (it.disabled) b.disabled = true;
      b.addEventListener('click', () => { closeMenu(); it.action?.(); });
      menu.append(b);
    }
    menu.hidden = false; menuOpen = true;
    const mw = menu.offsetWidth, mh = menu.offsetHeight;
    menu.style.left = Math.round(Math.min(cx, window.innerWidth - mw - 6)) + 'px';
    menu.style.top = Math.round(cy + mh > window.innerHeight - 6 ? Math.max(6, cy - mh) : cy) + 'px';
    menu.focus({ preventScroll: true });   // klavye: ↓/↑ ile öğelere geçilir
    hideTip();
  }
  function closeMenu() {
    if (!menuOpen) return;
    menuOpen = false; menu.hidden = true; menu.replaceChildren();
  }
  window.addEventListener('pointerdown', (e) => { if (menuOpen && !menu.contains(e.target)) closeMenu(); }, true);
  window.addEventListener('keydown', (e) => {
    if (!menuOpen) return;
    const items = [...menu.querySelectorAll('button:not(:disabled)')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { closeMenu(); }
    else if (e.key === 'ArrowDown') items[(i + 1) % items.length]?.focus();
    else if (e.key === 'ArrowUp') items[i < 0 ? items.length - 1 : (i - 1 + items.length) % items.length]?.focus();
    else if (e.key === 'Enter' || e.key === ' ') { if (i >= 0) items[i].click(); }
    else if (e.key !== 'Tab') return;
    e.preventDefault(); e.stopPropagation();
  }, true);
  // Çoklu anahtar seçiliyken Delete: hepsini sil. (Tek anahtar / nesne silme ui.js kısayoludur;
  // burada yalnızca 2+ anahtar seçiliyken devreye girer ve olayı tüketir.)
  const isTyping = (el) => !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'
    || (el.tagName === 'INPUT' && !/^(button|checkbox|radio|range|color|file|submit|reset)$/i.test(el.type || '')));
  window.addEventListener('keydown', (e) => {
    if (menuOpen || e.defaultPrevented || e.key !== 'Delete' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTyping(e.target) || document.querySelector('dialog[open]')) return;
    pruneKeySel();
    if (keySel.size < 2) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const n = deleteSelectedKeys();
    if (n) toast(`${n} anahtar silindi`);
  }, true);
  window.addEventListener('blur', closeMenu);
  window.addEventListener('resize', closeMenu);

  // =================================================================
  // İşaretçi etkileşimi
  // =================================================================
  function startDrag(e, d) {
    drag = d;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* yok say */ }
  }
  function seekAt(mx, noSnap) {
    let t = x2t(clamp(mx, GUT, W));
    if (!noSnap) t = snapT(t);
    setTime(t);
  }
  function setCursor(cur) { if (canvas.style.cursor !== cur) canvas.style.cursor = cur; }

  canvas.addEventListener('pointerdown', (e) => {
    closeMenu();
    if (!store.project) return;
    const { mx, my } = pos(e);
    if (e.button === 1) { e.preventDefault(); startDrag(e, { mode: 'pan', sx: mx, sy: my, x0: scrollX, y0: scrollY }); return; }
    if (e.button !== 0) return;
    const hit = hitTest(mx, my);
    const add = e.ctrlKey || e.metaKey;
    hideTip();
    switch (hit.zone) {
      case 'btn':
        if (hit.id === 'fit') fitAll(); else zoomAt(clamp(t2x(store.time), GUT, W), hit.id === 'in' ? 1.5 : 1 / 1.5);
        break;
      case 'hbar': {
        const b = hbar;
        if (mx < b.tx || mx > b.tx + b.tw) { scrollX = ((mx - b.x) / b.w) * b.span - viewSec() / 2; clampScroll(); markDirty(); }
        startDrag(e, { mode: 'hthumb', sx: mx, x0: scrollX, k: hbar.span / hbar.w });
        markDirty();
        break;
      }
      case 'vbar': {
        const b = vbar;
        if (my < b.ty || my > b.ty + b.th) { scrollY = ((my - b.y) / b.h) * b.total - trackH() / 2; clampScroll(); markDirty(); }
        startDrag(e, { mode: 'vthumb', sy: my, y0: scrollY, k: vbar.total / vbar.h });
        markDirty();
        break;
      }
      case 'ruler': case 'wave':
        seekAt(mx, e.altKey);
        startDrag(e, { mode: 'scrub', edge: true });
        break;
      case 'key': {
        const { o, k } = hit;
        if (e.shiftKey || add) {
          if (keySel.has(k)) keySel.delete(k);
          else {
            if (!keySel.size && store.sel.key && store.sel.key !== k) { const so = ownerOf(store.sel.key); if (so) keySel.set(store.sel.key, so); }
            keySel.set(k, o);
          }
          commitKeySel(keySel.has(k) ? k : null, true);
          if (keySel.has(k)) {
            setTime(k.t);
            startDrag(e, { mode: 'keys', grab: k, grabObj: o, dx: mx - t2x(k.t), sx: mx, moved: false, collapse: false, edge: true });
          }
        } else {
          const inGroup = keySel.has(k) && keySel.size > 1;
          if (!inGroup) { keySel.clear(); keySel.set(k, o); ownEmit(() => selectKey(o, k)); }
          else { store.sel.key = k; ownEmit(() => emit('selection-changed')); }
          setTime(k.t);
          startDrag(e, { mode: 'keys', grab: k, grabObj: o, dx: mx - t2x(k.t), sx: mx, moved: false, collapse: inGroup, edge: true });
        }
        markDirty();
        break;
      }
      case 'row':
        if (e.shiftKey) {
          startDrag(e, { mode: 'pend-marquee', o: hit.o, sx: mx, sy: my, ct0: x2t(mx), cy0: my - top() + scrollY, base: new Map(keySel), additive: true, edge: true });
        } else {
          keySel.clear(); store.sel.key = null;
          ownEmit(() => select(hit.o.id, add));
          seekAt(mx, e.altKey);
          startDrag(e, { mode: 'scrub', edge: true });
        }
        markDirty();
        break;
      case 'empty':
        startDrag(e, { mode: 'pend-marquee', o: null, sx: mx, sy: my, ct0: x2t(mx), cy0: my - top() + scrollY, base: e.shiftKey || add ? new Map(keySel) : new Map(), additive: e.shiftKey || add, edge: true });
        break;
      case 'gutter':
        keySel.clear(); store.sel.key = null;
        ownEmit(() => select(hit.o.id, add || e.shiftKey));
        markDirty();
        break;
      case 'gutter-empty':
        if (!add && !e.shiftKey && (store.sel.ids.length || keySel.size)) { keySel.clear(); store.sel.key = null; ownEmit(() => select([])); markDirty(); }
        break;
      default: break;
    }
    if (drag) drag.last = { mx, my, alt: e.altKey };
  });

  function dragMove(p) {
    const d = drag;
    if (!d) return;
    const { mx, my, alt } = p;
    switch (d.mode) {
      case 'pan':
        scrollX = d.x0 - (mx - d.sx) / pps; scrollY = d.y0 - (my - d.sy);
        clampScroll(); markDirty();
        break;
      case 'hthumb': scrollX = d.x0 + (mx - d.sx) * d.k; clampScroll(); markDirty(); break;
      case 'vthumb': scrollY = d.y0 + (my - d.sy) * d.k; clampScroll(); markDirty(); break;
      case 'scrub': seekAt(mx, alt); break;
      case 'keys': moveKeys(d, mx, alt); break;
      case 'pend-marquee':
        if (Math.abs(mx - d.sx) + Math.abs(my - d.sy) < 5) break;
        d.mode = 'marquee';
      // fallthrough
      case 'marquee': {
        d.ct1 = x2t(clamp(mx, GUT, W)); d.cy1 = clamp(my, top(), H) - top() + scrollY;
        updateMarquee(d);
        break;
      }
      default: break;
    }
  }

  function beginKeyMove(d) {
    pushUndo(true);
    if (!keySel.has(d.grab)) { keySel.clear(); keySel.set(d.grab, d.grabObj); }
    const items = [], objs = new Map();
    for (const [k, o] of keySel) { items.push({ k, o, t0: k.t }); if (!objs.has(o)) objs.set(o, null); }
    // her nesne için hareket etmeyen anahtar zamanları (çakışma denetimi)
    for (const o of objs.keys()) {
      const ts = [];
      for (const k of o.keys || []) if (!keySel.has(k)) ts.push(k.t);
      ts.sort((a, b) => a - b);
      objs.set(o, Float64Array.from(ts));
    }
    let lo = Infinity, hi = -Infinity;
    for (const it of items) { if (it.t0 < lo) lo = it.t0; if (it.t0 > hi) hi = it.t0; }
    Object.assign(d, { moved: true, items, objs, minT0: lo, maxT0: hi, grabT0: d.grab.t, lastDelta: 0 });
    hoverKey = null;
  }
  function collides(times, t) {
    let a = 0, b = times.length;
    while (a < b) { const m = (a + b) >> 1; if (times[m] < t - 0.0005) a = m + 1; else b = m; }
    return a < times.length && Math.abs(times[a] - t) < 0.0005;
  }
  function moveKeys(d, mx, alt) {
    if (!d.moved) { if (Math.abs(mx - d.sx) < 3) return; beginKeyMove(d); }
    const D = dur();
    let tg = x2t(mx - d.dx);
    if (!alt) tg = snapT(tg);
    let delta = tg - d.grabT0;
    delta = clamp(delta, -d.minT0, Math.max(0, D - d.maxT0));
    delta = round3(delta);
    if (delta === d.lastDelta) return;
    for (const it of d.items) if (collides(d.objs.get(it.o), round3(it.t0 + delta))) return; // aynı anda iki anahtar olmaz
    d.lastDelta = delta;
    for (const it of d.items) it.k.t = round3(it.t0 + delta);
    movingKeys = true;
    try { for (const o of d.objs.keys()) { sortKeys(o); emit('keys-changed', { id: o.id }); } } finally { movingKeys = false; }
    setTime(d.grab.t);
    markDirty();
  }

  function updateMarquee(d) {
    const ta = Math.min(d.ct0, d.ct1), tb = Math.max(d.ct0, d.ct1);
    const ya = Math.min(d.cy0, d.cy1), yb = Math.max(d.cy0, d.cy1);
    const pad = (KEY_R + 1) / pps;
    keySel.clear();
    for (const [k, o] of d.base) keySel.set(k, o);
    const r0 = Math.max(0, Math.floor((ya - ROW / 2 - KEY_R) / ROW + 1e-9)), r1 = Math.min(rows.length - 1, Math.floor((yb + ROW / 2 + KEY_R) / ROW));
    let last = null;
    for (let i = r0; i <= r1; i++) {
      const cy = i * ROW + ROW / 2;
      if (cy + KEY_R < ya || cy - KEY_R > yb) continue;
      const o = rows[i], keys = o.keys || [];
      for (let j = lowerBound(keys, ta - pad); j < keys.length && keys[j].t <= tb + pad; j++) { keySel.set(keys[j], o); last = keys[j]; }
    }
    d.lastKey = last;
    markDirty(); dyn = true;
  }

  canvas.addEventListener('pointermove', (e) => {
    if (!store.project) return;
    const { mx, my } = pos(e);
    if (drag) {
      drag.last = { mx, my, alt: e.altKey };
      dragMove(drag.last);
      if (drag?.mode === 'keys' && drag.moved) { setCursor('grabbing'); showKeyTip(drag.grabObj, drag.grab, mx, my); }
      return;
    }
    const hit = hitTest(mx, my);
    const hk = hit.zone === 'key' ? hit.k : null;
    if (hk !== hoverKey) { hoverKey = hk; markDirty(); }
    const hb = hit.zone === 'btn' ? hit.id : null;
    if (hb !== hoverBtn) { hoverBtn = hb; markDirty(); }
    if (hit.zone === 'key') showKeyTip(hit.o, hit.k, mx, my);
    else if (hit.zone === 'btn') showTextTip(hit.tip, mx, my);
    else hideTip();
    setCursor(hit.zone === 'key' ? 'ew-resize' : hit.zone === 'ruler' || hit.zone === 'wave' ? 'col-resize'
      : hit.zone === 'btn' || hit.zone === 'gutter' ? 'pointer' : 'default');
  });

  function endDrag(e, cancelled) {
    const d = drag;
    if (!d) return;
    drag = null;
    if (d.mode === 'keys') {
      if (d.moved) {
        for (const o of d.objs.keys()) emit('keys-changed', { id: o.id });
        hideTip();
      } else if (d.collapse && !cancelled) {
        keySel.clear(); keySel.set(d.grab, d.grabObj);
        ownEmit(() => selectKey(d.grabObj, d.grab));
      }
    } else if (d.mode === 'pend-marquee' && !cancelled) {
      // hareketsiz tık
      const mx = d.sx;
      if (d.o) { keySel.clear(); store.sel.key = null; ownEmit(() => select(d.o.id, true)); seekAt(mx, e?.altKey); }
      else {
        seekAt(mx, e?.altKey);
        if (!d.additive) { keySel.clear(); store.sel.key = null; ownEmit(() => select([])); }
      }
    } else if (d.mode === 'marquee') {
      commitKeySel(d.lastKey || store.sel.key, d.additive);
    }
    setCursor('default');
    markDirty(); dyn = true;
  }
  canvas.addEventListener('pointerup', (e) => endDrag(e, false));
  canvas.addEventListener('pointercancel', (e) => endDrag(e, true));
  canvas.addEventListener('lostpointercapture', (e) => { if (drag) endDrag(e, false); });
  canvas.addEventListener('pointerleave', () => {
    if (drag) return;
    hideTip();
    if (hoverKey || hoverBtn) { hoverKey = null; hoverBtn = null; markDirty(); }
  });

  /** Sürüklerken işaretçi kenardaysa görünümü kaydır. */
  function edgePan() {
    const d = drag, { mx } = d.last;
    if (d.mode === 'keys' && !d.moved) return;
    if (d.mode !== 'scrub' && d.mode !== 'keys' && d.mode !== 'marquee') return;
    let v = 0;
    if (mx > W - 24) v = Math.min(2, (mx - (W - 24)) / 24);
    else if (mx < GUT + 12 && scrollX > 0) v = -Math.min(2, (GUT + 12 - mx) / 24);
    if (!v) return;
    const before = scrollX;
    scrollX += v * viewSec() * 0.012;
    clampScroll();
    if (scrollX !== before) { markDirty(); dragMove(d.last); }
  }

  canvas.addEventListener('dblclick', (e) => {
    if (!store.project) return;
    const { mx, my } = pos(e);
    const hit = hitTest(mx, my);
    if (hit.zone === 'row') {
      let t = x2t(mx);
      if (!e.altKey) t = snapT(t);
      addKeyAt(hit.o, t);
    } else if (hit.zone === 'gutter') {
      ctx?.scene?.focusSelection?.();
    } else if (hit.zone === 'wavegut') {
      $('iAudio')?.click();
    }
  });

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!store.project || drag) return;
    const { mx, my } = pos(e);
    const hit = hitTest(mx, my);
    if (hit.zone === 'key') {
      if (!keySel.has(hit.k)) { keySel.clear(); keySel.set(hit.k, hit.o); ownEmit(() => selectKey(hit.o, hit.k)); markDirty(); }
      const list = getSelectedKeys(), n = list.length;
      const allLin = list.every(x => x.key.fade !== 'step'), allStep = list.every(x => x.key.fade === 'step');
      openMenu(e.clientX, e.clientY, n > 1 ? `${n} anahtar seçili` : `${hit.o.name} · ${fmtTime(hit.k.t)}`, [
        { label: 'Yumuşak geçiş', check: allLin, action: () => setKeysFade('lin') },
        { label: 'Anlık geçiş', check: allStep, action: () => setKeysFade('step') },
        'sep',
        { label: n > 1 ? `Sil (${n} anahtar)` : 'Sil', danger: true, action: () => deleteSelectedKeys() },
      ]);
    } else if (hit.zone === 'row' || hit.zone === 'gutter') {
      const t = clamp(e.altKey ? x2t(mx) : snapT(x2t(mx)), 0, dur());
      const items = [];
      if (hit.zone === 'row') items.push({ label: `Buraya anahtar ekle (${fmtTime(t)})`, action: () => addKeyAt(hit.o, t) });
      items.push({ label: 'Bu satırın tüm anahtarlarını seç', disabled: !(hit.o.keys || []).length, action: () => selectRowKeys(hit.o) });
      const sel = getSelectedKeys().length;
      if (sel) items.push('sep', { label: `Seçili anahtarları sil (${sel})`, danger: true, action: () => deleteSelectedKeys() });
      openMenu(e.clientX, e.clientY, String(hit.o.name ?? ''), items);
    } else if (hit.zone === 'wave' || hit.zone === 'wavegut') {
      openMenu(e.clientX, e.clientY, store.audioName || 'Müzik', [
        { label: 'Müziği değiştir…', action: () => $('iAudio')?.click() },
        { label: 'Müziği kaldır', danger: true, action: () => removeMusic(false) },
      ]);
    } else if (hit.zone === 'ruler' || hit.zone === 'corner') {
      openMenu(e.clientX, e.clientY, '', [
        { label: 'Tüm show’u sığdır', action: fitAll },
        { label: 'Oynatma kafasına git', action: () => { scrollX = store.time - viewSec() * 0.3; clampScroll(); markDirty(); } },
      ]);
    }
  });

  canvas.addEventListener('wheel', (e) => {
    if (!store.project) return;
    e.preventDefault();
    closeMenu(); hideTip();
    const { mx, my } = pos(e);
    const f = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? Math.max(100, H) : 1;
    let dx = e.deltaX * f, dy = e.deltaY * f;
    if (e.ctrlKey || e.metaKey) { zoomAt(mx < GUT ? clamp(t2x(store.time), GUT, W) : mx, Math.exp(-dy * 0.0015)); return; }
    lastWheel = performance.now();
    const overflow = rows.length * ROW > trackH();
    let horiz = 0, vert = 0;
    if (e.shiftKey) horiz = dx || dy;
    else if (Math.abs(dx) > Math.abs(dy)) horiz = dx;
    else if (overflow && my >= top()) vert = dy;
    else horiz = dy;
    if (horiz) scrollX += horiz / pps;
    if (vert) scrollY += vert;
    clampScroll(); markDirty();
    if (drag) dragMove(drag.last || { mx, my });
  }, { passive: false });

  // =================================================================
  // Panel yüksekliği (üst kenardan sürükle)
  // =================================================================
  let prefH = parseFloat(localStorage.getItem(LS_H) || '') || 0;
  const grip = document.createElement('div');
  grip.className = 'tl-resize';
  grip.title = 'Sürükleyerek zaman çizelgesini boyutlandırın (çift tık: varsayılan)';
  wrap.appendChild(grip);
  function applyH(h, save) {
    const maxH = Math.max(MIN_H, Math.floor(window.innerHeight * 0.6));
    const v = Math.round(clamp(h, MIN_H, maxH));
    document.body.style.setProperty('--tl-h', v + 'px');
    if (save) { prefH = v; try { localStorage.setItem(LS_H, String(v)); } catch (e) { /* yok say */ } }
  }
  if (prefH) applyH(prefH, false);
  let rs = null;
  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    rs = { y: e.clientY, h: wrap.getBoundingClientRect().height };
    try { grip.setPointerCapture(e.pointerId); } catch (err) { /* yok say */ }
    document.body.classList.add('tl-resizing');
  });
  grip.addEventListener('pointermove', (e) => { if (rs) applyH(rs.h - (e.clientY - rs.y), false); });
  const endResize = () => {
    if (!rs) return;
    rs = null;
    document.body.classList.remove('tl-resizing');
    applyH(wrap.getBoundingClientRect().height, true);
  };
  grip.addEventListener('pointerup', endResize);
  grip.addEventListener('pointercancel', endResize);
  grip.addEventListener('lostpointercapture', endResize);
  grip.addEventListener('dblclick', () => applyH(DEF_H, true));
  window.addEventListener('resize', () => { if (prefH) applyH(prefH, false); });

  // =================================================================
  // Müzik
  // =================================================================
  const bMusic = $('bMusic'), iAudio = $('iAudio');
  bMusic?.addEventListener('click', () => iAudio?.click());
  iAudio?.addEventListener('change', () => {
    const f = iAudio.files?.[0];
    iAudio.value = '';
    if (f) loadMusic(f);
  });
  // ses dosyasını zaman çizelgesine sürükle-bırak
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  wrap.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
    wrap.classList.add('tl-drop');
  });
  wrap.addEventListener('dragleave', (e) => { if (!wrap.contains(e.relatedTarget)) wrap.classList.remove('tl-drop'); });
  wrap.addEventListener('drop', (e) => {
    wrap.classList.remove('tl-drop');
    if (!hasFiles(e)) return;
    e.preventDefault();
    const f = [...(e.dataTransfer.files || [])].find(isAudioFile);
    if (f) loadMusic(f); else toast('Yalnızca ses dosyaları (MP3, WAV, OGG…) bırakılabilir', 'warn');
  });

  function musicLabel() {
    if (!bMusic) return;
    if (store.audio && store.audioName) {
      const base = store.audioName.replace(/\.[^.]+$/, '') || store.audioName;
      bMusic.textContent = '♫ ' + (base.length > 18 ? base.slice(0, 17) + '…' : base);
      bMusic.title = `Müzik: ${store.audioName} — değiştirmek için tıklayın`;
      bMusic.classList.add('tl-has-music');
    } else {
      bMusic.textContent = '♫ Müzik';
      bMusic.title = 'Müzik dosyası yükle (MP3/WAV)';
      bMusic.classList.remove('tl-has-music');
    }
  }
  function releaseAudio() {
    const a = store.audio;
    if (a) { try { a.pause(); a.removeAttribute('src'); a.load(); } catch (e) { /* yok say */ } }
    if (musicUrl) { URL.revokeObjectURL(musicUrl); musicUrl = null; }
  }
  function removeMusic(silent) {
    musicGen++;
    releaseAudio();
    store.audio = null; store.audioName = ''; store.peaks = null; waveRms = null;
    Object.assign(music, { busy: false, progress: 0, partial: null, partialRms: null, partialMax: 0, failed: false });
    musicLabel(); clampScroll(); markDirty();
    if (!silent) toast('Müzik kaldırıldı');
  }
  let extendedTo = 0;
  function extendDuration(sec) {
    if (!Number.isFinite(sec) || sec <= 0 || !store.project) return;
    const need = Math.min(7200, Math.max(5, Math.ceil(sec - 1e-3)));
    const s = store.project.show;
    if (need > s.duration) {
      pushUndo(true);
      s.duration = need;
      extendedTo = need;
      emit('show-changed');
      toast(`Show süresi müziğe göre ${fmtDur(need)} olarak uzatıldı`);
    }
    if (sec > 7200) toast('Müzik 2 saatten uzun; show en fazla 2 saat olabilir', 'warn');
  }
  function decodeAudio(arrayBuffer, size) {
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    // uzun / büyük dosyalarda bellek için düşük örnekleme yeterli (yalnızca zarf çıkarılıyor)
    const rate = size > 120e6 ? 4000 : size > 40e6 ? 8000 : 22050;
    if (Off) {
      const ac = new Off(1, 1, rate);
      return new Promise((res, rej) => {
        try { const p = ac.decodeAudioData(arrayBuffer, res, rej); if (p && p.catch) p.catch(rej); } catch (err) { rej(err); }
      });
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return Promise.reject(new Error('Web Audio desteklenmiyor'));
    const ac = new AC();
    return new Promise((res, rej) => ac.decodeAudioData(arrayBuffer, res, rej)).finally(() => { try { ac.close(); } catch (e) { /* */ } });
  }
  /** Tepe (peak) + RMS zarfı; arayüzü dondurmamak için parça parça. */
  async function computePeaks(buf, gen) {
    const sr = buf.sampleRate, n = buf.length, per = sr / PEAKS_RATE;
    const count = Math.max(1, Math.ceil(n / per));
    const peaks = new Float32Array(count), rms = new Float32Array(count);
    const chans = [];
    for (let ch = 0; ch < Math.min(2, buf.numberOfChannels); ch++) chans.push(buf.getChannelData(ch));
    const nc = chans.length;
    Object.assign(music, { partial: peaks, partialRms: rms, partialMax: 0, progress: 0 });
    let i = 0, max = 0;
    while (i < count) {
      const until = performance.now() + 10;
      while (i < count && performance.now() < until) {
        const end = Math.min(count, i + 250);
        for (; i < end; i++) {
          const s0 = Math.floor(i * per), s1 = Math.min(n, Math.floor((i + 1) * per));
          let m = 0, sq = 0;
          for (let ch = 0; ch < nc; ch++) {
            const d = chans[ch];
            for (let s = s0; s < s1; s++) { const x = d[s]; sq += x * x; if (x > m) m = x; else if (-x > m) m = -x; }
          }
          peaks[i] = m;
          rms[i] = s1 > s0 ? Math.sqrt(sq / ((s1 - s0) * nc)) : 0;
          if (m > max) max = m;
        }
      }
      music.progress = i / count; music.partialMax = max;
      markDirty();
      if (i < count) {
        await new Promise(r => setTimeout(r, 0));
        if (gen !== musicGen) return null;
      }
    }
    if (max > 0) { const k = 1 / max; for (let j = 0; j < count; j++) { peaks[j] *= k; rms[j] = Math.min(1, rms[j] * k * 1.4); } }
    return { peaks, rms };
  }
  /** Ses öğesi çalınabilir mi? (üst veri yüklenene ya da hata verene kadar bekler) */
  function probeAudio(a, url) {
    return new Promise((res) => {
      let done = false, tm = 0;
      const fin = (ok) => {
        if (done) return;
        done = true; clearTimeout(tm);
        a.removeEventListener('loadedmetadata', onOk); a.removeEventListener('error', onErr);
        res(ok);
      };
      const onOk = () => fin(true), onErr = () => fin(false);
      a.addEventListener('loadedmetadata', onOk);
      a.addEventListener('error', onErr);
      tm = setTimeout(() => fin(a.readyState >= 1), 20000);
      a.src = url;
    });
  }
  /**
   * Müzik dosyası yükle: önce çalınabilirliği dener (başarısızsa mevcut müzik korunur), sonra
   * store.audio / audioName'i değiştirir, show süresini uzatır ve dalga formunu arka planda çıkarır.
   */
  async function loadMusic(file) {
    if (!file) return false;
    if (!isAudioFile(file)) { toast(`Ses dosyası değil: ${file.name}`, 'warn'); return false; }
    const gen = ++musicGen;
    const url = URL.createObjectURL(file);
    const a = new Audio();
    a.preload = 'auto';
    const dataP = file.arrayBuffer();
    dataP.catch(() => {});                 // reddedilirse aşağıda ele alınır
    const ok = await probeAudio(a, url);
    if (gen !== musicGen || !ok) {
      try { a.removeAttribute('src'); a.load(); } catch (e) { /* yok say */ }
      URL.revokeObjectURL(url);
      if (gen === musicGen) toast(`Müzik çalınamıyor: ${file.name} (biçim desteklenmiyor olabilir)`, 'err');
      return false;
    }
    // ---- yeni müziğe geç ----
    releaseAudio();
    musicUrl = url;
    store.audio = a; store.audioName = file.name; store.peaks = null; store.peaksRate = PEAKS_RATE; waveRms = null;
    Object.assign(music, { busy: true, progress: 0, partial: null, partialRms: null, partialMax: 0, failed: false });
    extendedTo = 0;
    a.addEventListener('error', () => {
      if (store.audio !== a) return;
      removeMusic(true);
      toast(`Müzik çalınamıyor: ${file.name} (biçim desteklenmiyor olabilir)`, 'err');
    });
    extendDuration(a.duration);
    if (store.playing && store.time < (a.duration || 0)) {
      try { a.currentTime = store.time; const p = a.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* yok say */ }
    }
    musicLabel(); clampScroll(); markDirty();
    try {
      const data = await dataP;
      if (gen !== musicGen) return true;
      const buf = await decodeAudio(data, file.size);
      if (gen !== musicGen) return true;
      extendDuration(buf.duration);
      const res = await computePeaks(buf, gen);
      if (!res || gen !== musicGen) return true;
      store.peaks = res.peaks; store.peaksRate = PEAKS_RATE; waveRms = res.rms;
      Object.assign(music, { busy: false, progress: 1, partial: null, partialRms: null });
      markDirty();
      toast(`Müzik yüklendi: ${file.name} (${fmtDur(buf.duration)})` + (extendedTo ? ` — show süresi ${fmtDur(extendedTo)}` : ''), 'ok');
    } catch (err) {
      if (gen !== musicGen) return true;
      Object.assign(music, { busy: false, partial: null, partialRms: null, failed: true });
      store.peaks = null; waveRms = null;
      markDirty();
      toast('Dalga formu çıkarılamadı; müzik yine de çalınabilir', 'warn');
    }
    return true;
  }

  // =================================================================
  // Olaylar
  // =================================================================
  on('project-loaded', () => {
    keySel.clear(); hoverKey = null; drag = null; hideTip(); closeMenu();
    colorCache = new WeakMap();
    rebuildRows();
    durationChanged();
    clampScroll(); dirty = dyn = true;
  });
  on('objects-changed', () => { rebuildRows(); pruneKeySel(); });
  on('object-changed', (d) => {
    const id = d?.id;
    if (id == null) { rebuildRows(); return; }
    const o = rows[rowIndex.get(id)];
    if (!o || o.id !== id) {
      // ışık olmayan nesne: yalnızca ışığa dönüştüyse (model değişti) satırları yenile
      const x = objById(id);
      if (x && getModel(x.model).kind === 'light') rebuildRows();
      return;
    }
    const sig = sigOf(o);
    if (rowSig.get(id) !== sig) {
      rowSig.set(id, sig); conflicts = null;
      if (getModel(o.model).kind !== 'light') rebuildRows(); else markDirty();
    }
  });
  on('keys-changed', (d) => {
    // renk önbelleği: yalnızca değişen nesnenin anahtarları (sürüklerken değerler değişmez)
    if (!movingKeys) {
      const o = d?.id != null ? objById(d.id) : null;
      if (o) { for (const k of o.keys || []) colorCache.delete(k); } else colorCache = new WeakMap();
    }
    if (keySel.size && !(drag && drag.mode === 'keys')) pruneKeySel();
    if (hoverKey && d?.id != null) { const o = rows[rowIndex.get(d.id)]; if (o && !(o.keys || []).includes(hoverKey)) { hoverKey = null; hideTip(); } }
    markDirty(); dyn = true;
  });
  on('selection-changed', () => {
    if (!ownSel) {
      syncKeySelFromStore();
      const p = primarySelected();
      if (p) revealRow(p.id);
    }
    markDirty(); dyn = true;
  });
  on('time', () => {
    dyn = true;
    if (!store.project || W <= GUT) return;
    if (drag && (drag.mode === 'scrub' || drag.mode === 'keys' || drag.mode === 'marquee')) return;
    const px = t2x(store.time);
    if (store.playing) {
      if (drag || performance.now() - lastWheel < 1500) return;
      if (px > W - (W - GUT) * 0.04 || px < GUT) { scrollX = store.time - viewSec() * 0.04; clampScroll(); markDirty(); }
    } else if (px < GUT || px > W - 2) scrollToTime(store.time);
  });
  on('show-changed', () => { durationChanged(); clampScroll(); markDirty(); });
  on('models-changed', () => { colorCache = new WeakMap(); rebuildRows(); });
  on('view-changed', () => { dyn = true; });
  on('playstate', () => { dyn = true; });

  if (store.project) rebuildRows();
  musicLabel();

  return {
    draw,
    loadMusic,
    scrollToTime,
    // ek (isteğe bağlı) API — ui.js Delete kısayolu vb. için
    removeMusic: () => removeMusic(false),
    fit: fitAll,
    getSelectedKeys,
    deleteSelectedKeys,
    setKeysFade,
    /** Görünüm geometrisi (CSS px): {pps, scrollX, scrollY, gutter, top, rowH, rows:[id], t0, t1}. */
    getView: () => ({ pps, scrollX, scrollY, gutter: GUT, top: top(), rowH: ROW, rows: rows.map(o => o.id), t0: x2t(GUT), t1: x2t(W) }),
  };
}
