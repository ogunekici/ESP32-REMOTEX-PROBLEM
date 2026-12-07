// ui/modeleditor.js — Özel model düzenleyici (#dlgModel)
import { store, PARAMS, getModel, allModels, saveCustomModel, deleteCustomModel, pushUndo } from '../state.js';
import { $, esc, toast, confirmBox } from '../dom.js';
import { CATEGORIES } from '../library.js';
import { modelIcon } from './icons.js';
import { KIND_ONE, LIGHT_TYPES, SHAPES, slug, specLine, wireDialog, dlgHead, numStr } from './util.js';

const KIND_TITLE = { light: 'Işık', speaker: 'Hoparlör', prop: 'Dekor / yapı' };
const ROT_PRESETS = { asili: [0, 0, 0], zemin: [180, 0, 0], yatay: [-90, 0, 0] };

function defaults(kind) {
  const cat = CATEGORIES.find(c => c.kind === kind)?.name || 'Özel';
  if (kind === 'speaker') return { kind, category: cat, name: '', short: '', desc: '', spl: 128, hDisp: 90, vDisp: 60, freq: [60, 20000], sub: false, active: true, lineArray: false, power: 500, weight: 20, body: { shape: 'box', size: [0.4, 0.62, 0.38] }, defaultHeight: 2.5, defaultRot: [0, 0, 0] };
  if (kind === 'prop') return { kind, category: cat, name: '', short: '', desc: '', body: { shape: 'box', size: [1, 1, 1] }, color: '#8a8f99', scalable: true, power: 0, weight: 10, defaultHeight: 0 };
  return { kind: 'light', category: cat, name: '', short: '', desc: '', lightType: 'par', params: ['dim', 'r', 'g', 'b'], beam: 25, panRange: 540, tiltRange: 270, lumens: 2000, cct: 6500, power: 100, weight: 3, body: { shape: 'par', size: [0.25, 0.3, 0.25] }, defaultHeight: 4, defaultRot: [0, 0, 0] };
}

