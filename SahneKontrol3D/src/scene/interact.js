// scene/interact.js — fareyle seçim, TransformControls ile taşıma/döndürme, hedefleme (aim),
// kütüphaneden sürükle-bırak ve yeni nesne yerleştirme.
import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { toast } from '../dom.js';
import { DEG, RAD, bodySize, isTyping } from './util.js';

const CLICK_PX = 5;
const r3 = (v) => Math.round(v * 1000) / 1000;
const r2 = (v) => Math.round(v * 100) / 100;
const norm180 = (a) => { a = ((a + 180) % 360 + 360) % 360 - 180; return Math.abs(a) < 1e-6 ? 0 : a; };

export class Interact {
  constructor(S) {
    this.S = S;
    const dom = S.renderer.domElement;
    this.dom = dom;
    this.ray = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.down = null;
    this.aiming = false;
    this.mode = 'translate';
    this.dragging = false;
    this.dragStart = null;
    this.hover = null;

    // --- TransformControls ---
    const tc = new TransformControls(S.camera(), dom);
    tc.setSize(0.85);
    tc.setSpace('world');
    tc.setTranslationSnap(0.1);
    tc.setRotationSnap(15 * DEG);
    this.tc = tc;
    S.scene.add(tc.getHelper());
    tc.addEventListener('dragging-changed', (ev) => {
      this.dragging = !!ev.value;
      S.rig.orbit.enabled = !ev.value && S.rig.mode === 'orbit';
      if (ev.value) this.onDragStart(); else this.onDragEnd();
    });
    tc.addEventListener('objectChange', () => this.onObjectChange());

    // --- işaretçi ---
    dom.addEventListener('pointerdown', (e) => this.onDown(e));
    dom.addEventListener('pointermove', (e) => this.onMove(e));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    dom.addEventListener('contextmenu', (e) => e.preventDefault());

    // --- klavye: Esc (hedefleme iptali), Shift (serbest taşıma) ---
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Shift') this.setSnap(false);
      if (e.code === 'Escape' && this.aiming && !isTyping(e)) { this.cancelAim(); e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    window.addEventListener('keyup', (e) => { if (e.key === 'Shift') this.setSnap(true); }, true);
    window.addEventListener('blur', () => this.setSnap(true));

    // --- sürükle-bırak (kütüphaneden) ---
    const area = S.container.parentElement || S.container;
    const hint = document.getElementById('dropHint');
    const isModel = (e) => [...(e.dataTransfer?.types || [])].includes('text/x-sk-model');
    area.addEventListener('dragover', (e) => {
      if (!isModel(e)) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
      if (hint) hint.hidden = false;
    });
    area.addEventListener('dragleave', (e) => {
      if (hint && (!e.relatedTarget || !area.contains(e.relatedTarget))) hint.hidden = true;
    });
    area.addEventListener('drop', (e) => {
      if (hint) hint.hidden = true;
      if (!isModel(e)) return;
      e.preventDefault();
      const id = e.dataTransfer.getData('text/x-sk-model');
      if (id) this.addFromLibrary(id, e.clientX, e.clientY);
    });
    document.addEventListener('dragend', () => { if (hint) hint.hidden = true; });
  }

  setSnap(on) {
    this.tc.setTranslationSnap(on ? 0.1 : null);
    this.tc.setRotationSnap(on ? 15 * DEG : null);
  }

  // -------------------------------------------------------------------
  // ışın testi
  // -------------------------------------------------------------------
  setRay(clientX, clientY) {
    const r = this.dom.getBoundingClientRect();
    if (clientX == null || clientY == null) this.ndc.set(0, 0);
    else this.ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.S.camera());
    return this.ray;
  }
  /** Görünür nesne isabetleri: [{entry, point, object}] (yakından uzağa). */
  hitObjects() {
    const hits = this.ray.intersectObjects(this.S.objects.root.children, true);
    const out = [];
    for (const h of hits) {
      let n = h.object, id = null, vis = true;
      while (n && n !== this.S.objects.root) { if (!n.visible) vis = false; if (id == null && n.userData.id != null) id = n.userData.id; n = n.parent; }
      if (!vis || id == null) continue;
      const entry = this.S.objects.entries.get(id);
      if (!entry || !entry.visible) continue;
      out.push({ entry, point: h.point, object: h.object, distance: h.distance, face: h.face });
    }
    return out;
  }
  hitRoom() {
    const hits = this.ray.intersectObjects(this.S.room.pickables, false);
    return hits[0] || null;
  }
  pickPoint(clientX, clientY) {
    this.setRay(clientX, clientY);
    const o = this.hitObjects()[0], r = this.hitRoom();
    let p = null;
    if (o && (!r || o.distance <= r.distance)) p = o.point;
    else if (r) p = r.point;
    else {
      const ray = this.ray.ray;
      if (ray.direction.y < -1e-4) { const t = -ray.origin.y / ray.direction.y; p = ray.origin.clone().addScaledVector(ray.direction, t); }
    }
    return p ? [r3(p.x), r3(p.y), r3(p.z)] : null;
  }

