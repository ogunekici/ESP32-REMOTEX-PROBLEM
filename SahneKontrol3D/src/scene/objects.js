// scene/objects.js — projedeki nesnelerin 3D karşılıkları: gövde, etiket, seçim çerçevesi, ışın, havuz,
// parıltı, lazer, hazer, hoparlör kapsaması. Olaylara göre yalnız değişen kısmı yeniden kurar.
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { buildBody, bodySignature, standGeometry, getScreenMaterial } from './bodies.js';
import { getBeamGeometry, makeBeamMaterial, getPoolGeometry, makePoolMaterial, makeGlowMaterial, makeLaser, laserPattern, LASER_N, Haze } from './fx.js';
import { buildCoverage } from './sound.js';
import { applyTransform, disposeTree, bodySize, rayRoom, NO_BEAM_TYPES, DEG } from './util.js';

const noRaycast = () => {};
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3();
const _box = new THREE.Box3(), _hit = { t: 0, nx: 0, ny: 0, nz: 0, surf: 'none' };
const _ldir = new Float32Array(LASER_N * 3);
const LABEL_PROPS = new Set(['truss', 'tower', 'stage', 'screen', 'djbooth', 'bar', 'dancefloor']);
const SEL_COLOR = 0x4da3ff, PRIMARY_COLOR = 0xffb648;
const selMats = {
  sel: new THREE.LineBasicMaterial({ color: SEL_COLOR, depthTest: false, transparent: true, opacity: 0.85, toneMapped: false, fog: false }),
  primary: new THREE.LineBasicMaterial({ color: PRIMARY_COLOR, depthTest: false, transparent: true, opacity: 0.95, toneMapped: false, fog: false }),
};
selMats.sel.userData.shared = selMats.primary.userData.shared = true;

export class Objects {
  /** S: ortak sahne bağlamı {scene, state, store, room, spots, view(), camera} */
  constructor(S) {
    this.S = S;
    this.root = new THREE.Group(); this.root.name = 'nesneler';
    this.fx = new THREE.Group(); this.fx.name = 'efektler';
    this.labels = new THREE.Group(); this.labels.name = 'etiketler';
    S.scene.add(this.root, this.fx, this.labels);
    this.entries = new Map();
    this.lights = []; this.speakers = [];
    this.platforms = [];
    this.hazeEff = 0.35;
    this.beamCount = 0;
    this.lastMaster = -1; this.lastBlack = null;
    this.selSet = new Set(); this.primaryId = null;
  }

  // -------------------------------------------------------------------
  // kurulum / yıkım
  // -------------------------------------------------------------------
  rebuildAll() {
    for (const e of this.entries.values()) this.destroy(e);
    this.entries.clear();
    for (const o of this.S.store.project.objects) this.create(o);
    this.reindex();
  }

  /** objects-changed: eklenen / silinen nesneleri eşitle. */
  sync() {
    const objs = this.S.store.project.objects, seen = new Set();
    for (const o of objs) {
      seen.add(o.id);
      const e = this.entries.get(o.id);
      if (!e) this.create(o);
      else if (e.o !== o) { this.destroy(e); this.entries.delete(o.id); this.create(o); }
      else this.refresh(e);
    }
    for (const [id, e] of this.entries) if (!seen.has(id)) { this.destroy(e); this.entries.delete(id); }
    this.reindex();
  }

  reindex() {
    this.lights = []; this.speakers = [];
    for (const e of this.entries.values()) {
      if (e.kind === 'light') this.lights.push(e);
      else if (e.kind === 'speaker') this.speakers.push(e);
    }
    this.updatePlatforms();
    this.applySelection();
  }

