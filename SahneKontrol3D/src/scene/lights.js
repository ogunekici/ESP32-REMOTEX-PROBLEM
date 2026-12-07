// scene/lights.js — sabit boyutlu gerçek SpotLight havuzu.
// Havuz bir kez kurulur (ışık sayısı değişmediği için gölgelendirici yeniden derlenmez); kullanılmayanların
// yoğunluğu 0'dır. Saniyede birkaç kez en parlak ışıklara (seviye × lümen) yeniden atanır.
import * as THREE from 'three';
import { DEG } from './util.js';

// lümen → three.js kandela ölçeği (görsel ayar)
const CD_SCALE = 0.0034, CD_REF = 12000;
const REASSIGN_SEC = 0.16;

const byScore = (a, b) => b.score - a.score;

export class SpotPool {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group(); this.group.name = 'gercek-isiklar';
    scene.add(this.group);
    this.spots = [];
    this.owner = [];          // spot i → entry
    this.timer = 0;
    this.enabled = true;
    this.active = 0;
    this._cand = [];
  }

  resize(n) {
    n = Math.max(0, Math.min(64, Math.round(n || 0)));
    if (n === this.spots.length) return;
    this.clear();
    for (const s of this.spots) { this.group.remove(s, s.target); s.dispose?.(); }
    this.spots = []; this.owner = [];
    for (let i = 0; i < n; i++) {
      const s = new THREE.SpotLight(0xffffff, 0, 0, 0.4, 0.45, 2);
      s.castShadow = false;
      this.group.add(s, s.target);
      this.spots.push(s); this.owner.push(null);
    }
    this.timer = 0;
  }

  /** entries: ışık kayıtları (out, beamWorld hesaplanmış). */
  update(entries, dt) {
    const S = this.spots;
    if (!this.enabled || !S.length) {
      for (let i = 0; i < S.length; i++) { S[i].intensity = 0; this.owner[i] = null; }
      this.active = 0;
      return;
    }
    this.timer -= dt;
    if (this.timer <= 0) { this.timer = REASSIGN_SEC; this.reassign(entries); }
    let active = 0;
    for (let i = 0; i < S.length; i++) {
      const e = this.owner[i], s = S[i];
      if (!e || !e.alive || !e.visible || !e.out || e.out.level <= 0.002 || !e.beamOK) { s.intensity = 0; continue; }
      const out = e.out, half = Math.max(1, Math.min(80, out.beam / 2));
      s.position.set(e.bo[0], e.bo[1], e.bo[2]);
      s.target.position.set(e.bo[0] + e.bd[0], e.bo[1] + e.bd[1], e.bo[2] + e.bd[2]);
      s.color.setRGB(out.color[0], out.color[1], out.color[2], THREE.SRGBColorSpace);
      const omega = 2 * Math.PI * (1 - Math.cos(half * DEG));
      // fiziksel kandela, çok parlak kaynaklarda algısal olarak sıkıştırılır (sahne patlamasın)
      const cd = e.lumens * out.level / Math.max(0.02, omega);
      s.intensity = CD_REF * Math.pow(cd / CD_REF, 0.72) * CD_SCALE;
      s.angle = Math.min(Math.PI / 2 * 0.98, half * DEG * 1.25);
      s.penumbra = 0.5;
      active++;
    }
    this.active = active;
  }

  reassign(entries) {
    const cand = this._cand; cand.length = 0;
    const stamp = (this._stamp = (this._stamp || 0) + 1);
    for (const e of entries) {
      if (!e.alive || !e.visible || !e.out || !e.beamOK || e.noSpot) continue;
      const lv = Math.max(e.out.level, e.out.strobeLevel || 0);
      if (lv <= 0.002) continue;
      e.score = lv * e.lumens * (e.spotIdx >= 0 ? 1.25 : 1);   // mevcut atamaya küçük öncelik (titremesin)
      cand.push(e);
    }
    cand.sort(byScore);
    const n = Math.min(this.spots.length, cand.length);
    for (let i = 0; i < n; i++) cand[i].keepStamp = stamp;
    // mevcut atamaları koru, düşenleri boşalt
    for (let i = 0; i < this.spots.length; i++) {
      const e = this.owner[i];
      if (e && e.alive && e.keepStamp === stamp) continue;
      if (e) e.spotIdx = -1;
      this.owner[i] = null;
    }
    // boş yuvaları yeni gelenlerle doldur
    let slot = 0;
    for (let k = 0; k < n; k++) {
      const e = cand[k];
      if (e.spotIdx >= 0 && this.owner[e.spotIdx] === e) continue;
      while (slot < this.spots.length && this.owner[slot]) slot++;
      if (slot >= this.spots.length) break;
      this.owner[slot] = e; e.spotIdx = slot;
    }
  }

  release(e) {
    for (let i = 0; i < this.owner.length; i++) if (this.owner[i] === e) { this.owner[i] = null; this.spots[i].intensity = 0; }
    e.spotIdx = -1;
  }
  clear() { for (let i = 0; i < this.owner.length; i++) { if (this.owner[i]) this.owner[i].spotIdx = -1; this.owner[i] = null; this.spots[i].intensity = 0; } }
}