  // -------------------------------------------------------------------
  // işaretçi olayları
  // -------------------------------------------------------------------
  onDown(e) {
    if (e.button !== 0) { this.down = null; return; }
    this.down = { x: e.clientX, y: e.clientY, gizmo: this.tc.axis !== null && !!this.tc.object, moved: false };
    if (this.S.rig.mode === 'walk') { this.S.rig.walkPointerDown(e); this.dom.setPointerCapture?.(e.pointerId); }
  }
  onMove(e) {
    if (this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > CLICK_PX) this.down.moved = true;
    if (this.S.rig.mode === 'walk') this.S.rig.walkPointerMove(e);
    this.S.onPointerMove?.(e);
  }
  onUp(e) {
    const d = this.down; this.down = null;
    if (this.S.rig.mode === 'walk') this.S.rig.walkPointerUp(e);
    if (!d || e.button !== 0 || d.gizmo || d.moved || this.dragging) return;
    if (e.target !== this.dom) return;
    if (this.aiming) { this.finishAim(e.clientX, e.clientY); return; }
    this.setRay(e.clientX, e.clientY);
    const h = this.hitObjects()[0];
    const add = e.ctrlKey || e.metaKey || e.shiftKey;
    const st = this.S.state;
    if (h) st.select([h.entry.id], add);
    else if (!add) st.select([]);
  }

  // -------------------------------------------------------------------
  // TransformControls
  // -------------------------------------------------------------------
  setMode(mode) {
    this.mode = mode === 'rotate' || mode === 'translate' ? mode : null;
    if (this.mode) this.tc.setMode(this.mode);
    this.attach();
  }
  /** Seçime göre gizmo'yu birincil nesneye bağlar. */
  attach() {
    if (this.dragging) return;
    const st = this.S.state, p = st.primarySelected();
    const e = p && this.S.objects.entries.get(p.id);
    if (!this.mode || !e || !e.visible || p.locked) { if (this.tc.object) this.tc.detach(); return; }
    if (this.tc.object !== e.group) this.tc.attach(e.group);
  }
  onDragStart() {
    const st = this.S.state;
    const prim = st.primarySelected();
    if (!prim) return;
    st.pushUndo(true);
    const g = this.S.objects.entries.get(prim.id)?.group;
    this.dragStart = {
      id: prim.id, pos: g.position.clone(), quat: g.quaternion.clone(),
      others: st.selectedObjects().filter(o => o.id !== prim.id && !o.locked).map(o => {
        const eg = this.S.objects.entries.get(o.id)?.group;
        return eg ? { id: o.id, pos: eg.position.clone(), quat: eg.quaternion.clone() } : null;
      }).filter(Boolean),
    };
  }
  onDragEnd() { this.dragStart = null; this.attach(); }
  onObjectChange() {
    const ds = this.dragStart; if (!ds) return;
    const st = this.S.state, e = this.S.objects.entries.get(ds.id); if (!e) return;
    const g = e.group;
    if (this.mode === 'rotate') {
      const ang = this._euler || (this._euler = new THREE.Euler());
      ang.setFromQuaternion(g.quaternion, 'YXZ');
      st.updateObject(ds.id, { rot: [r2(norm180(ang.x * RAD)), r2(norm180(ang.y * RAD)), r2(norm180(ang.z * RAD))] });
      const qd = g.quaternion.clone().multiply(ds.quat.clone().invert());
      for (const o of ds.others) {
        const q = qd.clone().multiply(o.quat);
        ang.setFromQuaternion(q, 'YXZ');
        const p = o.pos.clone().sub(ds.pos).applyQuaternion(qd).add(ds.pos);
        st.updateObject(o.id, { pos: [r3(p.x), r3(p.y), r3(p.z)], rot: [r2(norm180(ang.x * RAD)), r2(norm180(ang.y * RAD)), r2(norm180(ang.z * RAD))] });
      }
    } else {
      const p = g.position;
      st.updateObject(ds.id, { pos: [r3(p.x), r3(p.y), r3(p.z)] });
      const dx = p.x - ds.pos.x, dy = p.y - ds.pos.y, dz = p.z - ds.pos.z;
      for (const o of ds.others) st.updateObject(o.id, { pos: [r3(o.pos.x + dx), r3(o.pos.y + dy), r3(o.pos.z + dz)] });
    }
  }

