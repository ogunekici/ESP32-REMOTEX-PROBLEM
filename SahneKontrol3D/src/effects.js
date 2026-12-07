// =====================================================================
// effects.js — Efekt Sihirbazı (sağ panel) ve örnek show (buildDemoShow)
//
// Tüm efektler sıradan anahtarlar (keyframe) üretir:
//   1) hedef ışıkların [başlangıç, bitiş] aralığındaki anahtarları silinir,
//   2) efekt anahtarları yazılır (yalnızca modelin sahip olduğu parametreler),
//   3) bitişten hemen sonra (+1 ms) önceki durum geri yüklenir.
// Her üretim tek bir geri alma (pushUndo) adımıdır. Ayrıntılar: ARCHITECTURE.md
// =====================================================================
import {
  store, on, emit, getModel, evalObject, defaultValues, lightOutput, pushUndo, clearKeys,
  applyTemplate, setTime, objById, selectedObjects, sortKeys,
} from './state.js';
import { clamp, toast } from './dom.js';

const TAU = Math.PI * 2;
const D2R = Math.PI / 180;
const COLOR_KEYS = ['r', 'g', 'b', 'w', 'a', 'uv'];
const WHITE = [255, 255, 255];

// ---------------------------------------------------------------------
// Efekt tanımları (f: görünen form alanları)
// ---------------------------------------------------------------------
const EFFECTS = [
  { id: 'chase', name: 'Kovalamaca', f: 'per dir colA lvl keep',
    desc: 'Işıklar soldan sağa sırayla yanar. Periyot = bir tam tur.' },
  { id: 'rainbow', name: 'Gökkuşağı', f: 'per dir lvl', need: 'rgb',
    desc: 'Renk tayfı ışıklar boyunca akar. Periyot = bir tam renk turu.' },
  { id: 'strobe', name: 'Flaş (strobe)', f: 'per dir colA lvl keep',
    desc: 'Çakma efekti. Periyot = iki çakma arası; gidiş-dönüş tek/çift ışıkları sırayla çaktırır.' },
  { id: 'breathe', name: 'Nefes', f: 'per dir colA lvl keep',
    desc: 'Işıklar birlikte yumuşakça yanıp söner. Geri = aydınlıktan başlar, gidiş-dönüş = tek/çift karşıt.' },
  { id: 'wave', name: 'Dalga', f: 'per dir colA lvl keep',
    desc: 'Parlaklık dalgası ışıklar boyunca ilerler. Periyot = dalganın bir geçişi.' },
  { id: 'crossfade', name: 'Renk geçişi (A→B)', f: 'per dir colA colB lvl', need: 'rgb',
    desc: 'A → B → A yumuşak renk geçişi. Geri = B ile başlar, gidiş-dönüş = tek/çift karşıt.' },
  { id: 'twinkle', name: 'Rastgele parıltı', f: 'per colA lvl keep',
    desc: 'Işıklar rastgele parıldar; aynı ayarlar her seferinde aynı sonucu verir. Periyot ≈ ortalama aralık.' },
  { id: 'sweep', name: 'Tarama (pan)', f: 'per dir amp colA lvl', need: 'pan',
    desc: 'Hareketli kafalar sağa sola tarar. Periyot = bir tam salınım; kapalı kafalar Renk A ile yakılır.' },
  { id: 'fan', name: 'Yelpaze (tilt)', f: 'per dir amp colA lvl', need: 'tilt',
    desc: 'Hareketli kafalar yelpaze gibi açılıp kapanır; gidiş-dönüş = iki yana savrulur.' },
  { id: 'music', name: 'Müziğe göre vuruş', f: 'dir colA lvl keep', need: 'music',
    dirs: ['Hepsi birlikte', 'Sırayla (soldan sağa)', 'Tek / çift dönüşümlü'],
    desc: 'Yüklü müzikteki vuruşları bulur ve her vuruşa kısa bir flaş ekler (güçlü vuruş = daha parlak).' },
];
const EFFECT_BY_ID = Object.fromEntries(EFFECTS.map(e => [e.id, e]));
const DIR_LABELS = ['İleri', 'Geri', 'Gidiş-dönüş'];

const TYPE_LABEL = {
  par: 'par ışıkları', wash: 'wash ışıkları', spot: 'spot ışıkları', beam: 'beam ışıkları', bar: 'LED barlar',
  strip: 'LED şeritler', strobe: 'flaşörler', blinder: 'blinder ışıkları', laser: 'lazerler', hazer: 'sis makineleri',
  fresnel: 'fresnel spotlar', profile: 'profil spotlar', downlight: 'downlight ışıkları', wallwash: 'duvar yıkayıcılar',
  uplight: 'uplight ışıkları', pixel: 'piksel barlar',
};

// ---------------------------------------------------------------------
// Küçük yardımcılar
// ---------------------------------------------------------------------
const num = (x, d) => (x !== '' && x != null && Number.isFinite(+x) ? +x : d);
const round3 = (t) => Math.round(t * 1000) / 1000;
const frac = (x) => x - Math.floor(x);
/** 0→1→0 üçgen dalga (periyot 2). */
const tri = (u) => { const m = ((u % 2) + 2) % 2; return m < 1 ? m : 2 - m; };
const mix = (a, b, u) => [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * u);

