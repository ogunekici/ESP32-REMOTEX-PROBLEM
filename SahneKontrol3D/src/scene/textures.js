// scene/textures.js — çevrimdışı, kodla üretilen dokular (CanvasTexture)
import * as THREE from 'three';
import { rng, markShared } from './util.js';

const cache = new Map();
let maxAniso = 4;
export function setAnisotropy(n) { maxAniso = Math.max(1, Math.min(8, n || 1)); }

function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  t.needsUpdate = true;
  return markShared(t);
}
function once(key, fn) { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); }

/** Basit değer gürültüsü ile ince taneli doku ekler. */
function grain(ctx, w, h, amount, seed, alpha = 1) {
  const img = ctx.getImageData(0, 0, w, h), d = img.data, r = rng(seed);
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amount * alpha;
    d[i] = Math.max(0, Math.min(255, d[i] + n)); d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n)); d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
}
function blotches(ctx, w, h, n, rmin, rmax, colors, seed, alpha) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = rmin + r() * (rmax - rmin);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const c = colors[(r() * colors.length) | 0];
    g.addColorStop(0, c.replace('A', String(alpha))); g.addColorStop(1, c.replace('A', '0'));
    ctx.fillStyle = g;
    // kenarlarda tekrar eden doku için sarmalı çiz
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      if (x + ox + rad < 0 || x + ox - rad > w || y + oy + rad < 0 || y + oy - rad > h) continue;
      ctx.save(); ctx.translate(ox, oy); ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2); ctx.restore();
    }
  }
}

// ---------------------------------------------------------------------
// Zemin dokuları: {map, meters (dokunun kapladığı metre), roughness, metalness, albedo}
// ---------------------------------------------------------------------
export const FLOOR_TYPES = ['parke', 'beton', 'hali', 'cim', 'mermer', 'siyah', 'beyaz', 'karo'];

