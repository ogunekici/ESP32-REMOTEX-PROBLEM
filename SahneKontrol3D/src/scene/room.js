// scene/room.js — mekân: zemin, duvarlar, süpürgelik, tavan, açık hava gökyüzü, ızgara, ortam ışığı
import * as THREE from 'three';
import { floorTexture, plasterTexture } from './textures.js';
import { disposeTree, rng } from './util.js';

const SKY_VERT = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const SKY_FRAG = `uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uGlow; varying vec3 vDir;
void main(){ float h = clamp(vDir.y, -0.2, 1.0); float k = pow(max(h,0.0), 0.45);
  vec3 c = mix(uHor, uTop, k) + uGlow * pow(1.0 - max(h,0.0), 6.0);
  gl_FragColor = vec4(c, 1.0); }`;

export class Room {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group(); this.root.name = 'oda';
    scene.add(this.root);
    this.hemi = new THREE.HemisphereLight(0xfff0e0, 0x6e655c, 0.5);
    this.amb = new THREE.AmbientLight(0xffffff, 0.1);
    scene.add(this.hemi, this.amb);
    this.pickables = [];           // ışın testi için yüzeyler
    this.bounds = { hw: 10, hd: 7, h: 6, walls: true, ceiling: false, outdoor: false, maxDist: 40 };
    this.floorAlbedo = 0.3; this.wallAlbedo = 0.2;
    this.grid = null; this.sky = null; this.stars = null;
    this.area = null;
  }

  build(area) {
    this.area = area;
    disposeTree(this.root);
    this.root.clear();
    for (const t of this._texs || []) t.dispose();
    this._texs = [];
    this.pickables = [];
    const W = Math.max(1, +area.width || 20), D = Math.max(1, +area.depth || 14), H = Math.max(2, +area.height || 6);
    const outdoor = !!area.outdoor, walls = !outdoor && area.walls !== false, ceiling = !outdoor && !!area.ceiling;
    this.bounds = { hw: W / 2, hd: D / 2, h: H, walls, ceiling, outdoor, maxDist: outdoor || !walls ? 40 : 60 };

    // --- zemin ---
    const ft = floorTexture(area.floor);
    const fmap = ft.map.clone(); fmap.repeat.set(W / ft.meters, D / ft.meters); fmap.needsUpdate = true; this._texs.push(fmap);
    const floorMat = new THREE.MeshStandardMaterial({ map: fmap, roughness: ft.roughness, metalness: ft.metalness });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat);
    floor.rotation.x = -Math.PI / 2; floor.name = 'zemin'; floor.userData.surface = 'floor';
    this.root.add(floor); this.pickables.push(floor);
    this.floorAlbedo = ft.albedo;

    // --- duvarlar (yalnız iç yüzü çizilir → dışarıdan bakınca kendiliğinden kaybolur) ---
    const wc = new THREE.Color(area.wallColor || '#3a3d45');
    this.wallAlbedo = Math.max(0.03, (wc.r + wc.g + wc.b) / 3);
    if (walls) {
      const pl = plasterTexture();
      const wallMat = new THREE.MeshStandardMaterial({ color: wc, map: pl, roughness: 0.92 });
      const baseMat = new THREE.MeshStandardMaterial({ color: wc.clone().multiplyScalar(0.35), roughness: 0.6 });
      const trimMat = new THREE.MeshStandardMaterial({ color: wc.clone().lerp(new THREE.Color(1, 1, 1), 0.25), roughness: 0.7 });
      const defs = [
        { len: W, pos: [0, 0, -D / 2], ry: 0 },
        { len: W, pos: [0, 0, D / 2], ry: Math.PI },
        { len: D, pos: [-W / 2, 0, 0], ry: Math.PI / 2 },
        { len: D, pos: [W / 2, 0, 0], ry: -Math.PI / 2 },
      ];
      for (const d of defs) {
        const g = new THREE.Group(); g.position.set(...d.pos); g.rotation.y = d.ry;
        const wm = wallMat.clone(); wm.map = pl.clone(); wm.map.repeat.set(d.len / 3, H / 3); wm.map.needsUpdate = true; this._texs.push(wm.map);
        const wall = new THREE.Mesh(new THREE.PlaneGeometry(d.len, H), wm);
        wall.position.y = H / 2; wall.userData.surface = 'wall';
        g.add(wall); this.pickables.push(wall);
        // süpürgelik: ön yüz + üst kapak
        const bf = new THREE.Mesh(new THREE.PlaneGeometry(d.len, 0.12), baseMat);
        bf.position.set(0, 0.06, 0.018);
        const bt = new THREE.Mesh(new THREE.PlaneGeometry(d.len, 0.018), baseMat);
        bt.rotation.x = -Math.PI / 2; bt.position.set(0, 0.12, 0.009);
        // tavan pervazı
        const tf = new THREE.Mesh(new THREE.PlaneGeometry(d.len, 0.1), trimMat);
        tf.position.set(0, H - 0.05, 0.03);
        const tb = new THREE.Mesh(new THREE.PlaneGeometry(d.len, 0.03), trimMat);
        tb.rotation.x = Math.PI / 2; tb.position.set(0, H - 0.1, 0.015);
        g.add(bf, bt, tf, tb);
        this.root.add(g);
      }
      wallMat.dispose();
    }
    if (ceiling) {
      const cm = new THREE.MeshStandardMaterial({ color: wc.clone().lerp(new THREE.Color(0.85, 0.85, 0.85), 0.5), roughness: 0.95 });
      const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), cm);
      ceil.rotation.x = Math.PI / 2; ceil.position.y = H; ceil.userData.surface = 'ceiling';
      this.root.add(ceil); this.pickables.push(ceil);
    }

    // --- açık hava: gökyüzü kubbesi, yıldızlar, geniş zemin ---
    this.sky = null; this.stars = null;
    if (outdoor || !walls) {
      const R = 420;
      const skyMat = new THREE.ShaderMaterial({
        vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() } },
      });
      this.sky = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 16), skyMat);
      this.sky.renderOrder = -10; this.sky.frustumCulled = false;
      this.root.add(this.sky);
      const n = 1600, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), r = rng(97);
      for (let i = 0; i < n; i++) {
        const u = r() * Math.PI * 2, v = Math.acos(1 - r() * 0.95), rr = R * 0.95;
        pos[i * 3] = Math.sin(v) * Math.cos(u) * rr; pos[i * 3 + 1] = Math.cos(v) * rr; pos[i * 3 + 2] = Math.sin(v) * Math.sin(u) * rr;
        const b = 0.35 + Math.pow(r(), 3) * 0.65, tint = r();
        col[i * 3] = b * (tint > 0.8 ? 1 : 0.85); col[i * 3 + 1] = b * 0.9; col[i * 3 + 2] = b * (tint < 0.3 ? 1 : 0.85);
      }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
      this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, fog: false }));
      this.stars.frustumCulled = false;
      this.root.add(this.stars);
      const gt = floorTexture('cim');
      const gmap = gt.map.clone(); gmap.repeat.set(160, 160); gmap.needsUpdate = true; this._texs.push(gmap);
      const ground = new THREE.Mesh(new THREE.CircleGeometry(380, 48),
        new THREE.MeshStandardMaterial({ map: gmap, color: outdoor ? 0x6b7a66 : 0x3a3a3a, roughness: 1 }));
      ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.userData.surface = 'floor';
      this.root.add(ground); this.pickables.push(ground);
    }
    this.scene.background = new THREE.Color(0x07080b);
    this.scene.fog = (outdoor || !walls) ? new THREE.Fog(0x0a1020, 60, 380) : null;
    this.buildGrid();
    if (this.view) this.setView(this.view);
  }

  buildGrid() {
    if (this.grid) { this.grid.geometry.dispose(); this.grid.material.dispose(); this.root.remove(this.grid); }
    const { hw, hd } = this.bounds;
    const pos = [], col = [];
    const push = (x1, z1, x2, z2, major) => {
      pos.push(x1, 0, z1, x2, 0, z2);
      const c = major ? 0.42 : 0.2; col.push(c, c, c, c, c, c);
    };
    for (let x = Math.ceil(-hw); x <= Math.floor(hw); x++) push(x, -hd, x, hd, x % 5 === 0);
    for (let z = Math.ceil(-hd); z <= Math.floor(hd); z++) push(-hw, z, hw, z, z % 5 === 0);
    // alan sınırı
    push(-hw, -hd, hw, -hd, true); push(-hw, hd, hw, hd, true); push(-hw, -hd, -hw, hd, true); push(hw, -hd, hw, hd, true);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.grid = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.grid.position.y = 0.004; this.grid.renderOrder = 1;
    this.root.add(this.grid);
    if (this.view) this.grid.visible = !!this.view.grid;
  }

  setView(view) {
    this.view = view;
    if (this.grid) this.grid.visible = !!view.grid;
    const a = Math.max(0, Math.min(1, +view.ambient || 0));
    const out = this.bounds.outdoor || !this.bounds.walls;
    this.hemi.intensity = (out ? 0.12 : 0.28) + a * (out ? 4.5 : 6.2);
    this.amb.intensity = 0.05 + a * 0.9;
    if (out) { this.hemi.color.setHex(0x9fb4e8); this.hemi.groundColor.setHex(0x2a3020); }
    else { this.hemi.color.setHex(0xfff0e0); this.hemi.groundColor.setHex(0x6e655c); }
    if (this.sky) {
      const u = this.sky.material.uniforms;
      u.uTop.value.setRGB(0.004 + a * 0.08, 0.008 + a * 0.12, 0.03 + a * 0.3, THREE.SRGBColorSpace);
      u.uHor.value.setRGB(0.03 + a * 0.35, 0.05 + a * 0.38, 0.11 + a * 0.45, THREE.SRGBColorSpace);
      u.uGlow.value.setRGB(0.05 * (1 - a), 0.03 * (1 - a), 0.06, THREE.SRGBColorSpace);
      this.stars.material.opacity = Math.max(0, 1 - a * 1.4);
      this.stars.visible = this.stars.material.opacity > 0.01;
      if (this.scene.fog) this.scene.fog.color.copy(u.uHor.value);
    }
  }

  /** Bir yüzey çarpması için yansıtma katsayısı (sahte havuz parlaklığı). */
  albedo(surf) { return surf === 'wall' ? this.wallAlbedo : surf === 'ceiling' ? 0.5 : surf === 'platform' ? 0.25 : this.floorAlbedo; }
}
