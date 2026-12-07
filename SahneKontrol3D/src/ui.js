// ui.js — SahneKontrol 3D arayüzü: sol panel (kütüphane / proje), özellikler, görünüm araçları,
// üst çubuktaki proje düğmeleri, diyaloglar ve tüm klavye kısayolları.
import { store, on, emit, canUndo, canRedo, saveToFile, loadFromFile } from './state.js';
import { $, toast, downloadFile, safeName } from './dom.js';
import { coalesce } from './ui/util.js';
import { createActions } from './ui/actions.js';
import { createModelEditor } from './ui/modeleditor.js';
import { createLibPanel } from './ui/libpanel.js';
import { createObjList } from './ui/objlist.js';
import { createProps } from './ui/props.js';
import { createViewTools } from './ui/viewtools.js';
import { createDialogs } from './ui/dialogs.js';
import { initKeyboard } from './ui/keyboard.js';

export function initUI(ctx) {
  const act = createActions(ctx);
  const editor = createModelEditor(ctx);
  const dialogs = createDialogs(ctx);
  const lib = createLibPanel(ctx, editor);
  const list = createObjList(ctx);
  const props = createProps(ctx, act, { area: () => dialogs.openArea(), bom: () => dialogs.openBom() });
  const vt = createViewTools(ctx, act);
  act.onUi = () => vt.sync();

  // ---------------------------------------------------------------- sekmeler
  const tabs = { lib: [$('tabLib'), $('libPanel')], objs: [$('tabObjs'), $('objPanel')] };
  function showTab(name) {
    for (const [k, [tab, pane]] of Object.entries(tabs)) {
      const on = k === name;
      tab.classList.toggle('on', on);
      tab.setAttribute('aria-selected', on);
      pane.hidden = !on;
    }
    if (name === 'objs') list.onShow();
  }
  $('tabLib').addEventListener('click', () => showTab('lib'));
  $('tabObjs').addEventListener('click', () => showTab('objs'));

  // ---------------------------------------------------------------- üst çubuk
  const iName = $('iName');
  const syncName = () => { if (document.activeElement !== iName) iName.value = store.project.name || ''; };
  iName.addEventListener('input', () => { store.project.name = iName.value.slice(0, 80); emit('project-meta'); });
  iName.addEventListener('change', () => { if (!iName.value.trim()) { store.project.name = 'Yeni Proje'; iName.value = store.project.name; emit('project-meta'); } });
  iName.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') iName.blur(); });
  on('project-meta', syncName);

  const bUndo = $('bUndo'), bRedo = $('bRedo');
  const syncHistory = () => { bUndo.disabled = !canUndo(); bRedo.disabled = !canRedo(); };
  bUndo.addEventListener('click', () => { act.undo(); syncHistory(); });
  bRedo.addEventListener('click', () => { act.redo(); syncHistory(); });

  $('bArea').addEventListener('click', () => dialogs.openArea());
  $('bBom').addEventListener('click', () => dialogs.openBom());
  $('bHelp').addEventListener('click', () => dialogs.openHelp());
  $('bNew').addEventListener('click', () => dialogs.openNew());
  $('bSave').addEventListener('click', () => doSave());
  $('bOpen').addEventListener('click', () => doOpen());
  $('bShot').addEventListener('click', async () => {
    const b = $('bShot');
    b.disabled = true;
    try {
      const blob = await ctx.scene?.screenshot?.();
      if (!blob) { toast('Görüntü alınamadı (3D görünüm hazır değil)', 'warn'); return; }
      const d = new Date(), pad = (n) => String(n).padStart(2, '0');
      downloadFile(`${safeName(store.project.name)}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.png`, blob, 'image/png');
      toast('Görüntü kaydedildi', 'ok');
    } catch (e) {
      console.error(e);
      toast('Görüntü alınamadı: ' + e.message, 'err');
    } finally { b.disabled = false; }
  });
  const iOpen = $('iOpen');
  iOpen.addEventListener('change', async () => {
    const f = iOpen.files?.[0];
    iOpen.value = '';
    if (!f) return;
    try {
      await loadFromFile(f);
      ctx.transport?.seek?.(0);
    } catch (e) {
      console.warn(e);
      toast(`Dosya açılamadı: ${e instanceof SyntaxError ? 'geçerli bir proje (JSON) dosyası değil' : e.message}`, 'err');
    }
  });
  function doSave() { try { saveToFile(); } catch (e) { console.error(e); toast('Kaydedilemedi: ' + e.message, 'err'); } }
  function doOpen() { iOpen.click(); }

  initKeyboard(ctx, act, { save: doSave, open: doOpen, help: () => dialogs.openHelp() });

  // ---------------------------------------------------------------- olaylar
  const rebuildProps = coalesce(() => props.rebuild());
  const refreshProps = coalesce(() => props.refresh());
  const renderList = coalesce(() => list.render());
  const afterAny = coalesce(() => { syncHistory(); $('objCount').textContent = store.project.objects.length; });
  const changedIds = new Set();
  const flushRows = coalesce(() => { for (const id of changedIds) list.updateRow(id); changedIds.clear(); });
  const colorsSoon = coalesce(() => list.refreshColors());

  on('project-loaded', () => {
    props.bumpVersion();
    syncName(); lib.render(); renderList(); rebuildProps(); vt.sync();
    dialogs.refreshArea(); dialogs.refreshBom();
  });
  on('objects-changed', () => { renderList(); rebuildProps(); dialogs.refreshBom(); });
  on('object-changed', (d) => {
    if (d?.id != null) { changedIds.add(d.id); flushRows(); }
    if (d?.id == null || store.sel.ids.includes(d.id)) rebuildProps();
    else if (!store.sel.ids.length) rebuildProps();
  });
  on('keys-changed', (d) => {
    if (!store.sel.ids.length) rebuildProps();
    else if (d?.id == null || store.sel.ids.includes(d.id)) refreshProps();
    colorsSoon();
  });
  on('selection-changed', () => { list.syncSelection(); rebuildProps(); });
  on('models-changed', () => { props.bumpVersion(); lib.render(); renderList(); rebuildProps(); });
  on('area-changed', () => { dialogs.refreshArea(); if (!store.sel.ids.length) rebuildProps(); });
  on('view-changed', () => vt.sync());
  on('show-changed', () => refreshProps());
  on('time', () => { if (!store.playing) { refreshProps(); colorsSoon(); } });
  on('playstate', () => { refreshProps(); colorsSoon(); });
  for (const ev of ['project-loaded', 'objects-changed', 'object-changed', 'keys-changed', 'selection-changed', 'models-changed', 'area-changed', 'show-changed', 'view-changed', 'playstate', 'project-meta']) on(ev, afterAny);

  // ilk çizim (main.js ardından project-loaded da yayar)
  syncName(); syncHistory();
  $('objCount').textContent = store.project.objects.length;
  props.rebuild(true);

  // ---------------------------------------------------------------- kare döngüsü
  let lastLive = 0, lastPoll = 0;
  return {
    frame(now) {
      if (store.playing && now - lastLive > 100) {   // oynatırken ~10 Hz canlı değerler
        lastLive = now;
        props.refresh();
        list.refreshColors();
      }
      if (now - lastPoll > 250) { lastPoll = now; vt.poll(); }
    },
    showTab,
    openArea: () => dialogs.openArea(),
    openBom: () => dialogs.openBom(),
    openHelp: () => dialogs.openHelp(),
    openModelEditor: (id) => (id ? editor.openEdit(id) : editor.openNew()),
  };
}
