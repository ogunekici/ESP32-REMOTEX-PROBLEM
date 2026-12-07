// ui/icons.js — küçük satır içi SVG simgeler (ışık tipi / hoparlör / dekor şekli ve arayüz düğmeleri)

const P = {
  // --- ışıklar ---
  'l-par': '<path d="M8 3h8v8.5a4 4 0 0 1-8 0z"/><path d="M6 4h12"/><path d="M9 18.5l-2 3M15 18.5l2 3M12 18.5v3"/>',
  'l-wash': '<path d="M5 21h14M9 21v-2h6v2"/><path d="M6.5 19V10M17.5 19V10"/><rect x="8" y="6" width="8" height="9" rx="3.5"/><circle cx="12" cy="10.5" r="2.2"/>',
  'l-spot': '<path d="M5 21h14M9 21v-2h6v2"/><path d="M6.5 19V10M17.5 19V10"/><rect x="8" y="5" width="8" height="10" rx="2"/><circle cx="12" cy="10" r="1.6"/><path d="M12 5V2"/>',
  'l-beam': '<path d="M5 21h14M9 21v-2h6v2"/><path d="M6.5 19V10M17.5 19V10"/><rect x="8.5" y="7" width="7" height="8" rx="2"/><path d="M12 7V1.5M10.5 6.5l-1-4M13.5 6.5l1-4"/>',
  'l-bar': '<rect x="2" y="9" width="20" height="6" rx="1.5"/><circle cx="6" cy="12" r="1"/><circle cx="10" cy="12" r="1"/><circle cx="14" cy="12" r="1"/><circle cx="18" cy="12" r="1"/>',
  'l-pixel': '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>',
  'l-strip': '<path d="M2 15c3-5 6 3 10-1s7-4 10-3"/><circle cx="5" cy="13" r=".8"/><circle cx="12" cy="14" r=".8"/><circle cx="19" cy="11.2" r=".8"/>',
  'l-strobe': '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M13 7.5l-3.5 5h4L10 17"/>',
  'l-blinder': '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="8" cy="12" r="3"/><circle cx="16" cy="12" r="3"/>',
  'l-laser': '<rect x="3" y="14" width="9" height="7" rx="1.5"/><path d="M12 16L22 4M12 17L22 10M12 18l10 2"/>',
  'l-hazer': '<rect x="2" y="12" width="10" height="8" rx="1.5"/><path d="M12 15c2-2 3 0 5-1.5s3-.5 5-2M13 10c1.5-1.5 3 .5 4.5-1s2.5-1 4-1"/>',
  'l-fresnel': '<rect x="4" y="6" width="12" height="12" rx="2"/><circle cx="16" cy="12" r="4"/><circle cx="16" cy="12" r="1.8"/><path d="M4 18l-1 3h6"/>',
  'l-profile': '<path d="M3 9h7l3-2v10l-3-2H3z"/><path d="M13 8h6v8h-6"/><path d="M19 10h3v4h-3"/>',
  'l-downlight': '<path d="M3 5h18"/><path d="M8 5v3h8V5"/><path d="M9 9l-4 11M15 9l4 11" stroke-dasharray="2 2"/>',
  'l-wallwash': '<path d="M4 3v18"/><rect x="6" y="15" width="5" height="5" rx="1"/><path d="M8 14l-3-9M10 14l-1-10" stroke-dasharray="2 2"/>',
  'l-uplight': '<path d="M3 20h18"/><rect x="9" y="15" width="6" height="5" rx="1"/><path d="M10 14L6 3M14 14l4-11" stroke-dasharray="2 2"/>',
  // --- hoparlörler ---
  's-box': '<rect x="6" y="2.5" width="12" height="19" rx="2"/><circle cx="12" cy="7" r="2"/><circle cx="12" cy="15" r="3.6"/>',
  's-sub': '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="1.5"/>',
  's-linearray': '<path d="M5 3h14l-1 4H6zM6 8h12l-1.5 4h-9zM7.5 13h9l-2 4h-5zM9.5 18h5l-1.5 3h-2z"/>',
  's-column': '<rect x="8.5" y="2" width="7" height="20" rx="2"/><circle cx="12" cy="6" r="1.4"/><circle cx="12" cy="10" r="1.4"/><circle cx="12" cy="14" r="1.4"/><circle cx="12" cy="18" r="1.4"/>',
  's-ceiling': '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 7v10M7 12h10"/>',
  's-monitor': '<path d="M3 19h18L16 6H6z"/><circle cx="11.5" cy="13.5" r="3"/>',
  // --- dekor ---
  'p-box': '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  'p-cylinder': '<ellipse cx="12" cy="5.5" rx="7" ry="2.5"/><path d="M5 5.5v13c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-13"/>',
  'p-truss': '<rect x="2" y="8" width="20" height="8"/><path d="M2 16l4-8 4 8 4-8 4 8 4-8"/>',
  'p-tower': '<rect x="8" y="2" width="8" height="20"/><path d="M8 22l8-5-8-5 8-5-8-5"/>',
  'p-stage': '<path d="M2 11l5-4h15l-5 4z"/><path d="M2 11v6h15v-6M17 17l5-4V7"/>',
  'p-table-round': '<ellipse cx="12" cy="9" rx="9" ry="3.5"/><path d="M12 12.5V20M8 21h8"/>',
  'p-table-rect': '<path d="M2 8h20l-2 3H4z"/><path d="M5 11v9M19 11v9"/>',
  'p-chair': '<path d="M7 3v18M7 12h10v9M7 12V3"/><path d="M7 12h10"/>',
  'p-person': '<circle cx="12" cy="5" r="2.6"/><path d="M8 22v-8l-1-1V10a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v3l-1 1v8"/>',
  'p-column': '<path d="M7 3h10M7 21h10M9 3v18M15 3v18"/>',
  'p-bar': '<path d="M2 9h20v3H2z"/><path d="M4 12v9h16v-9"/><path d="M8 6V3M8 9V6h0M14 9V5"/>',
  'p-screen': '<rect x="2" y="3" width="20" height="13" rx="1.5"/><path d="M12 16v4M7 21h10"/>',
  'p-plant': '<path d="M8 15h8l-1 6H9z"/><path d="M12 15V8M12 10c-3 0-5-2-5-5 3 0 5 2 5 5zM12 8c0-3 2-5 5-5 0 3-2 5-5 5z"/>',
  'p-djbooth': '<path d="M2 10h20v11H2z"/><circle cx="7.5" cy="7" r="2.5"/><circle cx="16.5" cy="7" r="2.5"/><path d="M6 15h12"/>',
  'p-wall': '<rect x="2" y="4" width="20" height="16"/><path d="M2 10h20M2 15h20M8 4v6M15 10v5M9 15v5"/>',
  'p-sofa': '<path d="M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3"/><path d="M2 11h4v4h12v-4h4v6H2z"/><path d="M4 17v2M20 17v2"/>',
  'p-dancefloor': '<path d="M2 17L7 7h10l5 10z"/><path d="M4.5 12h15M10 7l-1.5 10M14 7l1.5 10"/>',
  'p-door': '<rect x="6" y="2.5" width="12" height="19"/><circle cx="15" cy="12" r="1"/>',
  // --- arayüz ---
  'eye': '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  'eye-off': '<path d="M3 3l18 18"/><path d="M10.6 6.1A10 10 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3 3.6M6.6 6.6C3.8 8.3 2 12 2 12s3.6 6.5 10 6.5c1.8 0 3.3-.5 4.6-1.2"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  'lock': '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>',
  'unlock': '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 7.8-1.2"/>',
  'plus': '<path d="M12 5v14M5 12h14"/>',
  'copy': '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  'edit': '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  'trash': '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  'chev': '<path d="M8 10l4 4 4-4"/>',
  'aim': '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  'focus': '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><circle cx="12" cy="12" r="2.5"/>',
  'move': '<path d="M12 2v20M2 12h20M12 2l-3 3M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3"/>',
  'rotate': '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 3v5h-5"/>',
  'array': '<rect x="2" y="9" width="5" height="6" rx="1"/><rect x="9.5" y="9" width="5" height="6" rx="1"/><rect x="17" y="9" width="5" height="6" rx="1"/>',
  'key': '<path d="M12 3l7 9-7 9-7-9z"/>',
};

const COLOR = { light: 'k-light', speaker: 'k-speaker', prop: 'k-prop' };

export function svg(name, cls = '') {
  return `<svg class="svgi ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || P['p-box']}</svg>`;
}

export function iconKey(m) {
  if (m.kind === 'light') return P['l-' + m.lightType] ? 'l-' + m.lightType : 'l-par';
  if (m.kind === 'speaker') {
    const k = m.lineArray ? 'linearray' : m.sub ? 'sub' : (m.body?.shape || 'box');
    return P['s-' + k] ? 's-' + k : 's-box';
  }
  const s = m.body?.shape || 'box';
  return P['p-' + s] ? 'p-' + s : 'p-box';
}

/** Model simgesi (renk sınıfı türüne göre). */
export function modelIcon(m) {
  return `<span class="ico ${COLOR[m.kind] || 'k-prop'}">${svg(iconKey(m))}</span>`;
}
