// transport.js — oynat / duraklat / durdur / döngü ve zamanın ilerletilmesi.
import { store, emit, setTime } from './state.js';

export function play() {
  if (store.playing) return;
  const dur = store.project.show.duration;
  if (store.time >= dur - 1e-3) setTime(0);
  store.playing = true;
  if (store.audio) {
    try {
      if (store.time < (store.audio.duration || 0)) {
        store.audio.currentTime = store.time;
        const pr = store.audio.play();
        if (pr && pr.catch) pr.catch(() => {});
      }
    } catch (e) { /* yok say */ }
  }
  emit('playstate');
}

export function pause() {
  if (!store.playing) return;
  store.playing = false;
  if (store.audio) store.audio.pause();
  emit('playstate');
}

export function togglePlay() { if (store.playing) pause(); else play(); }

export function stop() { pause(); setTime(0); }

export function toggleLoop() { store.loop = !store.loop; emit('playstate'); }

export function seek(t) { setTime(t); }

/** Ana döngüden her karede çağrılır. dt saniye. */
export function advance(dt) {
  if (!store.playing) return;
  const dur = store.project.show.duration;
  const a = store.audio;
  let t;
  if (a && !a.paused && !a.ended && a.currentTime < (a.duration || 0)) t = a.currentTime; // müzik ana saat
  else t = store.time + dt;
  if (t >= dur) {
    if (store.loop) {
      store.time = 0;
      if (a) { try { a.currentTime = 0; const pr = a.play(); if (pr && pr.catch) pr.catch(() => {}); } catch (e) { /* */ } }
      emit('time');
      return;
    }
    store.time = dur;
    emit('time');
    pause();
    return;
  }
  store.time = t;
  emit('time');
}
