// =====================================================================
// acoustics.js — hoparlör SPL / kapsama hesabı (saf mantık; three.js YOK)
//
// Kurallar (ARCHITECTURE.md):
//  - Hoparlör yerel akustik ekseni +Z; rot [rx,ry,rz] derece, Euler 'YXZ'
//    (R = Ry · Rx · Rz). Pozitif rx = aşağı eğim.
//  - Kaynak seviyesi: model.spl − 10 dB (program tepe payı) + obj.level
//    + line array için 10·log10(kabin sayısı).
//  - Enerji toplamı, ters kare yasası (en küçük mesafe 0,5 m).
//
// Line array varsayımı: pos = en üst kabinin merkezi (askı noktası);
// kabinler yerel −Y yönünde aşağı sarkar, her biri bir öncekinden `splay`
// derece daha aşağı bakar. Akustik merkez dizinin ortasıdır ve ana eksen
// (boxes−1)·splay/2 derece ek aşağı eğimlidir.
// =====================================================================

const DEG = Math.PI / 180;
const LN10_10 = Math.LN10 / 10;
const MIN_DIST = 0.5;
const FLOOR_DB = -30;

/**
 * Euler 'YXZ' (derece) → satır-öncelikli 3×3 döndürme matrisi (9 elemanlı dizi).
 * three.js Matrix4.makeRotationFromEuler(order 'YXZ') ile birebir aynıdır.
 * v_dünya = M · v_yerel ;  v_yerel = Mᵀ · v_dünya
 */
export function rotMatrix(rot) {
  const x = (rot?.[0] || 0) * DEG, y = (rot?.[1] || 0) * DEG, z = (rot?.[2] || 0) * DEG;
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  const ce = c * e, cf = c * f, de = d * e, df = d * f;
  return [
    ce + df * b, de * b - cf, a * d,
    a * f, a * e, -b,
    cf * b - de, df + ce * b, a * c,
  ];
}

/** M · v */
export function rotate(M, v) {
  return [
    M[0] * v[0] + M[1] * v[1] + M[2] * v[2],
    M[3] * v[0] + M[4] * v[1] + M[5] * v[2],
    M[6] * v[0] + M[7] * v[1] + M[8] * v[2],
  ];
}

const isSpeaker = (m) => m && m.kind === 'speaker';
const boxCount = (obj) => Math.max(1, Math.min(24, Math.round(+obj?.boxes || 1)));

/** Modelin her yöne eşit (omni) yayın yapıp yapmadığı (subwoofer vb.). */
function isOmni(model) {
  return !!model.sub || (+model.hDisp || 0) >= 330 && (+model.vDisp || 0) >= 330;
}

/**
 * Kapsama açıları: { h, v (tam açı, derece), tilt (ek aşağı eğim, derece), boxes }.
 * Line array'de düşey açı = vDisp + (boxes−1)·splay, ana eksen (boxes−1)·splay/2 aşağı.
 * Sahne modülü kapsama konileri çizerken de kullanabilir.
 */
export function coverageAngles(model, obj) {
  const h = +model?.hDisp || 90;
  let v = +model?.vDisp || 60;
  let tilt = 0, boxes = 1;
  if (model?.lineArray) {
    boxes = boxCount(obj);
    const splay = Math.max(0, +obj?.splay || 0);
    v = v + (boxes - 1) * splay;
    tilt = (boxes - 1) * splay / 2;
  }
  return { h: Math.min(360, h), v: Math.min(360, v), tilt, boxes };
}

/** Kaynak seviyesi: 1 m mesafede eksen üzerinde dB SPL (program). */
export function speakerSourceLevel(obj, model) {
  let L = (+model?.spl || 0) - 10 + (+obj?.level || 0);
  if (model?.lineArray) L += 10 * Math.log10(boxCount(obj));
  return L;
}

/** Eksen dışı zayıflama çekirdeği: ca = eksenle açının kosinüsü; x,y yerel dik bileşenler. */
function attenCore(ca, x, y, invH2, invV2) {
  const alpha = Math.acos(ca < -1 ? -1 : ca > 1 ? 1 : ca);
  const r2 = x * x + y * y;
  // eliptik birleşim: yöne göre yarım açı (yatay ↔ düşey)
  const k = r2 > 1e-12 ? (x * x * invH2 + y * y * invV2) / r2 : invH2;
  const u = alpha * Math.sqrt(k);
  let att = u <= 1 ? -6 * u * u : -6 - 12 * (u - 1);      // −6 dB kenarda, C¹ sürekli
  if (alpha > Math.PI / 2) {                              // arka bastırma
    const q = (alpha - Math.PI / 2) / (Math.PI / 2);
    att -= 10 * q * q;
  }
  return att < FLOOR_DB ? FLOOR_DB : att;
}

/**
 * Yönelim zayıflaması (dB ≤ 0). dirLocal: hoparlör yerel uzayında birim vektör (+Z ekseni).
 * obj verilirse line array kabin sayısı / splay hesaba katılır.
 */
export function directivityAtten(model, dirLocal, obj) {
  if (!model || isOmni(model)) return 0;
  let [x, y, z] = dirLocal;
  const n = Math.hypot(x, y, z);
  if (!(n > 1e-12)) return 0;
  x /= n; y /= n; z /= n;
  const cov = coverageAngles(model, obj);
  if (cov.tilt) {                                         // dizinin ana eksenine göre
    const t = cov.tilt * DEG, c = Math.cos(t), s = Math.sin(t);
    const y2 = c * y + s * z, z2 = -s * y + c * z;
    y = y2; z = z2;
  }
  const hh = Math.max(1, cov.h / 2) * DEG, vh = Math.max(1, cov.v / 2) * DEG;
  return attenCore(z, x, y, 1 / (hh * hh), 1 / (vh * vh));
}

