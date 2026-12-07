// ui/libpanel.js — Kütüphane tarayıcısı (#libPanel): arama, kategoriler, model kartları, özel modeller
import { store, allModels, getModel, pushUndo, addObject, select, deleteCustomModel } from '../state.js';
import { $, esc, toast, confirmBox } from '../dom.js';
import { CATEGORIES } from '../library.js';
import { modelIcon, svg } from './icons.js';
import { KIND_LABEL, KIND_ORDER, LIGHT_TYPES, fold, specLine, modelTooltip, getPrefs, savePrefs, kindOf } from './util.js';

export function createLibPanel(ctx, editor) {
  const root = $('libPanel');
  root.innerHTML = `
    <div class="lib-head">
      <input id="libSearch" type="search" placeholder="Model ara: ad, kategori, özellik…" spellcheck="false" autocomplete="off" aria-label="Kütüphanede ara">
    </div>
    <div id="libList" class="lib-list"></div>
    <div class="lib-foot muted small">Kartı 3D alana sürükleyin ya da çift tıklayın.</div>`;
  const search = $('libSearch'), list = $('libList');
  const prefs = getPrefs();
  const collapsed = new Set(prefs.libCollapsed || []);
  const saveCollapsed = () => { prefs.libCollapsed = [...collapsed]; savePrefs(); };

  function card(m, custom) {
    const acts = custom
      ? `<button class="lc-b" data-act="edit" title="Modeli düzenle">${svg('edit')}</button><button class="lc-b" data-act="del" title="Modeli sil">${svg('trash')}</button>`
      : `<button class="lc-b" data-act="copy" title="Kopyala ve düzenle (özel model oluştur)">${svg('copy')}</button>`;
    return `<div class="lib-card" draggable="true" data-id="${esc(m.id)}" title="${esc(modelTooltip(m))}">
      ${modelIcon(m)}
      <span class="lc-txt"><span class="lc-name">${esc(m.name)}</span><span class="lc-spec">${esc(specLine(m))}</span></span>
      <span class="lc-acts">${acts}<button class="lc-b lc-add" data-act="add" title="3D alana ekle">${svg('plus')}</button></span>
    </div>`;
  }

  function render() {
    const q = fold(search.value.trim());
    const terms = q ? q.split(/\s+/) : [];
    const match = (m) => {
      if (!terms.length) return true;
      const hay = fold([m.name, m.short, m.category, m.desc, KIND_LABEL[kindOf(m)], LIGHT_TYPES[m.lightType], m.id].join(' '));
      return terms.every(t => hay.includes(t));
    };
    const models = allModels();
    const custom = models.filter(m => m.custom);
    const builtin = models.filter(m => !m.custom);
    let html = '';

    // Özel modeller
    const cm = custom.filter(match);
    if (!terms.length || cm.length) {
      const open = terms.length || !collapsed.has('custom');
      html += `<section class="lib-sec custom">
        <header class="lib-kh" data-tog="custom"><span class="chev ${open ? '' : 'shut'}">${svg('chev')}</span>Özel Modellerim <span class="badge">${cm.length}</span></header>`;
      if (open) {
        if (cm.length) html += `<div class="lib-cards">${cm.map(m => card(m, true)).join('')}</div>`;
        else html += `<p class="lib-empty muted small">Kendi armatür, hoparlör veya dekor modellerinizi ekleyin ya da hazır bir modeli <b>kopyalayıp</b> düzenleyin.</p>`;
        if (!terms.length) html += `<button class="lib-new" data-act="new" title="Yeni özel model oluştur">${svg('plus')} Yeni model</button>`;
      }
      html += `</section>`;
    }

    let total = cm.length;
    for (const kind of KIND_ORDER) {
      const km = builtin.filter(m => kindOf(m) === kind && match(m));
      if (!km.length) continue;
      total += km.length;
      const kOpen = terms.length || !collapsed.has('k:' + kind);
      html += `<section class="lib-sec"><header class="lib-kh" data-tog="k:${kind}"><span class="chev ${kOpen ? '' : 'shut'}">${svg('chev')}</span>${KIND_LABEL[kind]} <span class="badge">${km.length}</span></header>`;
      if (kOpen) {
        const cats = CATEGORIES.filter(c => c.kind === kind).map(c => c.name);
        for (const m of km) if (!cats.includes(m.category)) cats.push(m.category || 'Diğer');
        for (const cat of cats) {
          const cms = km.filter(m => (m.category || 'Diğer') === cat);
          if (!cms.length) continue;
          const key = `c:${kind}:${cat}`;
          const cOpen = terms.length || !collapsed.has(key);
          html += `<div class="lib-cat"><header class="lib-ch" data-tog="${esc(key)}"><span class="chev ${cOpen ? '' : 'shut'}">${svg('chev')}</span>${esc(cat)} <span class="cnt">${cms.length}</span></header>`;
          if (cOpen) html += `<div class="lib-cards">${cms.map(m => card(m, false)).join('')}</div>`;
          html += `</div>`;
        }
      }
      html += `</section>`;
    }
    if (terms.length && !total) html += `<p class="lib-empty muted">“${esc(search.value.trim())}” için sonuç yok.</p>`;
    list.innerHTML = html;
  }

  function addModel(id) {
    const sc = ctx.scene;
    if (typeof sc?.addFromLibrary === 'function') { sc.addFromLibrary(id); return; }
    // yedek: sahne modülü yoksa merkeze ekle
    pushUndo(true);
    const o = addObject(id);
    select([o.id]);
  }

  async function removeModel(id) {
    const m = getModel(id);
    const used = store.project.objects.filter(o => o.model === id).length;
    const msg = used
      ? `“${m.name}” modeli silinsin mi? Projede bu modeli kullanan ${used} nesne var; silinirse bu nesneler “Bilinmeyen model” olarak kalır.`
      : `“${m.name}” modeli silinsin mi?`;
    if (!(await confirmBox(msg, 'Sil'))) return;
    pushUndo(true);
    deleteCustomModel(id);
    toast('Model silindi', 'ok');
  }

  list.addEventListener('click', (e) => {
    const tog = e.target.closest('[data-tog]');
    const actEl = e.target.closest('[data-act]');
    if (actEl) {
      e.stopPropagation();
      const act = actEl.dataset.act, id = actEl.closest('.lib-card')?.dataset.id;
      if (act === 'new') editor.openNew();
      else if (act === 'add') addModel(id);
      else if (act === 'copy') editor.openCopy(id);
      else if (act === 'edit') editor.openEdit(id);
      else if (act === 'del') removeModel(id);
      return;
    }
    if (tog && !search.value.trim()) {
      const k = tog.dataset.tog;
      if (collapsed.has(k)) collapsed.delete(k); else collapsed.add(k);
      saveCollapsed();
      render();
    }
  });
  list.addEventListener('dblclick', (e) => {
    if (e.target.closest('[data-act]')) return;
    const c = e.target.closest('.lib-card');
    if (c) addModel(c.dataset.id);
  });
  list.addEventListener('dragstart', (e) => {
    const c = e.target.closest?.('.lib-card');
    if (!c) return;
    e.dataTransfer.setData('text/x-sk-model', c.dataset.id);
    e.dataTransfer.effectAllowed = 'copy';
    c.classList.add('dragging');
  });
  list.addEventListener('dragend', (e) => e.target.closest?.('.lib-card')?.classList.remove('dragging'));
  search.addEventListener('input', render);
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && search.value) { search.value = ''; render(); e.stopPropagation(); }
    if (e.key === 'Enter') { // tek sonuç varsa ekle
      const cards = list.querySelectorAll('.lib-card');
      if (cards.length === 1) addModel(cards[0].dataset.id);
    }
  });

  render();
  return { render, focusSearch: () => { search.focus(); search.select(); } };
}
