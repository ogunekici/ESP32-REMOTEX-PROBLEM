// scene/camera.js — perspektif kamera, OrbitControls, hazır görünümler (yumuşak geçiş),
// birinci şahıs yürüme modu ve kamera konumunun projeye kaydı.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { isTyping } from './util.js';

const EYE = 1.7;
const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const MOVE_KEYS = {
  KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r',
  KeyQ: 'd', KeyE: 'u', PageDown: 'd', PageUp: 'u', ShiftLeft: 'run', ShiftRight: 'run',
};

export class CameraRig {
  constructor(dom, S) {
    this.S = S; this.dom = dom;
    this.camera = new THREE.PerspectiveCamera(50, 1.6, 0.05, 1500);
    this.camera.position.set(8, 9, 18);
    this.orbit = new OrbitControls(this.camera, dom);
    Object.assign(this.orbit, { enableDamping: true, dampingFactor: 0.09, screenSpacePanning: true, minDistance: 0.4, maxDistance: 400, maxPolarAngle: Math.PI * 0.497, zoomToCursor: true, rotateSpeed: 0.8 });
    this.orbit.target.set(0, 1, 0);
    this.mode = 'orbit';
    this.viewName = 'perspektif';
    this.anim = null;
    this.walk = { yaw: 0, pitch: 0, keys: new Set(), drag: null, saved: null };
    this.saveTimer = 0; this.lastWritten = null;
    this.orbit.addEventListener('start', () => { this.anim = null; });
    this.orbit.addEventListener('change', () => { if (this.mode === 'orbit' && !this.anim) this.schedulePersist(); });
    this._v = new THREE.Vector3(); this._fwd = new THREE.Vector3(); this._right = new THREE.Vector3();
    this.bindWalkKeys();
  }

  setAspect(a) { this.camera.aspect = a; this.camera.updateProjectionMatrix(); }

  // -------------------------------------------------------------------
  // hazır görünümler
  // -------------------------------------------------------------------
  fitDist(w, h) {
    const vf = this.camera.fov * Math.PI / 360, hf = Math.atan(Math.tan(vf) * this.camera.aspect);
    return Math.max(h / 2 / Math.tan(vf), w / 2 / Math.tan(hf));
  }
  pose(name) {
    const b = this.S.room.bounds, W = b.hw * 2, D = b.hd * 2, H = b.h;
    switch (name) {
      case 'ust': { const d = this.fitDist(W * 1.12, D * 1.12) + H * 0.35; return { pos: [0, d, 0.001], target: [0, 0, 0] }; }
      case 'on': { const d = Math.max(this.fitDist(W * 1.02, H * 1.25), D * 0.6); return { pos: [0, H * 0.42, -b.hd + d], target: [0, H * 0.4, -b.hd] }; }
      case 'yan': { const d = Math.max(this.fitDist(D * 1.02, H * 1.25), W * 0.6); return { pos: [-b.hw + d, H * 0.42, 0], target: [-b.hw, H * 0.4, 0] }; }
      default: {
        const d = this.fitDist(W * 0.95, D * 0.7);
        return { pos: [W * 0.3, H * 0.9 + D * 0.42, b.hd + d * 0.55], target: [0, H * 0.12, -D * 0.06] };
      }
    }
  }

  setView(name, instant = false) {
    if (name === 'yuru') { this.enterWalk(); return; }
    if (this.mode === 'walk') this.exitWalk(false);
    this.viewName = name;
    const p = this.pose(name);
    this.animateTo(p.pos, p.target, instant ? 0 : 0.75);
  }

  animateTo(pos, target, dur = 0.7, onDone = null) {
    const c = this.camera;
    if (dur <= 0) {
      c.position.fromArray(pos); this.orbit.target.fromArray(target); c.lookAt(this.orbit.target);
      this.anim = null; this.orbit.update(); this.schedulePersist(); onDone?.();
      return;
    }
    this.anim = {
      p0: c.position.clone(), t0: this.orbit.target.clone(),
      p1: new THREE.Vector3().fromArray(pos), t1: new THREE.Vector3().fromArray(target),
      u: 0, dur, onDone,
    };
  }

