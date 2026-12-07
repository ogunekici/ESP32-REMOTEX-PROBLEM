// =====================================================================
// bom.js — malzeme listesi, güç / akım / sigorta hesabı, DMX adres listesi
// Saf mantık (three.js / DOM YOK). API: ARCHITECTURE.md
// =====================================================================
import { CATEGORIES } from './library.js';
import { rotMatrix } from './acoustics.js';

export const V_1PH = 230;
export const V_3PH = 400;
export const COS_PHI = 0.95;
/** Standart sigorta / şalter akımları (A). 125 A üstü kompakt şalter (MCCB) değerleri. */
export const BREAKERS = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250];

const KIND_ORDER = { light: 0, speaker: 1, prop: 2 };
const KIND_LABEL = { light: 'Işık', speaker: 'Ses', prop: 'Dekor / Sahne' };
const DECOR_CATS = new Set(['Mobilya', 'Mimari', 'İnsan & Bitki']);
const EPS = 0.02;

const round = (v, d = 1) => { const k = 10 ** d; return Math.round((+v || 0) * k) / k; };

/** Gerekli sigorta: 1,25 × akımdan büyük ilk standart değer (akım 0 ise 0). */
export function breakerFor(current) {
  if (!(current > 0)) return 0;
  const need = current * 1.25 - 1e-9;
  return BREAKERS.find(b => b >= need) ?? Math.ceil(need / 250) * 250;
}

/** Tek faz akım (A) — 230 V, cosφ 0,95 */
export const current1ph = (w) => w / (V_1PH * COS_PHI);
/** Dengeli üç faz, faz başına akım (A) — 400 V, cosφ 0,95 */
export const current3ph = (w) => w / (Math.sqrt(3) * V_3PH * COS_PHI);

const fp = (m) => (m?.params || []).length;
const boxCount = (o) => Math.max(1, Math.min(24, Math.round(+o?.boxes || 1)));

/** Ölçeklenebilir modüler dekorun modül sayısı (ör. 8×3 m sahne = 12 adet 2×1 modül). */
function moduleCount(model, size) {
  const mod = model.module;
  if (!Array.isArray(mod)) return 1;
  let n = 1;
  for (let i = 0; i < 3; i++) if (mod[i] > 0) n *= Math.max(1, Math.ceil((+size[i] || 0) / mod[i] - 0.01));
  return n;
}

/**
 * Nesnenin dünya uzayındaki eksen hizalı sınır kutusu {min:[x,y,z], max:[x,y,z]}.
 * Dekor: pos = alt merkez; ışık / hoparlör: pos = gövde merkezi; line array kabinleri aşağı sarkar.
 */
export function objectAABB(obj, model) {
  const M = rotMatrix(obj.rot);
  const size = (model.kind === 'prop' && Array.isArray(obj.size) ? obj.size : model.body?.size) || [0.4, 0.4, 0.4];
  let [w, h, d] = size.map(v => Math.abs(+v || 0));
  const pos = [+obj.pos?.[0] || 0, +obj.pos?.[1] || 0, +obj.pos?.[2] || 0];
  let off = 0; // yerel Y ofseti (gövde merkezi)
  if (model.kind === 'prop') off = h / 2;
  else if (model.lineArray) { const n = boxCount(obj); off = -(n - 1) * h / 2; h *= n; }
  const c = [pos[0] + M[1] * off, pos[1] + M[4] * off, pos[2] + M[7] * off];
  const half = [0, 1, 2].map(i => (Math.abs(M[i * 3]) * w + Math.abs(M[i * 3 + 1]) * h + Math.abs(M[i * 3 + 2]) * d) / 2);
  return { min: c.map((v, i) => v - half[i]), max: c.map((v, i) => v + half[i]) };
}

/** Nesne alan sınırları içinde mi? (açık alanda yükseklik sınırı yok) */
export function insideArea(obj, model, area) {
  const b = objectAABB(obj, model);
  const W = (+area?.width || 20) / 2, D = (+area?.depth || 14) / 2, H = +area?.height || 6;
  if (b.min[0] < -W - EPS || b.max[0] > W + EPS || b.min[2] < -D - EPS || b.max[2] > D + EPS) return false;
  if (b.min[1] < -EPS) return false;
  if (!area?.outdoor && b.max[1] > H + EPS) return false;
  return true;
}

const fmtSize = (s) => s.map(v => String(round(v, 2)).replace('.', ',')).join('×') + ' m';
const listNames = (names, max = 6) => names.slice(0, max).join(', ') + (names.length > max ? ` ve ${names.length - max} tane daha` : '');
const nm = (o) => String(o?.name ?? `#${o?.id}`);