  // -------------------------------------------------------------------
  // Hedefleme
  // -------------------------------------------------------------------
  startAim() {
    const sel = this.S.state.selectedObjects().filter(o => {
      const m = this.S.state.getModel(o.model);
      return (m.kind === 'light' && m.lightType !== 'hazer') || m.kind === 'speaker';
    });
    if (!sel.length) { toast('Önce hedeflenecek ışık veya hoparlörleri seçin', 'warn'); return false; }
    this.aiming = true;
    this.S.container.classList.add('sk-aiming');
    this.S.onModeChange?.();
    toast('Hedef noktasına tıklayın (Esc: vazgeç)');
    return true;
  }
  cancelAim() {
    if (!this.aiming) return;
    this.aiming = false;
    this.S.container.classList.remove('sk-aiming');
    this.S.onModeChange?.();
  }
  finishAim(cx, cy) {
    const pt = this.pickPoint(cx, cy);
    this.cancelAim();
    if (!pt) { toast('Hedef noktası bulunamadı', 'warn'); return; }
    const st = this.S.state, store = this.S.store;
    const sel = st.selectedObjects();
    let n = 0, pushed = false;
    const push = () => { if (!pushed) { st.pushUndo(true); pushed = true; } };
    const _q = new THREE.Quaternion(), _e = new THREE.Euler(), v = new THREE.Vector3();
    for (const o of sel) {
      const m = st.getModel(o.model), P = m.params || [];
      v.set(pt[0] - o.pos[0], pt[1] - o.pos[1], pt[2] - o.pos[2]);
      if (v.lengthSq() < 1e-6) continue;
      v.normalize();
      if (m.kind === 'light' && m.lightType !== 'hazer' && P.includes('pan') && P.includes('tilt')) {
        // hareketli kafa: armatürün yerel uzayında pan/tilt hesapla, oynatma kafasına anahtar yaz
        _e.set((o.rot?.[0] || 0) * DEG, (o.rot?.[1] || 0) * DEG, (o.rot?.[2] || 0) * DEG, 'YXZ');
        _q.setFromEuler(_e).invert();
        const d = v.clone().applyQuaternion(_q);
        const pr = m.panRange || 540, tr = m.tiltRange || 270;
        const cur = st.evalObject(o, store.time, m);
        const curPan = (cur.pan / 255 - 0.5) * pr, curTilt = (cur.tilt / 255 - 0.5) * tr;
        const t0 = Math.acos(Math.max(-1, Math.min(1, -d.y))) * RAD;
        const p0 = Math.abs(Math.sin(t0 * DEG)) < 1e-4 ? curPan : Math.atan2(-d.x, -d.z) * RAD;
        let best = null;
        for (const [tilt, pBase] of [[t0, p0], [-t0, p0 + 180]]) {
          for (const k of [-2, -1, 0, 1, 2]) {
            const pan = pBase + k * 360;
            const inside = Math.abs(pan) <= pr / 2 + 1e-6 && Math.abs(tilt) <= tr / 2 + 1e-6;
            const cost = (inside ? 0 : 1e6) + Math.abs(pan - curPan) + Math.abs(tilt - curTilt) * 0.8;
            if (!best || cost < best.cost) best = { pan, tilt, cost };
          }
        }
        const pan = Math.max(-pr / 2, Math.min(pr / 2, best.pan)), tilt = Math.max(-tr / 2, Math.min(tr / 2, best.tilt));
        push();
        st.setKey(o, store.time, { ...cur, pan: Math.round((pan / pr + 0.5) * 255), tilt: Math.round((tilt / tr + 0.5) * 255) });
        n++;
      } else if (m.kind === 'light' && m.lightType !== 'hazer') {
        if (o.locked) continue;
        // statik ışık: yerel −Y hedefe; roll = 0
        const rx = Math.acos(Math.max(-1, Math.min(1, -v.y))) * RAD;
        const ry = Math.abs(Math.sin(rx * DEG)) < 1e-4 ? (o.rot?.[1] || 0) : Math.atan2(-v.x, -v.z) * RAD;
        push();
        st.updateObject(o.id, { rot: [r2(rx), r2(norm180(ry)), 0] });
        n++;
      } else if (m.kind === 'speaker') {
        if (o.locked) continue;
        const rx = -Math.asin(Math.max(-1, Math.min(1, v.y))) * RAD;
        const ry = Math.atan2(v.x, v.z) * RAD;
        push();
        st.updateObject(o.id, { rot: [r2(rx), r2(norm180(ry)), 0] });
        n++;
      }
    }
    if (n) toast(`${n} nesne hedefe yöneltildi`, 'ok');
    else toast('Hedeflenebilir (kilitsiz) ışık / hoparlör yok', 'warn');
  }

