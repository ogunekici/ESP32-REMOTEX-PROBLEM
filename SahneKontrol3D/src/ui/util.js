// ui/util.js — arayüz modülünün ortak yardımcıları (biçimlendirme, arama, tercih saklama)
import { store, getModel, footprint, PARAMS } from '../state.js';

export const KIND_LABEL = { light: 'Işıklar', speaker: 'Ses Sistemi', prop: 'Dekor & Yapı' };
export const KIND_ONE = { light: 'Işık', speaker: 'Hoparlör', prop: 'Dekor' };
export const KIND_ORDER = ['light', 'speaker', 'prop'];

export const LIGHT_TYPES = {
  par: 'Par (LED yıkama)', wash: 'Wash (hareketli yıkama)', spot: 'Spot (hareketli, gobolu)', beam: 'Beam (dar ışın)',
  bar: 'LED bar', strip: 'LED şerit', strobe: 'Flaş (strobe)', blinder: 'Blinder', laser: 'Lazer', hazer: 'Hazer / sis makinesi',
  fresnel: 'Fresnel', profile: 'Profil (elipsoidal)', downlight: 'Downlight (gömme)', wallwash: 'Duvar yıkayıcı',
  uplight: 'Uplight (zemin)', pixel: 'Piksel / matris',
};
export const SHAPES = {
  light: { par: 'Par kutusu', movinghead: 'Hareketli kafa', bar: 'Bar', strip: 'Şerit', box: 'Kutu', cylinder: 'Silindir', blinder: 'Blinder',
    laser: 'Lazer kutusu', downlight: 'Downlight', hazer: 'Hazer makinesi', strobe: 'Flaş kutusu', fresnel: 'Fresnel', profile: 'Profil' },
  speaker: { box: 'Kabin', sub: 'Subwoofer', linearray: 'Line array kabini', column: 'Kolon', ceiling: 'Tavan hoparlörü', monitor: 'Sahne monitörü' },
  prop: { box: 'Kutu', cylinder: 'Silindir', truss: 'Truss', tower: 'Truss kule', stage: 'Sahne platformu', 'table-round': 'Yuvarlak masa',
    'table-rect': 'Dikdörtgen masa', chair: 'Sandalye', person: 'İnsan', column: 'Sütun', bar: 'Bar tezgâhı', screen: 'Ekran',
    plant: 'Bitki', djbooth: 'DJ kabini', wall: 'Duvar / panel', sofa: 'Kanepe', dancefloor: 'Dans pisti', door: 'Kapı' },
};
export const FLOORS = { parke: 'Ahşap parke', beton: 'Beton', hali: 'Halı', cim: 'Çim', mermer: 'Mermer', siyah: 'Siyah sahne zemini', beyaz: 'Beyaz zemin', karo: 'Seramik karo' };

/** Türkçe duyarsız arama anahtarı: küçük harf + aksan/şapka yok (İ/I/ı/i → i, ş → s ...). */
export function fold(s) {
  return String(s ?? '').replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase()
    .replace(/[ıîï]/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/[üû]/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/[âà]/g, 'a');
}

/** Sayıyı Türkçe biçimde yaz (1.234,5). Geçersizse '—'. */
export function fmtN(v, digits = 1, minDigits = 0) {
  const n = +v;
  if (v == null || v === '' || !Number.isFinite(n)) return '—';
  return n.toLocaleString('tr-TR', { maximumFractionDigits: digits, minimumFractionDigits: minDigits });
}
/** Girdi kutuları için (nokta ondalık, gereksiz sıfırsız). */
export function numStr(v, digits = 3) {
  const n = +v;
  if (!Number.isFinite(n)) return '';
  return String(+n.toFixed(digits));
}
export const kindOf = (m) => (m.kind === 'speaker' || m.kind === 'prop' ? m.kind : 'light');

/** Model için tek satırlık temel özellikler. */
export function specLine(m) {
  const out = [];
  if (m.kind === 'light') {
    if (m.power) out.push(`${fmtN(m.power, 0)} W`);
    if (Array.isArray(m.zoom) && m.zoom.length === 2) out.push(`${fmtN(m.zoom[0], 1)}–${fmtN(m.zoom[1], 1)}°`);
    else if (m.beam && m.lightType !== 'hazer') out.push(`${fmtN(m.beam, 1)}°`);
    const n = footprint(m);
    if (n) out.push(`${n} kanal`);
  } else if (m.kind === 'speaker') {
    if (m.spl) out.push(`${fmtN(m.spl, 0)} dB`);
    if (m.sub) { if (Array.isArray(m.freq)) out.push(`${fmtN(m.freq[0], 0)}–${fmtN(m.freq[1], 0)} Hz`); }
    else if (m.hDisp) out.push(`${fmtN(m.hDisp, 0)}°×${fmtN(m.vDisp, 0)}°`);
    if (m.power) out.push(`${fmtN(m.power, 0)} W`);
  } else {
    const s = m.body?.size;
    if (Array.isArray(s)) out.push(`${fmtN(s[0], 2)} × ${fmtN(s[1], 2)} × ${fmtN(s[2], 2)} m`);
    if (m.scalable) out.push('ölçeklenir');
    if (m.power) out.push(`${fmtN(m.power, 0)} W`);
  }
  return out.join(' · ');
}

