// scene/sound.js — hoparlör kapsama konileri ve zemin SPL (dB) ısı haritası + renk lejantı
import * as THREE from 'three';
import * as acoustics from '../acoustics.js';
import { markShared } from './util.js';

export const SPL_MIN = 70, SPL_MAX = 110;
const STOPS = [
  [70, [0.12, 0.22, 1.0]], [80, [0.0, 0.82, 1.0]], [90, [0.12, 0.88, 0.25]], [100, [1.0, 0.88, 0.0]], [110, [1.0, 0.12, 0.05]],
];
/** dB → [r,g,b,a] 0..1 */
export function splColor(db, out) {
  if (!Number.isFinite(db) || db < SPL_MIN - 10) { out[0] = out[1] = out[2] = 0; out[3] = 0; return out; }
  const a = db < SPL_MIN ? (db - (SPL_MIN - 10)) / 10 : 1;
  const v = Math.max(SPL_MIN, Math.min(SPL_MAX, db));
  let i = 0; while (i < STOPS.length - 2 && v > STOPS[i + 1][0]) i++;
  const [d0, c0] = STOPS[i], [d1, c1] = STOPS[i + 1], u = (v - d0) / (d1 - d0);
  out[0] = c0[0] + (c1[0] - c0[0]) * u; out[1] = c0[1] + (c1[1] - c0[1]) * u; out[2] = c0[2] + (c1[2] - c0[2]) * u; out[3] = a;
  return out;
}

/** Hoparlörün 1 m eksen üzeri program seviyesi (acoustics.js; geçersizse kendi tahminimiz). */
export function sourceLevel(o, model) {
  let L = NaN;
  try { L = acoustics.speakerSourceLevel?.(o, model); } catch (e) { L = NaN; }
  if (!Number.isFinite(L) || L <= 0) {
    L = (model.spl || 120) - 10 + (+o.level || 0);
    if (model.lineArray || model.body?.shape === 'linearray') L += 10 * Math.log10(Math.max(1, o.boxes ?? 6));
  }
  return L;
}

const COLORS = { top: 0x4da3ff, sub: 0xff4d8d, monitor: 0xffb648, la: 0x3ecf8e, fill: 0xa38bff };
function speakerClass(model) {
  const s = model.body?.shape;
  if (model.sub || s === 'sub') return 'sub';
  if (s === 'monitor') return 'monitor';
  if (s === 'linearray' || model.lineArray) return 'la';
  if (s === 'ceiling' || s === 'column') return 'fill';
  return 'top';
}

