// ui/dialogs.js — Alan (#dlgArea), Malzeme & Güç (#dlgBom), Yardım (#dlgHelp) ve Yeni proje diyalogları
import { store, emit, pushUndo, getModel, applyTemplate, setProject, emptyProject, select } from '../state.js';
import { $, esc, clamp, toast, confirmBox, downloadFile, safeName } from '../dom.js';
import { AREA_TEMPLATES } from '../library.js';
import { computeBOM, bomCSV } from '../bom.js';
import { KIND_ONE, FLOORS, fmtN, numStr, wireDialog, dlgHead, kindOf } from './util.js';

// ------------------------------------------------------------------ şablon kartları (Alan + Yeni proje ortak)
function tplStats(t) {
  let l = 0, s = 0, p = 0;
  for (const o of t.objects || []) { const k = kindOf(getModel(o.model)); if (k === 'light') l++; else if (k === 'speaker') s++; else p++; }
  return { l, s, p, n: (t.objects || []).length };
}
/** Şablonun kuşbakışı mini planı (SVG). */
function tplPlan(t) {
  const a = { width: 20, depth: 14, ...(t.area || {}) };
  const W = 120, H = 72, sc = Math.min((W - 8) / a.width, (H - 8) / a.depth);
  const w = a.width * sc, d = a.depth * sc, x0 = (W - w) / 2, z0 = (H - d) / 2;
  let dots = '';
  for (const o of t.objects || []) {
    const m = getModel(o.model), k = kindOf(m), pos = o.pos || [0, 0, 0];
    const x = x0 + (pos[0] + a.width / 2) * sc, z = z0 + (pos[2] + a.depth / 2) * sc;
    if (k === 'prop') {
      const sz = o.size || m.body?.size || [0.5, 0.5, 0.5];
      const rw = Math.max(1.5, sz[0] * sc), rd = Math.max(1.5, sz[2] * sc);
      dots += `<rect x="${(x - rw / 2).toFixed(1)}" y="${(z - rd / 2).toFixed(1)}" width="${rw.toFixed(1)}" height="${rd.toFixed(1)}" fill="${esc(o.color || m.color || '#667')}" fill-opacity=".6" stroke="#8a93a6" stroke-width=".5" transform="rotate(${-(o.rot?.[1] || 0)} ${x.toFixed(1)} ${z.toFixed(1)})"/>`;
    } else dots += `<circle cx="${x.toFixed(1)}" cy="${z.toFixed(1)}" r="${k === 'light' ? 1.6 : 2.2}" fill="${k === 'light' ? '#ffd36b' : '#5fb0ff'}"/>`;
  }
  const floor = a.outdoor ? '#1d2a1b' : '#1a1d24';
  return `<svg class="tpl-plan" viewBox="0 0 ${W} ${H}" aria-hidden="true"><rect x="${x0}" y="${z0}" width="${w}" height="${d}" fill="${floor}" stroke="${a.walls === false ? '#3a4' : '#556'}" ${a.walls === false ? 'stroke-dasharray="3 2"' : ''}/>${dots}</svg>`;
}
function tplCard(t, btn = 'Uygula') {
  const st = tplStats(t), a = t.area || {};
  const size = a.width ? `${fmtN(a.width, 1)} × ${fmtN(a.depth, 1)} × ${fmtN(a.height, 1)} m` : '';
  const parts = [st.l && `${st.l} ışık`, st.s && `${st.s} hoparlör`, st.p && `${st.p} dekor`].filter(Boolean).join(', ');
  return `<div class="tpl" data-tpl="${esc(t.id)}">${tplPlan(t)}
    <div class="tpl-b"><b>${esc(t.name)}</b><div class="muted small tpl-d">${esc(t.desc || '')}</div>
    <div class="small tpl-s">${size}${size ? ' · ' : ''}${st.n ? `${st.n} nesne${parts ? ` (${parts})` : ''}` : 'boş'}</div></div>
    <button class="primary mini" data-apply="${esc(t.id)}">${btn}</button></div>`;
}