  create(o) {
    const S = this.S, model = S.state.getModel(o.model);
    const group = new THREE.Group();
    group.userData.id = o.id;
    const e = {
      id: o.id, o, model, kind: model.kind, sig: '', group, body: null, label: null, labelEl: null,
      alive: true, visible: true, ver: 0, cacheT: -1, cacheVer: -1, out: null, vals: null, peak: 0,
      bo: [0, 0, 0], bd: [0, -1, 0], beamOK: false, spotIdx: -1, score: 0,
      beam: null, pool: null, glow: null, laser: null, haze: null, coverage: null, stand: null, outline: null,
      lumens: Math.max(1, +model.lumens || 1000), noSpot: NO_BEAM_TYPES.has(model.lightType),
    };
    this.entries.set(o.id, e);
    this.root.add(group);
    // etiket
    const el = document.createElement('div');
    el.className = 'sk-label sk-' + (model.kind || 'prop');
    e.labelEl = el;
    e.label = new CSS2DObject(el);
    e.label.center.set(0.5, 1);
    this.labels.add(e.label);
    this.buildBody(e);
    this.refresh(e, true);
    return e;
  }

  buildBody(e) {
    const { o } = e;
    if (e.body) { e.group.remove(e.body.root); disposeTree(e.body.root); }
    this.removeFx(e);
    if (e.outline) { e.group.remove(e.outline); e.outline.geometry.dispose(); e.outline = null; }
    if (e.coverage) { e.group.remove(e.coverage); e.coverage = null; }
    e.model = this.S.state.getModel(o.model);
    e.kind = e.model.kind;
    e.lumens = Math.max(1, +e.model.lumens || 1000);
    e.noSpot = NO_BEAM_TYPES.has(e.model.lightType);
    e.sig = bodySignature(e.model, o);
    e.body = buildBody(e.model, o);
    e.group.add(e.body.root);
    e.labelEl.className = 'sk-label sk-' + (e.kind || 'prop');
    e.cacheVer = -1;
    if (e.kind === 'light') this.createFx(e);
  }

  createFx(e) {
    const m = e.model, B = e.body;
    if (m.lightType === 'laser') {
      e.laser = makeLaser(); this.fx.add(e.laser.group);
    } else if (m.lightType === 'hazer') {
      e.haze = new Haze(); this.fx.add(e.haze.points);
    } else if (B.beamNode && B.beam) {
      const bm = makeBeamMaterial();
      e.beam = new THREE.Mesh(getBeamGeometry(), bm);
      e.beam.matrixAutoUpdate = false; e.beam.frustumCulled = false; e.beam.raycast = noRaycast; e.beam.renderOrder = 5;
      e.pool = new THREE.Mesh(getPoolGeometry(), makePoolMaterial());
      e.pool.matrixAutoUpdate = false; e.pool.raycast = noRaycast; e.pool.renderOrder = 4;
      this.fx.add(e.beam, e.pool);
    }
    if (B.glowSize > 0 && B.beamNode) {
      e.glow = new THREE.Sprite(makeGlowMaterial()); e.glow.raycast = noRaycast; e.glow.renderOrder = 6;
      this.fx.add(e.glow);
    }
  }

  removeFx(e) {
    for (const k of ['beam', 'pool', 'glow']) {
      const m = e[k]; if (!m) continue;
      this.fx.remove(m); m.material.dispose(); e[k] = null;
    }
    if (e.laser) { this.fx.remove(e.laser.group); disposeTree(e.laser.group); e.laser = null; }
    if (e.haze) { this.fx.remove(e.haze.points); e.haze.dispose(); e.haze = null; }
    this.S.spots.release(e);
    e.beamOK = false;
  }

  destroy(e) {
    e.alive = false;
    this.removeFx(e);
    if (e.body) disposeTree(e.body.root);
    if (e.outline) e.outline.geometry.dispose();
    if (e.stand) { this.root.remove(e.stand); e.stand = null; }
    this.root.remove(e.group);
    this.labels.remove(e.label);
    e.labelEl.remove();
  }

  /** object-changed: konum, ad, görünürlük, gerekirse gövde. */
  refresh(e, fresh = false) {
    const o = e.o, model = this.S.state.getModel(o.model);
    if (!fresh && (model !== e.model || bodySignature(model, o) !== e.sig)) this.buildBody(e);
    applyTransform(e.group, o);
    e.visible = !o.hidden;
    e.group.visible = e.visible;
    e.ver++;
    e.labelEl.textContent = o.name || model.short || model.name || '';
    e.labelEl.classList.toggle('sk-locked', !!o.locked);
    // etiket konumu: dünya uzayında gövdenin üstü
    e.group.updateMatrixWorld(true);
    _box.copy(e.body.box).applyMatrix4(e.group.matrixWorld);
    e.label.position.set((_box.min.x + _box.max.x) / 2, _box.max.y + 0.1, (_box.min.z + _box.max.z) / 2);
    this.updateLabelVis(e, this.S.view());
    if (e.kind === 'speaker') { this.updateStand(e); this.updateCoverage(e); }
    if (!e.visible) this.hideFx(e);
    if (e.outline) this.updateOutline(e);
  }

