// ui/keyboard.js — tüm klavye kısayolları
import { store } from '../state.js';
import { $ } from '../dom.js';
import { isTypingTarget } from './util.js';

const CAM_KEYS = { 1: 'perspektif', 2: 'ust', 3: 'on', 4: 'yan', 5: 'yuru' };

export function initKeyboard(ctx, act, open) {
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;
    const dialogOpen = !!document.querySelector('dialog[open]');
    if (dialogOpen) return; // diyaloglar Esc'yi kendileri işler
    const t = e.target;
    if (isTypingTarget(t)) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key, code = e.code;
    const lower = k.length === 1 ? k.toLocaleLowerCase('tr') : k;
    const done = () => { e.preventDefault(); e.stopPropagation(); };

    // Ctrl kombinasyonları
    if (ctrl && !e.altKey) {
      if (code === 'KeyZ' && !e.shiftKey) { done(); act.undo(); return; }
      if (code === 'KeyY' || (code === 'KeyZ' && e.shiftKey)) { done(); act.redo(); return; }
      if (code === 'KeyS') { done(); open.save(); return; }
      if (code === 'KeyO') { done(); open.open(); return; }
      if (code === 'KeyD') { done(); act.duplicate(); return; }
      if (code === 'KeyA') { done(); act.selectAll(); return; }
      return;
    }
    if (e.altKey) return;

    // odak bir kaydırıcı / onay kutusundaysa ok tuşlarını ona bırak
    const nativeArrows = t && t.tagName === 'INPUT' && ['range', 'checkbox', 'radio', 'color'].includes(t.type);

    if (k === 'F1') { done(); open.help(); return; }
    if (k === ' ' || code === 'Space') { done(); if (t?.blur && t !== document.body) t.blur(); ctx.transport?.togglePlay?.(); return; }
    if (k === 'Home') { done(); ctx.transport?.seek?.(0); return; }
    if (k === 'End') { done(); ctx.transport?.seek?.(store.project.show.duration); return; }
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      if (nativeArrows) return;
      done(); act.seekBy(k === 'ArrowLeft' ? -1 : 1, e.shiftKey); return;
    }
    if (k === 'Delete' || k === 'Backspace') { done(); act.deleteKeyOrObjects(); return; }
    if (k === 'Escape') {
      if (ctx.scene?.cancelAim?.()) return; // bekleyen "Yönelt" varsa yalnızca onu iptal et (sahne destekliyorsa)
      if (ctx.scene?.getTransformMode?.()) { ctx.scene.setTransformMode(null); act.mode = null; act.onUi?.(); return; }
      act.clearSelection();
      return;
    }
    if (e.repeat) return;
    if (code === 'KeyK' || lower === 'k') { done(); act.addKeys(); return; }
    if (code === 'KeyG' || lower === 'g') { done(); act.setMode('translate'); return; }
    if (code === 'KeyR' || lower === 'r') { done(); act.setMode('rotate'); return; }
    if (code === 'KeyF' || lower === 'f') { done(); act.focus(); return; }
    if (code === 'KeyB' || lower === 'b') { done(); $('bBlack')?.click(); return; }
    const digit = /^Digit([1-5])$/.exec(code)?.[1] || /^Numpad([1-5])$/.exec(code)?.[1] || (/^[1-5]$/.test(k) ? k : null);
    if (digit) { done(); act.camera(CAM_KEYS[digit]); return; }
  });
}
