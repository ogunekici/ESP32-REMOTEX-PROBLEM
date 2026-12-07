// main.js — uygulamayı başlatır, modülleri bağlar, ana döngüyü çalıştırır.
import { store, on, emit, setProject, emptyProject, loadAutosave, pushUndo, clearHistory } from './state.js';
import { $, fmtTime, clamp, toast } from './dom.js';
import * as transport from './transport.js';
import * as state from './state.js';
import { initScene } from './scene3d.js';
import { initTimeline } from './timeline.js';
import { initEffects } from './effects.js';
import { initUI } from './ui.js';

function wireTransport() {
  $('bPlay').onclick = transport.togglePlay;
  $('bStop').onclick = transport.stop;
  $('bStart').onclick = () => transport.seek(0);
  $('bLoop').onclick = transport.toggleLoop;
  $('bBlack').onclick = () => { store.blackout = !store.blackout; $('bBlack').classList.toggle('on', store.blackout); emit('view-changed'); };
  $('iMaster').oninput = (e) => { store.master = +e.target.value; };

  const syncShow = () => {
    const s = store.project.show;
    $('iDur').value = s.duration; $('iBpm').value = s.bpm; $('iSnap').value = String(s.snap);
  };
  $('iDur').onchange = (e) => {
    pushUndo(true);
    store.project.show.duration = clamp(parseFloat(e.target.value) || 60, 5, 7200);
    if (store.time > store.project.show.duration) transport.seek(store.project.show.duration);
    emit('show-changed');
  };
  $('iBpm').onchange = (e) => { pushUndo(true); store.project.show.bpm = clamp(parseFloat(e.target.value) || 120, 30, 300); emit('show-changed'); };
  $('iSnap').onchange = (e) => { store.project.show.snap = e.target.value; emit('show-changed'); };
  on('show-changed', syncShow);
  on('project-loaded', syncShow);
  on('playstate', () => {
    $('bPlay').textContent = store.playing ? '⏸' : '▶';
    $('bPlay').classList.toggle('on', store.playing);
    $('bLoop').classList.toggle('on', store.loop);
  });
  syncShow();
}

function start() {
  // Proje: önce tarayıcıdaki otomatik kayıt, yoksa örnek proje
  const saved = loadAutosave();
  setProject(saved && saved.objects.length ? saved : emptyProject());

  const ctx = { store, transport };
  ctx.scene = initScene($('view3d'), ctx);
  ctx.timeline = initTimeline($('timeline'), ctx);
  ctx.effects = initEffects($('effects'), ctx);
  ctx.ui = initUI(ctx);
  ctx.state = state;
  window.__sk = ctx; // hata ayıklama / testler için (ctx.state = state.js modülü)

  if (!saved || !saved.objects.length) {
    try { ctx.effects.buildDemoShow(); clearHistory(); } catch (e) { console.error('Örnek show kurulamadı', e); }
  }
  wireTransport();
  emit('project-loaded');
  emit('selection-changed');
  emit('playstate');

  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    try {
      transport.advance(dt);
      $('clock').textContent = fmtTime(store.time);
      ctx.scene.update(store.time, dt);
      ctx.timeline.draw();
      ctx.ui.frame?.(now);
    } catch (e) {
      console.error(e);
      if (!frame.reported) { frame.reported = true; toast('Beklenmeyen hata: ' + e.message, 'err'); }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