  /** Etiket: ışık ve hoparlörlerde her zaman; tekrarlayan dekorlarda (sandalye, masa...) yalnız seçiliyken. */
  updateLabelVis(e, view) {
    const notable = e.kind !== 'prop' || LABEL_PROPS.has(e.model.body?.shape) || this.selSet.has(e.id);
    e.label.visible = e.visible && !!view.labels && notable;
  }

  hideFx(e) {
    if (e.beam) e.beam.visible = false;
    if (e.pool) e.pool.visible = false;
    if (e.glow) e.glow.visible = false;
    if (e.laser) e.laser.group.visible = false;
    if (e.haze) e.haze.points.visible = false;
    e.beamOK = false;
  }

  updateStand(e) {
    const o = e.o, m = e.model, [, h] = bodySize(m, o);
    const shape = m.body?.shape || 'box';
    const rx = Math.abs(((o.rot?.[0] || 0) + 180) % 360 - 180), rz = Math.abs(((o.rot?.[2] || 0) + 180) % 360 - 180);
    let base = 0;
    for (const p of this.platforms) {
      const hx = o.pos[0] - p.cx, hz = o.pos[2] - p.cz;
      const lx = hx * p.cos - hz * p.sin, lz = hx * p.sin + hz * p.cos;
      if (Math.abs(lx) <= p.hw && Math.abs(lz) <= p.hd && p.top < o.pos[1] - h / 2 + 0.05) base = Math.max(base, p.top);
    }
    const len = o.pos[1] - h / 2 - base;
    const want = (shape === 'box' || shape === 'column') && len > 0.35 && len < 2.6 && rx < 30 && rz < 30 && e.visible;
    if (e.stand) { this.root.remove(e.stand); e.stand = null; }
    if (!want) return;
    e.stand = standGeometry(len);
    e.stand.position.set(o.pos[0], base, o.pos[2]);
    e.stand.rotation.y = (o.rot?.[1] || 0) * DEG;
    e.stand.userData.id = o.id;
    this.root.add(e.stand);
  }

  updateCoverage(e) {
    const on = !!this.S.view().coverage && e.visible;
    if (e.coverage) { e.group.remove(e.coverage); e.coverage = null; }
    if (on) { e.coverage = buildCoverage(e.model, e.o, e.body); e.group.add(e.coverage); }
  }

  updatePlatforms() {
    const P = [];
    for (const e of this.entries.values()) {
      if (!e.body?.platform || !e.visible) continue;
      const [w, h, d] = bodySize(e.model, e.o), ry = (e.o.rot?.[1] || 0) * DEG;
      P.push({ cx: e.o.pos[0], cz: e.o.pos[2], cos: Math.cos(ry), sin: Math.sin(ry), hw: w / 2, hd: d / 2, top: e.o.pos[1] + h });
    }
    this.platforms = P;
  }

  // -------------------------------------------------------------------
  // seçim
  // -------------------------------------------------------------------
  applySelection() {
    const ids = this.S.store.sel.ids;
    this.selSet = new Set(ids);
    this.primaryId = ids.length ? ids[ids.length - 1] : null;
    for (const e of this.entries.values()) {
      const sel = this.selSet.has(e.id);
      e.labelEl.classList.toggle('sk-sel', sel);
      if (e.kind === 'prop') this.updateLabelVis(e, this.S.view());
      if (sel && !e.outline) {
        e.outline = new THREE.LineSegments(new THREE.BufferGeometry(), selMats.sel);
        e.outline.raycast = noRaycast; e.outline.renderOrder = 999;
        e.group.add(e.outline);
        this.updateOutline(e);
      } else if (!sel && e.outline) { e.group.remove(e.outline); e.outline.geometry.dispose(); e.outline = null; }
      if (e.outline) e.outline.material = e.id === this.primaryId ? selMats.primary : selMats.sel;
    }
  }