export function floorTexture(type) {
  if (!FLOOR_TYPES.includes(type)) type = 'parke';
  return once('floor-' + type, () => {
    const S = 512, c = canvas(S), ctx = c.getContext('2d');
    let meters = 2, roughness = 0.8, metalness = 0, albedo = 0.3;
    if (type === 'parke') {
      meters = 2.4; roughness = 0.55; albedo = 0.32;
      const r = rng(11), rows = 16, ph = S / rows; // 0.15 m döşeme
      for (let row = 0; row < rows; row++) {
        let x = -r() * S * 0.5;
        while (x < S) {
          const len = S * (0.35 + r() * 0.3);
          const l = 34 + r() * 16, hue = 26 + r() * 8, sat = 45 + r() * 15;
          ctx.fillStyle = `hsl(${hue},${sat}%,${l}%)`;
          ctx.fillRect(x, row * ph, len, ph);
          // damarlar
          ctx.strokeStyle = `hsla(${hue - 4},${sat}%,${l - 10}%,0.35)`; ctx.lineWidth = 1;
          for (let k = 0; k < 5; k++) {
            const yy = row * ph + 2 + r() * (ph - 4);
            ctx.beginPath(); ctx.moveTo(x, yy);
            ctx.bezierCurveTo(x + len * 0.3, yy + (r() - 0.5) * 4, x + len * 0.6, yy + (r() - 0.5) * 4, x + len, yy + (r() - 0.5) * 3);
            ctx.stroke();
          }
          ctx.fillStyle = 'rgba(20,10,4,0.55)'; ctx.fillRect(x, row * ph, 1.5, ph); // uç birleşimi
          x += len;
        }
        ctx.fillStyle = 'rgba(15,8,3,0.6)'; ctx.fillRect(0, row * ph, S, 1.2);
      }
      grain(ctx, S, S, 10, 3);
    } else if (type === 'beton') {
      meters = 4; roughness = 0.9; albedo = 0.3;
      ctx.fillStyle = '#6d6e6f'; ctx.fillRect(0, 0, S, S);
      blotches(ctx, S, S, 70, 20, 90, ['rgba(40,40,42,A)', 'rgba(140,140,138,A)'], 5, 0.18);
      grain(ctx, S, S, 26, 7);
      ctx.strokeStyle = 'rgba(30,30,30,0.5)'; ctx.lineWidth = 2; ctx.strokeRect(0, 0, S, S); // derz
    } else if (type === 'hali') {
      meters = 1.5; roughness = 0.97; albedo = 0.18;
      ctx.fillStyle = '#5a1620'; ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = 'rgba(200,150,80,0.35)'; ctx.lineWidth = 6;
      const q = S / 2;
      for (const [cx, cy] of [[0, 0], [q, q], [S, 0], [0, S], [S, S]]) {
        ctx.beginPath(); ctx.moveTo(cx, cy - q * 0.8); ctx.lineTo(cx + q * 0.8, cy); ctx.lineTo(cx, cy + q * 0.8); ctx.lineTo(cx - q * 0.8, cy); ctx.closePath(); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, q * 0.22, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(30,5,10,0.5)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(q, q, q * 0.45, 0, Math.PI * 2); ctx.stroke();
      grain(ctx, S, S, 34, 13);
    } else if (type === 'cim') {
      meters = 3; roughness = 1; albedo = 0.14;
      ctx.fillStyle = '#2b4a1f'; ctx.fillRect(0, 0, S, S);
      blotches(ctx, S, S, 60, 20, 70, ['rgba(70,100,35,A)', 'rgba(20,40,15,A)'], 17, 0.35);
      const r = rng(19);
      for (let i = 0; i < 9000; i++) {
        const x = r() * S, y = r() * S, l = 4 + r() * 7;
        ctx.strokeStyle = `hsla(${90 + r() * 25},${40 + r() * 25}%,${16 + r() * 22}%,0.8)`; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (r() - 0.5) * 3, y - l); ctx.stroke();
      }
    } else if (type === 'mermer') {
      meters = 1.2; roughness = 0.18; albedo = 0.6;
      ctx.fillStyle = '#d9d6d0'; ctx.fillRect(0, 0, S, S);
      blotches(ctx, S, S, 30, 40, 140, ['rgba(190,185,178,A)', 'rgba(235,233,228,A)'], 23, 0.5);
      const r = rng(29);
      for (let v = 0; v < 7; v++) {
        let x = r() * S, y = 0;
        ctx.strokeStyle = `rgba(110,105,100,${0.18 + r() * 0.25})`; ctx.lineWidth = 0.6 + r() * 1.8;
        ctx.beginPath(); ctx.moveTo(x, y);
        while (y < S) { x += (r() - 0.5) * 22; y += 6 + r() * 12; ctx.lineTo(x, y); }
        ctx.stroke();
      }
      grain(ctx, S, S, 6, 31);
      ctx.strokeStyle = 'rgba(120,115,110,0.5)'; ctx.lineWidth = 2; ctx.strokeRect(0, 0, S, S);
    } else if (type === 'siyah') {
      meters = 2; roughness = 0.14; albedo = 0.05;
      ctx.fillStyle = '#0b0b0d'; ctx.fillRect(0, 0, S, S);
      blotches(ctx, S, S, 25, 40, 140, ['rgba(28,28,32,A)'], 37, 0.6);
      grain(ctx, S, S, 6, 41);
    } else if (type === 'beyaz') {
      meters = 2; roughness = 0.3; albedo = 0.75;
      ctx.fillStyle = '#e4e4e2'; ctx.fillRect(0, 0, S, S);
      blotches(ctx, S, S, 25, 40, 140, ['rgba(210,210,206,A)'], 43, 0.6);
      grain(ctx, S, S, 6, 47);
    } else if (type === 'karo') {
      meters = 1.2; roughness = 0.35; albedo = 0.45;
      const n = 2, ts = S / n, r = rng(53);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const l = 70 + r() * 6;
        ctx.fillStyle = `hsl(36,22%,${l}%)`; ctx.fillRect(i * ts, j * ts, ts, ts);
      }
      blotches(ctx, S, S, 30, 20, 80, ['rgba(150,130,100,A)'], 59, 0.15);
      grain(ctx, S, S, 10, 61);
      ctx.fillStyle = '#6b655c';
      for (let i = 0; i <= n; i++) { ctx.fillRect(i * ts - 2, 0, 4, S); ctx.fillRect(0, i * ts - 2, S, 4); }
    }
    const map = tex(c);
    return { map, meters, roughness, metalness, albedo };
  });
}

/** Duvar sıva dokusu (gri; renk malzeme rengiyle çarpılır). */
export function plasterTexture() {
  return once('plaster', () => {
    const S = 256, c = canvas(S), ctx = c.getContext('2d');
    ctx.fillStyle = '#d8d8d8'; ctx.fillRect(0, 0, S, S);
    blotches(ctx, S, S, 40, 10, 50, ['rgba(180,180,180,A)', 'rgba(240,240,240,A)'], 71, 0.35);
    grain(ctx, S, S, 16, 73);
    return tex(c);
  });
}

/** Işıma (lens parıltısı) için yumuşak dairesel doku. */
export function glowTexture() {
  return once('glow', () => {
    const S = 128, c = canvas(S), ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.12, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.22)'); g.addColorStop(0.7, 'rgba(255,255,255,0.05)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    return tex(c, { srgb: false, repeat: false });
  });
}

