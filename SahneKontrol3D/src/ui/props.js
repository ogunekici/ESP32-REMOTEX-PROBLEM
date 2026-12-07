// ui/props.js — Özellikler paneli (#props): seçim yoksa proje özeti, varsa nesne alanları,
// canlı parametre kaydırıcıları (oynatma kafasına otomatik anahtar), DMX, hoparlör ayarları, işlemler.
import {
  store, PARAMS, getModel, objById, selectedObjects, updateObject, pushUndo, evalObject, setKey, footprint,
  addrConflicts,
} from '../state.js';
import { $, h, esc, clamp, fmtTime, toast } from '../dom.js';
import { modelIcon, svg } from './icons.js';
import { KIND_ONE, FLOORS, fmtN, numStr, specLine, fmtParam, hex2rgb, rgb2hex, conflictPartners, kindOf } from './util.js';

const PRESETS = [
  ['Kırmızı', 255, 0, 0], ['Turuncu', 255, 96, 0], ['Amber', 255, 160, 20], ['Sarı', 255, 230, 0], ['Yeşil', 0, 255, 40],
  ['Camgöbeği', 0, 230, 255], ['Mavi', 0, 40, 255], ['Mor', 140, 0, 255], ['Pembe', 255, 0, 150], ['Sıcak beyaz', 255, 190, 120], ['Beyaz', 255, 255, 255],
];