  updateOutline(e) {
    const b = e.body.box, pad = 0.03;
    const x0 = b.min.x - pad, y0 = b.min.y - pad, z0 = b.min.z - pad, x1 = b.max.x + pad, y1 = b.max.y + pad, z1 = b.max.z + pad;
    // köşe parantezleri (tam kutu yerine daha sade)
    const L = Math.min(0.25, (x1 - x0) * 0.3, (y1 - y0) * 0.3, (z1 - z0) * 0.3) || 0.05;
    const p = [];
    for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
      const sx = x === x0 ? 1 : -1, sy = y === y0 ? 1 : -1, sz = z === z0 ? 1 : -1;
      p.push(x, y, z, x + sx * L, y, z, x, y, z, x, y + sy * L, z, x, y, z, x, y, z + sz * L);
    }
    const g = e.outline.geometry;
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.computeBoundingSphere();
  }

  // -------------------------------------------------------------------
  // görünüm ayarları
  // -------------------------------------------------------------------
  applyView(view) {
    for (const e of this.entries.values()) {
      this.updateLabelVis(e, view);
      if (e.kind === 'speaker') {
        const has = !!e.coverage, want = !!view.coverage && e.visible;
        if (has !== want) this.updateCoverage(e);
      }
    }
  }

  // -------------------------------------------------------------------
  // kare güncellemesi
  // -------------------------------------------------------------------
  /** t: show zamanı, dt: saniye, cam: kamera, pxScale: hazer nokta ölçeği */
  frame(t, dt, cam, pxScale, wallTime) {
    const S = this.S, st = S.state, store = S.store, view = S.view(), room = S.room;
    const master = store.master, black = store.blackout;
    const optsChanged = master !== this.lastMaster || black !== this.lastBlack;
    this.lastMaster = master; this.lastBlack = black;
    const opts = this._opts || (this._opts = { master: 255, blackout: false });
    opts.master = master; opts.blackout = black;

    // 1) değerlendirme + pan/tilt
    let hazerMax = 0;
    for (const e of this.lights) {
      if (!e.visible) continue;
      if (e.cacheT !== t || e.cacheVer !== e.ver || optsChanged) {
        e.vals = st.evalObject(e.o, t, e.model);
        e.out = st.lightOutput(e.model, e.vals, t, opts);
        e.cacheT = t; e.cacheVer = e.ver;
      }
      const out = e.out;
      e.peak = Math.max(out.level, e.peak * Math.exp(-dt * 2));
      out.strobeLevel = e.peak;
      if (e.body.yoke) { e.body.yoke.rotation.y = out.pan * DEG; e.body.head.rotation.x = out.tilt * DEG; }
      if (e.haze) {
        const ov = e.vals.output != null ? e.vals.output / 255 : out.level;
        e.hazeOut = black ? 0 : ov;
        hazerMax = Math.max(hazerMax, e.hazeOut);
      }
    }
    this.root.updateMatrixWorld();
    const haze = Math.max(+view.haze || 0, hazerMax * 0.85);
    this.hazeEff = haze;
    const beamsOn = view.beams !== false;
    const camPos = cam.position;
    const bounds = room.bounds, plats = this.platforms;
    let beams = 0;

    // 2) ışınlar, havuzlar, parıltılar
    for (const e of this.lights) {
      if (!e.visible) continue;
      const out = e.out, lv = out.level, B = e.body;
      const c = out.color;
      // lens
      if (B.lensMat) {
        const k = 0.05 + lv * 3.2;
        B.lensMat.color.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace).multiplyScalar(lv > 0.002 ? k : 0).addScalar(lv > 0.002 ? 0 : 0.035);
      }
      if (!B.beamNode) { e.beamOK = false; if (e.haze) this.updateHaze(e, dt, pxScale); continue; }
      const mw = B.beamNode.matrixWorld.elements;
      const ox = mw[12], oy = mw[13], oz = mw[14], dx = -mw[4], dy = -mw[5], dz = -mw[6];
      e.bo[0] = ox; e.bo[1] = oy; e.bo[2] = oz; e.bd[0] = dx; e.bd[1] = dy; e.bd[2] = dz;
      e.beamOK = true;
      if (e.laser) { this.updateLaser(e, mw, t, haze); continue; }
      const half = Math.max(0.5, Math.min(85, out.beam / 2)) * DEG, tanH = Math.tan(half);
      rayRoom(ox, oy, oz, dx, dy, dz, bounds, _hit, plats);
      const L = _hit.t;
      // hacimsel ışın
      if (e.beam) {
        const show = beamsOn && lv > 0.003 && haze > 0.004;
        e.beam.visible = show;
        if (show) {
          beams++;
          e.beam.matrix.copy(B.beamNode.matrixWorld);
          e.beam.matrixWorldNeedsUpdate = true;
          const u = e.beam.material.uniforms;
          u.uLen.value = L; u.uSpread.value = tanH * L;
          u.uR0.value.set(B.beam.r0x, B.beam.r0z);
          u.uColor.value.setRGB(c[0], c[1], c[2]);
          const wide = Math.min(1, 0.35 + 18 / Math.max(4, out.beam));
          u.uIntensity.value = lv * haze * 1.55 * wide * Math.min(1.6, Math.sqrt(e.lumens / 2500) * 0.8 + 0.4);
          u.uRef.value = 0.22;
        }
      }
      // havuz
      if (e.pool) {
        const showP = lv > 0.003 && _hit.surf !== 'none';
        e.pool.visible = showP;
        if (showP) {
          const R = Math.max(0.05, L * tanH);
          _Z.set(_hit.nx, _hit.ny, _hit.nz);
          const cosI = Math.abs(dx * _hit.nx + dy * _hit.ny + dz * _hit.nz);
          _X.set(dx, dy, dz).addScaledVector(_Z, -(dx * _hit.nx + dy * _hit.ny + dz * _hit.nz));
          if (_X.lengthSq() < 1e-6) { _X.set(1, 0, 0).applyMatrix4(_mat3From(mw)); _X.addScaledVector(_Z, -_X.dot(_Z)); }
          if (_X.lengthSq() < 1e-6) _X.set(_Z.y, _Z.z, _Z.x);
          _X.normalize(); _Y.crossVectors(_Z, _X);
          const stretch = Math.min(4, 1 / Math.max(0.25, cosI));
          const ex = R * 2 * stretch + (B.beam.r0x > B.beam.r0z ? B.beam.r0x * 2 : 0), ey = R * 2 + B.beam.r0z;
          const m = e.pool.matrix.elements;
          m[0] = _X.x * ex; m[1] = _X.y * ex; m[2] = _X.z * ex; m[3] = 0;
          m[4] = _Y.x * ey; m[5] = _Y.y * ey; m[6] = _Y.z * ey; m[7] = 0;
          m[8] = _Z.x; m[9] = _Z.y; m[10] = _Z.z; m[11] = 0;
          const shift = R * (stretch - 1) * 0.35;
          m[12] = ox + dx * L + _Z.x * 0.006 + _X.x * shift; m[13] = oy + dy * L + _Z.y * 0.006 + _X.y * shift; m[14] = oz + dz * L + _Z.z * 0.006 + _X.z * shift; m[15] = 1;
          e.pool.matrixWorldNeedsUpdate = true;
          const alb = room.albedo(_hit.surf);
          let I = alb * 0.0008 * e.lumens * lv / (R * R * stretch + 0.35) * Math.max(0.35, cosI);
          if (e.spotIdx >= 0 && S.spots.enabled) I *= 0.3;
          I = Math.min(0.6, I);
          e.pool.material.color.setRGB(c[0] * I, c[1] * I, c[2] * I);
        }
      }
      // lens parıltısı
      if (e.glow) this.updateGlow(e, ox, oy, oz, dx, dy, dz, lv, c, camPos);
    }
    this.beamCount = beams;
    getScreenMaterial().uniforms.uTime.value = wallTime;
  }

  updateGlow(e, ox, oy, oz, dx, dy, dz, lv, c, camPos) {
    const g = e.glow;
    if (lv <= 0.003) { g.visible = false; return; }
    _v.set(camPos.x - ox, camPos.y - oy, camPos.z - oz);
    const dist = _v.length() || 1;
    const facing = (_v.x * dx + _v.y * dy + _v.z * dz) / dist;
    const f = 0.18 + 0.82 * Math.pow(Math.max(0, facing), 3);
    g.visible = true;
    g.position.set(ox + dx * 0.02, oy + dy * 0.02, oz + dz * 0.02);
    const s = e.body.glowSize * (0.7 + 1.8 * lv * f) * (1 + Math.min(2, dist / 25));
    g.scale.set(s * Math.min(3, e.body.glowStretch), s, 1);
    const k = lv * f * 1.25;
    g.material.color.setRGB(Math.min(1, c[0] * k + 0.25 * k), Math.min(1, c[1] * k + 0.25 * k), Math.min(1, c[2] * k + 0.25 * k));
  }

  updateLaser(e, mw, t, haze) {
    const out = e.out, lv = out.level, c = out.color, L = e.laser;
    if (lv <= 0.003) { L.group.visible = false; if (e.glow) e.glow.visible = false; return; }
    L.group.visible = true;
    const vals = e.vals || {};
    const n = laserPattern(vals.pattern ?? 0, vals.speed ?? 128, t, _ldir);
    const P = L.lines.geometry.attributes.position.array, C = L.lines.geometry.attributes.color.array;
    const DP = L.dots.geometry.attributes.position.array, DC = L.dots.geometry.attributes.color.array;
    const ox = mw[12], oy = mw[13], oz = mw[14];
    const kL = lv * Math.min(0.85, 0.15 + haze * 1.1), kD = lv * 1.2;
    for (let i = 0; i < n; i++) {
      const lx = _ldir[i * 3], ly = _ldir[i * 3 + 1], lz = _ldir[i * 3 + 2];
      // yerel → dünya (yalnız dönüş)
      const dx = mw[0] * lx + mw[4] * ly + mw[8] * lz, dy = mw[1] * lx + mw[5] * ly + mw[9] * lz, dz = mw[2] * lx + mw[6] * ly + mw[10] * lz;
      rayRoom(ox, oy, oz, dx, dy, dz, this.S.room.bounds, _hit, this.platforms);
      const len = _hit.t;
      const j = i * 6;
      P[j] = ox; P[j + 1] = oy; P[j + 2] = oz; P[j + 3] = ox + dx * len; P[j + 4] = oy + dy * len; P[j + 5] = oz + dz * len;
      C[j] = c[0] * kL; C[j + 1] = c[1] * kL; C[j + 2] = c[2] * kL; C[j + 3] = c[0] * kL * 0.3; C[j + 4] = c[1] * kL * 0.3; C[j + 5] = c[2] * kL * 0.3;
      const k = i * 3, hit = _hit.surf !== 'none';
      DP[k] = P[j + 3] + _hit.nx * 0.01; DP[k + 1] = P[j + 4] + _hit.ny * 0.01; DP[k + 2] = P[j + 5] + _hit.nz * 0.01;
      DC[k] = hit ? c[0] * kD : 0; DC[k + 1] = hit ? c[1] * kD : 0; DC[k + 2] = hit ? c[2] * kD : 0;
    }
    L.lines.geometry.attributes.position.needsUpdate = true; L.lines.geometry.attributes.color.needsUpdate = true;
    L.dots.geometry.attributes.position.needsUpdate = true; L.dots.geometry.attributes.color.needsUpdate = true;
    if (e.glow) this.updateGlow(e, ox, oy, oz, -mw[4], -mw[5], -mw[6], lv * 0.6, c, this.S.camera().position);
  }

  updateHaze(e, dt, pxScale) {
    const B = e.body;
    if (!B.nozzle) return;
    const mw = B.nozzle.matrixWorld.elements;
    // ağız yönü: yerel +Z
    let dx = mw[8], dy = mw[9] + 0.15, dz = mw[10];
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    e.haze.update(Math.min(0.1, dt), e.hazeOut || 0, mw[12], mw[13], mw[14], dx, dy, dz, pxScale);
  }
}

const _m3 = new THREE.Matrix4();
function _mat3From(mw) { _m3.fromArray(mw); _m3.setPosition(0, 0, 0); return _m3; }