export function createModelEditor(ctx) {
  const dlg = $('dlgModel');
  wireDialog(dlg);
  let d = null;          // taslak model
  let editId = null;     // düzenlenen özel modelin id'si (yeni ise null)
  let errs = [];
  let copying = false;   // kopyadan oluşturuluyor (tür değiştirilemez)

  const usedBy = (id) => store.project.objects.filter(o => o.model === id).length;

  function open(draft, id, isCopy = false) {
    copying = isCopy;
    d = JSON.parse(JSON.stringify(draft));
    delete d.custom;
    d.body = d.body || { shape: 'box', size: [0.4, 0.4, 0.4] };
    d.body.size = Array.isArray(d.body.size) ? d.body.size.slice(0, 3) : [0.4, 0.4, 0.4];
    if (d.kind === 'light') { d.params = Array.isArray(d.params) ? d.params.filter(p => PARAMS[p]) : []; }
    if (d.kind === 'speaker' && !Array.isArray(d.freq)) d.freq = [60, 20000];
    editId = id;
    errs = [];
    render();
    if (!dlg.open) dlg.showModal();
    dlg.querySelector('[data-k="name"]')?.focus();
  }

  const fieldErr = (k) => errs.some(e => e.k === k) ? ' invalid' : '';
  const num = (k, label, v, o = {}) => `<label class="mf${fieldErr(k)}"><span>${label}</span><input type="number" data-k="${k}" data-t="num" value="${esc(numStr(v, 3))}" step="${o.step ?? 'any'}" ${o.min != null ? `min="${o.min}"` : ''} ${o.max != null ? `max="${o.max}"` : ''}>${o.unit ? `<i>${o.unit}</i>` : ''}</label>`;
  const txt = (k, label, v, o = {}) => `<label class="mf${o.wide ? ' wide' : ''}${fieldErr(k)}"><span>${label}</span><input data-k="${k}" data-t="str" value="${esc(v ?? '')}" maxlength="${o.max || 80}" placeholder="${esc(o.ph || '')}" ${o.list ? `list="${o.list}"` : ''} spellcheck="false"></label>`;
  const chk = (k, label, v, title = '') => `<label class="mc" title="${esc(title)}"><input type="checkbox" data-k="${k}" data-t="bool" ${v ? 'checked' : ''}> ${label}</label>`;
  const sel = (k, label, v, opts) => `<label class="mf${fieldErr(k)}"><span>${label}</span><select data-k="${k}" data-t="str">${Object.entries(opts).map(([val, l]) => `<option value="${esc(val)}" ${val === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;

  function render() {
    if (errs.length) errs = validate();
    const k = d.kind;
    const isNew = !editId;
    const cats = [...new Set([...CATEGORIES.filter(c => c.kind === k).map(c => c.name), ...allModels().filter(m => m.kind === k).map(m => m.category).filter(Boolean)])];
    let h = dlgHead(isNew ? 'Yeni özel model' : 'Modeli düzenle', isNew ? 'Kendi ürününüzün teknik değerlerini girin. Model bu projeyle birlikte kaydedilir.' : `Kimlik: ${esc(editId)} · ${usedBy(editId)} nesne kullanıyor`);
    h += `<div class="me">`;
    if (isNew && !copying) h += `<div class="me-kind seg">${['light', 'speaker', 'prop'].map(x => `<button data-kind="${x}" class="${x === k ? 'on' : ''}">${KIND_TITLE[x]}</button>`).join('')}</div>`;
    h += `<datalist id="meCats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist>`;
    h += `<fieldset><legend>Genel</legend><div class="mgrid">
      ${txt('name', 'Model adı *', d.name, { wide: true, ph: k === 'light' ? 'ör. LED Par 18×10W RGBW' : k === 'speaker' ? 'ör. 12" iki yollu aktif kabin' : 'ör. Kokteyl masası' })}
      ${txt('short', 'Kısa ad', d.short, { max: 20, ph: 'ör. Par → “Par 1, Par 2…”' })}
      ${txt('category', 'Kategori *', d.category, { list: 'meCats', max: 40 })}
      ${txt('desc', 'Açıklama', d.desc, { wide: true, max: 200, ph: 'Kısa not (isteğe bağlı)' })}
      ${num('power', 'Güç tüketimi', d.power, { min: 0, unit: 'W', step: 1 })}
      ${num('weight', 'Ağırlık', d.weight, { min: 0, unit: 'kg', step: 0.1 })}
    </div></fieldset>`;

    if (k === 'light') {
      const zoom = Array.isArray(d.zoom);
      const hasPT = d.params.includes('pan') || d.params.includes('tilt');
      h += `<fieldset><legend>Işık</legend><div class="mgrid">
        ${sel('lightType', 'Işık tipi', d.lightType || 'par', LIGHT_TYPES)}
        ${num('lumens', 'Işık akısı', d.lumens, { min: 0, unit: 'lm', step: 100 })}
        ${num('cct', 'Beyaz renk sıcaklığı', d.cct, { min: 1000, max: 20000, unit: 'K', step: 100 })}
        ${chk('_zoom', 'Zoom var (açı aralığı)', zoom)}
        ${zoom ? num('zoom.0', 'Zoom en dar', d.zoom[0], { min: 0.5, max: 180, unit: '°', step: 0.5 }) + num('zoom.1', 'Zoom en geniş', d.zoom[1], { min: 0.5, max: 180, unit: '°', step: 0.5 })
    : num('beam', 'Işın açısı', d.beam, { min: 0.5, max: 180, unit: '°', step: 0.5 })}
        ${hasPT ? num('panRange', 'Pan aralığı', d.panRange ?? 540, { min: 0, max: 720, unit: '°', step: 1 }) + num('tiltRange', 'Tilt aralığı', d.tiltRange ?? 270, { min: 0, max: 360, unit: '°', step: 1 }) : ''}
        ${['bar', 'strip', 'pixel'].includes(d.lightType) ? num('segments', 'Hücre sayısı', d.segments ?? 8, { min: 1, max: 64, step: 1 }) : ''}
      </div></fieldset>`;
      const avail = Object.keys(PARAMS).filter(p => !d.params.includes(p));
      h += `<fieldset class="${errs.some(e => e.k === 'params') ? 'invalid' : ''}"><legend>DMX kanalları (${d.params.length} kanal)</legend>
        <ol class="me-params">${d.params.map((p, i) => `<li><span class="ch">${i + 1}</span><span class="pn">${esc(PARAMS[p].label)}</span><span class="muted small">${p}</span>
          <button class="mini" data-pm="up" data-i="${i}" ${i === 0 ? 'disabled' : ''} title="Yukarı taşı">↑</button><button class="mini" data-pm="down" data-i="${i}" ${i === d.params.length - 1 ? 'disabled' : ''} title="Aşağı taşı">↓</button><button class="mini" data-pm="del" data-i="${i}" title="Kanalı kaldır">✕</button></li>`).join('') || '<li class="muted">Kanal yok</li>'}</ol>
        <div class="me-add">${avail.map(p => `<button class="mini" data-padd="${p}" title="Kanal ekle">+ ${esc(PARAMS[p].label)}</button>`).join('')}</div>
        <div class="muted small">Sıra, armatürün DMX kanal sırasıdır (kullanım kılavuzundaki kanal tablosuna göre girin).</div></fieldset>`;
    } else if (k === 'speaker') {
      h += `<fieldset><legend>Akustik</legend><div class="mgrid">
        ${num('spl', 'Maks. SPL (1 m)', d.spl, { min: 60, max: 160, unit: 'dB', step: 1 })}
        ${num('hDisp', 'Yatay dağılım', d.hDisp, { min: 5, max: 360, unit: '°', step: 5 })}
        ${num('vDisp', 'Dikey dağılım', d.vDisp, { min: 5, max: 360, unit: '°', step: 5 })}
        ${num('freq.0', 'Frekans alt', d.freq[0], { min: 10, max: 20000, unit: 'Hz', step: 1 })}
        ${num('freq.1', 'Frekans üst', d.freq[1], { min: 20, max: 40000, unit: 'Hz', step: 100 })}
        <div class="mchk">${chk('sub', 'Subwoofer (yönsüz bas)', d.sub)}${chk('lineArray', 'Line array kabini', d.lineArray, 'Kabin sayısı ve açılım nesne başına ayarlanır')}${chk('active', 'Aktif (dahili amfi)', d.active !== false)}</div>
      </div></fieldset>`;
    } else {
      h += `<fieldset><legend>Dekor</legend><div class="mgrid">
        <label class="mf"><span>Renk</span><input type="color" data-k="color" data-t="str" value="${esc(d.color || '#8a8f99')}"></label>
        <div class="mchk">${chk('scalable', 'Ölçeklenebilir (nesne başına boyut)', d.scalable)}</div>
      </div></fieldset>`;
    }

    const rotKey = Object.entries(ROT_PRESETS).find(([, r]) => JSON.stringify(r) === JSON.stringify(d.defaultRot || [0, 0, 0]))?.[0] || 'ozel';
    h += `<fieldset><legend>Gövde (3D görünüm)</legend><div class="mgrid">
      ${sel('body.shape', 'Şekil', d.body.shape, SHAPES[k])}
      ${num('body.size.0', 'Genişlik', d.body.size[0], { min: 0.01, max: 50, unit: 'm', step: 0.01 })}
      ${num('body.size.1', 'Yükseklik', d.body.size[1], { min: 0.01, max: 50, unit: 'm', step: 0.01 })}
      ${num('body.size.2', 'Derinlik', d.body.size[2], { min: 0.01, max: 50, unit: 'm', step: 0.01 })}
      ${num('defaultHeight', k === 'prop' ? 'Taban yüksekliği' : 'Montaj yüksekliği', d.defaultHeight ?? (k === 'prop' ? 0 : 3), { min: 0, max: 50, unit: 'm', step: 0.1 })}
      ${k === 'light' ? sel('_rot', 'Varsayılan yön', rotKey, { asili: 'Asılı — aşağı bakar', zemin: 'Zeminde — yukarı bakar', yatay: 'Yatay — öne bakar', ...(rotKey === 'ozel' ? { ozel: 'Özel' } : {}) }) : ''}
    </div></fieldset>`;

    h += `<div class="me-prev">${modelIcon(d)}<div><b>${esc(d.name || 'Adsız model')}</b><div class="muted small">${esc(specLine(d))}</div></div></div>`;
    if (errs.length) h += `<ul class="me-errs">${errs.map(e => `<li>${esc(e.msg)}</li>`).join('')}</ul>`;
    h += `</div><div class="dlg-actions">
      ${!isNew ? `<button class="danger ghost" data-act="delete" style="margin-right:auto">Modeli sil</button>` : ''}
      <button class="ghost" data-close>Vazgeç</button><button class="primary" data-act="save">${isNew ? 'Modeli oluştur' : 'Kaydet'}</button></div>`;
    dlg.innerHTML = h;
  }

  function setPath(path, val) {
    const ks = path.split('.');
    let o = d;
    for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]];
    o[ks.at(-1)] = val;
  }

  dlg.addEventListener('input', (e) => {
    const el = e.target.closest('[data-k]'); if (!el || !d) return;
    const k = el.dataset.k, t = el.dataset.t;
    if (k === '_zoom' || k === '_rot') return;
    if (t === 'num') setPath(k, el.value === '' ? NaN : +el.value);
    else if (t === 'bool') setPath(k, el.checked);
    else setPath(k, el.value);
    if (errs.length) liveErrs();
    const pv = dlg.querySelector('.me-prev');
    if (pv) pv.innerHTML = `${modelIcon(d)}<div><b>${esc(d.name || 'Adsız model')}</b><div class="muted small">${esc(specLine(d))}</div></div>`;
  });
  dlg.addEventListener('change', (e) => {
    const el = e.target.closest('[data-k]'); if (!el || !d) return;
    const k = el.dataset.k;
    if (k === '_zoom') {
      if (el.checked) { const b = +d.beam || 25; d.zoom = [Math.max(1, Math.round(b / 2)), Math.min(90, b * 2)]; }
      else { d.beam = Array.isArray(d.zoom) ? d.zoom[0] : (d.beam || 25); delete d.zoom; }
      render();
    } else if (k === '_rot') {
      if (ROT_PRESETS[el.value]) d.defaultRot = ROT_PRESETS[el.value].slice();
    } else if (k === 'lightType' || k === 'sub' || k === 'lineArray') {
      if (k === 'lightType' && el.value === 'hazer' && !d.params.includes('output')) d.params = ['output'];
      render();
    }
  });
  dlg.addEventListener('click', async (e) => {
    const kb = e.target.closest('[data-kind]');
    if (kb) {
      const keep = { name: d.name, short: d.short, desc: d.desc };
      d = { ...defaults(kb.dataset.kind), ...keep };
      errs = []; render(); return;
    }
    const pm = e.target.closest('[data-pm]');
    if (pm) {
      const i = +pm.dataset.i, P = d.params;
      if (pm.dataset.pm === 'up' && i > 0) [P[i - 1], P[i]] = [P[i], P[i - 1]];
      else if (pm.dataset.pm === 'down' && i < P.length - 1) [P[i + 1], P[i]] = [P[i], P[i + 1]];
      else if (pm.dataset.pm === 'del') P.splice(i, 1);
      render(); return;
    }
    const pa = e.target.closest('[data-padd]');
    if (pa) { d.params.push(pa.dataset.padd); render(); return; }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'save') save();
    else if (a === 'delete') {
      if (await remove(editId)) dlg.close();
    }
  });

  /** Hata varken yazdıkça doğrula: düzelen alanların işaretini kaldır (odak korunur). */
  function liveErrs() {
    errs = validate();
    for (const f of dlg.querySelectorAll('.mf')) {
      const k = f.querySelector('[data-k]')?.dataset.k;
      f.classList.toggle('invalid', !!k && errs.some(e => e.k === k));
    }
    let ul = dlg.querySelector('.me-errs');
    if (!errs.length) { ul?.remove(); return; }
    if (!ul) { ul = document.createElement('ul'); ul.className = 'me-errs'; dlg.querySelector('.me').append(ul); }
    ul.innerHTML = errs.map(e => `<li>${esc(e.msg)}</li>`).join('');
  }

  function validate() {
    const E = [];
    const bad = (k, msg) => E.push({ k, msg });
    const n = (v) => Number.isFinite(+v) && v !== '' && v != null && !Number.isNaN(v);
    const rng = (k, v, lo, hi, label, unit = '') => { if (!n(v) || +v < lo || +v > hi) bad(k, `${label} ${lo}–${hi}${unit} arasında olmalı.`); };
    if (!String(d.name || '').trim()) bad('name', 'Model adı boş olamaz.');
    else if (allModels().some(m => m.id !== editId && m.name.trim().toLocaleLowerCase('tr') === d.name.trim().toLocaleLowerCase('tr'))) bad('name', 'Bu adda bir model zaten var; farklı bir ad girin.');
    if (!String(d.category || '').trim()) bad('category', 'Kategori boş olamaz.');
    rng('power', d.power, 0, 100000, 'Güç', ' W');
    rng('weight', d.weight, 0, 10000, 'Ağırlık', ' kg');
    for (let i = 0; i < 3; i++) rng('body.size.' + i, d.body.size[i], 0.01, 50, ['Genişlik', 'Yükseklik', 'Derinlik'][i], ' m');
    rng('defaultHeight', d.defaultHeight ?? 0, 0, 50, 'Yükseklik', ' m');
    if (d.kind === 'light') {
      if (!d.params.length) bad('params', 'Işık modelinde en az bir DMX kanalı olmalı (ör. Parlaklık).');
      if (d.params.length > 64) bad('params', 'En fazla 64 kanal girilebilir.');
      if (Array.isArray(d.zoom)) {
        rng('zoom.0', d.zoom[0], 0.5, 180, 'Zoom en dar açısı', '°');
        rng('zoom.1', d.zoom[1], 0.5, 180, 'Zoom en geniş açısı', '°');
        if (+d.zoom[0] >= +d.zoom[1]) bad('zoom.1', 'Zoom en geniş açısı en dar açıdan büyük olmalı.');
      } else rng('beam', d.beam, 0.5, 180, 'Işın açısı', '°');
      rng('lumens', d.lumens ?? 0, 0, 1000000, 'Işık akısı', ' lm');
      if (d.cct != null && d.cct !== '' && !Number.isNaN(d.cct)) rng('cct', d.cct, 1000, 20000, 'Renk sıcaklığı', ' K');
      if (d.params.includes('pan')) rng('panRange', d.panRange ?? 540, 0, 720, 'Pan aralığı', '°');
      if (d.params.includes('tilt')) rng('tiltRange', d.tiltRange ?? 270, 0, 360, 'Tilt aralığı', '°');
    } else if (d.kind === 'speaker') {
      rng('spl', d.spl, 60, 160, 'Maks. SPL', ' dB');
      rng('hDisp', d.hDisp, 5, 360, 'Yatay dağılım', '°');
      rng('vDisp', d.vDisp, 5, 360, 'Dikey dağılım', '°');
      rng('freq.0', d.freq[0], 10, 20000, 'Alt frekans', ' Hz');
      rng('freq.1', d.freq[1], 20, 40000, 'Üst frekans', ' Hz');
      if (+d.freq[0] >= +d.freq[1]) bad('freq.1', 'Üst frekans alt frekanstan büyük olmalı.');
    }
    return E;
  }

  function save() {
    // açık odaktaki son değeri de al
    errs = validate();
    if (errs.length) { render(); toast(errs[0].msg, 'err'); return; }
    const m = JSON.parse(JSON.stringify(d));
    m.name = m.name.trim(); m.category = m.category.trim();
    m.short = (m.short || '').trim() || m.name.split(/\s+/).slice(0, 2).join(' ');
    for (const k of ['power', 'weight', 'beam', 'lumens', 'cct', 'spl', 'hDisp', 'vDisp', 'panRange', 'tiltRange', 'segments', 'defaultHeight']) {
      if (m[k] === '' || (typeof m[k] === 'number' && Number.isNaN(m[k]))) delete m[k];
    }
    if (m.kind === 'speaker' && m.lineArray && m.body.shape === 'box') m.body.shape = 'linearray';
    if (m.kind === 'speaker' && m.sub && m.body.shape === 'box') m.body.shape = 'sub';
    if (!editId) {
      const ids = new Set(allModels().map(x => x.id));
      const base = 'ozel-' + slug(m.name).replace(/^ozel-/, '');
      let id = base, i = 2;
      while (ids.has(id)) id = `${base}-${i++}`;
      m.id = id;
    } else m.id = editId;
    pushUndo(true);
    saveCustomModel(m);
    dlg.close();
    toast(editId ? `Model güncellendi: ${m.name}` : `Model oluşturuldu: ${m.name} — Özel Modellerim bölümünde`, 'ok');
  }

  async function remove(id) {
    const m = getModel(id);
    const n = usedBy(id);
    const msg = n ? `“${m.name}” modeli silinsin mi? Projede bu modeli kullanan ${n} nesne var; silinirse bu nesneler “Bilinmeyen model” olarak kalır.` : `“${m.name}” modeli silinsin mi?`;
    if (!(await confirmBox(msg, 'Sil'))) return false;
    pushUndo(true);
    deleteCustomModel(id);
    toast('Model silindi', 'ok');
    return true;
  }

  return {
    openNew(kind = 'light') { open(defaults(kind), null); },
    openEdit(id) {
      const m = store.project.models.find(x => x.id === id);
      if (!m) { toast('Model bulunamadı', 'err'); return; }
      open(m, id);
    },
    openCopy(id) {
      const src = getModel(id);
      const c = JSON.parse(JSON.stringify(src));
      c.name = `${src.name} (kopya)`;
      c.category = src.category || KIND_ONE[src.kind];
      delete c.id;
      open({ ...defaults(src.kind), ...c }, null, true);
    },
    remove,
  };
}
