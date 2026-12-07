// ui/objlist.js — Proje nesne listesi (#objPanel): gruplar, çoklu seçim, yeniden adlandırma, gizle/kilitle, DMX adresi
import { store, getModel, objById, select, pushUndo, updateObject, footprint, addrConflicts, evalObject, lightOutput } from '../state.js';
import { $, esc } from '../dom.js';
import { modelIcon, svg } from './icons.js';
import { KIND_ORDER, fold, fmtAddr, conflictPartners, getPrefs, savePrefs, kindOf } from './util.js';

const GROUP = { light: 'Işıklar', speaker: 'Ses', prop: 'Dekor' };

export function createObjList(ctx) {
  const root = $('objPanel');
  root.innerHTML = `
    <div class="ol-head">
      <input id="olFilter" type="search" placeholder="Listede ara…" spellcheck="false" autocomplete="off" aria-label="Nesne listesinde ara">
    </div>
    <div id="olList" class="ol-list" role="listbox" aria-multiselectable="true"></div>
    <div class="ol-foot muted small">Ctrl: ekle/çıkar · Shift: aralık seç · Çift tık adı: yeniden adlandır</div>`;
  const filter = $('olFilter'), list = $('olList');
  const prefs = getPrefs();
  const collapsed = new Set(prefs.olCollapsed || []);
  let dirty = true, anchor = null, renaming = null, order = [];
  const swatches = new Map(); // id → swatch elemanı (yalnız ışıklar)
  const sigs = new Map();     // id → satır imzası
  const rowSig = (o) => `${o.name}|${o.hidden ? 1 : 0}|${o.locked ? 1 : 0}|${o.addr}|${o.universe}|${o.model}|${o.color}`;

  const visible = () => !root.hidden;

  function rowHTML(o, m, conf, selSet) {
    const k = kindOf(m);
    let sw;
    if (k === 'light') sw = `<span class="sw lamp" data-sw="${o.id}"></span>`;
    else if (k === 'prop') sw = `<span class="sw prop" style="background:${esc(o.color || m.color || '#777')}"></span>`;
    else sw = modelIcon(m);
    const fp = footprint(m);
    let addr = '';
    if (fp > 0) {
      const bad = conf.has(o.id);
      const tip = bad ? `Adres çakışması! Çakışan: ${conflictPartners(o).join(', ')}` : `Evren ${o.universe || 1}, adres ${o.addr}–${o.addr + fp - 1} (${fp} kanal)`;
      addr = `<span class="ad ${bad ? 'bad' : ''}" title="${esc(tip)}">${bad ? '⚠ ' : ''}${fmtAddr(o)}</span>`;
    }
    return `<div class="ol-row ${selSet.has(o.id) ? 'sel' : ''} ${o.hidden ? 'is-hidden' : ''}" data-id="${o.id}" role="option" aria-selected="${selSet.has(o.id)}">
      ${sw}<span class="nm" title="${esc(m.name)}">${esc(o.name)}</span>${addr}
      <button class="tg ${o.hidden ? 'act' : ''}" data-act="hide" title="${o.hidden ? 'Göster' : 'Gizle'}">${svg(o.hidden ? 'eye-off' : 'eye')}</button>
      <button class="tg ${o.locked ? 'act' : ''}" data-act="lock" title="${o.locked ? 'Kilidi aç' : 'Kilitle (3D alanda taşınamaz)'}">${svg(o.locked ? 'lock' : 'unlock')}</button>
    </div>`;
  }

  function render() {
    if (!visible()) { dirty = true; return; }
    if (renaming) { dirty = true; return; }
    dirty = false;
    const q = fold(filter.value.trim());
    const objs = store.project.objects;
    const conf = addrConflicts();
    const selSet = new Set(store.sel.ids);
    const groups = { light: [], speaker: [], prop: [] };
    for (const o of objs) {
      const m = getModel(o.model);
      if (q && !fold(o.name + ' ' + m.name + ' ' + (m.category || '')).includes(q)) continue;
      groups[kindOf(m)].push([o, m]);
    }
    order = [];
    sigs.clear();
    let html = '';
    for (const k of KIND_ORDER) {
      const g = groups[k];
      if (!g.length && q) continue;
      const open = q || !collapsed.has(k);
      const conflicts = g.filter(([o]) => conf.has(o.id)).length;
      html += `<section class="ol-grp"><header class="ol-gh" data-tog="${k}"><span class="chev ${open ? '' : 'shut'}">${svg('chev')}</span>${GROUP[k]}
        <span class="badge">${g.length}</span>${conflicts ? `<span class="ol-warn" title="DMX adres çakışması olan nesne sayısı">⚠ ${conflicts}</span>` : ''}
        ${g.length ? `<button class="ol-all" data-all="${k}" title="Bu gruptakilerin tümünü seç">Tümü</button>` : ''}</header>`;
      if (open) {
        if (!g.length) html += `<div class="ol-empty muted small">Henüz yok — Kütüphane sekmesinden ekleyin.</div>`;
        for (const [o, m] of g) { html += rowHTML(o, m, conf, selSet); order.push(o.id); sigs.set(o.id, rowSig(o)); }
      }
      html += `</section>`;
    }
    if (!objs.length) html = `<div class="ol-none muted">Proje boş.<br>Kütüphaneden model ekleyin ya da <b>Alan</b> menüsünden hazır bir şablon uygulayın.</div>`;
    else if (q && !order.length) html += `<div class="ol-none muted">“${esc(filter.value.trim())}” ile eşleşen nesne yok.</div>`;
    list.innerHTML = html;
    swatches.clear();
    for (const el of list.querySelectorAll('[data-sw]')) swatches.set(+el.dataset.sw, el);
    refreshColors();
  }

  /** Işık renk göstergelerini oynatma kafasındaki gerçek çıkışa göre boya. */
  function refreshColors() {
    if (!visible() || !swatches.size) return;
    const t = store.time;
    for (const [id, el] of swatches) {
      const o = objById(id); if (!o) continue;
      const m = getModel(o.model);
      const out = lightOutput(m, evalObject(o, t, m), t);
      const lv = out.level;
      if (lv < 0.02) { el.style.background = ''; el.classList.add('off'); el.style.boxShadow = ''; continue; }
      el.classList.remove('off');
      const s = 0.35 + 0.65 * lv;
      const c = out.color.map(x => Math.round(x * 255 * s)).join(',');
      el.style.background = `rgb(${c})`;
      el.style.boxShadow = `0 0 ${Math.round(2 + 6 * lv)}px rgba(${c},.8)`;
    }
  }

  /** Tek bir satırı yerinde güncelle (ad, adres, gizli/kilitli). Konum değişiklikleri satırı etkilemez. */
  function updateRow(id) {
    if (!visible() || renaming === id) { dirty = true; return; }
    const o = objById(id);
    const row = list.querySelector(`.ol-row[data-id="${id}"]`);
    if (!o || !row) return; // daraltılmış grup / filtre dışı
    const old = sigs.get(id), now = rowSig(o);
    if (old === now) return;
    sigs.set(id, now);
    if (!old || old.split('|').slice(3, 5).join() !== now.split('|').slice(3, 5).join()) { scheduleFull(); return; } // adres → çakışmalar
    const m = getModel(o.model);
    const tmp = document.createElement('div');
    tmp.innerHTML = rowHTML(o, m, addrConflicts(), new Set(store.sel.ids));
    const nr = tmp.firstElementChild;
    row.replaceWith(nr);
    const sw = nr.querySelector('[data-sw]');
    if (sw) { swatches.set(id, sw); refreshColors(); }
  }
  let fullTimer = 0;
  const scheduleFull = () => { clearTimeout(fullTimer); fullTimer = setTimeout(render, 120); };

  function syncSelection(scroll = true) {
    if (!visible()) { dirty = true; return; }
    const selSet = new Set(store.sel.ids);
    let last = null;
    for (const row of list.querySelectorAll('.ol-row')) {
      const on = selSet.has(+row.dataset.id);
      row.classList.toggle('sel', on);
      row.setAttribute('aria-selected', on);
      if (on && +row.dataset.id === store.sel.ids[store.sel.ids.length - 1]) last = row;
    }
    if (scroll && last && !list.contains(document.activeElement)) last.scrollIntoView({ block: 'nearest' });
  }

  function startRename(row) {
    const id = +row.dataset.id, o = objById(id); if (!o) return;
    const nm = row.querySelector('.nm');
    renaming = id;
    const inp = document.createElement('input');
    inp.className = 'ol-ren'; inp.value = o.name; inp.spellcheck = false;
    nm.replaceWith(inp);
    inp.focus(); inp.select();
    let done = false;
    const finish = (commit) => {
      if (done) return; done = true;
      renaming = null;
      const v = inp.value.trim();
      if (commit && v && v !== o.name) { pushUndo(true); updateObject(id, { name: v.slice(0, 80) }); }
      render();
    };
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    inp.addEventListener('blur', () => finish(true));
  }

  list.addEventListener('click', (e) => {
    if (e.target.closest('.ol-ren')) return;
    const all = e.target.closest('[data-all]');
    if (all) {
      e.stopPropagation();
      const k = all.dataset.all;
      const ids = store.project.objects.filter(o => kindOf(getModel(o.model)) === k).map(o => o.id);
      select(ids, false);
      return;
    }
    const tog = e.target.closest('[data-tog]');
    if (tog) {
      if (filter.value.trim()) return;
      const k = tog.dataset.tog;
      if (collapsed.has(k)) collapsed.delete(k); else collapsed.add(k);
      prefs.olCollapsed = [...collapsed]; savePrefs();
      render();
      return;
    }
    const row = e.target.closest('.ol-row'); if (!row) return;
    const id = +row.dataset.id;
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act) {
      const o = objById(id); if (!o) return;
      pushUndo(true);
      // satır seçimin parçasıysa tüm seçime uygula
      const targets = store.sel.ids.includes(id) ? store.sel.ids.map(objById).filter(Boolean) : [o];
      if (act === 'hide') { const v = !o.hidden; for (const x of targets) updateObject(x.id, { hidden: v }); }
      if (act === 'lock') { const v = !o.locked; for (const x of targets) updateObject(x.id, { locked: v }); }
      return;
    }
    if (e.shiftKey && anchor != null && order.includes(anchor)) {
      const a = order.indexOf(anchor), b = order.indexOf(id);
      const range = order.slice(Math.min(a, b), Math.max(a, b) + 1);
      const base = (e.ctrlKey || e.metaKey) ? store.sel.ids.filter(x => !range.includes(x)) : [];
      select([...base, ...range], false);
      return;
    }
    if (e.ctrlKey || e.metaKey) { select([id], true); anchor = id; return; }
    anchor = id;
    select([id], false);
  });
  list.addEventListener('dblclick', (e) => {
    const row = e.target.closest('.ol-row'); if (!row || e.target.closest('[data-act]')) return;
    if (e.target.closest('.nm')) startRename(row);
    else { select([+row.dataset.id]); ctx.scene?.focusSelection?.(); }
  });
  filter.addEventListener('input', render);
  filter.addEventListener('keydown', (e) => { if (e.key === 'Escape' && filter.value) { filter.value = ''; render(); e.stopPropagation(); } });

  return {
    render,
    updateRow,
    syncSelection,
    refreshColors,
    onShow() { if (dirty) render(); else { syncSelection(); refreshColors(); } },
  };
}