const geoCache = new Map();
/** Küresel kesit kapsama geometrisi (birim yarıçap, +Z ekseni). */
function sectorGeometry(hDeg, vDeg) {
  const key = hDeg.toFixed(0) + '|' + vDeg.toFixed(0);
  if (geoCache.has(key)) return geoCache.get(key);
  const H = Math.min(85, hDeg / 2) * Math.PI / 180, V = Math.min(85, vDeg / 2) * Math.PI / 180;
  const nu = 16, nv = 8, pos = [0, 0, 0], idx = [];
  const dir = (u, v) => [Math.sin(u) * Math.cos(v), Math.sin(v), Math.cos(u) * Math.cos(v)];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pos.push(...dir(-H + 2 * H * i / nu, -V + 2 * V * j / nv));
  const id = (i, j) => 1 + j * (nu + 1) + i;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) idx.push(id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i, j + 1));
  for (let i = 0; i < nu; i++) { idx.push(0, id(i + 1, 0), id(i, 0)); idx.push(0, id(i, nv), id(i + 1, nv)); }
  for (let j = 0; j < nv; j++) { idx.push(0, id(0, j), id(0, j + 1)); idx.push(0, id(nu, j + 1), id(nu, j)); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  // kenar çizgileri: tepe → köşeler + uzak kenar
  const lp = [];
  const C = [[0, 0], [nu, 0], [nu, nv], [0, nv]];
  for (const [i, j] of C) lp.push(0, 0, 0, pos[id(i, j) * 3], pos[id(i, j) * 3 + 1], pos[id(i, j) * 3 + 2]);
  const edge = (i0, j0, i1, j1) => lp.push(pos[id(i0, j0) * 3], pos[id(i0, j0) * 3 + 1], pos[id(i0, j0) * 3 + 2], pos[id(i1, j1) * 3], pos[id(i1, j1) * 3 + 1], pos[id(i1, j1) * 3 + 2]);
  for (let i = 0; i < nu; i++) { edge(i, 0, i + 1, 0); edge(i, nv, i + 1, nv); edge(i, nv >> 1, i + 1, nv >> 1); }
  for (let j = 0; j < nv; j++) { edge(0, j, 0, j + 1); edge(nu, j, nu, j + 1); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  const r = { mesh: markShared(g), lines: markShared(lg) };
  geoCache.set(key, r);
  return r;
}
function omniGeometry(hemi) {
  const key = hemi ? 'hemi' : 'sphere';
  if (geoCache.has(key)) return geoCache.get(key);
  const g = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, hemi ? Math.PI / 2 : Math.PI);
  const lg = new THREE.EdgesGeometry(new THREE.SphereGeometry(1, 12, 4, 0, Math.PI * 2, 0, hemi ? Math.PI / 2 : Math.PI), 1);
  const r = { mesh: markShared(g), lines: markShared(lg) };
  geoCache.set(key, r);
  return r;
}
const matCache = new Map();
function covMats(cls) {
  if (!matCache.has(cls)) {
    const c = COLORS[cls];
    matCache.set(cls, {
      fill: markShared(new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.055, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false })),
      line: markShared(new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false, fog: false })),
    });
  }
  return matCache.get(cls);
}
const noRaycast = () => {};

/**
 * Hoparlör kapsama nesnesi (hoparlör grubunun çocuğu; yerel uzayda).
 * worldBottom: kabinin zemine yakınlığı (subwoofer yarım küre kararı).
 */
export function buildCoverage(model, o, B) {
  const cls = speakerClass(model), mats = covMats(cls);
  const L = Math.max(1, Math.min(25, Math.pow(10, (sourceLevel(o, model) - 85) / 20)));
  const g = new THREE.Group(); g.name = 'kapsama';
  let geo;
  if (cls === 'sub' || (model.hDisp || 0) >= 300) {
    const nearFloor = (o.pos?.[1] ?? 0) < 1.2;
    geo = omniGeometry(nearFloor);
    if (nearFloor) g.position.y = -(o.pos?.[1] ?? 0); // yarım küre zeminde
    g.userData.omni = true;
  } else {
    let v = model.vDisp || 60, tilt = 0;
    if (B?.lineArray) { const sp = B.lineArray.splay * 180 / Math.PI; v = (model.vDisp || 10) + (B.lineArray.n - 1) * sp; tilt = (B.lineArray.n - 1) * B.lineArray.splay / 2; }
    geo = sectorGeometry(model.hDisp || 90, v);
    g.rotation.x = tilt;
  }
  const m = new THREE.Mesh(geo.mesh, mats.fill), l = new THREE.LineSegments(geo.lines, mats.line);
  m.raycast = noRaycast; l.raycast = noRaycast;
  m.renderOrder = 2; l.renderOrder = 2;
  g.add(m, l);
  g.scale.setScalar(L);
  g.userData.range = L;
  return g;
}