/** Görünür hoparlörleri hızlı hesap için hazırlar. */
function prepareSources(project, getModel) {
  const out = [];
  for (const o of project?.objects || []) {
    if (!o || o.hidden) continue;
    const m = getModel(o.model);
    if (!isSpeaker(m)) continue;
    const M = rotMatrix(o.rot);
    const pos = [+o.pos?.[0] || 0, +o.pos?.[1] || 0, +o.pos?.[2] || 0];
    const cov = coverageAngles(m, o);
    if (m.lineArray && cov.boxes > 1) {                   // akustik merkez = dizinin ortası
      const bh = +m.body?.size?.[1] || 0.3;
      const off = (cov.boxes - 1) * bh / 2;
      pos[0] -= M[1] * off; pos[1] -= M[4] * off; pos[2] -= M[7] * off;
    }
    const omni = isOmni(m);
    const t = cov.tilt * DEG;
    const hh = Math.max(1, cov.h / 2) * DEG, vh = Math.max(1, cov.v / 2) * DEG;
    out.push({
      x: pos[0], y: pos[1], z: pos[2],
      // yerel eksenlerin dünya karşılıkları (Mᵀ satırları = M sütunları)
      ax: [M[0], M[3], M[6]], ay: [M[1], M[4], M[7]], az: [M[2], M[5], M[8]],
      p: Math.exp(speakerSourceLevel(o, m) * Math.LN10 / 10), // doğrusal güç (1 m)
      omni, ct: Math.cos(t), st: Math.sin(t), tilt: !!cov.tilt,
      invH2: 1 / (hh * hh), invV2: 1 / (vh * vh),
    });
  }
  return out;
}

/** Hazırlanmış kaynakların (x,y,z) noktasındaki doğrusal güç toplamı. */
function powerAt(src, x, y, z) {
  let sum = 0;
  for (let i = 0; i < src.length; i++) {
    const s = src[i];
    const dx = x - s.x, dy = y - s.y, dz = z - s.z;
    let d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < MIN_DIST * MIN_DIST) d2 = MIN_DIST * MIN_DIST;
    let g = 1;
    if (!s.omni) {
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz || 1e-12);
      let lx = (s.ax[0] * dx + s.ax[1] * dy + s.ax[2] * dz) * inv;
      let ly = (s.ay[0] * dx + s.ay[1] * dy + s.ay[2] * dz) * inv;
      let lz = (s.az[0] * dx + s.az[1] * dy + s.az[2] * dz) * inv;
      if (s.tilt) { const y2 = s.ct * ly + s.st * lz; lz = -s.st * ly + s.ct * lz; ly = y2; }
      g = Math.exp(attenCore(lz, lx, ly, s.invH2, s.invV2) * LN10_10);
    }
    sum += s.p * g / d2;
  }
  return sum;
}

/** Tek nokta SPL (dB). Hiç (görünür) hoparlör yoksa 0 döner. */
export function splAt(project, getModel, x, y, z) {
  const src = prepareSources(project, getModel);
  if (!src.length) return 0;
  const p = powerAt(src, x, y, z);
  return p > 0 ? 10 * Math.log10(p) : 0;
}

/**
 * Alan üzerinde SPL ızgarası (dinleyici kulak yüksekliğinde).
 * Döner: { nx, nz, cell, x0, z0, data: Float32Array(nx·nz) dB, min, max, speakers }
 *  - x0, z0: ızgaranın dünya koordinatında sol-arka KÖŞESİ (alan merkezli);
 *    hücre (ix, iz) merkezi = (x0 + (ix+0.5)·cell, z0 + (iz+0.5)·cell)
 *  - data[iz·nx + ix]
 *  - Hoparlör yoksa data 0, min = max = 0, speakers = 0.
 */
export function computeSPL(project, getModel, { cell = 0.5, height = 1.2 } = {}) {
  const area = project?.area || {};
  cell = Math.max(0.05, +cell || 0.5);
  const W = Math.max(cell, +area.width || 20), D = Math.max(cell, +area.depth || 14);
  const nx = Math.max(1, Math.ceil(W / cell - 1e-9)), nz = Math.max(1, Math.ceil(D / cell - 1e-9));
  const x0 = -nx * cell / 2, z0 = -nz * cell / 2;
  const data = new Float32Array(nx * nz);
  const src = prepareSources(project, getModel);
  if (!src.length) return { nx, nz, cell, x0, z0, data, min: 0, max: 0, speakers: 0 };
  let min = Infinity, max = -Infinity;
  const y = +height || 0;
  for (let iz = 0; iz < nz; iz++) {
    const z = z0 + (iz + 0.5) * cell;
    for (let ix = 0; ix < nx; ix++) {
      const p = powerAt(src, x0 + (ix + 0.5) * cell, y, z);
      const db = p > 0 ? 10 * Math.log10(p) : 0;
      data[iz * nx + ix] = db;
      if (db < min) min = db;
      if (db > max) max = db;
    }
  }
  return { nx, nz, cell, x0, z0, data, min, max, speakers: src.length };
}

/** Hoparlörün dünya uzayındaki ana akustik ekseni (birim vektör; line array eğimi dahil). */
export function speakerAxis(obj, model) {
  const M = rotMatrix(obj?.rot);
  const t = coverageAngles(model, obj).tilt * DEG;
  return rotate(M, [0, -Math.sin(t), Math.cos(t)]);
}