function hsv(h) {
  const f = (n) => { const k = (n + h * 6) % 6; return Math.round(255 * (1 - Math.max(0, Math.min(k, 4 - k, 1)))); };
  return [f(5), f(3), f(1)];
}
function toRGB(c, def = WHITE) {
  if (Array.isArray(c) && c.length >= 3) return c.slice(0, 3).map(x => clamp(Math.round(+x || 0), 0, 255));
  let s = String(c ?? '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) s = s.split('').map(x => x + x).join('');
  if (/^[0-9a-f]{6}$/i.test(s)) return [0, 2, 4].map(i => parseInt(s.substr(i, 2), 16));
  return def.slice();
}
/** Tekrarlanabilir sözde rastgele üreteç (mulberry32). */
function mulberry32(a) {
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash32(...parts) {
  let h = 2166136261;
  const s = parts.join('|');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// Anahtar bütçesi: uzun efektlerde örnekleme seyrekleşir ama periyot başına en az 4 örnek kalır
// (aksi hâlde örtüşme olur: ör. 1 sn periyotlu gökkuşağı her saniye aynı renge düşerdi).
const KEY_BUDGET = 3000;    // ışık başına hedeflenen anahtar sayısı
const KEY_HARD_MAX = 12000; // bunun üzerinde efekt üretilmez (zaman çizelgesi ve dosya boyutu için)
const MIN_SPP = 4;
/** Işık başına yaklaşık anahtar sayısı / periyot (üretmeden önce tahmin için). */
const KEYS_PER_CYCLE = { chase: 4, rainbow: MIN_SPP, strobe: 2, breathe: MIN_SPP, wave: MIN_SPP, crossfade: 2, twinkle: 5, sweep: MIN_SPP, fan: MIN_SPP, music: 0 };

/** Örnekleme zamanları: t0'dan t1'e dt aralıkla, t1 her zaman dahil. */
function grid(t0, t1, dt) {
  dt = Math.max(dt, 0.01);
  const out = [];
  for (let k = 0; ; k++) { const t = t0 + k * dt; if (t > t1 - 0.004) break; out.push(t); }
  out.push(t1);
  return out;
}
/** Periyodik efektler için örnek zamanları: kısa aralıkta periyot başına `want`, uzunda bütçeye göre (≥ 4). */
function periodGrid(g, want = 12) {
  const cycles = Math.max(1e-6, (g.t1 - g.t0) / g.P);
  const spp = clamp(Math.floor(KEY_BUDGET / cycles), MIN_SPP, want);
  return grid(g.t0, g.t1, g.P / spp);
}

// ---------------------------------------------------------------------
// Model yetenekleri ve parametre değerleri
// ---------------------------------------------------------------------
function caps(model) {
  const P = model.params || [];
  const S = new Set(P);
  return {
    P,
    has: (p) => S.has(p),
    rgb: S.has('r') || S.has('g') || S.has('b'),
    int: S.has('dim') ? 'dim' : S.has('output') ? 'output' : null,
    pan: S.has('pan'), tilt: S.has('tilt'), strobe: S.has('strobe'),
    colorKeys: COLOR_KEYS.filter(p => S.has(p)),
  };
}
const isLight = (o) => { const m = getModel(o.model); return m.kind === 'light' && (m.params || []).length > 0; };
const info = (o) => { const model = getModel(o.model); return { o, model, c: caps(model) }; };

/**
 * Parlaklık (0..255) ve rengi yalnızca modelin sahip olduğu parametrelere yazar.
 * col: [r,g,b] → renk sürülür (w/a/uv = 0); null → mevcut renk korunur.
 * Parlaklık kanalı yoksa (ör. yalnız RGB) renk ölçeklenir. Strobe 0 yapılır.
 */
function applyLevel(c, v, level, col, fallback = WHITE) {
  if (c.strobe) v.strobe = 0;
  const cmax = c.colorKeys.reduce((m, p) => Math.max(m, v[p] || 0), 0);
  if (c.rgb && (col || cmax < 8)) {
    const rgb = col || fallback || WHITE;
    const s = c.int ? 1 : level / 255;
    if (c.has('r')) v.r = rgb[0] * s;
    if (c.has('g')) v.g = rgb[1] * s;
    if (c.has('b')) v.b = rgb[2] * s;
    for (const p of ['w', 'a', 'uv']) if (c.has(p)) v[p] = 0;
    if (c.int) v[c.int] = level;
  } else if (c.colorKeys.length) {
    // beyaz/amber gibi renk kanalları (RGB yok) ya da "mevcut rengi koru"
    let m = cmax;
    if (m < 8) { const p = c.has('w') ? 'w' : c.colorKeys[0]; v[p] = 255; m = 255; }
    if (c.int) v[c.int] = level;
    else for (const p of c.colorKeys) v[p] = (v[p] || 0) * level / m;
  } else if (c.int) v[c.int] = level;
  return v;
}

// ---------------------------------------------------------------------
// Pan / tilt geometrisi (three.js'siz). Euler 'YXZ': R = Ry·Rx·Rz
// Işın (yerel): Ry(pan)·Rx(tilt)·(0,−1,0) = (−sinP·sinT, −cosT, −cosP·sinT)
// ---------------------------------------------------------------------
function rotMat(rot) {
  const [x, y, z] = [0, 1, 2].map(i => (+(rot?.[i]) || 0) * D2R);
  const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
  return [
    [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx],
    [cx * sz, cx * cz, -sx],
    [-sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx],
  ];
}
const mulV = (m, v) => [0, 1, 2].map(r => m[r][0] * v[0] + m[r][1] * v[1] + m[r][2] * v[2]);
const mulTV = (m, v) => [0, 1, 2].map(c => m[0][c] * v[0] + m[1][c] * v[1] + m[2][c] * v[2]);
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return v.map(x => x / l); };

const panRange = (m) => m.panRange || 540;
const tiltRange = (m) => m.tiltRange || 270;
const panDeg = (m, v) => ((v ?? 128) / 255 - 0.5) * panRange(m);
const tiltDeg = (m, v) => ((v ?? 128) / 255 - 0.5) * tiltRange(m);
const panDMX = (m, d) => clamp((d / panRange(m) + 0.5) * 255, 0, 255);
const tiltDMX = (m, d) => clamp((d / tiltRange(m) + 0.5) * 255, 0, 255);

/** Aday (pan, işaret) çiftlerinden pan aralığına sığan ve öncekine en yakın olanı. */
function bestPan(m, cands, prev) {
  const half = panRange(m) / 2 + 1e-6;
  let best = null;
  for (const [p0, sign] of cands) {
    for (let k = -2; k <= 2; k++) {
      const p = p0 + 360 * k;
      if (Math.abs(p) > half) continue;
      const cost = Math.abs(p - prev);
      if (!best || cost < best.cost) best = { pan: p, sign, cost };
    }
  }
  return best || { pan: clamp(cands[0][0], -half, half), sign: cands[0][1] };
}
/** Yerel ışın yönü → {pan°, tilt°} (aralık içinde, öncekine en yakın çözüm). */
function solvePanTilt(m, d, prevPan = 0) {
  const T = Math.acos(clamp(-d[1], -1, 1)) / D2R;
  const P = Math.hypot(d[0], d[2]) > 1e-4 ? Math.atan2(-d[0], -d[2]) / D2R : prevPan;
  // (P, T) ve (P+180°, −T) aynı yönü verir; pan aralığına sığan ve öncekine yakın olan seçilir
  const b = bestPan(m, [[P, 1], [P + 180, -1]], prevPan), th = tiltRange(m) / 2;
  return { pan: b.pan, tilt: clamp(T * b.sign, -th, th) };
}

// ---------------------------------------------------------------------
// Müzikte vuruş (onset) bulma — store.peaks: 0..1 tepe zarfı, peaksRate/sn
// ---------------------------------------------------------------------
function detectOnsets(t0, t1, beat) {
  const pk = store.peaks, R = store.peaksRate || 100;
  if (!pk || !pk.length) return [];
  const i0 = Math.max(0, Math.floor(t0 * R)), i1 = Math.min(pk.length - 1, Math.ceil(t1 * R));
  const n = i1 - i0 + 1;
  if (n < 8) return [];
  // pozitif enerji artışı (son ~40 ms ortalamasına göre)
  const f = new Float32Array(n);
  let maxF = 0;
  for (let j = 0; j < n; j++) {
    const i = i0 + j;
    let s = 0, c = 0;
    for (let k = 1; k <= 4; k++) if (i - k >= 0) { s += pk[i - k]; c++; }
    const d = pk[i] - (c ? s / c : 0);
    f[j] = d > 0 ? d : 0;
    if (f[j] > maxF) maxF = f[j];
  }
  if (maxF < 0.01) return [];
  // uyarlanır eşik: kayan pencere ortalaması + 1.2 × std
  const s1 = new Float64Array(n + 1), s2 = new Float64Array(n + 1);
  for (let j = 0; j < n; j++) { s1[j + 1] = s1[j] + f[j]; s2[j + 1] = s2[j] + f[j] * f[j]; }
  const W = Math.max(3, Math.round(0.6 * R)), lr = Math.max(1, Math.round(0.05 * R));
  const minGap = Math.max(0.1, beat * 0.45);
  const out = [];
  for (let j = 0; j < n; j++) {
    const lo = Math.max(0, j - W), hi = Math.min(n - 1, j + W), cnt = hi - lo + 1;
    const mean = (s1[hi + 1] - s1[lo]) / cnt;
    const sd = Math.sqrt(Math.max(0, (s2[hi + 1] - s2[lo]) / cnt - mean * mean));
    const thr = Math.max(mean + 1.2 * sd, 0.02, maxF * 0.12);
    if (f[j] <= thr) continue;
    let peak = true;
    for (let k = Math.max(0, j - lr); k <= Math.min(n - 1, j + lr) && peak; k++) {
      if (k < j ? f[k] >= f[j] : k > j ? f[k] > f[j] : false) peak = false;
    }
    if (!peak) continue;
    const t = (i0 + j) / R;
    if (t < t0 || t > t1) continue;
    const prev = out[out.length - 1];
    if (prev && t - prev.t < minGap) { if (f[j] > prev.f) { prev.t = t; prev.f = f[j]; } continue; }
    out.push({ t, f: f[j] });
  }
  return out.map(o => ({ t: round3(o.t), s: clamp(o.f / maxF, 0, 1) }));
}

// ---------------------------------------------------------------------
// Efekt üreticileri. g: {t0,t1,P,dir,colA,colB,max,keep,amp,seed,put,base,look,isDark}
// items: uzaysal sıralı (x, sonra z) hedefler.
// ---------------------------------------------------------------------
const FX = {
  chase(items, g) {
    const N = items.length;
    let seq = items.map((_, i) => i);
    if (g.dir === 'rev') seq.reverse();
    else if (g.dir === 'pingpong' && N > 2) seq = seq.concat(seq.slice(1, -1).reverse());
    if (N === 1) seq = [0, -1];
    const step = Math.max(0.02, g.P / (N === 1 ? 2 : N));
    const last = new Array(N).fill(-1);
    for (let s = 0; ; s++) {
      const t = g.t0 + s * step;
      if (t > g.t1 - 1e-4) break;
      const act = seq[s % seq.length];
      items.forEach((it, i) => {
        const lv = i === act ? g.max : 0;
        if (last[i] !== lv) { g.put(it, t, g.look(it, t, lv), 'step'); last[i] = lv; }
      });
    }
    items.forEach((it, i) => g.put(it, g.t1, g.look(it, g.t1, Math.max(0, last[i])), 'step'));
  },

  rainbow(items, g) {
    const N = items.length, ts = periodGrid(g, 12);
    items.forEach((it, i) => {
      const pos = i / N;
      for (const t of ts) {
        const u = (t - g.t0) / g.P;
        const hue = g.dir === 'rev' ? u + pos : g.dir === 'pingpong' ? tri(u) - pos : u - pos;
        g.put(it, t, g.look(it, t, g.max, hsv(frac(hue))), 'lin');
      }
    });
  },

  strobe(items, g) {
    const hz = 1 / g.P;
    const useParam = g.dir !== 'pingpong' && hz >= 1 && hz <= 20;
    const on = clamp(g.P * 0.3, 0.02, 0.3);
    items.forEach((it, i) => {
      if (useParam && it.c.strobe) {
        // modelin kendi strobe kanalı: 1..255 = 1..20 Hz
        const sv = clamp(Math.round((hz - 1) / 19 * 255), 1, 255);
        for (const t of [g.t0, g.t1]) { const v = g.look(it, t, g.max); v.strobe = sv; g.put(it, t, v, 'step'); }
        return;
      }
      const off = g.dir === 'pingpong' && i % 2 ? g.P / 2 : 0;
      if (off > 0) g.put(it, g.t0, g.look(it, g.t0, 0), 'step');
      for (let k = 0; ; k++) {
        const t = g.t0 + off + k * g.P;
        if (t > g.t1 - 1e-4) break;
        g.put(it, t, g.look(it, t, g.max), 'step');
        const te = Math.min(g.t1, t + on);
        g.put(it, te, g.look(it, te, 0), 'step');
      }
      g.put(it, g.t1, g.look(it, g.t1, 0), 'step');
    });
  },

  breathe(items, g) {
    const ts = periodGrid(g, 8);
    items.forEach((it, i) => {
      const ph = g.dir === 'rev' ? 0.5 : g.dir === 'pingpong' && i % 2 ? 0.5 : 0;
      for (const t of ts) {
        const u = (t - g.t0) / g.P + ph;
        g.put(it, t, g.look(it, t, g.max * (0.5 - 0.5 * Math.cos(TAU * u))), 'lin');
      }
    });
  },

  wave(items, g) {
    const N = items.length, ts = periodGrid(g, 12);
    items.forEach((it, i) => {
      for (const t of ts) {
        const u = (t - g.t0) / g.P;
        let w;
        if (g.dir === 'pingpong' && N > 1) {
          // tepe noktası soldan sağa gider, sonra geri döner
          const x = tri(u) * (N - 1), width = Math.max(1.2, N / 3);
          w = 0.5 + 0.5 * Math.cos(Math.PI * clamp((i - x) / width, -1, 1));
        } else {
          const pos = i / N;
          w = 0.5 + 0.5 * Math.cos(TAU * (g.dir === 'rev' ? u + pos : u - pos));
        }
        g.put(it, t, g.look(it, t, g.max * w), 'lin');
      }
    });
  },

  crossfade(items, g) {
    const half = g.P / 2;
    items.forEach((it, i) => {
      const sh = g.dir === 'rev' || (g.dir === 'pingpong' && i % 2) ? 1 : 0;
      const colAt = (t) => mix(g.colA, g.colB, tri((t - g.t0) / half + sh));
      for (let k = 0; ; k++) {
        const t = g.t0 + k * half;
        if (t > g.t1 - 0.004) break;
        g.put(it, t, g.look(it, t, g.max, colAt(t)), 'lin');
      }
      g.put(it, g.t1, g.look(it, g.t1, g.max, colAt(g.t1)), 'lin');
    });
  },

  twinkle(items, g) {
    const att = clamp(g.P * 0.12, 0.03, 0.15), dec = clamp(g.P * 0.5, 0.08, 1.5);
    items.forEach((it) => {
      const rnd = mulberry32(hash32(g.seed, it.o.id));
      g.put(it, g.t0, g.look(it, g.t0, 0), 'lin');
      let t = g.t0 + rnd() * g.P;
      for (let guard = 0; t + att < g.t1 - 0.002 && guard < 5000; guard++) {
        const peak = g.max * (0.55 + 0.45 * rnd());
        g.put(it, t, g.look(it, t, 0), 'lin');
        g.put(it, t + att, g.look(it, t + att, peak), 'lin');
        const te = Math.min(g.t1, t + att + dec);
        g.put(it, te, g.look(it, te, 0), 'lin');
        t = te + 0.02 + rnd() * g.P * 1.2;
      }
      g.put(it, g.t1, g.look(it, g.t1, 0), 'lin');
    });
  },

  sweep(items, g) {
    const N = items.length, ts = periodGrid(g, 12);
    items.forEach((it, i) => {
      const m = it.model, ctr = sweepCentre(it, g.base(it, g.t0)), lightUp = g.isDark(it);
      const ph = g.dir === 'rev' ? (N - 1 - i) / N * 0.25 : g.dir === 'pingpong' ? (i % 2) * 0.5 : i / N * 0.25;
      const half = panRange(m) / 2;
      for (const t of ts) {
        const u = (t - g.t0) / g.P;
        const v = lightUp ? g.look(it, t, g.max) : g.base(it, t);
        v.pan = panDMX(m, clamp(ctr.pan + g.amp * Math.sin(TAU * (u - ph)), -half, half));
        if (it.c.tilt) v.tilt = tiltDMX(m, ctr.tilt);
        g.put(it, t, v, 'lin');
      }
    });
  },

  fan(items, g) {
    // yelpaze ekseni: ışıkların daha geniş yayıldığı yatay eksen (x ya da z)
    const ext = (k) => { const a = items.map(it => +it.o.pos[k] || 0); return Math.max(...a) - Math.min(...a); };
    const ax = ext(0) >= ext(2) ? 0 : 2, axis = ax === 0 ? [1, 0, 0] : [0, 0, 1];
    const ord = items.slice().sort((a, b) => a.o.pos[ax] - b.o.pos[ax] || a.o.pos[2 - ax] - b.o.pos[2 - ax] || a.o.id - b.o.id);
    const N = ord.length, ts = periodGrid(g, 12);
    ord.forEach((it, i) => {
      const m = it.model, b0 = g.base(it, g.t0);
      const spread = N > 1 ? 2 * i / (N - 1) - 1 : 1;
      let pan = it.c.pan ? panDeg(m, b0.pan) : 0, sign = 1;
      if (it.c.pan) {
        // pan'ı, tilt hareketi yelpaze ekseni boyunca olacak şekilde seç
        const le = mulTV(rotMat(it.o.rot), axis);
        if (Math.hypot(le[0], le[2]) > 0.3) {
          const p0 = Math.atan2(-le[0], -le[2]) / D2R;
          const b = bestPan(m, [[p0, 1], [p0 + 180, -1]], pan);
          pan = b.pan; sign = b.sign;
        }
      }
      const lightUp = g.isDark(it), th = tiltRange(m) / 2;
      for (const t of ts) {
        const u = (t - g.t0) / g.P;
        const s = g.dir === 'rev' ? 0.5 + 0.5 * Math.cos(TAU * u)
          : g.dir === 'pingpong' ? Math.sin(TAU * u) : 0.5 - 0.5 * Math.cos(TAU * u);
        const v = lightUp ? g.look(it, t, g.max) : g.base(it, t);
        if (it.c.pan) v.pan = panDMX(m, pan);
        v.tilt = tiltDMX(m, clamp(sign * spread * g.amp * s, -th, th));
        g.put(it, t, v, 'lin');
      }
    });
  },

  // fwd = hepsi birlikte, rev = her vuruşta sıradaki ışık (soldan sağa), pingpong = tek / çift dönüşümlü
  music(items, g) {
    const N = items.length;
    const mineOf = (i) => (j) => (N === 1 || g.dir === 'fwd' ? true
      : g.dir === 'rev' ? j % N === i : j % 2 === i % 2);
    items.forEach((it, i) => {
      const own = mineOf(i);
      const mine = g.onsets.filter((_, j) => own(j));
      g.put(it, g.t0, g.look(it, g.t0, 0), 'step');
      mine.forEach((o, j) => {
        const next = j + 1 < mine.length ? mine[j + 1].t : g.t1;
        const dec = clamp((next - o.t) * 0.8, 0.05, 0.35);
        g.put(it, o.t, g.look(it, o.t, g.max * (0.45 + 0.55 * o.s)), 'lin');
        const te = Math.min(g.t1, o.t + dec);
        if (te > o.t + 0.001) g.put(it, te, g.look(it, te, 0), 'step');
      });
      if (!mine.length || mine[mine.length - 1].t < g.t1 - 0.001) g.put(it, g.t1, g.look(it, g.t1, 0), 'step');
    });
  },
};

/** Tarama merkezi: ışık zaten belirgin eğikse mevcut pan/tilt, değilse seyirciye (+z) 35° eğik yön. */
function sweepCentre(it, b) {
  const m = it.model;
  const bp = it.c.pan ? panDeg(m, b.pan) : 0, bt = it.c.tilt ? tiltDeg(m, b.tilt) : 0;
  if (!it.c.tilt || Math.abs(bt) >= 12) return { pan: bp, tilt: bt };
  const R = rotMat(it.o.rot);
  const a = mulV(R, [0, -1, 0]);
  let f = [0, 0, 1], d = a[2];
  let fp = [f[0] - d * a[0], f[1] - d * a[1], f[2] - d * a[2]];
  if (Math.hypot(...fp) < 0.25) { f = [1, 0, 0]; d = a[0]; fp = [f[0] - d * a[0], f[1] - d * a[1], f[2] - d * a[2]]; }
  fp = norm(fp);
  const th = 35 * D2R;
  const dw = [0, 1, 2].map(k => Math.cos(th) * a[k] + Math.sin(th) * fp[k]);
  return solvePanTilt(m, mulTV(R, dw), bp);
}

// ---------------------------------------------------------------------
// Hedefler
// ---------------------------------------------------------------------
function targetObjects(target) {
  const objs = store.project?.objects || [];
  const t = String(target || 'sel');
  if (t === 'sel') return selectedObjects().filter(isLight);
  const lights = objs.filter(isLight);
  if (t === 'all') return lights.filter(o => getModel(o.model).lightType !== 'hazer');
  if (t === 'movers') return lights.filter(o => { const c = caps(getModel(o.model)); return c.pan && c.tilt; });
  if (t.startsWith('model:')) { const id = t.slice(6); return lights.filter(o => o.model === id); }
  if (t.startsWith('type:')) { const ty = t.slice(5); return lights.filter(o => getModel(o.model).lightType === ty); }
  return [];
}
function resolveTargets(opts) {
  const list = Array.isArray(opts.objects)
    ? opts.objects.map(x => (x && typeof x === 'object' ? objById(x.id) : objById(x))).filter(Boolean)
    : targetObjects(opts.target);
  const seen = new Set();
  return list.filter(o => !seen.has(o.id) && seen.add(o.id) && isLight(o));
}
function supports(def, c) {
  if (def.need === 'rgb') return c.rgb;
  if (def.need === 'pan') return c.pan;
  if (def.need === 'tilt') return c.tilt;
  return !!c.int || c.colorKeys.length > 0;
}
const NEED_MSG = {
  rgb: 'Hedefte renkli (RGB) ışık yok',
  pan: 'Hedefte pan hareketi olan ışık (hareketli kafa) yok',
  tilt: 'Hedefte tilt hareketi olan ışık (hareketli kafa) yok',
};
function sortSpatial(items) {
  const q = (x) => Math.round((+x || 0) * 100);
  return items.sort((a, b) => q(a.o.pos[0]) - q(b.o.pos[0]) || q(a.o.pos[2]) - q(b.o.pos[2]) || a.o.id - b.o.id);
}

// ---------------------------------------------------------------------
// Efekt üretimi
// ---------------------------------------------------------------------
/**
 * opts: { type, target:'sel'|'all'|'movers'|'model:<id>'|'type:<lightType>' | objects:[obj|id],
 *         start, length, period (sn), colorA, colorB ('#rrggbb' | [r,g,b]), direction:'fwd'|'rev'|'pingpong',
 *         level (1..100 %), amplitude (± derece; tarama/yelpaze), keepColor, seed (parıltı),
 *         quiet (bilgi mesajı yok), undo (false → pushUndo yapılmaz),
 *         holdBefore (false → önceki anahtardan efekte yumuşak geçiş), restore (false → bitişte geri yükleme yok) }
 * Döner: { count, objects }
 */
function generate(opts = {}) {
  const none = { count: 0, objects: [] };
  const p = store.project;
  if (!p) return none;
  const def = EFFECT_BY_ID[opts.type] || EFFECT_BY_ID.chase;
  const quiet = !!opts.quiet;
  const say = (msg, kind = 'warn') => { if (!quiet) toast(msg, kind); };
  const dur = p.show.duration;
  const t0 = round3(clamp(num(opts.start, store.time), 0, dur));
  const t1 = round3(Math.min(dur, t0 + Math.max(0.05, num(opts.length, 8))));
  if (t1 - t0 < 0.05) { say('Efekt aralığı show süresinin dışında kalıyor. Başlangıcı ya da show süresini kontrol edin.'); return none; }
  const P = clamp(num(opts.period, 1), 0.05, 3600);
  const beat = 60 / (p.show.bpm || 120);

  if (def.need === 'music' && !(store.peaks && store.peaks.length)) {
    say('Müziğe göre efekt için önce müzik yükleyin (♫ Müzik düğmesi).');
    return none;
  }
  const targets = resolveTargets(opts);
  if (!targets.length) {
    say(!opts.objects && (opts.target || 'sel') === 'sel' ? 'Önce 3D alanda ya da listede ışık seçin (veya hedefi değiştirin).' : 'Hedefte ışık yok.');
    return none;
  }
  // orig: önceki anahtarların sıralı kopyası (taban değerler ve geri yükleme bundan hesaplanır)
  const all = targets.map(o => ({ ...info(o), orig: (o.keys || []).slice().sort((a, b) => a.t - b.t) }));
  const items = sortSpatial(all.filter(it => supports(def, it.c)));
  if (!items.length) { say(NEED_MSG[def.need] || 'Hedefteki ışıkların parlaklık kanalı yok.'); return none; }

  let onsets = null;
  if (def.need === 'music') {
    onsets = detectOnsets(t0, t1, beat);
    if (!onsets.length) { say('Bu aralıkta belirgin bir vuruş bulunamadı (müzik bu aralığı kapsıyor mu?).'); return none; }
  }

  const dir = ['fwd', 'rev', 'pingpong'].includes(opts.direction) ? opts.direction : 'fwd';
  // Aşırı anahtar üretimini engelle (ör. 10 dk boyunca 0,05 sn periyot)
  let perCycle = KEYS_PER_CYCLE[def.id] ?? MIN_SPP;
  if (def.id === 'strobe' && dir !== 'pingpong' && P <= 1 && P >= 0.05 && items.every(it => it.c.strobe)) perCycle = 0;
  const est = Math.round((t1 - t0) / P * perCycle);
  if (est > KEY_HARD_MAX) {
    say(`Bu ayarlar ışık başına yaklaşık ${est.toLocaleString('tr-TR')} anahtar üretir. Periyodu büyütün ya da uzunluğu kısaltın.`);
    return none;
  }

  if (opts.undo !== false) pushUndo(true);

  const keepOk = def.f.includes('keep');
  const g = {
    t0, t1, P, beat, onsets, dir,
    colA: toRGB(opts.colorA, [47, 140, 255]),
    colB: toRGB(opts.colorB, [255, 45, 122]),
    max: Math.round(255 * clamp(num(opts.level, 100), 0, 100) / 100),
    keep: keepOk && !!opts.keepColor,
    amp: clamp(num(opts.amplitude, def.id === 'fan' ? 35 : 45), 0, 270),
    seed: num(opts.seed, hash32(def.id, t0, t1, P)),
    base: (it, t) => evalObject({ keys: it.orig }, t, it.model),
    put(it, t, v, fade = 'lin') {
      const ms = Math.round(clamp(t, t0 - 0.002, t1 + 0.002) * 1000);
      const vals = {};
      for (const k of it.c.P) if (v[k] != null && Number.isFinite(v[k])) vals[k] = clamp(Math.round(v[k]), 0, 255);
      const ex = it.w.get(ms);
      if (ex) { Object.assign(ex.v, vals); ex.fade = fade; } else it.w.set(ms, { t: ms / 1000, v: vals, fade });
    },
  };
  g.look = (it, t, level, col) => applyLevel(it.c, g.base(it, t), level, g.keep ? null : (col || g.colA), g.colA);
  // Aralık boyunca (önceki durumda) kapalı mı? t0'daki anahtar silineceği için hemen sonrasından örneklenir.
  g.isDark = (it) => [0.02, 0.35, 0.65, 0.98].every(f => {
    const t = t0 + (t1 - t0) * f;
    return lightOutput(it.model, g.base(it, t), 0, { master: 255, blackout: false }).level < 0.03;
  });

  for (const it of items) it.w = new Map();
  FX[def.id](items, g);

  for (const it of items) {
    const { o, orig } = it;
    // Efekt öncesi yumuşak geçiş (lin) kesiliyorsa önceki eğriyi t0'a kadar koru
    if (opts.holdBefore !== false && t0 > 0.002) {
      let prev = null;
      for (const k of orig) { if (k.t < t0 - 0.0005) prev = k; else break; }
      if (prev && prev.fade !== 'step' && prev.t < t0 - 0.0015) {
        const th = round3(t0 - 0.001);
        it.w.set(Math.round(th * 1000), { t: th, v: sanitize(it, g.base(it, th)), fade: 'lin' });
      }
    }
    // Efekt bitince önceki duruma dön
    if (opts.restore !== false && t1 < dur - 0.0005) {
      const tr = round3(t1 + 0.001);
      let last = null;
      for (const k of orig) { if (k.t <= tr + 0.0005) last = k; else break; }
      it.w.set(Math.round(tr * 1000), { t: tr, v: sanitize(it, g.base(it, tr)), fade: last?.fade === 'step' ? 'step' : 'lin' });
    }
    clearKeys(o, t0, t1);
    commit(o, it.w);
  }

  const skipped = all.length - items.length;
  if (!quiet) toast(`Efekt oluşturuldu: ${items.length} ışık` + (skipped ? ` (${skipped} ışık bu efekti desteklemiyor)` : ''), 'ok');
  return { count: items.length, objects: items.map(it => it.o) };
}

function sanitize(it, v) {
  const out = {};
  for (const k of it.c.P) if (v[k] != null && Number.isFinite(v[k])) out[k] = clamp(Math.round(v[k]), 0, 255);
  return out;
}
/** Üretilen anahtarları nesneye ekler (aynı ms'deki anahtarla birleştirir), sıralar, tek olay yayar. */
function commit(o, w) {
  const keys = (o.keys || []).slice();
  const idx = new Map(keys.map(k => [Math.round(k.t * 1000), k]));
  for (const [ms, k] of w) {
    const ex = idx.get(ms);
    if (ex) { ex.v = { ...ex.v, ...k.v }; ex.fade = k.fade; } else { keys.push(k); idx.set(ms, k); }
  }
  keys.sort((a, b) => a.t - b.t);
  o.keys = keys;
  emit('keys-changed', { id: o.id });
}

// ---------------------------------------------------------------------
// Örnek show: düğün salonu şablonu + ~60 sn, 120 BPM gösteri
// ---------------------------------------------------------------------
const C = {
  WARM: [255, 150, 60], AMBER: [255, 105, 15], PINK: [255, 35, 125], VIOLET: [125, 35, 255], CYAN: [0, 175, 255],
  BLUE: [25, 55, 255], MAGENTA: [255, 0, 190], GOLD: [255, 165, 0], WHITE, COOL: [205, 225, 255], GREEN: [0, 255, 80],
};

/** Örnek show için ışık grubu (lightType + parametrelere göre; şablondaki adlara/sayılara bağlı değil). */
function classify(it) {
  const lt = it.model.lightType || '', c = it.c, y = +it.o.pos[1] || 0;
  if (lt === 'hazer' || (c.has('output') && !c.has('dim'))) return 'hazers';
  if (lt === 'laser') return 'lasers';
  if (c.pan && c.tilt) return 'movers';
  if (lt === 'strobe') return 'strobes';
  if (lt === 'blinder') return 'blinders';
  if (!c.rgb || ['downlight', 'fresnel', 'profile'].includes(lt)) return (c.int || c.colorKeys.length) ? 'house' : null;
  if (lt === 'uplight' || lt === 'wallwash') return 'up';
  if (lt === 'bar' || lt === 'strip' || lt === 'pixel') return 'bars';
  if (y < 1.0) return 'up'; // yerde duran par / wash = uplight
  return 'pars';
}

function rawKey(it, t, v, fade = 'lin') {
  const o = it.o;
  t = round3(Math.max(0, t));
  const vals = sanitize(it, v);
  const k = o.keys.find(x => Math.abs(x.t - t) < 0.0005);
  if (k) { k.v = { ...k.v, ...vals }; k.fade = fade; } else o.keys.push({ t, v: vals, fade });
}

const DEMO_NAME = 'Örnek Show — Düğün Salonu';

/**
 * Düğün salonu şablonunu kurar ve üzerine ~60 sn, 120 BPM bir gösteri programlar:
 *  0–6 giriş (salon ışıkları + uplight sıcak) · 6–10 salon ışıkları kararır · 10–20 renk yıkamaları (yavaş geçiş)
 *  20–30 kovalamaca + hareketli kafa taraması · 30–40 gökkuşağı + yelpaze · 40–44 flaş / blinder vuruşu
 *  44–56 final (dalga + taramalar) · 56–60 sıcak ışığa dönüş.
 * Şablonda hangi ışıkların olduğu varsayılmaz: her grup 0..N ışıkla çalışır.
 */
function buildDemoShow() {
  const p0 = store.project;
  if (p0) pushUndo(true);
  const prevName = p0?.name;
  if (p0) p0.name = DEMO_NAME; // applyTemplate adı değiştirmez; 'project-loaded' öncesi ayarlanır
  if (!applyTemplate('dugun-salonu')) {
    if (p0) p0.name = prevName;
    toast('Düğün salonu şablonu bulunamadı', 'warn');
    return { count: 0 };
  }
  const p = store.project;
  p.name = DEMO_NAME; // applyTemplate şablon adını yazar; örnek show adını geri koy
  emit('project-meta');
  p.show.duration = 60;
  p.show.bpm = 120;

  const lights = sortSpatial(p.objects.filter(isLight).map(info));
  const G = { house: [], up: [], pars: [], bars: [], movers: [], strobes: [], blinders: [], lasers: [], hazers: [] };
  for (const it of lights) { it.o.keys = []; const k = classify(it); if (k) G[k].push(it); }

  // Sabit "iskelet" görünümler (efektler bunların üzerine yazılır)
  const K = (grp, t, level, col, extra, fade = 'lin') => {
    for (const it of grp) {
      const ex = typeof extra === 'function' ? extra(it) : extra;
      rawKey(it, t, applyLevel(it.c, { ...defaultValues(it.model), ...(ex || {}) }, level, col || null, col || WHITE), fade);
    }
  };
  const centre = (it) => ({ ...(it.c.pan ? { pan: panDMX(it.model, 0) } : {}), ...(it.c.tilt ? { tilt: tiltDMX(it.model, 0) } : {}) });

  // Salon ışıkları: girişte sıcak, 6–10 sn kararır, sonda geri gelir
  K(G.house, 0, 255, C.WARM); K(G.house, 6, 255, C.WARM); K(G.house, 10, 0, C.WARM);
  K(G.house, 56, 0, C.WARM); K(G.house, 59.5, 170, C.WARM); K(G.house, 60, 170, C.WARM);
  // Uplight'lar: girişte amber, 20–30 mavi, 40–44 kapalı, sonda amber
  K(G.up, 0, 200, C.AMBER); K(G.up, 8, 200, C.AMBER); K(G.up, 20, 180, C.BLUE); K(G.up, 30, 180, C.BLUE);
  K(G.up, 40, 0, C.BLUE); K(G.up, 44, 0, C.BLUE); K(G.up, 58, 170, C.AMBER); K(G.up, 60, 170, C.AMBER);
  // Par / wash ve LED bar / şeritler: girişte kapalı, sonda sıcak
  K(G.pars, 0, 0, C.PINK); K(G.pars, 8, 0, C.PINK); K(G.pars, 58, 110, C.WARM); K(G.pars, 60, 110, C.WARM);
  K(G.bars, 0, 0, C.VIOLET); K(G.bars, 8, 0, C.VIOLET); K(G.bars, 58, 90, C.WARM); K(G.bars, 60, 90, C.WARM);
  // Hareketli kafalar: kapalı, ortada
  K(G.movers, 0, 0, C.COOL, centre); K(G.movers, 18, 0, C.COOL, centre);
  K(G.movers, 58, 0, C.WARM, centre); K(G.movers, 60, 0, C.WARM, centre);
  // Flaşörler
  K(G.strobes, 0, 0, C.WHITE, null, 'step'); K(G.strobes, 60, 0, C.WHITE, null, 'step');
  // Blinder vuruşları (40–44 sn, 2 vuruşta bir; 44'te uzun vuruş)
  K(G.blinders, 0, 0, C.WARM, null, 'step');
  for (const t of [40, 41, 42, 43]) { K(G.blinders, t, 255, C.WARM, null, 'lin'); K(G.blinders, t + 0.45, 0, C.WARM, null, 'step'); }
  K(G.blinders, 44, 255, C.WARM, null, 'lin'); K(G.blinders, 45.6, 0, C.WARM, null, 'step'); K(G.blinders, 60, 0, C.WARM, null, 'step');
  // Lazerler
  K(G.lasers, 0, 0, C.GREEN, null, 'step'); K(G.lasers, 30, 255, C.GREEN, { pattern: 40 }, 'step'); K(G.lasers, 40, 0, C.GREEN, null, 'step');
  K(G.lasers, 44, 255, C.CYAN, { pattern: 120 }, 'step'); K(G.lasers, 56, 0, C.CYAN, null, 'step'); K(G.lasers, 60, 0, C.CYAN, null, 'step');
  // Sis makinesi: baştan sona sabit çıkış (ışınlar görünsün)
  K(G.hazers, 0, 150, null, { output: 150 }); K(G.hazers, 60, 150, null, { output: 150 });

  for (const it of lights) sortKeys(it.o);

  // Efektler (her grupta zaman sırasıyla). Kovalamaca adımı yarım vuruş (az ışıkta bir vuruş).
  const gen = (grp, type, start, length, o = {}) => (grp.length
    ? generate({ type, objects: grp.map(it => it.o), start, length, quiet: true, undo: false, ...o }) : null);
  const chaseP = (n) => n * (n >= 4 ? 0.25 : 0.5);

  gen(G.up, 'crossfade', 10, 10, { period: 5, colorA: C.PINK, colorB: C.VIOLET, holdBefore: false });
  gen(G.up, 'rainbow', 30, 10, { period: 8, direction: 'rev', level: 85 });
  gen(G.up, 'crossfade', 44, 12, { period: 4, colorA: C.CYAN, colorB: C.MAGENTA, direction: 'pingpong', restore: false });

  gen(G.pars, 'crossfade', 10, 10, { period: 5, colorA: C.PINK, colorB: C.VIOLET, holdBefore: false });
  gen(G.pars, 'chase', 20, 5, { period: chaseP(G.pars.length), colorA: C.CYAN });
  gen(G.pars, 'chase', 25, 5, { period: chaseP(G.pars.length), colorA: C.MAGENTA, direction: 'pingpong' });
  gen(G.pars, 'rainbow', 30, 10, { period: 4 });
  gen(G.pars, 'strobe', 40, 4, { period: 0.25, colorA: C.WHITE });
  gen(G.pars, 'wave', 44, 6, { period: 2, colorA: C.GOLD });
  gen(G.pars, 'wave', 50, 6, { period: 1.5, colorA: C.PINK, direction: 'pingpong', restore: false });

  gen(G.bars, 'crossfade', 10, 10, { period: 5, colorA: C.VIOLET, colorB: C.PINK, direction: 'pingpong', level: 80, holdBefore: false });
  gen(G.bars, 'chase', 20, 10, { period: chaseP(G.bars.length), colorA: C.PINK, direction: 'rev' });
  gen(G.bars, 'rainbow', 30, 10, { period: 4, direction: 'rev' });
  gen(G.bars, 'strobe', 40, 4, { period: 0.25, colorA: C.WHITE, direction: 'pingpong' });
  gen(G.bars, 'twinkle', 44, 6, { period: 0.6, colorA: C.WHITE, seed: 2024 });
  gen(G.bars, 'wave', 50, 6, { period: 1.5, colorA: C.CYAN, direction: 'rev', restore: false });

  gen(G.movers, 'sweep', 20, 10, { period: 4, amplitude: 50, colorA: C.COOL, direction: 'pingpong', holdBefore: false });
  gen(G.movers, 'fan', 30, 10, { period: 4, amplitude: 35, colorA: C.MAGENTA, direction: 'pingpong' });
  gen(G.movers, 'strobe', 40, 4, { period: 0.125, colorA: C.WHITE });
  gen(G.movers, 'sweep', 44, 6, { period: 3, amplitude: 60, colorA: C.GOLD });
  gen(G.movers, 'sweep', 50, 6, { period: 2, amplitude: 45, colorA: C.PINK, direction: 'pingpong', restore: false });

  gen(G.strobes, 'strobe', 40, 4, { period: 0.1, colorA: C.WHITE });
  gen(G.strobes, 'strobe', 54, 2, { period: 0.125, colorA: C.WHITE });

  for (const it of lights) emit('keys-changed', { id: it.o.id });
  emit('show-changed');
  setTime(0);
  return { count: lights.length };
}

// ---------------------------------------------------------------------
// Arayüz
// ---------------------------------------------------------------------
export function initEffects(container, ctx) {
  const api = { buildDemoShow, generate };
  if (!container) return api;

  container.classList.add('fx-panel');
  container.innerHTML = `
<h3>Efekt Sihirbazı</h3>
<div class="box fx-box">
  <div class="row"><label for="fxType">Efekt</label><select id="fxType" data-f="type"></select></div>
  <div class="fx-desc small muted" data-f="desc"></div>
  <div class="row"><label for="fxTarget">Hedef</label><select id="fxTarget" data-f="target"></select></div>
  <div class="row"><label for="fxStart">Başlangıç</label><input id="fxStart" data-f="start" type="number" min="0" step="0.1" value="0"><span class="fx-unit">sn</span><button type="button" class="icon" data-f="now" title="Oynatma kafasının konumunu al">⌖</button></div>
  <div class="row"><label for="fxLen">Uzunluk</label><input id="fxLen" data-f="len" type="number" min="0.1" step="0.5" value="8"><span class="fx-unit">sn</span></div>
  <div class="row" data-g="per"><label for="fxPer">Periyot</label><input id="fxPer" data-f="per" type="number" min="0.05" step="0.05" value="1"><span class="fx-unit">sn</span><button type="button" class="icon" data-f="beat" title="BPM'e göre 1 vuruş (Shift ile 4 vuruş)">♩</button></div>
  <div class="row" data-g="amp"><label for="fxAmp">Açı</label><input id="fxAmp" data-f="amp" type="number" min="5" max="180" step="5" value="45"><span class="fx-unit">± derece</span></div>
  <div class="row" data-g="lvl"><label for="fxLvl">Seviye</label><input id="fxLvl" data-f="lvl" type="number" min="1" max="100" step="5" value="100"><span class="fx-unit">%</span></div>
  <div class="row" data-g="col"><label>Renk</label><input data-f="colA" type="color" value="#2f8cff" title="Renk A" aria-label="Renk A"><span class="fx-colb" data-g="colB"><span class="fx-unit">→</span><input data-f="colB" type="color" value="#ff2d7a" title="Renk B" aria-label="Renk B"></span></div>
  <div class="row" data-g="keep"><label></label><label class="fx-check"><input data-f="keep" type="checkbox"> Mevcut renkleri koru</label></div>
  <div class="row" data-g="dir"><label for="fxDir">Yön</label><select id="fxDir" data-f="dir"><option value="fwd">İleri</option><option value="rev">Geri</option><option value="pingpong">Gidiş-dönüş</option></select></div>
  <button type="button" class="primary fx-go" data-f="go">Efekti Oluştur</button>
  <div class="fx-hint small muted">Aralıktaki anahtarların üzerine yazılır. Geri al: <kbd>Ctrl+Z</kbd></div>
</div>`;

  const q = (f) => container.querySelector(`[data-f="${f}"]`);
  const grp = (g) => container.querySelector(`[data-g="${g}"]`);

  const typeSel = q('type');
  for (const e of EFFECTS) typeSel.append(new Option(e.name, e.id));

  const syncFields = () => {
    const e = EFFECT_BY_ID[typeSel.value] || EFFECTS[0];
    const f = e.f.split(' ');
    grp('per').hidden = !f.includes('per');
    grp('amp').hidden = !f.includes('amp');
    grp('lvl').hidden = !f.includes('lvl');
    grp('col').hidden = !f.includes('colA');
    grp('colB').hidden = !f.includes('colB');
    grp('keep').hidden = !f.includes('keep');
    grp('dir').hidden = !f.includes('dir');
    const labels = e.dirs || DIR_LABELS;
    [...q('dir').options].forEach((o, i) => { o.textContent = labels[i]; });
    let d = e.desc;
    if (e.need === 'music' && !(store.peaks && store.peaks.length)) d += ' Önce ♫ Müzik ile şarkı yükleyin.';
    q('desc').textContent = d;
  };

  const refreshTargets = () => {
    const sel = q('target'), old = sel.value || 'sel';
    const objs = store.project?.objects || [];
    const lights = objs.filter(isLight);
    const nSel = selectedObjects().filter(isLight).length;
    sel.textContent = '';
    sel.append(new Option(`Seçili nesneler (${nSel} ışık)`, 'sel'));
    sel.append(new Option(`Tüm ışıklar (${lights.filter(o => getModel(o.model).lightType !== 'hazer').length})`, 'all'));
    const movers = lights.filter(o => { const c = caps(getModel(o.model)); return c.pan && c.tilt; }).length;
    if (movers) sel.append(new Option(`Tüm hareketli kafalar (${movers})`, 'movers'));
    const byType = new Map(), byModel = new Map();
    for (const o of lights) {
      const m = getModel(o.model);
      if (m.lightType) byType.set(m.lightType, (byType.get(m.lightType) || 0) + 1);
      byModel.set(m.id, (byModel.get(m.id) || 0) + 1);
    }
    if (byType.size) {
      const og = document.createElement('optgroup'); og.label = 'Işık türüne göre';
      for (const [t, n] of [...byType].sort((a, b) => a[0].localeCompare(b[0]))) {
        og.append(new Option(`Tüm ${TYPE_LABEL[t] || t} (${n})`, 'type:' + t));
      }
      sel.append(og);
    }
    if (byModel.size) {
      const og = document.createElement('optgroup'); og.label = 'Modele göre';
      const rows = [...byModel].map(([id, n]) => [getModel(id), n]).sort((a, b) => String(a[0].name).localeCompare(String(b[0].name), 'tr'));
      for (const [m, n] of rows) og.append(new Option(`Tüm ${m.name || m.id} (${n})`, 'model:' + m.id));
      sel.append(og);
    }
    sel.value = [...sel.options].some(o => o.value === old) ? old : 'sel';
  };

  const readForm = () => ({
    type: typeSel.value,
    target: q('target').value,
    start: parseFloat(q('start').value),
    length: parseFloat(q('len').value),
    period: parseFloat(q('per').value),
    amplitude: parseFloat(q('amp').value),
    level: parseFloat(q('lvl').value),
    colorA: q('colA').value,
    colorB: q('colB').value,
    keepColor: q('keep').checked,
    direction: q('dir').value,
  });

  typeSel.addEventListener('change', syncFields);
  // müzik sonradan yüklenmiş olabilir: panele gelindiğinde açıklamayı tazele
  container.addEventListener('pointerenter', syncFields);
  q('now').addEventListener('click', () => { q('start').value = String(round3(store.time)); });
  q('beat').addEventListener('click', (e) => {
    const b = 60 / (store.project?.show?.bpm || 120);
    q('per').value = String(round3(b * (e.shiftKey ? 4 : 1)));
  });
  q('go').addEventListener('click', () => {
    const f = readForm();
    if (!Number.isFinite(f.start) || f.start < 0) { toast('Başlangıç zamanı geçersiz', 'warn'); return; }
    if (!Number.isFinite(f.length) || f.length < 0.05) { toast('Uzunluk en az 0,05 sn olmalı', 'warn'); return; }
    if (!grp('per').hidden && (!Number.isFinite(f.period) || f.period < 0.05)) { toast('Periyot en az 0,05 sn olmalı', 'warn'); return; }
    generate(f);
  });
  // Formdaki Enter → efekti oluştur (yazarken kısayollar zaten devre dışı)
  container.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('input[type=number]')) { e.preventDefault(); q('go').click(); }
  });

  for (const ev of ['objects-changed', 'project-loaded', 'models-changed', 'selection-changed']) on(ev, refreshTargets);
  on('show-changed', syncFields);
  on('project-loaded', syncFields);

  syncFields();
  refreshTargets();
  return api;
}