  focusBox(box) {
    if (box.isEmpty()) return;
    if (this.mode === 'walk') this.exitWalk(false);
    const c = box.getCenter(new THREE.Vector3()), r = Math.max(0.6, box.getSize(new THREE.Vector3()).length() / 2);
    const dist = r / Math.sin(this.camera.fov * Math.PI / 360) * 1.15;
    const dir = this._v.copy(this.camera.position).sub(this.orbit.target);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0.5, 1);
    dir.normalize();
    if (dir.y < 0.15) { dir.y = 0.25; dir.normalize(); }
    this.animateTo(c.clone().addScaledVector(dir, dist).toArray(), c.toArray(), 0.6);
  }

  // -------------------------------------------------------------------
  // kalıcılık (project.camera; geri al yok, olay yok)
  // -------------------------------------------------------------------
  schedulePersist() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.persist(), 450);
  }
  persist() {
    const p = this.S.store.project; if (!p) return;
    let pos = this.camera.position, tgt = this.orbit.target;
    if (this.mode === 'walk' && this.walk.saved) { pos = this.walk.saved.pos; tgt = this.walk.saved.target; }
    const r = (v) => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];
    p.camera = { pos: r(pos), target: r(tgt) };
    this.lastWritten = p.camera;
  }
  /** project-loaded: kayıtlı kamerayı uygula (geri alma kendi yazdığımızı geri getirirse dokunma). */
  restore() {
    const cam = this.S.store.project?.camera;
    if (cam && cam === this.lastWritten) return;
    if (this.mode === 'walk') this.exitWalk(false);
    if (cam && Array.isArray(cam.pos) && Array.isArray(cam.target) && cam.pos.every(Number.isFinite) && cam.target.every(Number.isFinite)) {
      this.animateTo(cam.pos, cam.target, 0);
      this.lastWritten = cam;
    } else {
      const p = this.pose('perspektif');
      this.animateTo(p.pos, p.target, 0);
    }
  }

  // -------------------------------------------------------------------
  // yürüme modu
  // -------------------------------------------------------------------
  enterWalk() {
    if (this.mode === 'walk') return;
    const b = this.S.room.bounds, c = this.camera;
    this.walk.saved = { pos: c.position.clone(), target: this.orbit.target.clone() };
    const inside = Math.abs(c.position.x) < b.hw - 0.3 && Math.abs(c.position.z) < b.hd - 0.3 && c.position.y < b.h;
    const start = inside ? new THREE.Vector3(c.position.x, EYE, c.position.z) : new THREE.Vector3(0, EYE, Math.max(0, b.hd - 1.2));
    const look = this._v.copy(this.orbit.target).sub(c.position); look.y = 0;
    if (look.lengthSq() < 1e-4) look.set(0, 0, -1);
    look.normalize();
    this.walk.yaw = Math.atan2(-look.x, -look.z); this.walk.pitch = -0.05;
    const tgt = start.clone().add(new THREE.Vector3(-Math.sin(this.walk.yaw), Math.sin(this.walk.pitch) * 1, -Math.cos(this.walk.yaw)));
    this.orbit.enabled = false;
    this.mode = 'walk-in';
    this.viewName = 'yuru';
    this.animateTo(start.toArray(), tgt.toArray(), 0.8, () => { this.mode = 'walk'; this.applyWalkRotation(); });
    this.S.onModeChange?.();
  }
  exitWalk(animate = true) {
    if (this.mode !== 'walk' && this.mode !== 'walk-in') return;
    this.mode = 'orbit';
    this.orbit.enabled = !this.S.isDragging?.();
    this.walk.keys.clear(); this.walk.drag = null;
    const s = this.walk.saved;
    this.viewName = 'perspektif';
    if (s) {
      // kamerayı yürüme bakışından orbit'e geçirirken hedefi ileriye koy
      const fwd = this._fwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
      this.orbit.target.copy(this.camera.position).addScaledVector(fwd, 3);
      if (animate) this.animateTo(s.pos.toArray(), s.target.toArray(), 0.7);
    }
    this.walk.saved = null;
    this.S.onModeChange?.();
  }
  applyWalkRotation() { this.camera.rotation.set(this.walk.pitch, this.walk.yaw, 0, 'YXZ'); }

  bindWalkKeys() {
    const handled = (e) => this.mode === 'walk' || this.mode === 'walk-in';
    window.addEventListener('keydown', (e) => {
      if (!handled(e) || isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Escape') { this.exitWalk(true); e.preventDefault(); e.stopImmediatePropagation(); return; }
      const k = MOVE_KEYS[e.code];
      if (!k) return;
      this.walk.keys.add(k);
      e.preventDefault(); e.stopImmediatePropagation();
    }, true);
    window.addEventListener('keyup', (e) => {
      const k = MOVE_KEYS[e.code];
      if (!k) return;
      const had = this.walk.keys.delete(k);
      if (had && handled(e)) { e.stopImmediatePropagation(); }
    }, true);
    window.addEventListener('blur', () => this.walk.keys.clear());
  }
  walkPointerDown(e) { this.walk.drag = { x: e.clientX, y: e.clientY }; }
  walkPointerMove(e) {
    const d = this.walk.drag; if (!d || this.mode !== 'walk') return;
    this.walk.yaw -= (e.clientX - d.x) * 0.0042;
    this.walk.pitch = Math.max(-1.45, Math.min(1.45, this.walk.pitch - (e.clientY - d.y) * 0.0042));
    d.x = e.clientX; d.y = e.clientY;
    this.applyWalkRotation();
  }
  walkPointerUp() { this.walk.drag = null; }

  // -------------------------------------------------------------------
  update(dt) {
    const c = this.camera;
    if (this.anim) {
      const a = this.anim;
      a.u = Math.min(1, a.u + dt / a.dur);
      const k = ease(a.u);
      c.position.lerpVectors(a.p0, a.p1, k);
      this.orbit.target.lerpVectors(a.t0, a.t1, k);
      c.lookAt(this.orbit.target);
      if (a.u >= 1) {
        this.anim = null;
        if (this.mode === 'orbit') { this.orbit.update(); this.schedulePersist(); }
        a.onDone?.();
      }
      return;
    }
    if (this.mode === 'walk') {
      const K = this.walk.keys;
      if (K.size) {
        const sp = (K.has('run') ? 5 : 2.2) * dt;
        const f = this._fwd.set(-Math.sin(this.walk.yaw), 0, -Math.cos(this.walk.yaw));
        const r = this._right.set(-f.z, 0, f.x);
        let mx = 0, mz = 0, my = 0;
        if (K.has('f')) { mx += f.x; mz += f.z; }
        if (K.has('b')) { mx -= f.x; mz -= f.z; }
        if (K.has('r')) { mx += r.x; mz += r.z; }
        if (K.has('l')) { mx -= r.x; mz -= r.z; }
        if (K.has('u')) my += 1;
        if (K.has('d')) my -= 1;
        const l = Math.hypot(mx, mz) || 1;
        c.position.x += mx / l * sp; c.position.z += mz / l * sp;
        c.position.y = Math.max(0.4, Math.min(30, c.position.y + my * sp * 0.6));
        const b = this.S.room.bounds;
        if (b.walls) {
          c.position.x = Math.max(-b.hw + 0.25, Math.min(b.hw - 0.25, c.position.x));
          c.position.z = Math.max(-b.hd + 0.25, Math.min(b.hd - 0.25, c.position.z));
          c.position.y = Math.min(b.h - 0.1, c.position.y);
        } else {
          c.position.x = Math.max(-b.hw - 60, Math.min(b.hw + 60, c.position.x));
          c.position.z = Math.max(-b.hd - 60, Math.min(b.hd + 60, c.position.z));
        }
      }
      return;
    }
    if (this.mode === 'orbit') this.orbit.update();
  }
}