/**
 * Malzeme listesi.
 * Döner: { rows, totals, patch, warnings, project:{name, area} }
 *  rows[i]: {modelId, name, category, kind, kindLabel, count, unit, powerEach, powerTotal, weightEach, weightTotal, note}
 *    (güç alanları ŞEBEKE yüküdür: akülü cihazlar ve 100 V hat hoparlörleri 0 W; bilgisi `note`ta)
 *  totals: {items, powerW, current1ph, current3ph, breaker1ph, breaker3ph, weightKg, dmxChannels, universes,
 *           lights, speakers, kva, phaseW[3], phaseA[3], rigWeightKg, line100vW, batteryCount, objects}
 *  patch[i]: {id, name, model, modelId, universe, addr, end, channels, conflict}
 */
export function computeBOM(project, getModel) {
  const objs = project?.objects || [];
  const area = project?.area || {};
  const rows = new Map();
  const loads = [];             // faz dengeleme için tekil yükler (W)
  const outside = [], noPowerSpk = [], noPowerLight = [];
  let lights = 0, speakers = 0, rigW = 0;
  let batteryCount = 0, batteryW = 0, line100W = 0, amp100W = 0, ampAny = false, distroA = 0, genKVA = 0;

  for (const o of objs) {
    if (!o || !o.model) continue;
    const m = getModel(o.model);
    const kind = m.kind || 'prop';
    if (kind === 'light') lights++; else if (kind === 'speaker') speakers++;
    if (!insideArea(o, m, area)) outside.push(nm(o));

    if (m.capacityA) distroA += +m.capacityA;
    if (m.capacityKVA) genKVA += +m.capacityKVA;
    if (m.ampPower && m.id === 'amp-100v') amp100W += +m.ampPower;
    if (m.ampPower) ampAny = true;
    if (m.bom === false) continue;

    // adet / birim / güç / ağırlık
    let count = 1, unit = 'adet', weight = +m.weight || 0, power = +m.power || 0, note = '', key = m.id, name = m.name || m.id;
    if (kind === 'speaker' && m.lineArray) { count = boxCount(o); unit = 'kabin'; }
    if (kind === 'prop' && m.scalable) {
      const size = Array.isArray(o.size) ? o.size : (m.body?.size || [1, 1, 1]);
      if (Array.isArray(m.module)) { count = moduleCount(m, size); unit = 'modül'; if (m.id === 'led-screen') unit = 'panel'; }
      else {
        const base = m.body?.size || size;
        const ratio = (size[0] * size[1] * size[2]) / Math.max(1e-9, base[0] * base[1] * base[2]);
        weight *= ratio;
        key = `${m.id}|${size.map(v => round(v, 2)).join('x')}`;
        name = `${name} — ${fmtSize(size)}`;
      }
    }
    let mains = power;
    if (m.battery) { mains = 0; batteryCount += count; batteryW += power * count; note = `akülü (${power} W), şebeke yükü yok`; }
    else if (m.line100v) { mains = 0; line100W += power * count; note = `100 V hat yükü ${power} W/adet`; }
    if (!(power > 0) && !m.battery && !m.line100v) {
      if (kind === 'speaker') noPowerSpk.push(nm(o));
      else if (kind === 'light') noPowerLight.push(nm(o));
    }

    let r = rows.get(key);
    if (!r) {
      r = { modelId: m.id, name, category: m.category || 'Diğer', kind, kindLabel: KIND_LABEL[kind] || kind, count: 0, unit,
        powerEach: mains, powerTotal: 0, weightEach: 0, weightTotal: 0, note };
      rows.set(key, r);
    }
    r.count += count;
    r.powerTotal += mains * count;
    r.weightTotal += weight * count;
    if (mains > 0) {
      // modüler yükler (LED ekran panelleri vb.) fazlara ayrı ayrı dağıtılabilir
      if (count > 1 && kind === 'prop') for (let i = 0; i < count; i++) loads.push(mains);
      else loads.push(mains * count);
    }
    // askı yükü: 2,5 m üzerindeki ışık / hoparlör ve truss parçaları
    const y = +o.pos?.[1] || 0;
    if (y >= 2.5 && (kind !== 'prop' || /^truss-(\dm|corner)$/.test(m.id))) rigW += weight * count;
  }

  // satırları sırala ve yuvarla
  const catIdx = (r) => { const i = CATEGORIES.findIndex(c => c.name === r.category && c.kind === r.kind); return i < 0 ? 999 : i; };
  const rowList = [...rows.values()].sort((a, b) =>
    (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9) || catIdx(a) - catIdx(b) || a.name.localeCompare(b.name, 'tr'));
  for (const r of rowList) {
    r.powerEach = round(r.powerEach, 0);
    r.powerTotal = round(r.powerTotal, 0);
    r.weightEach = round(r.count ? r.weightTotal / r.count : 0, 1);
    r.weightTotal = round(r.weightTotal, 1);
  }

  // faz dengeleme (büyükten küçüğe, en az yüklü faza)
  const phaseW = [0, 0, 0];
  loads.sort((a, b) => b - a);
  for (const w of loads) { const i = phaseW.indexOf(Math.min(...phaseW)); phaseW[i] += w; }

  // DMX patch
  const patch = [], unpatched = [], overflow = [];
  for (const o of objs) {
    if (!o) continue;
    const m = getModel(o.model), n = fp(m);
    if (!n) continue;
    const addr = Number.isFinite(+o.addr) && o.addr != null ? Math.round(+o.addr) : null;
    const universe = Math.max(1, Math.round(+o.universe || 1));
    const e = { id: o.id, name: nm(o), model: m.name || m.id, modelId: m.id, universe, addr, end: addr == null ? null : addr + n - 1, channels: n, conflict: false };
    if (addr == null) { e.conflict = true; unpatched.push(e.name); }
    else if (addr < 1 || e.end > 512) { e.conflict = true; overflow.push(e.name); }
    patch.push(e);
  }
  patch.sort((a, b) => a.universe - b.universe || (a.addr ?? 1e9) - (b.addr ?? 1e9) || a.id - b.id);
  const pairs = [], pairSeen = new Set(), owners = new Map();
  for (const e of patch) {
    if (e.addr == null) continue;
    let own = owners.get(e.universe);
    if (!own) { own = new Array(513).fill(null); owners.set(e.universe, own); }
    for (let ch = Math.max(1, e.addr); ch <= Math.min(512, e.end); ch++) {
      const prev = own[ch];
      if (prev && prev !== e) {
        prev.conflict = e.conflict = true;
        const k = prev.id + ':' + e.id;
        if (!pairSeen.has(k)) { pairSeen.add(k); pairs.push(`${prev.name} ↔ ${e.name} (Evren ${e.universe}, kanal ${ch})`); }
      } else own[ch] = e;
    }
  }
  const usedUniverses = [...new Set(patch.filter(e => e.addr != null).map(e => e.universe))].sort((a, b) => a - b);
  const dmxChannels = patch.reduce((s, e) => s + e.channels, 0);

  // toplamlar
  const powerW = round(rowList.reduce((s, r) => s + r.powerTotal, 0), 0);
  const i1 = current1ph(powerW), i3 = current3ph(powerW);
  const kva = powerW / COS_PHI / 1000;
  const totals = {
    items: rowList.reduce((s, r) => s + r.count, 0),
    powerW,
    current1ph: round(i1, 1),
    current3ph: round(i3, 1),
    breaker1ph: breakerFor(i1),
    breaker3ph: breakerFor(i3),
    weightKg: round(rowList.filter(r => !DECOR_CATS.has(r.category)).reduce((s, r) => s + r.weightTotal, 0), 1),
    dmxChannels,
    universes: usedUniverses.length,
    lights, speakers,
    kva: round(kva, 1),
    phaseW: phaseW.map(w => round(w, 0)),
    phaseA: phaseW.map(w => round(current1ph(w), 1)),
    rigWeightKg: round(rigW, 1),
    line100vW: round(line100W, 0),
    batteryCount,
    objects: objs.length,
  };

  // uyarılar
  const warnings = [];
  if (pairs.length) warnings.push(`DMX adres çakışması (${pairs.length}): ${listNames(pairs, 5)}.`);
  if (overflow.length) warnings.push(`DMX adresi evren sınırını (1–512) aşıyor: ${listNames(overflow)}.`);
  if (unpatched.length) warnings.push(`DMX adresi atanmamış: ${listNames(unpatched)}.`);
  if (usedUniverses.length > 1) warnings.push(`${usedUniverses.length} DMX evreni kullanılıyor (${usedUniverses.join(', ')}); kontrol masası / arayüz en az ${usedUniverses.length} evren desteklemeli.`);
  if (outside.length) warnings.push(`Alan sınırları dışında ${outside.length} nesne: ${listNames(outside)}.`);
  if (noPowerSpk.length) warnings.push(`Güç bilgisi olmayan hoparlör (akım hesabına katılmadı): ${listNames(noPowerSpk)}.`);
  if (noPowerLight.length) warnings.push(`Güç bilgisi olmayan ışık (akım hesabına katılmadı): ${listNames(noPowerLight)}.`);
  if (i1 > 63) warnings.push(`Toplam akım tek fazda ${fmtNum(i1, 1)} A — 63 A sınırını aşıyor; üç fazlı besleme kullanın (faz başına ≈ ${fmtNum(i3, 1)} A, ${breakerFor(i3)} A şalter).`);
  if (i3 > 125) warnings.push(`Üç fazda faz başına ${fmtNum(i3, 1)} A — 125 A'yı aşıyor; ana beslemeyi birden fazla hatta / jeneratöre bölün.`);
  if (distroA > 0 && Math.max(i3, ...phaseW.map(current1ph)) > distroA) warnings.push(`Güç dağıtım kapasitesi (${distroA} A) yetersiz: faz başına ≈ ${fmtNum(Math.max(i3, ...phaseW.map(current1ph)), 1)} A gerekiyor.`);
  if (genKVA > 0 && kva > genKVA * 0.8) warnings.push(`Jeneratör kapasitesi (${genKVA} kVA) sınırda veya yetersiz: toplam yük ${fmtNum(kva, 1)} kVA (en fazla %80 yükleyin).`);
  if (line100W > 0) {
    const need = Math.ceil(line100W * 1.25 / 10) * 10;
    if (amp100W <= 0 && !ampAny) warnings.push(`100 V hat hoparlörleri toplam ${round(line100W, 0)} W: en az ${need} W'lık 100 V hat amfisi ekleyin.`);
    else if (amp100W > 0 && line100W * 1.25 > amp100W) warnings.push(`100 V hat yükü ${round(line100W, 0)} W, amfi kapasitesi ${amp100W} W — en az ${need} W gerekir.`);
  }
  if (batteryCount > 0) warnings.push(`${batteryCount} akülü cihaz (${round(batteryW, 0)} W) şebeke yüküne katılmadı; etkinlik öncesi şarj edilmeli.`);

  return { rows: rowList, totals, patch, warnings, project: { name: project?.name || '', area: { ...area } } };
}