export function createProps(ctx, act, openers) {
  const root = $('props');
  let binds = [];
  let sig = null;
  let drag = null;          // sürüklenen kaydırıcı / pad
  let pending = false;      // sürükleme bitince yeniden kur
  let ver = 0;              // proje / model sürümü (yeniden yükleme)
  let cache = new Map();    // id → evalObject sonucu (tazeleme başına)
  let arrayOpen = false;
  const arr = { n: 4, dx: 1, dy: 0, dz: 0 };

  const L = (pred) => () => store.sel.ids.map(objById).filter(o => o && (!pred || pred(o)));
  const vals = (o) => { let v = cache.get(o.id); if (!v) { v = evalObject(o, store.time); cache.set(o.id, v); } return v; };
  const paramsOf = (o) => getModel(o.model).params || [];

  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  function endDrag() {
    if (!drag) return;
    drag = null;
    if (pending) { pending = false; rebuild(); }
  }

  function sigNow() {
    const ids = store.sel.ids;
    if (!ids.length) return null;
    return ver + '|' + ids.join(',') + '|' + ids.map(id => { const o = objById(id); return o ? o.model + (o.locked ? 'L' : '') : '-'; }).join(',');
  }

  /** Yapı değiştiyse yeniden kur, değişmediyse yalnızca değerleri tazele. */
  function rebuild(force = false) {
    const s = sigNow();
    if (!force && s != null && s === sig) { refresh(); return; }
    if (drag) { pending = true; return; }
    sig = s;
    build();
  }

  /** Değerleri yerinde güncelle (odaktaki / sürüklenen alanlara dokunmadan). */
  function refresh() {
    cache = new Map();
    const ae = document.activeElement, now = performance.now();
    for (const b of binds) {
      if (b.el === drag) continue;
      if (b.kind === 'text' && b.el === ae) continue;
      if (b.kind === 'range' && now - b.last < 400) continue;
      b.upd();
    }
  }

  function bind(el, upd, kind = 'other') {
    const b = { el, upd, kind, last: 0 };
    binds.push(b);
    upd();
    return b;
  }

  // ---------------------------------------------------------------- alan yardımcıları
  function numField(getObjs, get, patch, o = {}) {
    const el = h('input', { type: 'number', step: o.step ?? 0.1, min: o.min, max: o.max, title: o.title, class: 'pnum', disabled: !!o.disabled });
    const upd = () => {
      const objs = getObjs(); if (!objs.length) return;
      const vs = objs.map(x => +(get(x) ?? 0));
      const same = vs.every(v => Math.abs(v - vs[0]) < 1e-6);
      el.value = same ? numStr(vs[0], o.digits ?? 3) : '';
      el.placeholder = same ? '' : '—';
    };
    el.addEventListener('change', () => {
      let v = parseFloat(String(el.value).replace(',', '.'));
      if (!Number.isFinite(v)) { upd(); return; }
      if (o.min != null) v = Math.max(o.min, v);
      if (o.max != null) v = Math.min(o.max, v);
      if (o.int) v = Math.round(v);
      let objs = getObjs();
      if (o.respectLock) {
        const free = objs.filter(x => !x.locked);
        if (free.length < objs.length) toast(free.length ? 'Kilitli nesneler değiştirilmedi' : 'Seçili nesne kilitli', 'warn');
        objs = free;
      }
      if (objs.length) {
        pushUndo(true);
        for (const x of objs) updateObject(x.id, patch(x, v));
      }
      upd();
    });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') el.blur(); if (e.key === 'Escape') { upd(); el.blur(); } });
    bind(el, upd, 'text');
    return el;
  }

  function rangeField(get, onInput, o) {
    const el = h('input', { type: 'range', min: o.min, max: o.max, step: o.step ?? 1, title: o.title });
    const out = h('span', { class: 'pv' });
    const b = bind(el, () => {
      const v = get(); if (v == null) return;
      el.value = v; out.textContent = o.fmt(+v);
    }, 'range');
    el.addEventListener('pointerdown', () => { drag = el; });
    el.addEventListener('input', () => { b.last = performance.now(); onInput(+el.value); out.textContent = o.fmt(+el.value); });
    el.addEventListener('change', () => { b.last = performance.now(); });
    el.addEventListener('dblclick', () => { if (o.reset != null) { pushUndo(true); onInput(o.reset); b.upd(); } });
    return [el, out];
  }

  /** innerHTML'i yalnızca değiştiyse yaz (10 Hz tazelemede gereksiz DOM işini önler). */
  const setHTML = (el, html) => { if (el._html !== html) { el._html = html; el.innerHTML = html; } };
  const row = (label, ...kids) => h('div', { class: 'prow' }, label != null ? h('label', {}, label) : null, ...kids);
  const sec = (title, ...kids) => h('section', { class: 'psec' }, h('h3', {}, title), ...kids);

  // ---------------------------------------------------------------- kurulum
  function build() {
    binds = [];
    cache = new Map();
    const objs = selectedObjects();
    root.replaceChildren();
    root.classList.toggle('empty', !objs.length);
    if (!objs.length) { buildSummary(); return; }

    const single = objs.length === 1 ? objs[0] : null;
    const models = objs.map(o => getModel(o.model));
    const all = L();
    const kinds = new Set(models.map(kindOf));

    // --- başlık
    const head = h('div', { class: 'phead' });
    if (single) {
      const m = models[0];
      const ic = h('span', {}); ic.innerHTML = modelIcon(m);
      const name = h('input', { class: 'pname-in', spellcheck: 'false', title: 'Nesne adı', 'aria-label': 'Nesne adı' });
      bind(name, () => { const o = objById(single.id); if (o) name.value = o.name; }, 'text');
      name.addEventListener('input', () => { pushUndo(false); updateObject(single.id, { name: name.value.slice(0, 80) }); });
      name.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') name.blur(); });
      head.append(h('div', { class: 'phead-r' }, ic.firstChild, name, ...toggleBtns(all)));
      const info = h('div', { class: 'pmodel' },
        h('b', {}, m.name), h('span', { class: 'muted' }, ` · ${m.category || KIND_ONE[kindOf(m)]}`),
        h('div', { class: 'pspec' }, specLine(m)));
      if (m.custom) info.append(h('span', { class: 'tagc' }, 'özel model'));
      if (m.id === '?' || m.name === 'Bilinmeyen model') info.append(h('div', { class: 'pwarn' }, `Model bulunamadı: ${single.model}`));
      head.append(info);
    } else {
      const counts = {};
      for (const m of models) counts[kindOf(m)] = (counts[kindOf(m)] || 0) + 1;
      const parts = Object.entries(counts).map(([k, n]) => `${n} ${KIND_ONE[k].toLocaleLowerCase('tr')}`);
      head.append(h('div', { class: 'phead-r' }, h('span', { class: 'pmulti' }, `${objs.length} nesne seçili`), ...toggleBtns(all)));
      const byModel = new Map();
      for (const m of models) byModel.set(m.name, (byModel.get(m.name) || 0) + 1);
      head.append(h('div', { class: 'pmodel' }, h('div', {}, parts.join(' · ')),
        h('div', { class: 'pspec' }, [...byModel].slice(0, 4).map(([n, c]) => `${c}× ${n}`).join(', ') + (byModel.size > 4 ? ' …' : ''))));
    }
    root.append(head);

    // --- konum / yön
    const locked = objs.every(o => o.locked);
    const pos = [0, 1, 2].map(i => numField(all, o => o.pos[i], (o, v) => { const p = o.pos.slice(); p[i] = v; return { pos: p }; }, { step: 0.1, respectLock: true, disabled: locked, title: ['X: sol (−) / sağ (+)', 'Y: yükseklik (zeminden)', 'Z: arka (−) / ön (+)'][i] }));
    const rot = [0, 1, 2].map(i => numField(all, o => o.rot[i], (o, v) => { const r = o.rot.slice(); r[i] = v; return { rot: r }; }, { step: 5, digits: 1, respectLock: true, disabled: locked, title: ['Eğim: X ekseni etrafında (°)', 'Yön: dikey eksen etrafında (°)', 'Yatış: Z ekseni etrafında (°)'][i] }));
    const posSec = sec('Konum ve yön',
      h('div', { class: 'pgrid3' },
        h('span', { class: 'gl' }, 'Konum (m)'), h('span', { class: 'ax' }, 'X'), h('span', { class: 'ax' }, 'Y'), h('span', { class: 'ax' }, 'Z'),
        h('span', {}), ...pos,
        h('span', { class: 'gl' }, 'Dönüş (°)'), h('span', { class: 'ax' }, 'Eğim'), h('span', { class: 'ax' }, 'Yön'), h('span', { class: 'ax' }, 'Yatış'),
        h('span', {}), ...rot));
    if (locked) posSec.append(h('div', { class: 'pnote' }, svg('lock'), ' Kilitli — taşımak için kilidi açın.'));
    if (kinds.has('light') && !locked) {
      const setRx = (rx) => { const ls = L(o => !o.locked && kindOf(getModel(o.model)) === 'light')(); if (!ls.length) return; pushUndo(true); for (const o of ls) updateObject(o.id, { rot: [rx, o.rot[1], 0] }); };
      posSec.append(h('div', { class: 'pbtns tight' }, h('span', { class: 'muted small' }, 'Işık yönü:'),
        h('button', { class: 'mini', title: 'Asılı — aşağı bakar', onclick: () => setRx(0) }, '↓ Aşağı'),
        h('button', { class: 'mini', title: 'Yatay — öne (+Z) bakar', onclick: () => setRx(-90) }, '→ Yatay'),
        h('button', { class: 'mini', title: 'Zeminde — yukarı bakar', onclick: () => setRx(180) }, '↑ Yukarı')));
    }
    root.append(posSec);

    // --- dekor: boyut / renk
    const props = L(o => kindOf(getModel(o.model)) === 'prop');
    if (props().length) {
      const kids = [];
      const scal = L(o => getModel(o.model).scalable && kindOf(getModel(o.model)) === 'prop');
      if (scal().length) {
        const sz = [0, 1, 2].map(i => numField(scal, o => (o.size || getModel(o.model).body?.size || [1, 1, 1])[i],
          (o, v) => { const s = (o.size || getModel(o.model).body?.size || [1, 1, 1]).slice(); s[i] = v; return { size: s }; }, { step: 0.1, min: 0.05, max: 100 }));
        kids.push(h('div', { class: 'pgrid3' }, h('span', { class: 'gl' }, 'Boyut (m)'), h('span', { class: 'ax' }, 'Genişlik'), h('span', { class: 'ax' }, 'Yükseklik'), h('span', { class: 'ax' }, 'Derinlik'), h('span', {}), ...sz));
      }
      const col = h('input', { type: 'color', title: 'Dekor rengi' });
      const b = bind(col, () => { const p = props().at(-1); if (p) col.value = p.color || getModel(p.model).color || '#888888'; }, 'range');
      col.addEventListener('input', () => { b.last = performance.now(); pushUndo(false); for (const o of props()) updateObject(o.id, { color: col.value }); });
      kids.push(row('Renk', col, h('span', { class: 'muted small' }, props().length > 1 ? `${props().length} dekora uygulanır` : '')));
      root.append(sec(kinds.size > 1 ? 'Dekor' : 'Boyut ve renk', ...kids));
    }

    // --- DMX
    const dmx = L(o => footprint(getModel(o.model)) > 0);
    if (dmx().length) root.append(buildDmx(dmx, single));

    // --- hoparlör
    const spk = L(o => kindOf(getModel(o.model)) === 'speaker');
    if (spk().length) root.append(buildSpeaker(spk));

    // --- ışık parametreleri
    const lights = L(o => paramsOf(o).length > 0);
    if (lights().length) root.append(buildLight(lights));

    // --- işlemler
    root.append(buildActions(objs));
  }

  function toggleBtns(all) {
    const bh = h('button', { class: 'icon ghost ptg', title: 'Gizle / göster' });
    const bl = h('button', { class: 'icon ghost ptg', title: 'Kilitle / kilidi aç (kilitli nesne 3D alanda taşınamaz)' });
    bind(bh, () => { const hid = all().every(o => o.hidden); bh.innerHTML = svg(hid ? 'eye-off' : 'eye'); bh.classList.toggle('act', hid); });
    bind(bl, () => { const lk = all().every(o => o.locked); bl.innerHTML = svg(lk ? 'lock' : 'unlock'); bl.classList.toggle('act', lk); });
    bh.onclick = () => { const v = !all().every(o => o.hidden); pushUndo(true); for (const o of all()) updateObject(o.id, { hidden: v }); };
    bl.onclick = () => { const v = !all().every(o => o.locked); pushUndo(true); for (const o of all()) updateObject(o.id, { locked: v }); };
    return [bh, bl];
  }

  function buildDmx(dmx, single) {
    const s = sec('DMX');
    const uni = numField(dmx, o => o.universe || 1, (o, v) => ({ universe: v }), { step: 1, min: 1, max: 64, int: true, title: 'DMX evreni (universe)' });
    let addr;
    if (single) {
      const fp = footprint(getModel(single.model));
      addr = numField(dmx, o => o.addr, (o, v) => ({ addr: clamp(v, 1, 513 - fp) }), { step: 1, min: 1, max: 512, int: true, title: 'Başlangıç kanalı (1–512)' });
    } else {
      addr = h('input', { type: 'number', class: 'pnum', min: 1, max: 512, step: 1, placeholder: 'sıralı', title: 'Bir başlangıç adresi girin: seçili armatürlere bu adresten başlayarak sıralı adres verilir' });
      bind(addr, () => {
        const ds = dmx(); const a = ds.map(o => o.addr);
        addr.value = a.every(x => x === a[0]) ? a[0] : '';
      }, 'text');
      addr.addEventListener('change', () => {
        let a = Math.round(parseFloat(addr.value));
        if (!Number.isFinite(a)) return;
        a = clamp(a, 1, 512);
        const ds = store.project.objects.filter(o => dmx().includes(o));
        pushUndo(true);
        let over = 0;
        for (const o of ds) {
          const fp = footprint(getModel(o.model));
          if (a + fp - 1 > 512) { over++; continue; }
          updateObject(o.id, { addr: a });
          a += fp;
        }
        if (over) toast(`${over} armatür 512 kanala sığmadı — evren değiştirin veya Otomatik adres kullanın`, 'warn');
        else toast('Sıralı adres verildi', 'ok');
      });
      addr.addEventListener('keydown', (e) => { if (e.key === 'Enter') addr.blur(); });
    }
    const auto = h('button', { class: 'mini', title: 'Çakışmayan ilk boş adresleri ver', onclick: () => act.autoAddress(dmx()) }, 'Otomatik adres');
    s.append(h('div', { class: 'prow dmx' }, h('label', {}, 'Evren'), uni, h('label', { class: 'l2' }, single ? 'Adres' : 'Başlangıç'), addr), h('div', { class: 'pbtns tight' }, auto));
    const info = h('div', { class: 'pdmx' });
    bind(info, () => {
      const ds = dmx(); if (!ds.length) return;
      const conf = addrConflicts();
      if (single) {
        const o = ds[0], m = getModel(o.model), fp = footprint(m);
        const bad = conf.has(o.id);
        setHTML(info, `<div class="${bad ? 'pwarn' : 'muted small'}">${bad ? '⚠ Adres çakışması: ' + esc(conflictPartners(o).join(', ')) : `Kanallar ${o.addr}–${o.addr + fp - 1} (${fp} kanal)`}</div>
          <div class="chmap">${(m.params || []).map((p, i) => `<span title="${esc(PARAMS[p]?.label || p)}"><i>${o.addr + i}</i>${esc(PARAMS[p]?.label || p)}</span>`).join('')}</div>`);
      } else {
        const nb = ds.filter(o => conf.has(o.id)).length;
        const ch = ds.reduce((a, o) => a + footprint(getModel(o.model)), 0);
        setHTML(info, `<div class="${nb ? 'pwarn' : 'muted small'}">${ds.length} armatür · ${ch} kanal${nb ? ` · ⚠ ${nb} armatürde adres çakışması` : ''}</div>`);
      }
    });
    s.append(info);
    return s;
  }

  function buildSpeaker(spk) {
    const s = sec('Hoparlör');
    const [lv, lvOut] = rangeField(() => spk().at(-1)?.level ?? 0,
      (v) => { pushUndo(false); for (const o of spk()) updateObject(o.id, { level: v }); },
      { min: -30, max: 6, step: 0.5, reset: 0, title: 'Seviye ayarı (dB). Çift tık: 0 dB', fmt: v => `${v > 0 ? '+' : ''}${fmtN(v, 1)} dB` });
    s.append(row('Seviye', lv, lvOut));
    const la = L(o => getModel(o.model).lineArray);
    if (la().length) {
      const boxes = numField(la, o => o.boxes ?? 1, (o, v) => ({ boxes: v }), { step: 1, min: 1, max: 24, int: true, title: 'Line array kabin sayısı (1–24)' });
      const [sp, spOut] = rangeField(() => la().at(-1)?.splay ?? 0,
        (v) => { pushUndo(false); for (const o of la()) updateObject(o.id, { splay: v }); },
        { min: 0, max: 10, step: 0.5, reset: 0, title: 'Kabinler arası açı (°)', fmt: v => `${fmtN(v, 1)}°` });
      s.append(row('Kabin sayısı', boxes, h('span', { class: 'muted small' }, 'adet')), row('Açılım', sp, spOut));
    }
    const m = getModel(spk().at(-1).model);
    s.append(h('div', { class: 'muted small' }, `Maks. ${fmtN(m.spl, 0)} dB SPL (1 m)` + (m.sub ? ' · subwoofer' : m.hDisp ? ` · dağılım ${fmtN(m.hDisp, 0)}°×${fmtN(m.vDisp, 0)}°` : '')));
    return s;
  }

  // ---------------------------------------------------------------- ışık parametreleri (otomatik anahtar)
  function buildLight(lights) {
    const prim = (p) => { const ls = lights(); for (let i = ls.length - 1; i >= 0; i--) if (!p || paramsOf(ls[i]).includes(p)) return ls[i]; return null; };
    const order = [];
    for (const o of [...lights()].reverse()) for (const p of paramsOf(o)) if (!order.includes(p)) order.push(p);

    /** Değerleri oynatma kafasına yaz (anahtar varsa günceller, yoksa ekler). */
    const write = (patch, colorMode = false) => {
      pushUndo(false);
      for (const o of lights()) {
        const P = paramsOf(o), own = {};
        for (const k in patch) if (P.includes(k)) own[k] = patch[k];
        if (!Object.keys(own).length) continue;
        const ex = act.keyAt(o), t = ex ? ex.t : store.time;
        const cur = evalObject(o, t);
        if (colorMode && P.includes('dim') && cur.dim === 0) own.dim = 255;
        setKey(o, t, { ...cur, ...own });
      }
    };

    const s = h('section', { class: 'psec light' });
    const title = h('h3', {});
    bind(title, () => { title.textContent = `Değerler @ ${fmtTime(store.time)}`; });
    s.append(title);

    // anahtar durumu ve gezinme
    const status = h('div', { class: 'kstat' });
    const prevB = h('button', { class: 'mini', title: 'Önceki anahtara git', onclick: () => act.jumpKey(-1) }, '◀◆');
    const nextB = h('button', { class: 'mini', title: 'Sonraki anahtara git', onclick: () => act.jumpKey(1) }, '◆▶');
    bind(status, () => {
      const ls = lights(); const p = prim();
      const k = p && act.keyAt(p);
      const n = ls.filter(o => act.keyAt(o)).length;
      status.classList.toggle('has', !!k);
      status.textContent = k ? `◆ Bu anda anahtar var${ls.length > 1 ? ` (${n}/${ls.length} ışık)` : ''}` : 'Anahtar yok — değer değiştirince otomatik eklenir';
      let hasPrev = false, hasNext = false;
      for (const o of ls) for (const kk of o.keys || []) { if (kk.t < store.time - 0.005) hasPrev = true; if (kk.t > store.time + 0.005) hasNext = true; }
      prevB.disabled = !hasPrev; nextB.disabled = !hasNext;
    });
    s.append(h('div', { class: 'krow' }, prevB, status, nextB));

    // kaydırıcılar
    for (const p of order) {
      const pm = getModel(prim(p).model);
      const [el, out] = rangeField(() => { const o = prim(p); return o ? vals(o)[p] : null; },
        (v) => write({ [p]: v }),
        { min: 0, max: 255, title: `${PARAMS[p]?.label || p} (0–255)`, fmt: v => fmtParam(p, v, pm) });
      el.classList.add('pr-' + p);
      s.append(h('div', { class: 'prow prm' }, h('label', {}, PARAMS[p]?.label || p), el, out));
    }

    // renk
    if (order.some(p => ['r', 'g', 'b'].includes(p))) {
      const col = h('input', { type: 'color', title: 'Renk seç (Kırmızı/Yeşil/Mavi kanallarına yazar)' });
      const b = bind(col, () => { const o = prim('r') || prim('g') || prim('b'); if (!o) return; const v = vals(o); col.value = rgb2hex(v.r ?? 0, v.g ?? 0, v.b ?? 0); }, 'range');
      col.addEventListener('input', () => { b.last = performance.now(); const [r, g, bb] = hex2rgb(col.value); write({ r, g, b: bb }, true); });
      const sw = h('div', { class: 'presets' }, ...PRESETS.map(([n, r, g, bb]) => h('button', {
        class: 'pre', title: n, style: { background: `rgb(${r},${g},${bb})` },
        onclick: () => { pushUndo(true); write({ r, g, b: bb }, true); refresh(); },
      })));
      s.append(row('Renk', col, sw));
    }

    // pan / tilt pedi
    if (order.includes('pan') && order.includes('tilt')) {
      const pad = h('div', { class: 'ptpad', title: 'Sürükle: pan (yatay) / tilt (dikey). Çift tık: ortala' }, h('div', { class: 'ptdot' }));
      const lab = h('div', { class: 'ptlab muted small' });
      const dot = pad.firstChild;
      const pm = () => getModel(prim('pan').model);
      const show = (pan, tilt) => {
        dot.style.left = `${pan / 2.55}%`; dot.style.top = `${100 - tilt / 2.55}%`;
        lab.textContent = `Pan ${fmtParam('pan', pan, pm())} · Tilt ${fmtParam('tilt', tilt, pm())}`;
      };
      bind(pad, () => { const o = prim('pan'); if (!o) return; const v = vals(o); show(v.pan ?? 128, v.tilt ?? 128); }, 'range');
      const at = (e) => {
        const r = pad.getBoundingClientRect();
        const pan = Math.round(clamp((e.clientX - r.left) / r.width, 0, 1) * 255);
        const tilt = Math.round(clamp(1 - (e.clientY - r.top) / r.height, 0, 1) * 255);
        write({ pan, tilt }); show(pan, tilt);
      };
      pad.addEventListener('pointerdown', (e) => { drag = pad; pad.setPointerCapture(e.pointerId); pushUndo(true); at(e); });
      pad.addEventListener('pointermove', (e) => { if (drag === pad) at(e); });
      pad.addEventListener('dblclick', () => { pushUndo(true); write({ pan: 128, tilt: 128 }); show(128, 128); });
      s.append(h('div', { class: 'ptwrap' }, pad, lab));
    }

    // anahtar düğmeleri
    const fade = h('select', { title: 'Bu anahtardan sonraki geçiş' },
      h('option', { value: 'lin' }, 'Yumuşak geçiş'), h('option', { value: 'step' }, 'Anlık geçiş'));
    const delB = h('button', { title: 'Oynatma kafasındaki anahtarı sil', onclick: () => act.deleteKeysAtPlayhead() }, 'Anahtarı sil');
    bind(fade, () => {
      const p = prim(); const k = p && act.keyAt(p);
      fade.disabled = !k; delB.disabled = !lights().some(o => act.keyAt(o));
      fade.value = k?.fade === 'step' ? 'step' : 'lin';
    }, 'text');
    fade.addEventListener('change', () => act.setFade(fade.value));
    s.append(h('div', { class: 'pbtns' },
      h('button', { class: 'primary', title: 'Seçili ışıklara bu anda anahtar ekle (K)', onclick: () => act.addKeys() }, '◆ Anahtar ekle'), delB),
      row('Geçiş', fade));
    return s;
  }

  function buildActions(objs) {
    const s = sec('İşlemler');
    const canAim = objs.some(o => ['light', 'speaker'].includes(kindOf(getModel(o.model))));
    const btn = (icon, text, title, fn, cls = '') => { const b = h('button', { class: 'pact ' + cls, title, onclick: fn }); b.innerHTML = svg(icon) + `<span>${text}</span>`; return b; };
    s.append(h('div', { class: 'pacts' },
      btn('copy', 'Kopyala', 'Seçimi kopyala (Ctrl+D)', () => act.duplicate()),
      btn('array', 'Dizi…', 'Eşit aralıklı dizi oluştur', () => { arrayOpen = !arrayOpen; arrBox.hidden = !arrayOpen; }),
      canAim ? btn('aim', 'Yönelt', 'Işık / hoparlörü 3D alanda tıklanan noktaya çevir', () => act.aim()) : null,
      btn('focus', 'Odakla', 'Kamerayı seçime odakla (F)', () => act.focus()),
      btn('trash', 'Sil', 'Seçimi sil (Delete)', () => act.deleteSelected(), 'danger')));
    const num = (k, step, min, max) => {
      const el = h('input', { type: 'number', class: 'pnum', step, min, max, value: arr[k] });
      el.addEventListener('change', () => { const v = parseFloat(el.value); if (Number.isFinite(v)) arr[k] = clamp(v, min, max); el.value = arr[k]; });
      return el;
    };
    const arrBox = h('div', { class: 'parray', hidden: !arrayOpen },
      h('div', { class: 'prow' }, h('label', {}, 'Toplam adet'), num('n', 1, 2, 100), h('span', { class: 'muted small' }, 'kaynak dahil')),
      h('div', { class: 'pgrid3' }, h('span', { class: 'gl' }, 'Aralık (m)'), h('span', { class: 'ax' }, 'X'), h('span', { class: 'ax' }, 'Y'), h('span', { class: 'ax' }, 'Z'),
        h('span', {}), num('dx', 0.1, -50, 50), num('dy', 0.1, -50, 50), num('dz', 0.1, -50, 50)),
      h('div', { class: 'pbtns' }, h('button', { class: 'primary', onclick: () => { arrayOpen = false; act.array(arr.n, [arr.dx, arr.dy, arr.dz]); } }, 'Dizi oluştur')));
    s.append(arrBox);
    return s;
  }

  // ---------------------------------------------------------------- seçim yok: proje özeti
  function buildSummary() {
    const p = store.project, a = p.area;
    let nl = 0, ns = 0, np = 0, keys = 0, watts = 0, ch = 0;
    const unis = new Set();
    for (const o of p.objects) {
      const m = getModel(o.model), k = kindOf(m);
      if (k === 'light') nl++; else if (k === 'speaker') ns++; else np++;
      keys += o.keys?.length || 0;
      watts += +m.power || 0;
      const fp = footprint(m);
      if (fp) { ch += fp; unis.add(o.universe || 1); }
    }
    const conf = addrConflicts().size;
    const stat = (v, l) => `<div class="st"><b>${v}</b><span>${l}</span></div>`;
    const box = h('div', { class: 'psum' });
    box.innerHTML = `
      <h3>Proje</h3>
      <div class="box">
        <div class="sum-name">${esc(p.name)}</div>
        <div class="muted small">${fmtN(a.width, 1)} × ${fmtN(a.depth, 1)} m, yükseklik ${fmtN(a.height, 1)} m · ${esc(FLOORS[a.floor] || a.floor)}${a.outdoor ? ' · açık alan' : ''}</div>
        <div class="stats">${stat(nl, 'ışık')}${stat(ns, 'hoparlör')}${stat(np, 'dekor')}${stat(keys, 'anahtar')}${stat(fmtN(watts / 1000, 2) + ' kW', 'toplam güç')}${stat(ch, `DMX kanal, ${unis.size || 0} evren`)}</div>
        ${conf ? `<div class="pwarn">⚠ ${conf} armatürde DMX adres çakışması var. Proje listesinde kırmızı işaretli.</div>` : ''}
        <div class="pbtns"><button data-o="area">Alan ve şablonlar…</button><button data-o="bom">Malzeme & Güç…</button></div>
      </div>
      <h3>Nasıl başlanır?</h3>
      <div class="box hints">
        <ol>
          <li><b>Alan</b> menüsünden salon ölçülerini girin ya da hazır şablon seçin.</li>
          <li><b>Kütüphane</b>den ışık, hoparlör ve dekoru 3D alana sürükleyin (veya çift tıklayın).</li>
          <li>Nesneye tıklayıp seçin; <kbd>G</kbd> taşı, <kbd>R</kbd> döndür, <b>Yönelt</b> ile hedefe çevirin.</li>
          <li>Işık seçiliyken burada kaydırıcıları oynatın: oynatma kafasına <b>otomatik anahtar</b> eklenir.</li>
          <li><b>♫ Müzik</b> yükleyip <kbd>Boşluk</kbd> ile oynatın; Efekt Sihirbazı ile hızlıca show üretin.</li>
        </ol>
        <div class="muted small">Tüm kısayollar için <kbd>F1</kbd>.</div>
      </div>`;
    box.addEventListener('click', (e) => { const o = e.target.closest('[data-o]')?.dataset.o; if (o) openers[o]?.(); });
    root.append(box);
  }

  return {
    rebuild,
    refresh,
    bumpVersion() { ver++; },
    isBusy: () => !!drag,
  };
}
