// ui/actions.js — panel düğmeleri ve klavye kısayollarının paylaştığı işlemler
import {
  store, emit, getModel, objById, selectedObjects, select, pushUndo, removeObjects, duplicateObjects, arrayObjects,
  updateObject, evalObject, setKey, findKey, deleteKey, footprint, nextFreeAddr, snapT, undo, redo,
} from '../state.js';
import { toast, confirmBox, fmtTime } from '../dom.js';

const hasParams = (o) => (getModel(o.model).params || []).length > 0;

export function createActions(ctx) {
  const lights = () => selectedObjects().filter(hasParams);
  /** Oynatma kafasındaki anahtar (seçili anahtar o andaysa onu tercih eder). */
  const keyAt = (o, t = store.time) => {
    const sk = store.sel.key;
    if (sk && o.keys?.includes(sk) && Math.abs(sk.t - t) < 0.03) return sk;
    return findKey(o, t);
  };

  const A = {
    cam: 'perspektif', // son seçilen kamera görünümü
    mode: null,        // taşı / döndür
    onUi: null,        // ui.js bağlar: görünüm araçlarını tazele
    lights,
    keyAt,

    duplicate() {
      const objs = selectedObjects();
      if (!objs.length) { toast('Önce kopyalanacak nesneyi seçin'); return; }
      pushUndo(true);
      const out = duplicateObjects(objs.map(o => o.id));
      select(out.map(o => o.id));
      toast(out.length > 1 ? `${out.length} nesne kopyalandı` : `Kopyalandı: ${out[0]?.name || ''}`, 'ok');
    },

    array(count, step) {
      const objs = selectedObjects();
      if (!objs.length) return;
      count = Math.max(2, Math.min(100, Math.round(count) || 2));
      if (step.every(v => !v)) { toast('Aralık 0 olamaz — en az bir eksende aralık girin', 'warn'); return; }
      pushUndo(true);
      const all = [];
      for (const o of objs) { all.push(o.id); for (const c of arrayObjects(o.id, count, step)) all.push(c.id); }
      select(all);
      toast(`Dizi oluşturuldu: ${all.length - objs.length} yeni nesne`, 'ok');
    },

    async deleteSelected() {
      const objs = selectedObjects();
      if (!objs.length) return;
      if (objs.length > 1 && !(await confirmBox(`${objs.length} nesne silinsin mi? (Ctrl+Z ile geri alabilirsiniz)`, 'Sil'))) return;
      pushUndo(true);
      removeObjects(objs.map(o => o.id));
      toast(objs.length > 1 ? `${objs.length} nesne silindi` : `Silindi: ${objs[0].name}`, 'ok');
    },

    /** Delete tuşu: önce seçili anahtar, yoksa seçili nesneler. */
    deleteKeyOrObjects() {
      const k = store.sel.key;
      if (k) {
        const owner = store.project.objects.find(o => o.keys?.includes(k));
        if (owner) { pushUndo(true); deleteKey(owner, k); emit('selection-changed'); toast(`Anahtar silindi (${fmtTime(k.t)})`, 'ok'); return; }
        store.sel.key = null;
      }
      A.deleteSelected();
    },

    /** K: seçili ışıklara oynatma kafasında, o anki değerleriyle anahtar ekle. */
    addKeys() {
      const ls = lights();
      if (!ls.length) { toast('Önce bir ya da daha fazla ışık seçin', 'warn'); return; }
      pushUndo(true);
      const t = store.time;
      let primaryKey = null;
      for (const o of ls) {
        const ex = keyAt(o, t);
        const tt = ex ? ex.t : t;
        primaryKey = setKey(o, tt, evalObject(o, tt));
      }
      store.sel.key = primaryKey;
      emit('selection-changed');
      toast(`${ls.length > 1 ? ls.length + ' ışığa ' : ''}anahtar eklendi (${fmtTime(t)})`, 'ok');
    },

    /** Oynatma kafasındaki anahtarları sil (seçili ışıklar). */
    deleteKeysAtPlayhead() {
      const ls = lights(); let n = 0;
      const found = ls.map(o => [o, keyAt(o)]).filter(([, k]) => k);
      if (!found.length) { toast('Bu anda silinecek anahtar yok'); return; }
      pushUndo(true);
      for (const [o, k] of found) { deleteKey(o, k); n++; }
      emit('selection-changed');
      toast(`${n} anahtar silindi`, 'ok');
    },

    setFade(fade) {
      const found = lights().map(o => [o, keyAt(o)]).filter(([, k]) => k);
      if (!found.length) return;
      pushUndo(true);
      for (const [o, k] of found) { k.fade = fade; emit('keys-changed', { id: o.id }); }
    },

    /** Seçili ışıkların anahtarları arasında gezin (dir = -1 / +1). */
    jumpKey(dir) {
      const t = store.time; let best = null;
      for (const o of lights()) for (const k of o.keys || []) {
        if (dir < 0 ? k.t < t - 0.005 && (best == null || k.t > best) : k.t > t + 0.005 && (best == null || k.t < best)) best = k.t;
      }
      if (best != null) ctx.transport?.seek?.(best);
      return best;
    },

    autoAddress(objs = selectedObjects()) {
      const dmx = store.project.objects.filter(o => objs.includes(o) && footprint(getModel(o.model)) > 0);
      if (!dmx.length) return;
      pushUndo(true);
      const old = dmx.map(o => o.addr);
      for (const o of dmx) o.addr = -10000; // kendi eski adresleri boş sayılsın
      let failed = 0;
      for (const o of dmx) {
        const fp = footprint(getModel(o.model));
        let u = o.universe || 1, a = nextFreeAddr(fp, u);
        while (a < 0 && u < 64) { u++; a = nextFreeAddr(fp, u); }
        if (a < 0) { failed++; a = 1; }
        o.addr = a; o.universe = u;
      }
      dmx.forEach((o, i) => { const a = o.addr, u = o.universe; o.addr = old[i]; updateObject(o.id, { addr: a, universe: u }); });
      if (failed) toast(`${failed} armatüre boş adres bulunamadı`, 'warn');
      else toast(dmx.length > 1 ? `${dmx.length} armatüre sıralı adres verildi` : `Adres: ${dmx[0].universe}.${dmx[0].addr}`, 'ok');
    },

    focus() { if (!store.sel.ids.length) { toast('Önce bir nesne seçin'); return; } ctx.scene?.focusSelection?.(); },

    aim() {
      const objs = selectedObjects().filter(o => ['light', 'speaker'].includes(getModel(o.model).kind));
      if (!objs.length) { toast('Yöneltmek için ışık veya hoparlör seçin', 'warn'); return; }
      ctx.scene?.startAim?.();
      toast('3D görünümde hedef noktaya tıklayın (Esc: iptal)');
    },

    setMode(mode) {
      const cur = ctx.scene?.getTransformMode?.() ?? null;
      const next = cur === mode ? null : mode;
      ctx.scene?.setTransformMode?.(next);
      A.mode = next;
      A.onUi?.();
    },

    camera(name) { ctx.scene?.setCameraView?.(name); A.cam = name; A.onUi?.(); },

    seekBy(dir, big) {
      const s = store.project.show, beat = 60 / s.bpm;
      const q = s.snap === 'beat' ? beat : s.snap === 'half' ? beat / 2 : s.snap === 'quarter' ? beat / 4 : parseFloat(s.snap) || 0;
      const step = big ? Math.max(1, q) : (q || 0.1);
      let t = snapT(store.time + dir * step);
      if (Math.abs(t - store.time) < 1e-6) t = snapT(store.time + dir * step * 2);
      ctx.transport?.seek?.(Math.max(0, Math.min(s.duration, t)));
    },

    selectAll() { select(store.project.objects.filter(o => !o.hidden).map(o => o.id)); },
    clearSelection() {
      if (store.sel.key) { store.sel.key = null; emit('selection-changed'); return; }
      if (store.sel.ids.length) select([]);
    },
    undo() { undo(); },
    redo() { redo(); },
    objById,
  };
  return A;
}