// ---------------------------------------------------------------------
// CSV (Excel TR: ';' ayraç, ondalık virgül, UTF-8 BOM)
// ---------------------------------------------------------------------
export function fmtNum(v, d = 1) {
  if (v == null || !Number.isFinite(+v)) return '';
  return String(round(+v, d)).replace('.', ',');
}
function cell(v) {
  if (v == null) return '';
  if (typeof v === 'number') return fmtNum(v, 2);
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;               // formül enjeksiyonuna karşı
  if (/[;"\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}
const line = (...cols) => cols.map(cell).join(';');

export function bomCSV(bom) {
  const t = bom?.totals || {};
  const out = [];
  out.push(line('SahneKontrol 3D — Malzeme Listesi', bom?.project?.name || ''));
  out.push('');
  out.push(line('Tür', 'Kategori', 'Malzeme', 'Adet', 'Birim', 'Birim Güç (W)', 'Toplam Güç (W)', 'Birim Ağırlık (kg)', 'Toplam Ağırlık (kg)', 'Not'));
  for (const r of bom?.rows || []) {
    out.push(line(r.kindLabel || KIND_LABEL[r.kind] || r.kind, r.category, r.name, r.count, r.unit || 'adet', r.powerEach, r.powerTotal, r.weightEach, r.weightTotal, r.note || ''));
  }
  out.push('');
  out.push(line('Toplamlar'));
  out.push(line('Toplam malzeme adedi', t.items));
  out.push(line('Işık / hoparlör sayısı', `${t.lights ?? 0} / ${t.speakers ?? 0}`));
  out.push(line('Toplam güç (W)', t.powerW));
  out.push(line('Görünür güç (kVA)', t.kva));
  out.push(line('Tek faz akım (230 V, cosφ 0,95) (A)', t.current1ph));
  out.push(line('Tek faz önerilen sigorta (A)', t.breaker1ph));
  out.push(line('Üç faz faz başına akım (400 V, dengeli) (A)', t.current3ph));
  out.push(line('Üç faz önerilen şalter (A)', t.breaker3ph));
  if (Array.isArray(t.phaseW)) out.push(line('Faz dağılımı L1 / L2 / L3 (W)', t.phaseW.join(' / ')));
  out.push(line('Ekipman ağırlığı (kg)', t.weightKg));
  out.push(line('Askı yükü ≥2,5 m (kg)', t.rigWeightKg));
  out.push(line('DMX kanal / evren', `${t.dmxChannels ?? 0} / ${t.universes ?? 0}`));
  if (t.line100vW) out.push(line('100 V hat yükü (W)', t.line100vW));
  out.push('');
  out.push(line('DMX Adres Listesi'));
  out.push(line('Evren', 'Başlangıç', 'Bitiş', 'Kanal', 'Ad', 'Model', 'Durum'));
  for (const p of bom?.patch || []) {
    out.push(line(p.universe, p.addr ?? '', p.end ?? '', p.channels, p.name, p.model, p.conflict ? 'ÇAKIŞMA' : 'Tamam'));
  }
  if (bom?.warnings?.length) {
    out.push('');
    out.push(line('Uyarılar'));
    for (const w of bom.warnings) out.push(line(w));
  }
  return '﻿' + out.join('\r\n') + '\r\n';
}