/** Zemin ışık havuzu: merkezi parlak, kenarı yumuşak disk. */
export function poolTexture() {
  return once('pool', () => {
    const S = 128, c = canvas(S), ctx = c.getContext('2d');
    const img = ctx.createImageData(S, S), d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = (x + 0.5) / S * 2 - 1, dy = (y + 0.5) / S * 2 - 1, r = Math.sqrt(dx * dx + dy * dy);
      let v = 1 - smooth(0.62, 1.0, r);           // yumuşak kenar
      v *= 0.55 + 0.45 * (1 - r * r);             // merkez sıcak nokta
      const i = (y * S + x) * 4; d[i] = d[i + 1] = d[i + 2] = Math.round(255 * Math.max(0, v)); d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return tex(c, { srgb: false, repeat: false });
  });
}
function smooth(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

/** Duman/bulut parçacığı. */
export function cloudTexture() {
  return once('cloud', () => {
    const S = 64, c = canvas(S), ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.5, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    return tex(c, { srgb: false, repeat: false });
  });
}

/** LED bar hücre dokusu (u yönünde tekrar eder). */
export function cellsTexture() {
  return once('cells', () => {
    const S = 64, c = canvas(S), ctx = c.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S, S);
    const g = ctx.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S * 0.42);
    g.addColorStop(0, '#fff'); g.addColorStop(0.6, '#ddd'); g.addColorStop(1, '#222');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(S / 2, S / 2, S * 0.4, 0, Math.PI * 2); ctx.fill();
    return tex(c, { srgb: false });
  });
}

/** Hoparlör ön yüz (ızgara + sürücüler). kind: box|sub|la|column|monitor|ceiling */
export function grilleTexture(kind) {
  return once('grille-' + kind, () => {
    const W = 256, H = kind === 'column' ? 1024 : kind === 'la' ? 96 : 256;
    const c = canvas(W, H), ctx = c.getContext('2d');
    ctx.fillStyle = '#202124'; ctx.fillRect(0, 0, W, H);
    const driver = (x, y, r) => {
      const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
      g.addColorStop(0, '#3a3b3f'); g.addColorStop(0.25, '#161618'); g.addColorStop(0.85, '#2a2b2e'); g.addColorStop(1, '#0b0b0c');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    };
    const horn = (x, y, w, h) => {
      const g = ctx.createLinearGradient(x, y, x, y + h); g.addColorStop(0, '#2c2d31'); g.addColorStop(0.5, '#0c0c0d'); g.addColorStop(1, '#2c2d31');
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    };
    if (kind === 'box' || kind === 'monitor') { driver(W / 2, H * 0.64, W * 0.36); horn(W * 0.22, H * 0.08, W * 0.56, H * 0.2); }
    else if (kind === 'sub') { driver(W / 2, H / 2, W * 0.44); }
    else if (kind === 'la') { driver(W * 0.2, H / 2, H * 0.4); driver(W * 0.8, H / 2, H * 0.4); horn(W * 0.38, H * 0.12, W * 0.24, H * 0.76); }
    else if (kind === 'column') { for (let i = 0; i < 8; i++) driver(W / 2, H * (i + 0.5) / 8, W * 0.36); }
    else if (kind === 'ceiling') {
      ctx.fillStyle = '#e8e8e6'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#bdbdbb';
      for (let y = 4; y < H; y += 7) for (let x = 4; x < W; x += 7) { ctx.beginPath(); ctx.arc(x + ((y / 7) % 2) * 3, y, 1.6, 0, Math.PI * 2); ctx.fill(); }
      return tex(c, { repeat: false });
    }
    // delikli metal ızgara
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    for (let y = 3; y < H; y += 6) for (let x = 3; x < W; x += 6) { ctx.beginPath(); ctx.arc(x, y, 1.5, 0, Math.PI * 2); ctx.fill(); }
    ctx.strokeStyle = '#3c3d42'; ctx.lineWidth = 6; ctx.strokeRect(0, 0, W, H);
    return tex(c, { repeat: false });
  });
}

/** LED dans pisti karoları. */
export function danceTexture() {
  return once('dance', () => {
    const S = 256, c = canvas(S), ctx = c.getContext('2d');
    ctx.fillStyle = '#101014'; ctx.fillRect(0, 0, S, S);
    const n = 2, ts = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const g = ctx.createRadialGradient(i * ts + ts / 2, j * ts + ts / 2, 4, i * ts + ts / 2, j * ts + ts / 2, ts * 0.7);
      const on = (i + j) % 2 === 0;
      g.addColorStop(0, on ? '#f2f2f4' : '#2a2a30'); g.addColorStop(1, on ? '#b9b9c2' : '#18181c');
      ctx.fillStyle = g; ctx.fillRect(i * ts + 3, j * ts + 3, ts - 6, ts - 6);
    }
    return tex(c);
  });
}

/** Dokunun bir kopyası (aynı kaynak, farklı tekrar). */
export function repeated(t, rx, ry) {
  const k = t.uuid + '|' + rx.toFixed(2) + '|' + ry.toFixed(2);
  return once(k, () => { const c = t.clone(); c.repeat.set(rx, ry); c.needsUpdate = true; return markShared(c); });
}