/** Ayrıntılı ipucu metni (title niteliği için düz metin). */
export function modelTooltip(m) {
  const lines = [m.name];
  if (m.desc) lines.push(m.desc);
  if (m.kind === 'light') {
    if (m.lumens) lines.push(`Işık akısı: ~${fmtN(m.lumens, 0)} lm`);
    if (m.cct) lines.push(`Renk sıcaklığı: ${fmtN(m.cct, 0)} K`);
    if (m.params?.length) lines.push('DMX: ' + m.params.map((p, i) => `${i + 1}:${PARAMS[p]?.label || p}`).join(' '));
  } else if (m.kind === 'speaker') {
    if (Array.isArray(m.freq)) lines.push(`Frekans: ${fmtN(m.freq[0], 0)} Hz – ${fmtN(m.freq[1] / 1000, 1)} kHz`);
    if (m.lineArray) lines.push('Line array (kabin sayısı ayarlanabilir)');
  }
  if (m.weight) lines.push(`Ağırlık: ${fmtN(m.weight, 1)} kg`);
  return lines.join('\n');
}

export function hex2rgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return [255, 255, 255];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgb2hex(r, g, b) {
  return '#' + [r, g, b].map(x => Math.max(0, Math.min(255, Math.round(x || 0))).toString(16).padStart(2, '0')).join('');
}

/** Bir parametre değerinin okunur gösterimi. */
export function fmtParam(p, v, m) {
  v = Math.round(+v || 0);
  switch (p) {
    case 'dim': case 'output': return `%${Math.round(v / 2.55)}`;
    case 'strobe': return v > 0 ? `${fmtN(1 + (v / 255) * 19, 1)} Hz` : 'Kapalı';
    case 'pan': return `${Math.round(((v - 128) / 255) * (m?.panRange || 540))}°`;   // 128 = orta
    case 'tilt': return `${Math.round(((v - 128) / 255) * (m?.tiltRange || 270))}°`;
    case 'zoom': return Array.isArray(m?.zoom) ? `${fmtN(m.zoom[0] + (m.zoom[1] - m.zoom[0]) * v / 255, 0)}°` : String(v);
    default: return String(v);
  }
}

/** DMX adresi "1.001" biçiminde. */
export function fmtAddr(o) { return `${o.universe || 1}.${String(o.addr || 1).padStart(3, '0')}`; }

/** Bir nesnenin DMX kanallarıyla çakışan diğer nesnelerin adları. */
export function conflictPartners(o) {
  const fp = footprint(getModel(o.model)); if (!fp) return [];
  const u = o.universe || 1, a0 = o.addr, a1 = o.addr + fp - 1, out = [];
  for (const x of store.project.objects) {
    if (x === o || (x.universe || 1) !== u) continue;
    const f = footprint(getModel(x.model)); if (!f) continue;
    if (x.addr <= a1 && x.addr + f - 1 >= a0) out.push(x.name);
  }
  if (a1 > 512) out.push('(512 kanal sınırı aşıldı)');
  return out;
}

export function isTypingTarget(el) {
  if (!el || el === document.body) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  return !['range', 'checkbox', 'radio', 'color', 'button', 'submit', 'reset', 'file'].includes((el.type || 'text').toLowerCase());
}

/** Aynı senkron işlem içindeki çağrıları tek çağrıya indirir (mikro görev). */
export function coalesce(fn) {
  let queued = false, args = null;
  return (...a) => {
    args = a;
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; fn(...args); });
  };
}

// Arayüz tercihleri (proje değil — daraltılmış gruplar vb.)
const PREF_KEY = 'sahnekontrol3d-arayuz';
let prefs = null;
export function getPrefs() {
  if (!prefs) { try { prefs = JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {}; } catch (e) { prefs = {}; } }
  return prefs;
}
export function savePrefs() { try { localStorage.setItem(PREF_KEY, JSON.stringify(getPrefs())); } catch (e) { /* yok say */ } }

/** Türkçe metinden id parçası: "Özel Par 7×10W" → "ozel-par-7x10w" */
export function slug(s) {
  return fold(s).replace(/×/g, 'x').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'model';
}

/** <dialog> ortak davranışı: kapat düğmeleri ve arka plana tıklayınca kapanma. */
export function wireDialog(dlg) {
  if (dlg.dataset.wired) return;
  dlg.dataset.wired = '1';
  dlg.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) { dlg.close(); return; }
    if (e.target === dlg) {
      const r = dlg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close();
    }
  });
}
export function dlgHead(title, sub = '') {
  return `<header class="dlg-h"><div><h2>${title}</h2>${sub ? `<div class="muted small">${sub}</div>` : ''}</div><button class="icon ghost dlg-x" data-close title="Kapat (Esc)" aria-label="Kapat">✕</button></header>`;
}
