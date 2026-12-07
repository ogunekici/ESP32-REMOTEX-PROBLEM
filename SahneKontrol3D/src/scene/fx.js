// scene/fx.js — görsel ışık efektleri: hacimsel ışın konisi, zemin/duvar ışık havuzu, lens parıltısı,
// lazer yelpazesi, hazer dumanı. Hepsi additive ve depthWrite=false.
import * as THREE from 'three';
import { glowTexture, poolTexture, cloudTexture } from './textures.js';
import { markShared } from './util.js';

// ---------------------------------------------------------------------
// Hacimsel ışın
// ---------------------------------------------------------------------
const BEAM_VERT = `
uniform float uLen; uniform vec2 uR0; uniform float uSpread;
varying float vT; varying vec3 vN; varying vec3 vV; varying float vR;
void main(){
  float t = -position.y;
  vT = t;
  vec2 r = uR0 + vec2(uSpread * t);
  vR = (r.x + r.y) * 0.5;
  vec3 p = vec3(position.x * r.x, -t * uLen, position.z * r.y);
  vec3 n = normalize(vec3(position.x * uLen, uSpread, position.z * uLen));
  vN = normalize(normalMatrix * n);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vV = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;
const BEAM_FRAG = `
uniform vec3 uColor; uniform float uIntensity; uniform float uRef; uniform float uLen;
varying float vT; varying vec3 vN; varying vec3 vV; varying float vR;
void main(){
  vec3 V = normalize(vV);
  float f = abs(dot(normalize(vN), V));
  float edge = pow(f, 1.8);
  float spread = pow(uRef / (uRef + vR), 0.85);
  float startFade = smoothstep(0.0, 0.12, vT * uLen);
  float endFade = 1.0 - smoothstep(0.82, 1.0, vT) * 0.65;
  float a = uIntensity * edge * spread * startFade * endFade;
  gl_FragColor = vec4(uColor * a, 1.0);
}`;

let beamGeo = null;
export function getBeamGeometry() {
  if (!beamGeo) {
    beamGeo = new THREE.CylinderGeometry(1, 1, 1, 36, 8, true);
    beamGeo.translate(0, -0.5, 0);
    beamGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.5, 0), 1e4); // gerçek boyut uniform ile
    markShared(beamGeo);
  }
  return beamGeo;
}
let beamBase = null;
export function makeBeamMaterial() {
  if (!beamBase) {
    beamBase = new THREE.ShaderMaterial({
      vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG,
      uniforms: { uLen: { value: 1 }, uR0: { value: new THREE.Vector2(0.05, 0.05) }, uSpread: { value: 0.2 }, uColor: { value: new THREE.Color(1, 1, 1) }, uIntensity: { value: 0 }, uRef: { value: 0.25 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    });
  }
  return beamBase.clone();
}

// ---------------------------------------------------------------------
// Işık havuzu (zemin / duvar dekali) ve lens parıltısı
// ---------------------------------------------------------------------
let poolGeo = null;
export function getPoolGeometry() {
  if (!poolGeo) poolGeo = markShared(new THREE.PlaneGeometry(1, 1));
  return poolGeo;
}
export function makePoolMaterial() {
  return new THREE.MeshBasicMaterial({
    map: poolTexture(), color: 0x000000, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false,
  });
}
export function makeGlowMaterial() {
  return new THREE.SpriteMaterial({ map: glowTexture(), color: 0x000000, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
}

// ---------------------------------------------------------------------
// Lazer: ince çizgi yelpazesi + yüzey noktaları
// ---------------------------------------------------------------------
export const LASER_N = 24;
export function makeLaser() {
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LASER_N * 6), 3).setUsage(THREE.DynamicDrawUsage));
  lg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(LASER_N * 6), 3).setUsage(THREE.DynamicDrawUsage));
  const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
  lines.frustumCulled = false;
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LASER_N * 3), 3).setUsage(THREE.DynamicDrawUsage));
  pg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(LASER_N * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const dots = new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.09, map: glowTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
  dots.frustumCulled = false;
  const g = new THREE.Group(); g.add(lines, dots);
  return { group: g, lines, dots };
}

/** Lazer deseninin yerel yönleri (−Y ana eksen). out: Float32Array(N*3). Döner: kullanılan ışın sayısı. */
export function laserPattern(pattern, speed, t, out) {
  const sp = 0.25 + (speed / 255) * 3.2;
  const N = LASER_N;
  if (pattern < 85) {                       // yelpaze: dikey tarama yapan düzlemsel yelpaze
    const tilt = Math.sin(t * sp) * 0.42, spread = 0.95 + Math.sin(t * sp * 0.37) * 0.25;
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    for (let i = 0; i < N; i++) {
      const a = (i / (N - 1) - 0.5) * spread;
      const x = Math.sin(a), y = -Math.cos(a);
      out[i * 3] = x; out[i * 3 + 1] = y * ct; out[i * 3 + 2] = y * st;
    }
  } else {
    const tunnel = pattern >= 170;
    const half = tunnel ? 0.16 + Math.sin(t * sp * 0.8) * 0.1 : 0.32;
    const rot = t * sp * (tunnel ? 2.2 : 1);
    const ch = Math.cos(half), sh = Math.sin(half);
    for (let i = 0; i < N; i++) {
      const p = rot + (i / N) * Math.PI * 2;
      out[i * 3] = sh * Math.cos(p); out[i * 3 + 1] = -ch; out[i * 3 + 2] = sh * Math.sin(p);
    }
  }
  return N;
}

// ---------------------------------------------------------------------
// Hazer / duman parçacıkları
// ---------------------------------------------------------------------
const HAZE_N = 70;
const HAZE_VERT = `attribute float aLife; attribute float aSeed; uniform float uScale; varying float vA; varying float vSeed;
void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0);
  gl_PointSize = uScale * (0.35 + aLife * 1.9) / max(0.1, -mv.z);
  vA = sin(aLife * 3.14159) * step(0.001, aLife); vSeed = aSeed;
  gl_Position = projectionMatrix * mv; }`;
const HAZE_FRAG = `uniform sampler2D uMap; uniform float uOpacity; uniform vec3 uColor; varying float vA; varying float vSeed;
void main(){ vec2 c = gl_PointCoord - 0.5; float s = sin(vSeed*6.28), co = cos(vSeed*6.28);
  vec2 r = vec2(c.x*co - c.y*s, c.x*s + c.y*co) + 0.5;
  float a = texture2D(uMap, r).a * vA * uOpacity;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, a); }`;

export class Haze {
  constructor() {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(HAZE_N * 3); this.vel = new Float32Array(HAZE_N * 3);
    this.life = new Float32Array(HAZE_N); this.seed = new Float32Array(HAZE_N);
    for (let i = 0; i < HAZE_N; i++) this.seed[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aLife', new THREE.BufferAttribute(this.life, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSeed', new THREE.BufferAttribute(this.seed, 1));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: HAZE_VERT, fragmentShader: HAZE_FRAG, transparent: true, depthWrite: false, fog: false,
      uniforms: { uMap: { value: cloudTexture() }, uOpacity: { value: 0.3 }, uColor: { value: new THREE.Color(0.62, 0.64, 0.68) }, uScale: { value: 900 } },
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.acc = 0; this.next = 0;
  }
  /** origin/dir: dünya koordinatı (ağız ve yön). out: 0..1 çıkış. */
  update(dt, out, ox, oy, oz, dx, dy, dz, pxScale) {
    const P = this.pos, V = this.vel, L = this.life;
    this.mat.uniforms.uScale.value = pxScale;
    this.mat.uniforms.uOpacity.value = 0.12 + 0.25 * Math.min(1, out * 1.5);
    let alive = 0;
    for (let i = 0; i < HAZE_N; i++) {
      if (L[i] <= 0) continue;
      L[i] += dt / 4.5;
      if (L[i] >= 1) { L[i] = 0; continue; }
      alive++;
      const k = Math.exp(-dt * 0.9);
      V[i * 3] *= k; V[i * 3 + 2] *= k; V[i * 3 + 1] = V[i * 3 + 1] * k + dt * 0.06;
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
    }
    if (out > 0.01) {
      this.acc += dt * (4 + out * 14);
      while (this.acc >= 1) {
        this.acc -= 1;
        const i = this.next; this.next = (this.next + 1) % HAZE_N;
        L[i] = 0.002;
        P[i * 3] = ox; P[i * 3 + 1] = oy; P[i * 3 + 2] = oz;
        const sp = 0.9 + Math.random() * 0.8 * (0.5 + out);
        V[i * 3] = dx * sp + (Math.random() - 0.5) * 0.35;
        V[i * 3 + 1] = dy * sp + Math.random() * 0.12;
        V[i * 3 + 2] = dz * sp + (Math.random() - 0.5) * 0.35;
      }
    } else this.acc = 0;
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.aLife.needsUpdate = true;
    this.points.visible = alive > 0 || out > 0.01;
  }
  dispose() { this.points.geometry.dispose(); this.mat.dispose(); }
}