  // -------------------------------------------------------------------
  // Kütüphaneden ekleme
  // -------------------------------------------------------------------
  addFromLibrary(modelId, clientX, clientY) {
    const st = this.S.state, store = this.S.store;
    const model = st.getModel(modelId);
    if (!model || model.id !== modelId || (model.name === 'Bilinmeyen model' && !st.allModels().some(m => m.id === modelId))) {
      toast('Model bulunamadı', 'err'); return null;
    }
    const b = this.S.room.bounds;
    const [, mh] = bodySize(model, null);
    this.setRay(clientX, clientY);
    const objHits = this.hitObjects(), roomHit = this.hitRoom();
    let point = null, onEntry = null;
    const oh = objHits[0];
    if (oh && (!roomHit || oh.distance <= roomHit.distance)) { point = oh.point.clone(); onEntry = oh.entry; }
    else if (roomHit) point = roomHit.point.clone();
    else {
      const ray = this.ray.ray;
      if (ray.direction.y < -1e-4) point = ray.origin.clone().addScaledVector(ray.direction, -ray.origin.y / ray.direction.y);
      else point = this.S.rig.orbit.target.clone();
    }
    // alan içine sıkıştır
    const mx = b.walls ? b.hw - 0.2 : b.hw + 50, mz = b.walls ? b.hd - 0.2 : b.hd + 50;
    point.x = Math.max(-mx, Math.min(mx, point.x)); point.z = Math.max(-mz, Math.min(mz, point.z));
    let pos;
    const ceilY = b.walls || b.ceiling ? b.h : 1e9;
    const shapeOf = (e) => e?.model?.body?.shape;
    if (model.kind === 'light') {
      const def = model.defaultHeight ?? 4;
      if (onEntry && shapeOf(onEntry) === 'truss') {
        // trusun altına as: truss yerel ekseni boyunca izdüşür
        const g = onEntry.group, [tw] = bodySize(onEntry.model, onEntry.o);
        const local = g.worldToLocal(point.clone());
        local.x = Math.max(-tw / 2 + 0.1, Math.min(tw / 2 - 0.1, local.x)); local.y = -(mh / 2) - 0.03; local.z = 0;
        const w = g.localToWorld(local);
        pos = [w.x, w.y, w.z];
      } else if (def < 1.2) {
        const base = this.surfaceTop(onEntry, point);
        pos = [point.x, base + Math.max(def, mh / 2), point.z];
      } else {
        pos = [point.x, Math.min(def, ceilY - mh / 2 - 0.1), point.z];
      }
    } else if (model.kind === 'speaker') {
      const def = model.defaultHeight ?? mh / 2;
      if (def < 1.6) pos = [point.x, this.surfaceTop(onEntry, point) + Math.max(def, mh / 2), point.z];
      else pos = [point.x, Math.min(def, ceilY - mh / 2 - 0.05), point.z];
    } else {
      const def = model.defaultHeight ?? 0;
      pos = [point.x, def > 0.01 ? def : this.surfaceTop(onEntry, point), point.z];
    }
    pos = pos.map(r3);
    st.pushUndo(true);
    const o = st.addObject(modelId, { pos });
    st.select([o.id]);
    toast(`Eklendi: ${o.name}`, 'ok');
    return o;
  }
  /** Bırakılan noktadaki taşıyıcı yüzeyin üstü (sahne platformu ise üst yüzey, yoksa zemin). */
  surfaceTop(entry, point) {
    if (entry && entry.body?.platform) {
      const [, h] = bodySize(entry.model, entry.o);
      return entry.o.pos[1] + h;
    }
    for (const p of this.S.objects.platforms) {
      const hx = point.x - p.cx, hz = point.z - p.cz;
      const lx = hx * p.cos - hz * p.sin, lz = hx * p.sin + hz * p.cos;
      if (Math.abs(lx) <= p.hw && Math.abs(lz) <= p.hd && Math.abs(point.y - p.top) < 0.05) return p.top;
    }
    return 0;
  }
}