// ---------------------------------------------------------------------
// SPL ısı haritası
// ---------------------------------------------------------------------
export class SplMap {
  constructor(scene, legendEl) {
    this.legend = legendEl;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }));
    this.mesh.rotation.x = -Math.PI / 2; this.mesh.visible = false; this.mesh.renderOrder = 3;
    this.mesh.raycast = noRaycast;
    scene.add(this.mesh);
    this.tex = null; this.timer = 0; this.result = null; this.enabled = false; this.height = 1.2;
    this._c = [0, 0, 0, 0];
    this.renderLegend();
  }
  renderLegend() {
    if (!this.legend) return;
    const grad = STOPS.map(([d, c]) => `rgb(${(c[0] * 255) | 0},${(c[1] * 255) | 0},${(c[2] * 255) | 0}) ${((d - SPL_MIN) / (SPL_MAX - SPL_MIN) * 100).toFixed(0)}%`).join(',');
    this.legend.innerHTML = `<div class="sk-lg-title">Ses basıncı (SPL) <span class="sk-lg-h"></span></div>
      <div class="sk-lg-bar" style="background:linear-gradient(90deg,${grad})"></div>
      <div class="sk-lg-labels">${STOPS.map(s => `<span>${s[0]}</span>`).join('')}</div>
      <div class="sk-lg-unit">dB SPL · &lt;70 dB şeffaf</div>`;
  }
  setEnabled(on, height) {
    this.enabled = !!on; this.height = +height || 1.2;
    if (this.legend) {
      this.legend.hidden = !this.enabled;
      const hEl = this.legend.querySelector('.sk-lg-h'); if (hEl) hEl.textContent = `· ${this.height.toFixed(1)} m`;
    }
    if (!this.enabled) { this.mesh.visible = false; clearTimeout(this.timer); }
  }
  /** Gecikmeli yeniden hesap (ağır olabilir). */
  schedule(project, getModel, delay = 220) {
    if (!this.enabled) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.compute(project(), getModel), delay);
  }
  compute(project, getModel) {
    if (!this.enabled || !project) return;
    let r = null;
    try { r = acoustics.computeSPL(project, getModel, { cell: 0.5, height: this.height }); } catch (e) { console.error('SPL hesabı', e); r = null; }
    this.result = r;
    if (!r || !r.nx || !r.nz || !r.data || r.data.length < r.nx * r.nz) { this.mesh.visible = false; return; }
    const { nx, nz, cell } = r;
    if (!this.tex || this.tex.image.width !== nx || this.tex.image.height !== nz) {
      this.tex?.dispose();
      this.tex = new THREE.DataTexture(new Uint8Array(nx * nz * 4), nx, nz, THREE.RGBAFormat);
      this.tex.magFilter = THREE.LinearFilter; this.tex.minFilter = THREE.LinearFilter;
      this.tex.colorSpace = THREE.SRGBColorSpace;
      this.mesh.material.map = this.tex; this.mesh.material.needsUpdate = true;
    }
    const px = this.tex.image.data, c = this._c;
    for (let j = 0; j < nz; j++) {
      const row = nz - 1 - j; // doku satırı 0 = +z kenarı
      for (let i = 0; i < nx; i++) {
        splColor(r.data[j * nx + i], c);
        const k = (row * nx + i) * 4;
        px[k] = c[0] * 255; px[k + 1] = c[1] * 255; px[k + 2] = c[2] * 255; px[k + 3] = c[3] * 235;
      }
    }
    this.tex.needsUpdate = true;
    // x0/z0: hücre köşesi mi merkezi mi? Alan kenarına yakınsa köşe kabul edilir.
    const area = project.area || {}, W = +area.width || nx * cell, D = +area.depth || nz * cell;
    const cornerX = Math.abs(r.x0 + W / 2) < cell * 0.3 || Math.abs(r.x0 - (-nx * cell / 2)) < cell * 0.3;
    const cornerZ = Math.abs(r.z0 + D / 2) < cell * 0.3 || Math.abs(r.z0 - (-nz * cell / 2)) < cell * 0.3;
    const sx0 = cornerX ? r.x0 + cell / 2 : r.x0, sz0 = cornerZ ? r.z0 + cell / 2 : r.z0;
    this.mesh.scale.set(nx * cell, nz * cell, 1);
    this.mesh.position.set(sx0 - cell / 2 + nx * cell / 2, this.height, sz0 - cell / 2 + nz * cell / 2);
    this.mesh.visible = true;
  }
}
