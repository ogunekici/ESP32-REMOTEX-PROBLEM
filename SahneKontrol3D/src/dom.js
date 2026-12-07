// Küçük DOM yardımcıları — tüm modüller kullanabilir.

export const $ = (id) => document.getElementById(id);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, u) => a + (b - a) * u;

/** HTML'e metin gömmeden önce kaçış. Kullanıcıdan / dosyadan gelen her metin için kullanın. */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function fmtTime(t) {
  t = Math.max(0, t || 0);
  const m = Math.floor(t / 60), s = t - m * 60;
  return String(m).padStart(2, '0') + ':' + s.toFixed(2).padStart(5, '0');
}

let toastTimer = 0;
/** Sağ üstte kısa bilgi mesajı. kind: 'info' | 'ok' | 'warn' | 'err' */
export function toast(msg, kind = 'info') {
  let el = $('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.textContent = msg;
  el.dataset.kind = kind;
  // Açık bir modal diyalog varken de üstte görünsün (popover üst katmanda çizilir)
  if (el.showPopover) {
    if (!el.popover) el.popover = 'manual';
    try { if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); } catch (e) { /* eski tarayıcı */ }
  }
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove('show');
    toastTimer = setTimeout(() => { try { if (el.hidePopover && el.matches(':popover-open')) el.hidePopover(); } catch (e) { /* */ } }, 300);
  }, 2200);
}

/** window.confirm yerine sayfa içi onay kutusu. Promise<boolean> döner. */
export function confirmBox(message, okText = 'Evet', cancelText = 'Vazgeç') {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'confirm';
    d.innerHTML = `<p></p><div class="dlg-actions"><button class="ghost" value="0"></button><button class="primary" value="1"></button></div>`;
    d.querySelector('p').textContent = message;
    const [bc, bo] = d.querySelectorAll('button');
    bc.textContent = cancelText; bo.textContent = okText;
    let done = false;
    const finish = (v) => { if (done) return; done = true; d.close(); d.remove(); resolve(v); };
    bc.onclick = () => finish(false);
    bo.onclick = () => finish(true);
    d.addEventListener('cancel', (e) => { e.preventDefault(); finish(false); });
    document.body.appendChild(d);
    d.showModal();
    bo.focus();
  });
}

/** Tarayıcıdan dosya indirme (yerel kullanımda çalışır). */
export function downloadFile(filename, data, mime = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

/** Dosya adı için güvenli metin (Türkçe harfler korunur). */
export function safeName(s) {
  return String(s || 'proje').replace(/[^\wçğıöşüÇĞİÖŞÜ .-]/g, '_').trim() || 'proje';
}

/** Basit eleman oluşturucu: h('div', {class:'x', onclick:fn}, 'metin', childEl) */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