export function createDialogs(ctx) {
  // ================================================================ ALAN
  const area = $('dlgArea');
  wireDialog(area);
  function renderArea() {
    const a = store.project.area;
    const outside = store.project.objects.filter(o => Math.abs(o.pos[0]) > a.width / 2 + 0.05 || Math.abs(o.pos[2]) > a.depth / 2 + 0.05 || o.pos[1] > a.height + 0.05).length;
    area.innerHTML = dlgHead('Alan ve şablonlar', 'Salon ölçüleri, zemin ve duvarlar · hazır mekân şablonları') + `
      <div class="area-grid">
        <section class="box area-form">
          <h3>Alan ölçüleri</h3>
          <div class="mgrid two">
            <label class="mf"><span>Genişlik (X)</span><input type="number" data-a="width" min="2" max="300" step="0.5" value="${numStr(a.width, 2)}"><i>m</i></label>
            <label class="mf"><span>Derinlik (Z)</span><input type="number" data-a="depth" min="2" max="300" step="0.5" value="${numStr(a.depth, 2)}"><i>m</i></label>
            <label class="mf"><span>Tavan yüksekliği</span><input type="number" data-a="height" min="2" max="60" step="0.1" value="${numStr(a.height, 2)}"><i>m</i></label>
            <label class="mf"><span>Zemin</span><select data-a="floor">${Object.entries(FLOORS).map(([k, l]) => `<option value="${k}" ${k === a.floor ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
            <label class="mf"><span>Duvar rengi</span><input type="color" data-a="wallColor" value="${esc(a.wallColor || '#3a3d45')}"></label>
          </div>
          <div class="mchk">
            <label class="mc"><input type="checkbox" data-a="walls" ${a.walls ? 'checked' : ''}> Duvarlar</label>
            <label class="mc"><input type="checkbox" data-a="ceiling" ${a.ceiling ? 'checked' : ''}> Tavan</label>
            <label class="mc" title="Gökyüzü ve açık hava ortamı"><input type="checkbox" data-a="outdoor" ${a.outdoor ? 'checked' : ''}> Açık hava</label>
          </div>
          <div class="muted small">Alan merkezi (0, 0) noktasıdır; ön taraf +Z (varsayılan kamera tarafı). Değişiklikler hemen uygulanır.</div>
          ${outside ? `<div class="pwarn">⚠ ${outside} nesne alanın dışında kaldı.</div>` : ''}
          <div class="box demo">
            <b>Örnek show</b>
            <div class="muted small">Düğün salonu şablonunu ve ~60 saniyelik hazır bir ışık gösterisini yükler. Programı tanımak için idealdir.</div>
            <button data-demo>Örnek show'u yükle</button>
          </div>
        </section>
        <section class="tpl-sec">
          <h3>Hazır şablonlar</h3>
          <div class="tpl-grid">${AREA_TEMPLATES.map(t => tplCard(t)).join('')}</div>
        </section>
      </div>
      <div class="dlg-actions"><button class="primary" data-close>Kapat</button></div>`;
  }
  area.addEventListener('change', (e) => {
    const el = e.target.closest('[data-a]'); if (!el) return;
    const k = el.dataset.a, a = store.project.area;
    let v;
    if (el.type === 'checkbox') v = el.checked;
    else if (el.type === 'number') {
      v = parseFloat(el.value);
      const lim = k === 'height' ? [2, 60] : [2, 300];
      if (!Number.isFinite(v)) { el.value = numStr(a[k], 2); return; }
      v = clamp(v, lim[0], lim[1]); el.value = numStr(v, 2);
    } else v = el.value;
    if (a[k] === v) return;
    pushUndo(true);
    a[k] = v;
    if (k === 'outdoor' && v) { a.ceiling = false; }
    emit('area-changed');
    if (['width', 'depth', 'height', 'outdoor'].includes(k)) { const sc = area.scrollTop; renderArea(); area.scrollTop = sc; }
  });
  area.addEventListener('input', (e) => {
    const el = e.target.closest('[data-a="wallColor"]'); if (!el) return;
    pushUndo(false); store.project.area.wallColor = el.value; emit('area-changed');
  });
  area.addEventListener('click', async (e) => {
    const ap = e.target.closest('[data-apply]');
    if (ap) {
      const t = AREA_TEMPLATES.find(x => x.id === ap.dataset.apply); if (!t) return;
      const n = store.project.objects.length;
      if (n && !(await confirmBox(`“${t.name}” şablonu uygulansın mı? Mevcut ${n} nesne ve anahtarları kaldırılır (Ctrl+Z ile geri alınabilir).`, 'Uygula'))) return;
      pushUndo(true);
      applyTemplate(t.id);
      area.close();
      toast(`Şablon uygulandı: ${t.name}`, 'ok');
      return;
    }
    if (e.target.closest('[data-demo]')) {
      if (!ctx.effects?.buildDemoShow) { toast('Efekt modülü hazır değil', 'err'); return; }
      if (store.project.objects.length && !(await confirmBox('Örnek show yüklensin mi? Mevcut nesneler ve anahtarlar değiştirilir (Ctrl+Z ile geri alınabilir).', 'Yükle'))) return;
      pushUndo(true);
      try { ctx.effects.buildDemoShow(); } catch (err) { console.error(err); toast('Örnek show yüklenemedi: ' + err.message, 'err'); return; }
      ctx.transport?.seek?.(0);
      area.close();
      toast('Örnek show yüklendi — oynatmak için Boşluk tuşuna basın', 'ok');
    }
  });

  // ================================================================ MALZEME & GÜÇ
  const bomDlg = $('dlgBom');
  wireDialog(bomDlg);
  let lastBom = null;
  function renderBom() {
    let b;
    try { b = computeBOM(store.project, getModel); } catch (e) { console.error(e); b = null; }
    if (!b || typeof b !== 'object') b = { rows: [], totals: {}, patch: [], warnings: ['Malzeme listesi hesaplanamadı.'] };
    const rows = Array.isArray(b.rows) ? b.rows : [], T = b.totals || {}, patch = Array.isArray(b.patch) ? b.patch : [], warns = Array.isArray(b.warnings) ? b.warnings : [];
    lastBom = b;
    const kOrder = { light: 0, speaker: 1, prop: 2 };
    const sorted = rows.slice().sort((x, y) => (kOrder[x.kind] ?? 3) - (kOrder[y.kind] ?? 3) || String(x.category).localeCompare(String(y.category), 'tr') || String(x.name).localeCompare(String(y.name), 'tr'));
    const tile = (v, l, cls = '') => `<div class="bt ${cls}"><b>${v}</b><span>${l}</span></div>`;
    const kw = Number.isFinite(+T.powerW) ? fmtN(T.powerW / 1000, 2) : '—';
    const date = new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
    let h = dlgHead('Malzeme listesi ve güç hesabı', `${esc(store.project.name)} · ${date}`);
    h += `<div class="bom-tiles">
      ${tile(`${kw} kW`, 'Toplam güç')}
      ${tile(`${fmtN(T.current1ph, 1)} A`, '230 V tek faz akım')}
      ${tile(`${fmtN(T.current3ph, 1)} A`, '400 V üç faz (faz başına)')}
      ${tile(`${T.breaker1ph ? 'C' + T.breaker1ph + ' A' : '—'}`, 'Önerilen sigorta (tek faz)', 'acc')}
      ${tile(`${T.breaker3ph ? '3 × C' + T.breaker3ph + ' A' : '—'}`, 'Önerilen sigorta (üç faz)', 'acc')}
      ${tile(`${fmtN(T.weightKg, 1)} kg`, 'Toplam ağırlık')}
      ${tile(`${fmtN(T.dmxChannels, 0)} / ${fmtN(T.universes, 0)}`, 'DMX kanal / evren')}
      ${tile(`${fmtN(T.items ?? rows.reduce((a, r) => a + (+r.count || 0), 0), 0)}`, `parça${Number.isFinite(+T.lights) ? ` · ${T.lights} ışık, ${T.speakers ?? 0} hoparlör` : ''}`)}
    </div>
    <div class="muted small bom-note">Akım hesapları cosφ 0,95 (LED sürücüler) ve dengeli üç faz kabulüyle yapılmıştır. Sigorta, akımın 1,25 katına göre bir üst standart değerdir. Kesin proje için yetkili elektrik mühendisine danışın.</div>`;
    if (warns.length) h += `<div class="bom-warn"><b>Uyarılar</b><ul>${warns.map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>`;
    h += `<h3>Malzeme listesi</h3>`;
    if (!sorted.length) h += `<p class="muted">Projede henüz malzeme yok.</p>`;
    else {
      let tc = 0, tp = 0, tw = 0, lastKind = null;
      h += `<table class="bom-t"><thead><tr><th>Kategori</th><th>Model</th><th class="n">Adet</th><th class="n">Birim güç</th><th class="n">Toplam güç</th><th class="n">Birim ağırlık</th><th class="n">Toplam ağırlık</th></tr></thead><tbody>`;
      for (const r of sorted) {
        if (r.kind !== lastKind) { lastKind = r.kind; h += `<tr class="grp"><td colspan="7">${esc({ light: 'Işıklar', speaker: 'Ses sistemi', prop: 'Dekor ve yapı' }[r.kind] || KIND_ONE[r.kind] || 'Diğer')}</td></tr>`; }
        tc += +r.count || 0; tp += +r.powerTotal || 0; tw += +r.weightTotal || 0;
        h += `<tr><td>${esc(r.category || '')}</td><td>${esc(r.name || r.modelId)}</td><td class="n">${fmtN(r.count, 0)}</td><td class="n">${fmtN(r.powerEach, 0)} W</td><td class="n">${fmtN(r.powerTotal, 0)} W</td><td class="n">${fmtN(r.weightEach, 1)} kg</td><td class="n">${fmtN(r.weightTotal, 1)} kg</td></tr>`;
      }
      h += `</tbody><tfoot><tr><td colspan="2">Toplam</td><td class="n">${fmtN(tc, 0)}</td><td></td><td class="n">${fmtN(tp, 0)} W</td><td></td><td class="n">${fmtN(tw, 1)} kg</td></tr></tfoot></table>`;
    }
    h += `<h3>DMX adres planı (patch)</h3>`;
    if (!patch.length) h += `<p class="muted">DMX ile kontrol edilen armatür yok.</p>`;
    else {
      const nb = patch.filter(p => p.conflict).length;
      if (nb) h += `<div class="pwarn">⚠ ${nb} armatürde adres çakışması var — Özellikler panelinden “Otomatik adres” ile düzeltebilirsiniz.</div>`;
      h += `<table class="bom-t patch"><thead><tr><th class="n">Evren</th><th>Adres</th><th class="n">Kanal</th><th>Ad</th><th>Model</th><th>Durum</th></tr></thead><tbody>`;
      const ps = patch.slice().sort((x, y) => (x.universe - y.universe) || (x.addr - y.addr));
      for (const p of ps) {
        h += `<tr class="${p.conflict ? 'bad' : ''}" data-oid="${esc(p.id)}"><td class="n">${esc(p.universe)}</td><td class="mono">${esc(p.addr)}–${esc(p.end ?? (p.addr + (p.channels || 1) - 1))}</td><td class="n">${esc(p.channels)}</td><td>${esc(p.name)}</td><td>${esc(p.model)}</td><td>${p.conflict ? '⚠ Çakışma' : 'Tamam'}</td></tr>`;
      }
      h += `</tbody></table>`;
    }
    h += `<div class="dlg-actions no-print"><button data-csv>CSV indir</button><button data-print>Yazdır</button><button class="primary" data-close>Kapat</button></div>`;
    bomDlg.innerHTML = h;
  }
  bomDlg.addEventListener('click', (e) => {
    if (e.target.closest('[data-csv]')) {
      let csv = '';
      try { csv = bomCSV(lastBom); } catch (err) { console.error(err); }
      if (!csv) { toast('CSV oluşturulamadı', 'err'); return; }
      downloadFile(safeName(store.project.name) + '-malzeme-listesi.csv', csv, 'text/csv;charset=utf-8');
      toast('CSV indirildi (Excel ile açılabilir)', 'ok');
    } else if (e.target.closest('[data-print]')) {
      document.body.classList.add('print-dlg');
      bomDlg.classList.add('printing');
      const done = () => { document.body.classList.remove('print-dlg'); bomDlg.classList.remove('printing'); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      setTimeout(() => { try { window.print(); } catch (err) { /* yok say */ } setTimeout(done, 500); }, 30);
    } else {
      const tr = e.target.closest('tr[data-oid]');
      if (tr) { const id = +tr.dataset.oid; if (store.project.objects.some(o => o.id === id)) select([id]); }
    }
  });

  // ================================================================ YARDIM
  const help = $('dlgHelp');
  wireDialog(help);
  const K = (...k) => k.map(x => `<kbd>${x}</kbd>`).join(' + ');
  help.innerHTML = dlgHead('Hızlı kılavuz', 'SahneKontrol 3D — ışık ve ses sistemi tasarımı, show programlama ve önizleme') + `
    <div class="help">
      <div class="help-cols">
        <section>
          <h4>1. Alanı kurun</h4>
          <p><b>Alan</b> düğmesiyle salonun genişlik, derinlik ve tavan yüksekliğini girin; zemin türünü, duvar rengini, tavanı ve açık hava seçeneğini belirleyin. Hazır <b>şablonlar</b> (düğün salonu, restoran, kulüp, konferans, açık alan, konser sahnesi) eksiksiz bir başlangıç sistemi kurar.</p>
          <h4>2. Armatür, hoparlör ve dekor ekleyin</h4>
          <p><b>Kütüphane</b> sekmesinde arayın, kartı 3D alana <b>sürükleyip bırakın</b> ya da çift tıklayın. Kartlarda güç, ışın açısı, kanal sayısı veya SPL gibi temel değerler görünür. Kendi ürününüz için <b>Özel Modellerim → Yeni model</b> veya hazır modelde <b>Kopyala ve düzenle</b>.</p>
          <h4>3. Yerleştirin ve yöneltin</h4>
          <p>Nesneye tıklayın (Ctrl/Shift ile çoklu seçim). ${K('G')} taşı, ${K('R')} döndür; kesin değerleri <b>Özellikler</b> panelindeki konum/dönüş alanlarına girin. <b>Yönelt</b> ile ışığı veya hoparlörü 3D alanda tıkladığınız noktaya çevirin. <b>Dizi…</b> eşit aralıklı sıra oluşturur (ör. truss üzerine 8 par). <b>Kilit</b> yanlışlıkla taşımayı önler.</p>
          <h4>4. DMX adresleri</h4>
          <p>Her armatüre otomatik adres verilir. Çakışmalar Proje listesinde <span class="bad-txt">kırmızı</span> görünür; <b>Otomatik adres</b> ile düzeltin. Çoklu seçimde başlangıç adresi girerek sıralı adres verebilirsiniz.</p>
        </section>
        <section>
          <h4>5. Show programlayın</h4>
          <p>Zaman çizelgesinde oynatma kafasını konumlayın, ışığı seçin ve <b>Özellikler</b>teki kaydırıcıları oynatın: o ana <b>otomatik anahtar</b> eklenir. ${K('K')} seçili ışıklara o anki değerlerle anahtar ekler. Anahtarlar arasında <b>yumuşak</b> veya <b>anlık</b> geçiş seçin. <b>Efekt Sihirbazı</b> kovalamaca, gökkuşağı, flaş, nefes, tarama gibi efektleri tek tıkla üretir.</p>
          <h4>6. Müzikle senkron</h4>
          <p><b>♫ Müzik</b> ile MP3/WAV yükleyin; dalga formu çizelgede görünür ve show süresi şarkıya uyar. BPM girip <b>Yakala: Vuruş</b> seçerek anahtarları vuruşlara oturtun. “Müziğe göre vuruş” efekti tepe noktalarında flaş üretir.</p>
          <h4>7. Ses kapsaması</h4>
          <p><b>Kapsama</b> hoparlörlerin dağılım konilerini, <b>SPL</b> zeminde dinleyici kulak yüksekliğindeki ses basıncını (dB) renkli harita olarak gösterir. Hoparlör seviyesini (dB), line array kabin sayısını ve açılımını Özellikler panelinden ayarlayın.</p>
          <h4>8. Malzeme, güç ve kayıt</h4>
          <p><b>Malzeme & Güç</b>: model bazında adet, toplam güç (kW), 230 V / 400 V akım, önerilen sigorta, ağırlık ve DMX patch tablosu; CSV olarak indirilebilir veya yazdırılabilir. <b>Kaydet</b> projeyi <i>.sk3d.json</i> dosyasına yazar; çalışma ayrıca tarayıcıya otomatik kaydedilir. <b>Görüntü</b> 3D görünümü PNG olarak kaydeder.</p>
        </section>
      </div>
      <h4>Klavye kısayolları</h4>
      <div class="keys">
        <div>${K('Boşluk')}<span>Oynat / duraklat</span></div>
        <div>${K('Home')}<span>Başa dön</span></div>
        <div>${K('←')} ${K('→')}<span>0,1 sn geri / ileri (yakalama açıksa bir adım)</span></div>
        <div>${K('Shift', '←/→')}<span>1 sn geri / ileri</span></div>
        <div>${K('K')}<span>Seçili ışıklara anahtar ekle</span></div>
        <div>${K('Delete')}<span>Seçili anahtarı, yoksa seçili nesneleri sil</span></div>
        <div>${K('Ctrl', 'Z')}<span>Geri al</span></div>
        <div>${K('Ctrl', 'Y')} / ${K('Ctrl', 'Shift', 'Z')}<span>Yinele</span></div>
        <div>${K('Ctrl', 'S')}<span>Projeyi kaydet</span></div>
        <div>${K('Ctrl', 'O')}<span>Proje aç</span></div>
        <div>${K('Ctrl', 'D')}<span>Seçimi kopyala</span></div>
        <div>${K('Ctrl', 'A')}<span>Tümünü seç</span></div>
        <div>${K('G')}<span>Taşıma kipi</span></div>
        <div>${K('R')}<span>Döndürme kipi</span></div>
        <div>${K('F')}<span>Seçime odaklan</span></div>
        <div>${K('Esc')}<span>Seçimi / işlemi iptal et</span></div>
        <div>${K('B')}<span>Karartma (blackout)</span></div>
        <div>${K('1')} … ${K('5')}<span>Perspektif / Üst / Ön / Yan / Yürü</span></div>
        <div>${K('W')} ${K('A')} ${K('S')} ${K('D')}<span>Yürü kipinde hareket</span></div>
        <div>${K('F1')}<span>Bu yardım</span></div>
      </div>
      <p class="muted small">Program tamamen çevrimdışı çalışır; donanım bağlantısı yoktur. Değerler tipik ürün sınıfı değerleridir — kesin kurulum için üretici verilerini kullanın.</p>
    </div>
    <div class="dlg-actions"><button class="primary" data-close>Tamam</button></div>`;

  // ================================================================ YENİ PROJE
  const nw = document.createElement('dialog');
  nw.id = 'dlgNew'; nw.className = 'wide';
  document.body.appendChild(nw);
  wireDialog(nw);
  function renderNew() {
    const blank = { id: '', name: 'Boş proje', desc: 'Varsayılan 20 × 14 m salon, nesne yok.', area: emptyProject().area, objects: [] };
    nw.innerHTML = dlgHead('Yeni proje', 'Boş bir projeyle ya da hazır bir mekân şablonuyla başlayın') + `
      <div class="mgrid"><label class="mf wide"><span>Proje adı</span><input id="nwName" value="Yeni Proje" maxlength="80" spellcheck="false"></label></div>
      <div class="tpl-grid">${tplCard(blank, 'Seç').replace('data-apply=""', 'data-apply="__bos__"')}${AREA_TEMPLATES.filter(t => t.id !== 'bos').map(t => tplCard(t, 'Seç')).join('')}</div>
      <div class="dlg-actions"><button class="ghost" data-close>Vazgeç</button></div>`;
  }
  nw.addEventListener('click', async (e) => {
    const ap = e.target.closest('[data-apply]'); if (!ap) return;
    const id = ap.dataset.apply, name = ($('nwName')?.value || '').trim() || 'Yeni Proje';
    if (store.project.objects.length && !(await confirmBox('Mevcut proje kapatılacak. Kaydetmediğiniz değişiklikler varsa önce “Kaydet” ile dosyaya alın. (Ctrl+Z ile geri dönülebilir.)', 'Yeni proje'))) return;
    pushUndo(true);
    const p = emptyProject();
    p.name = name;
    setProject(p, { keepHistory: true });
    if (id !== '__bos__') applyTemplate(id);
    ctx.transport?.seek?.(0);
    nw.close();
    toast(`Yeni proje: ${name}`, 'ok');
  });

  return {
    openArea() { renderArea(); if (!area.open) area.showModal(); },
    refreshArea() {
      const ae = document.activeElement;
      if (!area.open || (ae && area.contains(ae) && ae.matches('[data-a]'))) return;
      const sc = area.scrollTop; renderArea(); area.scrollTop = sc;
    },
    openBom() { renderBom(); if (!bomDlg.open) bomDlg.showModal(); },
    refreshBom() { if (bomDlg.open) { const sc = bomDlg.scrollTop; renderBom(); bomDlg.scrollTop = sc; } },
    openHelp() { if (!help.open) help.showModal(); },
    openNew() { renderNew(); if (!nw.open) nw.showModal(); $('nwName')?.select(); },
  };
}
