// scene/bodies.js — armatür, hoparlör ve dekor gövdelerinin kodla üretilen (prosedürel) modelleri.
// Geometriler parça parça kurulur, malzemeye göre birleştirilir ve (şekil+boyut) anahtarıyla önbelleklenir:
// aynı modelden 80 sandalye = 80 Mesh ama tek geometri + tek malzeme.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { grilleTexture, cellsTexture, danceTexture, repeated } from './textures.js';
import { markShared, bodySize } from './util.js';

const HALF_PI = Math.PI / 2;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0), _dir = new THREE.Vector3();

// ---------------------------------------------------------------------
// Malzemeler (paylaşılan)
// ---------------------------------------------------------------------
const matCache = new Map();
function std(key, opts) {
  if (!matCache.has(key)) matCache.set(key, markShared(new THREE.MeshStandardMaterial(opts)));
  return matCache.get(key);
}
let screenMat = null;
export function getScreenMaterial() {
  if (!screenMat) {
    screenMat = markShared(new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uLevel: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uTime; uniform float uLevel; varying vec2 vUv;
        void main(){
          float t = uTime * 0.12;
          vec3 a = vec3(0.10,0.18,0.55), b = vec3(0.55,0.10,0.45), c = vec3(0.05,0.35,0.50);
          float k = 0.5 + 0.5 * sin(vUv.x * 3.0 + t * 2.0 + sin(vUv.y * 2.0 + t) * 1.5);
          float k2 = 0.5 + 0.5 * sin(vUv.y * 4.0 - t * 1.6 + vUv.x * 1.3);
          vec3 col = mix(mix(a, b, k), c, k2 * 0.6);
          vec2 px = fract(vUv * vec2(160.0, 90.0));
          float grid = smoothstep(0.0, 0.12, px.x) * smoothstep(0.0, 0.12, px.y) * 0.25 + 0.75;
          float vig = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x) * smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
          gl_FragColor = vec4(col * grid * (0.55 + 0.45 * vig) * uLevel, 1.0);
        }`,
    }));
  }
  return screenMat;
}

function colorMat(color, rough = 0.75, metal = 0, mul = 1) {
  const c = new THREE.Color(color || '#888888');
  if (mul !== 1) c.multiplyScalar(mul);
  const key = 'c|' + c.getHexString() + '|' + rough + '|' + metal;
  return std(key, { color: c, roughness: rough, metalness: metal });
}

/** Malzeme anahtarını gerçek malzemeye çevirir. color = nesne / model rengi. */
function resolveMat(key, color) {
  switch (key) {
    case 'housing': return std(key, { color: 0x2b2d34, roughness: 0.38, metalness: 0.25 });
    case 'housingW': return std(key, { color: 0xe4e4e2, roughness: 0.5, metalness: 0.1 });
    case 'metal': return std(key, { color: 0xc2c6cc, roughness: 0.32, metalness: 0.35 });
    case 'chrome': return std(key, { color: 0x9aa0a8, roughness: 0.18, metalness: 0.6 });
    case 'rubber': return std(key, { color: 0x0c0c0e, roughness: 0.85 });
    case 'black': return std(key, { color: 0x111114, roughness: 0.6 });
    case 'cab': return std(key, { color: 0x232326, roughness: 0.7 });
    case 'reflector': return std(key, { color: 0x6c7078, roughness: 0.15, metalness: 0.8 });
    case 'skin': return std(key, { color: 0xc89a78, roughness: 0.7 });
    case 'hair': return std(key, { color: 0x2a1d14, roughness: 0.8 });
    case 'leaf': return std(key, { color: 0x2f6a2c, roughness: 0.8 });
    case 'leaf2': return std(key, { color: 0x3f8a36, roughness: 0.8 });
    case 'pot': return std(key, { color: 0x8a5a3a, roughness: 0.8 });
    case 'skirt': return std(key, { color: 0x0e0e10, roughness: 0.95 });
    case 'glass': return std(key, { color: 0x2a3036, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.6 });
    case 'marble': return std(key, { color: 0xdedbd5, roughness: 0.25 });
    case 'gold': return std(key, { color: 0xc9a24a, roughness: 0.35, metalness: 0.6 });
    case 'flower': return std(key, { color: 0xf2d6dc, roughness: 0.8 });
    case 'emisMag': if (!matCache.has(key)) matCache.set(key, markShared(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.1, 0.6) }))); return matCache.get(key);
    case 'emisBlue': if (!matCache.has(key)) matCache.set(key, markShared(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.6, 1.6) }))); return matCache.get(key);
    case 'screen': return getScreenMaterial();
    case 'c': return colorMat(color, 0.75);
    case 'cGloss': return colorMat(color, 0.3);
    case 'cDark': return colorMat(color, 0.8, 0, 0.55);
    case 'cMetal': return colorMat(color, 0.35, 0.5);
    default:
      if (key.startsWith('grille:')) return std(key, { map: grilleTexture(key.slice(7)), roughness: 0.85, color: 0xffffff });
      if (key.startsWith('dance:')) {
        const [, rx, ry] = key.split(':');
        return std(key, { map: repeated(danceTexture(), +rx, +ry), roughness: 0.18, metalness: 0.1 });
      }
      return std('housing', { color: 0x1c1d22, roughness: 0.42, metalness: 0.55 });
  }
}

// ---------------------------------------------------------------------
// Parça listesi → malzeme başına birleştirilmiş geometri
// ---------------------------------------------------------------------
const prim = new Map();
function P(key, fn) { if (!prim.has(key)) prim.set(key, fn()); return prim.get(key); }
const box = () => P('box', () => new THREE.BoxGeometry(1, 1, 1));
const cylG = (rt, rb, seg = 20, open = false) => P(`cyl${rt}|${rb}|${seg}|${open}`, () => new THREE.CylinderGeometry(rt, rb, 1, seg, 1, open));
const sph = (seg = 16) => P('sph' + seg, () => new THREE.SphereGeometry(1, seg, Math.max(6, seg >> 1)));
const ico = () => P('ico', () => new THREE.IcosahedronGeometry(1, 1));
const plane = () => P('plane', () => new THREE.PlaneGeometry(1, 1));
const circ = (seg = 24) => P('circ' + seg, () => new THREE.CircleGeometry(1, seg));

class Parts {
  constructor() { this.nodes = new Map(); }
  _list(node, mat) {
    if (!this.nodes.has(node)) this.nodes.set(node, new Map());
    const m = this.nodes.get(node);
    if (!m.has(mat)) m.set(mat, []);
    return m.get(mat);
  }
  /** Geometriyi dönüştürüp ekler. r = [rx,ry,rz] radyan ('XYZ'), s = ölçek. */
  add(mat, geo, x = 0, y = 0, z = 0, r = null, s = null, node = 'root') {
    const g = geo.clone();
    _e.set(r ? r[0] : 0, r ? r[1] : 0, r ? r[2] : 0, 'XYZ'); _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, s ? _s.set(s[0], s[1], s[2]) : _s.set(1, 1, 1));
    g.applyMatrix4(_m);
    this._list(node, mat).push(g);
    return this;
  }
  box(mat, w, h, d, x, y, z, r, node) { return this.add(mat, box(), x, y, z, r, [w, h, d], node); }
  cyl(mat, rTop, rBot, h, x, y, z, r, node, seg = 20) {
    const m = Math.max(rTop, rBot) || 1;
    return this.add(mat, cylG(+(rTop / m).toFixed(3), +(rBot / m).toFixed(3), seg), x, y, z, r, [m, h, m], node);
  }
  /** a→b arası boru. */
  tube(mat, a, b, rad, seg = 6, node) {
    _dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = _dir.length(); if (len < 1e-5) return this;
    _dir.divideScalar(len);
    const g = cylG(1, 1, seg, true).clone();
    _q.setFromUnitVectors(_up, _dir);
    _m.compose(_p.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _q, _s.set(rad, len, rad));
    g.applyMatrix4(_m);
    this._list(node || 'root', mat).push(g);
    return this;
  }
  /** −Y yönüne bakan disk (lens). */
  discDown(mat, r, x, y, z, node, seg = 24) { return this.add(mat, circ(seg), x, y, z, [HALF_PI, 0, 0], [r, r, 1], node); }
  /** +Z yönüne bakan dikdörtgen. */
  quadFront(mat, w, h, x, y, z, node) { return this.add(mat, plane(), x, y, z, null, [w, h, 1], node); }
  build() {
    const out = new Map();
    for (const [node, mats] of this.nodes) {
      const m2 = new Map();
      for (const [mat, list] of mats) {
        const anyNonIdx = list.some(g => !g.index);
        const arr = anyNonIdx ? list.map(g => (g.index ? g.toNonIndexed() : g)) : list;
        for (const g of arr) { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); }
        const merged = arr.length === 1 ? arr[0] : mergeGeometries(arr, false);
        merged.computeBoundingSphere(); merged.computeBoundingBox();
        m2.set(mat, markShared(merged));
      }
      out.set(node, m2);
    }
    return out;
  }
}

// ---------------------------------------------------------------------
// Işık gövdeleri (ışın ekseni yerel −Y, gövde merkezi orijinde)
// ---------------------------------------------------------------------
function staticYoke(p, w, h, d, r) {
  const t = 0.012, x = r + t * 1.5, top = h * 0.5 + 0.02;
  p.box('housing', t, top + 0.02, 0.035, x, top / 2 - 0.01, 0);
  p.box('housing', t, top + 0.02, 0.035, -x, top / 2 - 0.01, 0);
  p.box('housing', x * 2 + t, t, 0.035, 0, top, 0);
  p.cyl('chrome', 0.022, 0.022, 0.05, 0, top + 0.03, 0, null, 'root', 10);
  p.cyl('housing', 0.018, 0.018, 0.02, x + 0.012, 0, 0, [0, 0, HALF_PI], 'root', 10);
  p.cyl('housing', 0.018, 0.018, 0.02, -x - 0.012, 0, 0, [0, 0, HALF_PI], 'root', 10);
}

function lightTemplate(model) {
  const shape = model.body?.shape || 'box';
  const [w, h, d] = bodySize(model, null);
  const p = new Parts(), L = new Parts();     // L: lens parçaları (nesneye özel malzeme)
  const T = { beam: null, glow: 0.2, yoke: null, head: null, lensMap: null, nozzle: null, aperture: null };
  const lensDown = (r, x, y, z, node = 'root') => { L.discDown('lens', r, x, y - 0.002, z, node); };
  switch (shape) {
    case 'par': case 'cylinder': case 'fresnel': {
      const r = Math.min(w, d) / 2 * 0.92;
      p.cyl('housing', r * 0.96, r * 1.02, h * 0.78, 0, -h * 0.05, 0);
      p.cyl('housing', r * 0.6, r * 0.96, h * 0.12, 0, h * 0.4, 0);
      p.cyl('reflector', r * 1.06, r * 1.06, 0.018, 0, -h * 0.44 + 0.009, 0, null, 'root', 24);
      if (shape === 'fresnel') {
        for (let i = 0; i < 4; i++) {
          const a = i * HALF_PI, bw = r * 1.7, bl = r * 0.9;
          const cx = Math.cos(a) * (r + bl * 0.22), cz = Math.sin(a) * (r + bl * 0.22);
          p.box('housing', bw, bl, 0.006, cx, -h * 0.44 - bl * 0.42, cz, [i % 2 ? 0 : 0, -a + HALF_PI, 0.0], 'root');
        }
      }
      if (shape !== 'cylinder') staticYoke(p, w, h, d, r);
      lensDown(r * 0.86, 0, -h * 0.44, 0);
      T.beam = { node: 'root', pos: [0, -h * 0.45, 0], r0x: r * 0.8, r0z: r * 0.8 };
      T.glow = r * 2.2;
      break;
    }
    case 'movinghead': {
      const bh = h * 0.2, tw = w * 0.12, armH = h * 0.52;
      p.box('housing', w, bh, d, 0, h / 2 - bh / 2, 0);
      p.box('black', w * 0.3, bh * 0.4, 0.004, 0, h / 2 - bh / 2, d / 2 + 0.002);
      p.box('emisBlue', w * 0.16, bh * 0.22, 0.003, 0, h / 2 - bh / 2, d / 2 + 0.005);
      const yokeY = h / 2 - bh;
      p.cyl('housing', w * 0.18, w * 0.18, h * 0.03, 0, -h * 0.015, 0, null, 'yoke', 16);
      p.box('housing', w * 0.92, h * 0.05, d * 0.42, 0, -h * 0.045, 0, null, 'yoke');
      p.box('housing', tw, armH, d * 0.4, w * 0.46 - tw / 2, -armH / 2 - h * 0.03, 0, null, 'yoke');
      p.box('housing', tw, armH, d * 0.4, -(w * 0.46 - tw / 2), -armH / 2 - h * 0.03, 0, null, 'yoke');
      const headY = -h * 0.43, hr = Math.min(w * 0.92 - 2 * tw - 0.02, d) / 2, hl = h * 0.42;
      const wash = model.lightType === 'wash';
      p.cyl('housing', hr * 0.78, hr, hl, 0, 0, 0, null, 'head', 20);
      p.cyl('housing', hr * 0.5, hr * 0.78, hl * 0.12, 0, hl * 0.56, 0, null, 'head', 16);
      p.cyl('chrome', hr * 0.3, hr * 0.3, w * 0.92 - 2 * tw, 0, 0, 0, [0, 0, HALF_PI], 'head', 12);
      p.cyl('reflector', hr * 1.01, hr * 1.01, 0.014, 0, -hl / 2 + 0.007, 0, null, 'head', 24);
      lensDown(hr * (wash ? 0.9 : 0.62), 0, -hl / 2, 0, 'head');
      T.yoke = [0, yokeY, 0]; T.head = [0, headY, 0];
      T.beam = { node: 'head', pos: [0, -hl / 2 - 0.004, 0], r0x: hr * (wash ? 0.8 : 0.5), r0z: hr * (wash ? 0.8 : 0.5) };
      T.glow = hr * (wash ? 2.6 : 2.0);
      break;
    }
    case 'bar': case 'strip': {
      const seg = Math.max(1, Math.round(model.segments || (shape === 'strip' ? w / 0.1 : 8)));
      p.box(shape === 'strip' ? 'housingW' : 'housing', w, h, d, 0, 0, 0);
      if (shape === 'bar') {
        p.box('housing', 0.04, 0.03, d * 0.8, w * 0.3, h / 2 + 0.015, 0);
        p.box('housing', 0.04, 0.03, d * 0.8, -w * 0.3, h / 2 + 0.015, 0);
      }
      const lw = w * (shape === 'strip' ? 0.98 : 0.96), ld = d * (shape === 'strip' ? 0.7 : 0.62);
      const g = new THREE.PlaneGeometry(lw, ld);
      const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * seg);
      L.add('lens', g, 0, -h / 2 - 0.002, 0, [HALF_PI, 0, 0]);
      T.lensMap = 'cells';
      T.beam = { node: 'root', pos: [0, -h / 2 - 0.003, 0], r0x: lw * 0.48, r0z: ld * 0.4 };
      T.glow = Math.min(lw, 0.5) * 0.9;
      T.glowStretch = lw / Math.max(0.05, Math.min(lw, 0.5));
      break;
    }
    case 'blinder': {
      const n = Math.max(1, Math.round(w / Math.max(0.05, d)));
      p.box('housing', w, h, d, 0, 0, 0);
      const cell = w / n, r = Math.min(cell, d) * 0.4;
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5) * cell - w / 2;
        p.cyl('reflector', r * 1.15, r * 1.15, 0.012, x, -h / 2 - 0.004, 0, null, 'root', 20);
        lensDown(r, x, -h / 2 - 0.011, 0);
      }
      staticYoke(p, w, h, d, w / 2);
      T.beam = { node: 'root', pos: [0, -h / 2 - 0.012, 0], r0x: w * 0.42, r0z: r };
      T.glow = Math.min(w, d) * 1.6; T.glowStretch = Math.max(1, n * 0.8);
      break;
    }
    case 'strobe': {
      p.box('housing', w, h, d, 0, 0, 0);
      p.box('reflector', w * 0.9, 0.01, d * 0.7, 0, -h / 2 - 0.004, 0);
      L.add('lens', plane(), 0, -h / 2 - 0.011, 0, [HALF_PI, 0, 0], [w * 0.84, d * 0.5, 1]);
      staticYoke(p, w, h, d, w / 2);
      T.beam = { node: 'root', pos: [0, -h / 2 - 0.012, 0], r0x: w * 0.4, r0z: d * 0.24 };
      T.glow = Math.min(w, d) * 2; T.glowStretch = w / d;
      break;
    }
    case 'laser': {
      p.box('housing', w, h, d, 0, 0, 0);
      p.box('black', w * 0.5, 0.004, d * 0.3, 0, -h / 2 - 0.002, -d * 0.1);
      L.add('lens', plane(), 0, -h / 2 - 0.004, d * 0.32, [HALF_PI, 0, 0], [0.04, 0.025, 1]);
      p.box('housing', w * 0.8, 0.012, 0.03, 0, h / 2 + 0.006, 0);
      T.beam = null; T.aperture = [0, -h / 2 - 0.005, d * 0.32];
      T.glow = 0.12;
      break;
    }
    case 'downlight': {
      const r = Math.min(w, d) / 2;
      p.cyl('housingW', r, r, 0.012, 0, -h / 2 + 0.006, 0, null, 'root', 28);
      p.cyl('housing', r * 0.8, r * 0.8, h * 0.9, 0, h * 0.05, 0, null, 'root', 20);
      p.cyl('reflector', r * 0.78, r * 0.55, 0.03, 0, -h / 2 + 0.02, 0, null, 'root', 24);
      lensDown(r * 0.5, 0, -h / 2 + 0.004, 0);
      T.beam = { node: 'root', pos: [0, -h / 2, 0], r0x: r * 0.45, r0z: r * 0.45 };
      T.glow = r * 1.8;
      break;
    }
    case 'hazer': {
      p.box('housing', w, h * 0.85, d, 0, -h * 0.075, 0);
      p.box('housing', w * 0.08, h * 0.15, d * 0.08, w * 0.35, h * 0.425, 0);
      p.box('housing', w * 0.08, h * 0.15, d * 0.08, -w * 0.35, h * 0.425, 0);
      p.box('chrome', w * 0.78, 0.02, 0.02, 0, h * 0.5, 0);
      p.cyl('chrome', 0.025, 0.03, 0.08, 0, h * 0.05, d / 2 + 0.04, [HALF_PI, 0, 0], 'root', 12);
      p.box('emisBlue', w * 0.12, h * 0.08, 0.004, w * 0.3, -h * 0.15, d / 2 + 0.002);
      T.nozzle = [0, h * 0.05, d / 2 + 0.09];
      T.glow = 0;
      break;
    }
    case 'profile': {
      const br = Math.min(w, d) * 0.3;
      p.cyl('housing', br, br * 1.05, h * 0.55, 0, -h * 0.225, 0);
      p.box('housing', w * 0.9, h * 0.42, d * 0.9, 0, h * 0.29, 0);
      p.cyl('reflector', br * 1.08, br * 1.08, 0.016, 0, -h / 2 + 0.008, 0, null, 'root', 20);
      staticYoke(p, w, h * 0.6, d, w * 0.47);
      lensDown(br * 0.88, 0, -h / 2, 0);
      T.beam = { node: 'root', pos: [0, -h / 2 - 0.003, 0], r0x: br * 0.7, r0z: br * 0.7 };
      T.glow = br * 2.2;
      break;
    }
    default: { // 'box' ve bilinmeyenler
      p.box('housing', w, h, d, 0, 0, 0);
      const r = Math.min(w, d) * 0.35;
      p.cyl('reflector', r * 1.1, r * 1.1, 0.01, 0, -h / 2 - 0.004, 0, null, 'root', 20);
      lensDown(r, 0, -h / 2 - 0.009, 0);
      T.beam = { node: 'root', pos: [0, -h / 2 - 0.01, 0], r0x: r * 0.85, r0z: r * 0.85 };
      T.glow = r * 2.2;
    }
  }
  T.parts = p.build();
  T.lens = L.nodes.size ? L.build() : null;
  return T;
}

// ---------------------------------------------------------------------
// Hoparlör gövdeleri (akustik eksen yerel +Z, gövde merkezi orijinde)
// ---------------------------------------------------------------------
function cabinet(p, w, h, d, grille, x = 0, y = 0, z = 0, rx = 0) {
  if (!rx) {
    p.box('cab', w, h, d, x, y, z);
    p.quadFront('grille:' + grille, w * 0.97, h * 0.95, x, y, z + d / 2 + 0.002);
    return;
  }
  // eğik kabin (line array): önce yerel, sonra dönüş
  const c = Math.cos(rx), s = Math.sin(rx);
  p.add('cab', box(), x, y, z, [rx, 0, 0], [w, h, d]);
  const fy = y - s * (d / 2 + 0.002), fz = z + c * (d / 2 + 0.002);
  p.add('grille:' + grille, plane(), x, fy, fz, [rx, 0, 0], [w * 0.97, h * 0.92, 1]);
}

function speakerTemplate(model, o) {
  const shape = model.body?.shape || 'box';
  const [w, h, d] = bodySize(model, null);
  const p = new Parts();
  const T = { lineArray: null };
  switch (shape) {
    case 'sub': cabinet(p, w, h, d, 'sub'); p.box('rubber', w * 0.9, 0.02, d * 0.9, 0, -h / 2 - 0.01, 0); break;
    case 'column': cabinet(p, w, h, d, 'column'); break;
    case 'monitor': {
      // kama: arka yüzü eğimli kabin
      p.box('cab', w, h, d * 0.55, 0, 0, d * 0.2);
      p.add('cab', box(), 0, -h * 0.1, -d * 0.2, [-0.5, 0, 0], [w * 0.999, h * 0.85, d * 0.45]);
      p.quadFront('grille:monitor', w * 0.97, h * 0.95, 0, 0, d * 0.475 + 0.002);
      break;
    }
    case 'ceiling': {
      const r = Math.min(w, h) / 2;
      p.cyl('housingW', r, r, d, 0, 0, 0, [HALF_PI, 0, 0], 'root', 28);
      p.cyl('housingW', r * 1.06, r * 1.06, 0.012, 0, 0, d / 2 - 0.006, [HALF_PI, 0, 0], 'root', 28);
      p.add('grille:ceiling', circ(28), 0, 0, d / 2 + 0.002, null, [r * 0.96, r * 0.96, 1]);
      break;
    }
    case 'linearray': {
      const n = Math.max(1, Math.min(24, Math.round(o?.boxes ?? 6)));
      const splay = (o?.splay ?? 2) * Math.PI / 180;
      // menteşe ön üst kenarda; kabin i: açı = i·splay
      let px = 0, py = 0, pz = 0; const cabs = [];
      for (let i = 0; i < n; i++) {
        const a = i * splay, c = Math.cos(a), s = Math.sin(a);
        // merkez = pivot + R(a)·(0, −h/2, −d/2) ; R: x ekseni etrafında
        const cy = py + (-h / 2) * c - (-d / 2) * s, cz = pz + (-h / 2) * s + (-d / 2) * c;
        cabs.push([cy, cz, a]);
        py = py + (-h) * c; pz = pz + (-h) * s;
      }
      const midY = (0 + py) / 2, midZ = (cabs[0][1] + cabs[n - 1][1]) / 2;
      for (const [cy, cz, a] of cabs) cabinet(p, w, h, d, 'la', 0, cy - midY, cz - midZ, a);
      p.box('metal', w * 1.08, 0.05, d * 1.05, 0, -midY + 0.03, -d / 2 - midZ);
      p.box('metal', 0.04, 0.12, 0.04, w * 0.4, -midY + 0.1, -d / 2 - midZ);
      p.box('metal', 0.04, 0.12, 0.04, -w * 0.4, -midY + 0.1, -d / 2 - midZ);
      T.lineArray = { n, splay, top: -midY + 0.06 };
      break;
    }
    default: {
      cabinet(p, w, h, d, 'box');
      p.box('black', w * 0.3, 0.02, 0.03, 0, h / 2 + 0.01, 0);
    }
  }
  T.parts = p.build();
  return T;
}

// ---------------------------------------------------------------------
// Dekor gövdeleri (pos = alt orta, size = [w,h,d])
// ---------------------------------------------------------------------
function trussLattice(p, L, a, b, axis, mat = 'metal') {
  // axis 'x': uzunluk boyunca x; kesit (a: y, b: z). axis 'y': dikey; kesit (a: x, b: z)
  const cr = 0.024, dr = 0.009;
  const ha = a / 2 - cr, hb = b / 2 - cr;
  const P3 = (u, va, vb) => axis === 'x' ? [u, va + a / 2, vb] : [va, u, vb];
  const corners = [[-ha, -hb], [ha, -hb], [ha, hb], [-ha, hb]];
  const u0 = axis === 'x' ? -L / 2 : 0, u1 = axis === 'x' ? L / 2 : L;
  for (const [va, vb] of corners) p.tube(mat, P3(u0, va, vb), P3(u1, va, vb), cr, 8);
  const bays = Math.max(1, Math.round(L / 0.5)), step = (u1 - u0) / bays;
  for (let i = 0; i < bays; i++) {
    const s0 = u0 + i * step, s1 = s0 + step, flip = i % 2 === 0;
    for (let f = 0; f < 4; f++) {
      const c0 = corners[f], c1 = corners[(f + 1) % 4];
      const A = flip ? c0 : c1, B = flip ? c1 : c0;
      p.tube(mat, P3(s0, A[0], A[1]), P3(s1, B[0], B[1]), dr, 5);
    }
  }
  // uç çerçeveleri
  for (const u of [u0 + 0.01, u1 - 0.01]) for (let f = 0; f < 4; f++) {
    const c0 = corners[f], c1 = corners[(f + 1) % 4];
    p.tube(mat, P3(u, c0[0], c0[1]), P3(u, c1[0], c1[1]), dr * 1.4, 5);
  }
}

function propTemplate(model, size) {
  const shape = model.body?.shape || 'box';
  const [w, h, d] = size;
  const p = new Parts();
  const T = { platform: false };
  switch (shape) {
    case 'cylinder': p.add('c', cylG(1, 1, 28), 0, h / 2, 0, null, [w / 2, h, d / 2]); break;
    case 'truss': trussLattice(p, w, h, d, 'x'); break;
    case 'tower':
      trussLattice(p, h - 0.04, w, d, 'y');
      p.box('metal', w * 2.6, 0.012, d * 2.6, 0, 0.006, 0);
      p.box('metal', w * 1.05, 0.012, d * 1.05, 0, h - 0.006, 0);
      break;
    case 'stage': case 'dancefloor': {
      const deck = shape === 'dancefloor' ? `dance:${(w / 1).toFixed(2)}:${(d / 1).toFixed(2)}` : 'c';
      const top = Math.min(0.04, h * 0.5);
      if (shape === 'dancefloor') {
        // üst yüz dokulu, kenarlar metal
        p.box('chrome', w, h - 0.002, d, 0, (h - 0.002) / 2, 0);
        p.add(deck, plane(), 0, h + 0.0005, 0, [-HALF_PI, 0, 0], [w * 0.985, d * 0.985, 1]);
      } else {
        p.box('cDark', w, top, d, 0, h - top / 2, 0);
        p.add('c', plane(), 0, h + 0.0008, 0, [-HALF_PI, 0, 0], [w * 0.995, d * 0.995, 1]);
        if (h - top > 0.01) p.box('skirt', w - 0.01, h - top, d - 0.01, 0, (h - top) / 2, 0);
      }
      T.platform = true;
      break;
    }
    case 'table-round': {
      const r = w / 2;
      p.cyl('c', r + 0.02, r + 0.02, 0.03, 0, h - 0.015, 0, null, 'root', 36);
      p.add('c', cylG(1, 1.12, 36, true), 0, (h - 0.02) / 2 + 0.01, 0, null, [r + 0.02, h - 0.02, r + 0.02]);
      p.cyl('glass', 0.05, 0.035, 0.22, 0, h + 0.11, 0, null, 'root', 12);
      p.add('flower', ico(), 0, h + 0.27, 0, null, [0.12, 0.1, 0.12]);
      p.add('leaf', ico(), 0.06, h + 0.24, 0.03, null, [0.07, 0.05, 0.07]);
      p.cyl('gold', 0.025, 0.03, 0.06, 0.25, h + 0.03, 0.1, null, 'root', 10);
      break;
    }
    case 'table-rect': {
      const t = 0.04;
      p.box('c', w, t, d, 0, h - t / 2, 0);
      const lx = w / 2 - 0.06, lz = d / 2 - 0.06;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box('cDark', 0.045, h - t, 0.045, sx * lx, (h - t) / 2, sz * lz);
      break;
    }
    case 'chair': {
      const sh = h * 0.5, lr = 0.012;
      p.box('c', w, 0.05, d * 0.9, 0, sh, d * 0.05);
      p.add('c', box(), 0, sh + (h - sh) / 2 + 0.02, -d / 2 + 0.04, [-0.08, 0, 0], [w * 0.96, h - sh - 0.02, 0.04]);
      for (const sx of [-1, 1]) {
        p.tube('gold', [sx * (w / 2 - 0.03), 0, d / 2 - 0.04], [sx * (w / 2 - 0.03), sh, d / 2 - 0.04], lr, 8);
        p.tube('gold', [sx * (w / 2 - 0.03), 0, -d / 2 + 0.03], [sx * (w / 2 - 0.03), h, -d / 2 + 0.06], lr, 8);
      }
      break;
    }
    case 'person': {
      const s = h / 1.75, sw = w / 0.5;
      p.add('cDark', cylG(0.7, 1, 10), -0.09 * sw, 0.42 * s, 0, null, [0.075 * sw, 0.84 * s, 0.075]);
      p.add('cDark', cylG(0.7, 1, 10), 0.09 * sw, 0.42 * s, 0, null, [0.075 * sw, 0.84 * s, 0.075]);
      p.add('c', cylG(1, 0.82, 14), 0, 1.13 * s, 0, null, [0.2 * sw, 0.6 * s, 0.13]);
      p.add('c', sph(12), 0, 1.42 * s, 0, null, [0.2 * sw, 0.07 * s, 0.13]);
      p.add('c', cylG(0.8, 1, 8), -0.25 * sw, 1.12 * s, 0, [0, 0, 0.1], [0.05, 0.6 * s, 0.05]);
      p.add('c', cylG(0.8, 1, 8), 0.25 * sw, 1.12 * s, 0, [0, 0, -0.1], [0.05, 0.6 * s, 0.05]);
      p.add('skin', sph(14), 0, 1.6 * s, 0, null, [0.1 * s, 0.12 * s, 0.11 * s]);
      p.add('hair', sph(12), 0, 1.65 * s, -0.012, null, [0.104 * s, 0.09 * s, 0.11 * s]);
      p.add('skin', sph(8), -0.27 * sw, 0.8 * s, 0, null, [0.04, 0.05, 0.04]);
      p.add('skin', sph(8), 0.27 * sw, 0.8 * s, 0, null, [0.04, 0.05, 0.04]);
      break;
    }
    case 'column': {
      const r = Math.min(w, d) / 2;
      p.box('c', w * 1.25, 0.12, d * 1.25, 0, 0.06, 0);
      p.cyl('c', r * 1.08, r * 1.12, 0.08, 0, 0.16, 0, null, 'root', 24);
      p.cyl('c', r * 0.9, r, h - 0.42, 0, 0.2 + (h - 0.42) / 2, 0, null, 'root', 24);
      p.cyl('c', r * 1.15, r * 0.92, 0.1, 0, h - 0.17, 0, null, 'root', 24);
      p.box('c', w * 1.3, 0.12, d * 1.3, 0, h - 0.06, 0);
      break;
    }
    case 'bar': {
      p.box('c', w, h - 0.05, d * 0.78, 0, (h - 0.05) / 2, -d * 0.11);
      p.box('marble', w + 0.04, 0.05, d, 0, h - 0.025, 0);
      p.box('emisMag', w * 0.98, 0.015, 0.01, 0, 0.08, d * 0.28 + 0.006);
      p.tube('chrome', [-w / 2, 0.22, d * 0.36], [w / 2, 0.22, d * 0.36], 0.015, 8);
      break;
    }
    case 'screen': {
      const dd = Math.max(0.04, d);
      p.box('black', w, h, dd, 0, h / 2, 0);
      p.add('screen', plane(), 0, h / 2, dd / 2 + 0.002, null, [w * 0.985, h * 0.975, 1]);
      break;
    }
    case 'plant': {
      const pr = Math.min(w, d) * 0.28, ph = h * 0.22;
      p.cyl('pot', pr, pr * 0.75, ph, 0, ph / 2, 0, null, 'root', 16);
      const rr = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4, rad = (0.1 + rr() * 0.25) * w, y = ph + (0.15 + rr() * 0.75) * (h - ph);
        const sc = (0.18 + rr() * 0.14) * Math.max(w, 0.4);
        p.add(i % 2 ? 'leaf' : 'leaf2', ico(), Math.cos(a) * rad * 0.6, y, Math.sin(a) * rad * 0.6, null, [sc, sc * 1.15, sc]);
      }
      p.tube('pot', [0, ph, 0], [0, h * 0.6, 0], 0.02, 6);
      break;
    }
    case 'djbooth': {
      p.box('c', w, h - 0.04, d, 0, (h - 0.04) / 2, 0);
      p.box('black', w + 0.04, 0.04, d + 0.04, 0, h - 0.02, 0);
      p.box('emisMag', w * 0.96, 0.025, 0.006, 0, h * 0.82, d / 2 + 0.004);
      p.box('emisBlue', w * 0.96, 0.012, 0.006, 0, 0.06, d / 2 + 0.004);
      const deckW = Math.min(0.35, w * 0.25);
      for (const sx of [-1, 1]) {
        p.box('black', deckW, 0.05, 0.38, sx * w * 0.3, h + 0.025, -0.02);
        p.cyl('chrome', 0.13, 0.13, 0.01, sx * w * 0.3, h + 0.055, -0.02, null, 'root', 24);
      }
      p.box('black', 0.3, 0.08, 0.38, 0, h + 0.04, -0.02);
      p.box('cDark', 0.34, 0.02, 0.24, 0, h + 0.09, -d * 0.25);
      break;
    }
    case 'wall': p.box('c', w, h, d, 0, h / 2, 0); break;
    case 'sofa': {
      p.box('c', w, h * 0.45, d, 0, h * 0.225, 0);
      p.box('c', w, h * 0.55, d * 0.25, 0, h * 0.45 + h * 0.275, -d * 0.375);
      p.box('c', w * 0.08, h * 0.25, d, -w / 2 + w * 0.04, h * 0.575, 0);
      p.box('c', w * 0.08, h * 0.25, d, w / 2 - w * 0.04, h * 0.575, 0);
      p.box('cDark', w * 0.84, 0.08, d * 0.7, 0, h * 0.49, d * 0.1);
      break;
    }
    case 'door': {
      const fw = 0.07;
      p.box('cDark', fw, h, d, -w / 2 + fw / 2, h / 2, 0);
      p.box('cDark', fw, h, d, w / 2 - fw / 2, h / 2, 0);
      p.box('cDark', w, fw, d, 0, h - fw / 2, 0);
      p.box('c', w - 2 * fw, h - fw, d * 0.5, 0, (h - fw) / 2, 0);
      p.cyl('chrome', 0.01, 0.01, 0.12, w * 0.3, h * 0.48, d * 0.32, [0, 0, HALF_PI], 'root', 8);
      p.cyl('chrome', 0.01, 0.01, 0.12, w * 0.3, h * 0.48, -d * 0.32, [0, 0, HALF_PI], 'root', 8);
      break;
    }
    default: p.box('c', w, h, d, 0, h / 2, 0);
  }
  T.parts = p.build();
  return T;
}

// ---------------------------------------------------------------------
// Örnek oluşturma
// ---------------------------------------------------------------------
const tplCache = new Map();

/** Gövdenin yeniden kurulmasını gerektiren her şeyi içeren imza. */
export function bodySignature(model, o) {
  const b = model.body || {};
  let s = model.kind + '|' + (b.shape || 'box') + '|' + (b.size || []).join(',') + '|' + (model.lightType || '') + '|' + (model.segments || '');
  if (model.kind === 'prop') s += '|' + bodySize(model, o).map(v => v.toFixed(3)).join(',') + '|' + (o.color || model.color || '');
  if (model.body?.shape === 'linearray') s += '|' + (o.boxes ?? 6) + '|' + (o.splay ?? 2);
  return s;
}

function templateFor(model, o) {
  const key = bodySignature(model, o).replace(/\|#[0-9a-f]{6}$/i, '');
  let T = tplCache.get(key);
  if (!T) {
    T = model.kind === 'light' ? lightTemplate(model) : model.kind === 'speaker' ? speakerTemplate(model, o) : propTemplate(model, bodySize(model, o));
    tplCache.set(key, T);
    if (tplCache.size > 400) { const first = tplCache.keys().next().value; tplCache.delete(first); }
  }
  return T;
}

function meshesInto(node, partsMap, color) {
  if (!partsMap) return;
  for (const [mat, geo] of partsMap) {
    const m = new THREE.Mesh(geo, resolveMat(mat, color));
    node.add(m);
  }
}

/**
 * Model + nesne için gövde kurar.
 * Döner: { root, yoke, head, beamNode, lensMat, glowSize, glowStretch, beam:{r0x,r0z}|null, nozzle, aperture, platform, lineArray, box }
 */
export function buildBody(model, o) {
  const T = templateFor(model, o);
  const color = o.color || model.color || '#8a8f99';
  const root = new THREE.Group(); root.name = 'govde';
  const B = { root, yoke: null, head: null, beamNode: null, lensMat: null, glowSize: T.glow || 0, glowStretch: T.glowStretch || 1, beam: null, nozzle: null, aperture: null, platform: !!T.platform, lineArray: T.lineArray || null };
  const nodes = { root };
  if (T.yoke) {
    B.yoke = new THREE.Group(); B.yoke.position.fromArray(T.yoke); root.add(B.yoke); nodes.yoke = B.yoke;
    B.head = new THREE.Group(); B.head.position.fromArray(T.head); B.yoke.add(B.head); nodes.head = B.head;
  }
  if (T.parts) for (const [n, pm] of T.parts) meshesInto(nodes[n] || root, pm, color);
  if (T.lens) {
    B.lensMat = new THREE.MeshBasicMaterial({ color: 0x111111, toneMapped: true });
    if (T.lensMap === 'cells') B.lensMat.map = cellsTexture();
    for (const [n, pm] of T.lens) for (const [, geo] of pm) nodes[n].add(new THREE.Mesh(geo, B.lensMat));
  }
  if (T.beam) {
    B.beamNode = new THREE.Object3D(); B.beamNode.position.fromArray(T.beam.pos);
    (nodes[T.beam.node] || root).add(B.beamNode);
    B.beam = { r0x: T.beam.r0x, r0z: T.beam.r0z };
  }
  if (T.aperture) { B.beamNode = new THREE.Object3D(); B.beamNode.position.fromArray(T.aperture); root.add(B.beamNode); }
  if (T.nozzle) { B.nozzle = new THREE.Object3D(); B.nozzle.position.fromArray(T.nozzle); root.add(B.nozzle); }
  root.updateMatrixWorld(true);
  B.box = new THREE.Box3().setFromObject(root);
  if (B.box.isEmpty()) B.box.set(new THREE.Vector3(-0.2, -0.2, -0.2), new THREE.Vector3(0.2, 0.2, 0.2));
  return B;
}

/** Hoparlör sehpası (tripod) — dünya dikeyinde. h: zeminden kabin altına. */
export function standGeometry(h) {
  const key = 'stand|' + h.toFixed(2);
  let T = tplCache.get(key);
  if (!T) {
    const p = new Parts();
    const legH = Math.min(0.8, h * 0.45), spread = 0.45;
    p.tube('black', [0, 0.05, 0], [0, h, 0], 0.018, 10);
    p.tube('black', [0, h * 0.55, 0], [0, h * 0.55 + 0.1, 0], 0.024, 10);
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3;
      p.tube('black', [0, legH, 0], [Math.cos(a) * spread, 0.01, Math.sin(a) * spread], 0.012, 6);
      p.tube('black', [0, legH * 0.45, 0], [Math.cos(a) * spread * 0.55, legH * 0.45 * 0.45, Math.sin(a) * spread * 0.55], 0.008, 6);
    }
    T = { parts: p.build() };
    tplCache.set(key, T);
  }
  const g = new THREE.Group();
  meshesInto(g, T.parts.get('root'), null);
  return g;
}
