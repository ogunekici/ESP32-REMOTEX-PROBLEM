// scene/util.js — sahne modülünün ortak yardımcıları (three.js)
import * as THREE from 'three';

export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;

/** Nesnenin pos/rot değerlerini Object3D'ye uygular (Euler 'YXZ', derece). */
export function applyTransform(node, o) {
  const p = o.pos || [0, 0, 0], r = o.rot || [0, 0, 0];
  node.position.set(+p[0] || 0, +p[1] || 0, +p[2] || 0);
  node.rotation.set((+r[0] || 0) * DEG, (+r[1] || 0) * DEG, (+r[2] || 0) * DEG, 'YXZ');
}

/** Paylaşılmayan geometri / malzemeleri serbest bırakır (userData.shared olanlar korunur). */
export function disposeTree(root) {
  root.traverse((n) => {
    if (n.geometry && !n.geometry.userData?.shared) n.geometry.dispose();
    const m = n.material;
    if (m) for (const mm of Array.isArray(m) ? m : [m]) if (!mm.userData?.shared) mm.dispose();
  });
}

export function markShared(x) { x.userData.shared = true; return x; }

/** 0..1 sRGB renk bileşenlerini lineer THREE.Color'a yazar. */
export function setSRGB(color, r, g, b) { return color.setRGB(r, g, b, THREE.SRGBColorSpace); }

/** Tekrarlanabilir sözde rastgele sayı üreteci. */
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export function isTyping(e) {
  const t = e.target;
  if (!t || t === document.body) return false;
  const tag = t.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable) return true;
  if (tag === 'INPUT') {
    const ty = (t.type || 'text').toLowerCase();
    return !['range', 'checkbox', 'radio', 'button', 'color', 'file'].includes(ty);
  }
  return false;
}

/** Işın / ışık türleri: hacimsel ışın çizilmeyenler. */
export const NO_BEAM_TYPES = new Set(['laser', 'hazer']);

/** Bir nesnenin gövde boyutu (dekor için ölçeklenebilir size). */
export function bodySize(model, o) {
  const base = model.body?.size || [0.4, 0.4, 0.4];
  if (model.kind === 'prop' && Array.isArray(o?.size)) return o.size.map((v, i) => Math.max(0.01, +v || base[i] || 0.1));
  return base.map(v => Math.max(0.01, +v || 0.1));
}

/**
 * Oda kutusu ile analitik ışın kesişimi. O: başlangıç, d: birim yön.
 * out: {t, nx, ny, nz, surf:'floor'|'wall'|'ceiling'|'platform'|'none'} — döner out.
 */
export function rayRoom(ox, oy, oz, dx, dy, dz, b, out, platforms) {
  let t = b.maxDist, nx = 0, ny = 0, nz = 0, surf = 'none';
  if (dy < -1e-6) { const tt = -oy / dy; if (tt > 0 && tt < t) { t = tt; nx = 0; ny = 1; nz = 0; surf = 'floor'; } }
  if (b.ceiling && dy > 1e-6) { const tt = (b.h - oy) / dy; if (tt > 0 && tt < t) { t = tt; nx = 0; ny = -1; nz = 0; surf = 'ceiling'; } }
  if (b.walls) {
    const inside = Math.abs(ox) <= b.hw + 1e-3 && Math.abs(oz) <= b.hd + 1e-3;
    if (inside) {
      if (dx > 1e-6) { const tt = (b.hw - ox) / dx; if (tt < t) { t = tt; nx = -1; ny = 0; nz = 0; surf = 'wall'; } }
      else if (dx < -1e-6) { const tt = (-b.hw - ox) / dx; if (tt < t) { t = tt; nx = 1; ny = 0; nz = 0; surf = 'wall'; } }
      if (dz > 1e-6) { const tt = (b.hd - oz) / dz; if (tt < t) { t = tt; nx = 0; ny = 0; nz = -1; surf = 'wall'; } }
      else if (dz < -1e-6) { const tt = (-b.hd - oz) / dz; if (tt < t) { t = tt; nx = 0; ny = 0; nz = 1; surf = 'wall'; } }
    }
  }
  // sahne platformlarının üst yüzeyleri (yukarıdan gelen ışınlar)
  if (platforms && dy < -1e-6) {
    for (let i = 0; i < platforms.length; i++) {
      const p = platforms[i];
      if (oy <= p.top) continue;
      const tt = (p.top - oy) / dy;
      if (tt <= 0 || tt >= t) continue;
      const hx = ox + dx * tt - p.cx, hz = oz + dz * tt - p.cz;
      const lx = hx * p.cos - hz * p.sin, lz = hx * p.sin + hz * p.cos;
      if (Math.abs(lx) <= p.hw && Math.abs(lz) <= p.hd) { t = tt; nx = 0; ny = 1; nz = 0; surf = 'platform'; }
    }
  }
  out.t = Math.max(0.05, t); out.nx = nx; out.ny = ny; out.nz = nz; out.surf = surf;
  return out;
}

/** Görünüm ayarı okuma (eksik alanlar için varsayılan). */
export function viewOf(store, DEFAULT_VIEW) { return { ...DEFAULT_VIEW, ...(store.project?.view || {}) }; }
