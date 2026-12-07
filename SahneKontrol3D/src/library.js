// =====================================================================
// library.js — yerleşik model kataloğu ve hazır alan şablonları
// Saf veri + saf yardımcılar (three.js / DOM YOK). Şema: ARCHITECTURE.md
//
// Ek (isteğe bağlı) model alanları — diğer modüller yok sayabilir:
//   battery: true      akülü cihaz (şebeke yüküne katılmaz, bom.js)
//   line100v: true     100 V hat hoparlörü (power = trafo kademesi W)
//   module: [mx,my,mz] ölçeklenebilir modüler dekor; malzeme listesinde adet =
//                      Π ceil(size[i]/m[i]) (0 olan eksen sayılmaz); power/weight modül başına
//   capacityA / capacityKVA / ampPower   güç dağıtım / jeneratör / amfi kapasitesi
//   bom: false         malzeme listesine girmez (insan, duvar, kolon...)
//   seats: n           masa kişi sayısı (bilgi)
//   defaultBoxes / defaultSplay   line array için önerilen kabin sayısı / kabinler arası açı (°)
// Dekor (prop) ön yüzü +z'ye bakar (sandalye, kanepe, kürsü, DJ kabini, ekran).
// =====================================================================
import { rotMatrix } from './acoustics.js';

export const CATEGORIES = [
  { kind: 'light', name: 'LED Par' },
  { kind: 'light', name: 'Hareketli Kafa' },
  { kind: 'light', name: 'LED Bar & Şerit' },
  { kind: 'light', name: 'Efekt & Flaş' },
  { kind: 'light', name: 'Lazer & Duman' },
  { kind: 'light', name: 'Mimari Aydınlatma' },
  { kind: 'light', name: 'Tiyatro & Spot' },
  { kind: 'speaker', name: 'Line Array' },
  { kind: 'speaker', name: 'Hoparlör (Top)' },
  { kind: 'speaker', name: 'Subwoofer' },
  { kind: 'speaker', name: 'Monitör' },
  { kind: 'speaker', name: 'Tavan & Duvar & Kolon' },
  { kind: 'prop', name: 'Truss & Rigging' },
  { kind: 'prop', name: 'Sahne & Podyum' },
  { kind: 'prop', name: 'Mobilya' },
  { kind: 'prop', name: 'Mimari' },
  { kind: 'prop', name: 'İnsan & Bitki' },
  { kind: 'prop', name: 'Ekran & DJ' },
  { kind: 'prop', name: 'Kontrol & Güç' },
];

const L = (category, m) => ({ kind: 'light', category, ...m });
const S = (category, m) => ({ kind: 'speaker', category, ...m });
const P = (category, m) => ({ kind: 'prop', category, ...m });
const MH = { panRange: 540, tiltRange: 270 };
const UP = [180, 0, 0]; // zeminde, ışın yukarı

// ---------------------------------------------------------------------
// IŞIKLAR
// ---------------------------------------------------------------------
const LIGHTS = [
  // --- LED Par ---
  L('LED Par', {
    id: 'par-led-rgb', name: 'LED Par 54×3W RGB', short: 'Par',
    desc: 'Klasik RGB LED par; sahne ve duvar boyamada ekonomik renkli yıkama ışığı (tipik değerler).',
    lightType: 'par', params: ['dim', 'r', 'g', 'b', 'strobe'], beam: 25, lumens: 3000,
    power: 180, weight: 2.8, body: { shape: 'par', size: [0.26, 0.3, 0.26] }, defaultHeight: 4,
  }),
  L('LED Par', {
    id: 'par-led-rgbw', name: 'LED Par 12×10W RGBW (4in1)', short: 'Par RGBW',
    desc: 'Dörtlü renk karışımlı LED par; beyaz kanal sayesinde pastel ve doğal tonlar verir (tipik değerler).',
    lightType: 'par', params: ['dim', 'r', 'g', 'b', 'w', 'strobe'], beam: 25, lumens: 3400, cct: 6500,
    power: 130, weight: 2.6, body: { shape: 'par', size: [0.24, 0.26, 0.24] }, defaultHeight: 4,
  }),
  L('LED Par', {
    id: 'par-led-6in1', name: 'LED Par 18×18W RGBWA+UV (6in1)', short: 'Par 6in1',
    desc: 'Altılı renk karışımı (RGB + beyaz + amber + UV) ile geniş renk paleti sunan güçlü par (tipik değerler).',
    lightType: 'par', params: ['dim', 'r', 'g', 'b', 'w', 'a', 'uv', 'strobe'], beam: 25, lumens: 6500, cct: 6000,
    power: 330, weight: 5.5, body: { shape: 'par', size: [0.29, 0.32, 0.29] }, defaultHeight: 4,
  }),
  L('LED Par', {
    id: 'par-cob-ww', name: 'COB LED Par 200W Sıcak Beyaz', short: 'COB Par',
    desc: 'Tek COB kaynaklı sıcak beyaz (3200 K) geniş açılı yıkama; sahne önü ve konuşmacı aydınlatması (tipik değerler).',
    lightType: 'par', params: ['dim', 'strobe'], beam: 60, lumens: 9000, cct: 3200,
    power: 220, weight: 5, body: { shape: 'par', size: [0.29, 0.3, 0.29] }, defaultHeight: 4,
  }),
  L('LED Par', {
    id: 'par-ip65-rgbw', name: 'Dış Mekân LED Par 18×10W RGBW IP65', short: 'Par IP65',
    desc: 'Yağmura dayanıklı (IP65) RGBW par; bahçe, ağaç ve cephe aydınlatmasında kullanılır (tipik değerler).',
    lightType: 'par', params: ['dim', 'r', 'g', 'b', 'w', 'strobe'], beam: 25, lumens: 5000, cct: 6500,
    power: 200, weight: 7, body: { shape: 'par', size: [0.28, 0.3, 0.28] }, defaultHeight: 4,
  }),
  L('LED Par', {
    id: 'uplight-battery', name: 'Akülü Kablosuz Uplight 6×18W RGBWA+UV', short: 'Uplight',
    desc: 'Kablosuz DMX ve dahili aküyle 8–10 saat çalışan duvar boyama ışığı; düğün salonlarının vazgeçilmezi (tipik değerler).',
    lightType: 'uplight', params: ['dim', 'r', 'g', 'b', 'w', 'a', 'uv', 'strobe'], beam: 25, lumens: 2600, cct: 6000,
    power: 110, battery: true, weight: 4.2, body: { shape: 'box', size: [0.17, 0.25, 0.17] },
    defaultHeight: 0.13, defaultRot: UP,
  }),

  // --- Hareketli Kafa ---
  L('Hareketli Kafa', {
    id: 'mh-beam', name: 'Hareketli Kafa Beam 230W (7R)', short: 'Beam',
    desc: 'Çok dar (≈3,5°) ve keskin ışın; sis ile havada çizgiler oluşturan klasik beam (tipik değerler).',
    lightType: 'beam', params: ['pan', 'tilt', 'dim', 'r', 'g', 'b', 'strobe'], beam: 3.5, lumens: 8000, ...MH,
    power: 300, weight: 15, body: { shape: 'movinghead', size: [0.34, 0.55, 0.28] }, defaultHeight: 4.5,
  }),
  L('Hareketli Kafa', {
    id: 'mh-spot', name: 'Hareketli Kafa LED Spot 200W (zoom, gobo)', short: 'Spot',
    desc: 'Gobo (desen) ve zoom özellikli LED spot; sahneye desen yansıtma ve vurgulama için (tipik değerler).',
    lightType: 'spot', params: ['pan', 'tilt', 'dim', 'r', 'g', 'b', 'pattern', 'strobe', 'zoom'], zoom: [10, 35],
    beam: 20, lumens: 7000, ...MH, power: 250, weight: 17, body: { shape: 'movinghead', size: [0.36, 0.6, 0.3] }, defaultHeight: 4.5,
  }),
  L('Hareketli Kafa', {
    id: 'mh-wash', name: 'Hareketli Kafa Zoom Wash 19×15W RGBW', short: 'Wash',
    desc: 'Zoom\'lu (6–50°) RGBW LED wash; sahneyi ve dans pistini renkle yıkar (tipik değerler).',
    lightType: 'wash', params: ['pan', 'tilt', 'dim', 'r', 'g', 'b', 'w', 'strobe', 'zoom'], zoom: [6, 50],
    beam: 25, lumens: 6500, cct: 6500, ...MH, power: 350, weight: 12, body: { shape: 'movinghead', size: [0.38, 0.45, 0.28] }, defaultHeight: 4.5,
  }),
  L('Hareketli Kafa', {
    id: 'mh-wash-mini', name: 'Mini Hareketli Wash 7×10W RGBW', short: 'Mini Wash',
    desc: 'Hafif ve kompakt RGBW wash; küçük salon ve kulüpler için ekonomik çözüm (tipik değerler).',
    lightType: 'wash', params: ['pan', 'tilt', 'dim', 'r', 'g', 'b', 'w', 'strobe'], beam: 15, lumens: 2200, cct: 6500,
    ...MH, power: 100, weight: 4.5, body: { shape: 'movinghead', size: [0.25, 0.33, 0.2] }, defaultHeight: 4,
  }),
  L('Hareketli Kafa', {
    id: 'mh-hybrid', name: 'Hareketli Kafa Hibrit Beam/Spot/Wash 380W', short: 'Hibrit',
    desc: 'Beam, spot ve wash modlarını tek gövdede birleştiren güçlü hibrit (zoom 2–40°) (tipik değerler).',
    lightType: 'spot', params: ['pan', 'tilt', 'dim', 'r', 'g', 'b', 'pattern', 'strobe', 'zoom'], zoom: [2, 40],
    beam: 10, lumens: 12000, ...MH, power: 480, weight: 22, body: { shape: 'movinghead', size: [0.42, 0.68, 0.32] }, defaultHeight: 5,
  }),
  L('Hareketli Kafa', {
    id: 'mh-wash-37', name: 'Hareketli Kafa Büyük Wash 37×15W RGBW', short: 'Büyük Wash',
    desc: 'Konser sahneleri için yüksek çıkışlı zoom\'lu (6–60°) RGBW wash (tipik değerler).',
    lightType: 'wash', params: ['pan', 'tilt', 'dim', 'r', 'g', 'b', 'w', 'strobe', 'zoom'], zoom: [6, 60],
    beam: 30, lumens: 14000, cct: 6500, ...MH, power: 650, weight: 22, body: { shape: 'movinghead', size: [0.45, 0.55, 0.32] }, defaultHeight: 6,
  }),

  // --- LED Bar & Şerit ---
  L('LED Bar & Şerit', {
    id: 'led-bar-rgbw', name: 'LED Bar 1 m 12×4W RGBW', short: 'LED Bar',
    desc: 'Sahne önü, truss ve duvar diplerinde kullanılan 1 metrelik RGBW LED bar (tipik değerler).',
    lightType: 'bar', params: ['dim', 'r', 'g', 'b', 'w', 'strobe'], beam: 25, lumens: 1800, cct: 6500, segments: 12,
    power: 60, weight: 3, body: { shape: 'bar', size: [1, 0.1, 0.1] }, defaultHeight: 0.06, defaultRot: UP,
  }),
  L('LED Bar & Şerit', {
    id: 'pixel-bar', name: 'Piksel LED Bar 1 m (16 piksel RGB)', short: 'Piksel Bar',
    desc: 'Dahili efekt (desen + hız) kanallı piksel bar; kulüp ve konser sahnelerinde hareketli ışık çizgileri (tipik değerler).',
    lightType: 'pixel', params: ['dim', 'r', 'g', 'b', 'strobe', 'pattern', 'speed'], beam: 30, lumens: 1200, segments: 16,
    power: 50, weight: 2.8, body: { shape: 'bar', size: [1, 0.08, 0.08] }, defaultHeight: 0.06, defaultRot: UP,
  }),
  L('LED Bar & Şerit', {
    id: 'led-strip-rgbw', name: 'LED Şerit RGBW (1 m segment, 60 LED/m)', short: 'Şerit',
    desc: 'Alüminyum profil içinde RGBW LED şerit; bar altı, kot ve gizli ışık için metre bazında (tipik değerler).',
    lightType: 'strip', params: ['dim', 'r', 'g', 'b', 'w'], beam: 120, lumens: 600, cct: 4000, segments: 12,
    power: 19, weight: 0.3, body: { shape: 'strip', size: [1, 0.015, 0.02] }, defaultHeight: 0.05, defaultRot: UP,
  }),
  L('LED Bar & Şerit', {
    id: 'uv-bar', name: 'UV LED Bar 1 m 18×3W', short: 'UV Bar',
    desc: 'Mor ötesi (UV) bar; beyaz kıyafet ve floresan dekorları parlatır (tipik değerler).',
    lightType: 'bar', params: ['dim', 'strobe'], color3: [0.42, 0.08, 1], beam: 40, lumens: 300, segments: 18,
    power: 60, weight: 2.5, body: { shape: 'bar', size: [1, 0.1, 0.09] }, defaultHeight: 4,
  }),

  // --- Efekt & Flaş ---
  L('Efekt & Flaş', {
    id: 'strobe-led', name: 'LED Flaş (Strobe) 1000W Muadili', short: 'Flaş',
    desc: 'Beyaz LED strobe; müzik vuruşlarında güçlü patlama efekti (tipik değerler).',
    lightType: 'strobe', params: ['dim', 'strobe'], beam: 110, lumens: 15000, cct: 6500,
    power: 250, weight: 6, body: { shape: 'strobe', size: [0.5, 0.15, 0.25] }, defaultHeight: 4.5,
  }),
  L('Efekt & Flaş', {
    id: 'strobe-rgb', name: 'RGB LED Flaş Panel 1000W', short: 'RGB Flaş',
    desc: 'Renkli flaş ve yıkama yapabilen LED strobe paneli (tipik değerler).',
    lightType: 'strobe', params: ['dim', 'r', 'g', 'b', 'strobe'], beam: 110, lumens: 12000,
    power: 300, weight: 7, body: { shape: 'strobe', size: [0.5, 0.15, 0.25] }, defaultHeight: 4.5,
  }),
  L('Efekt & Flaş', {
    id: 'blinder-2', name: '2\'li COB Blinder 2×100W Sıcak Beyaz', short: 'Blinder',
    desc: 'Seyirciye dönük sıcak beyaz (3000 K) blinder; final ve vuruş anlarında çarpıcı etki (tipik değerler).',
    lightType: 'blinder', params: ['dim', 'strobe'], beam: 60, lumens: 10000, cct: 3000,
    power: 220, weight: 5.5, body: { shape: 'blinder', size: [0.48, 0.22, 0.25] }, defaultHeight: 4.5,
  }),
  L('Efekt & Flaş', {
    id: 'blinder-4', name: '4\'lü COB Blinder 4×100W Sıcak Beyaz', short: 'Blinder 4',
    desc: 'Konser sahneleri için dört gözlü sıcak beyaz blinder (tipik değerler).',
    lightType: 'blinder', params: ['dim', 'strobe'], beam: 60, lumens: 20000, cct: 3000,
    power: 430, weight: 9.5, body: { shape: 'blinder', size: [0.48, 0.22, 0.48] }, defaultHeight: 5,
  }),
  L('Efekt & Flaş', {
    id: 'spark-cold', name: 'Soğuk Kıvılcım Makinesi 600W', short: 'Kıvılcım',
    desc: 'Dokunulabilir soğuk kıvılcım şelalesi; ilk dans ve giriş anlarının efekti (yükseklik 1–5 m, tipik değerler).',
    lightType: 'par', params: ['dim'], color3: [1, 0.72, 0.32], beam: 8, lumens: 1500,
    power: 600, weight: 9.5, body: { shape: 'box', size: [0.3, 0.27, 0.3] }, defaultHeight: 0.14, defaultRot: UP,
  }),

  // --- Lazer & Duman ---
  L('Lazer & Duman', {
    id: 'laser-rgb', name: 'RGB Animasyon Lazer 1 W', short: 'Lazer',
    desc: 'Desen ve animasyon yapabilen RGB lazer; seyirci başının üstünde, sis ile kullanılmalı (tipik değerler).',
    lightType: 'laser', params: ['dim', 'r', 'g', 'b', 'pattern', 'speed'], beam: 40, lumens: 1000,
    power: 60, weight: 4, body: { shape: 'laser', size: [0.2, 0.12, 0.25] }, defaultHeight: 4, defaultRot: [-90, 0, 0],
  }),
  L('Lazer & Duman', {
    id: 'laser-show', name: 'Show Lazeri RGB 3 W (ILDA)', short: 'Show Lazer',
    desc: 'Geniş tarama açılı güçlü RGB show lazeri; büyük salon ve konserler için (tipik değerler).',
    lightType: 'laser', params: ['dim', 'r', 'g', 'b', 'pattern', 'speed'], beam: 60, lumens: 3000,
    power: 180, weight: 8, body: { shape: 'laser', size: [0.3, 0.16, 0.35] }, defaultHeight: 5, defaultRot: [-90, 0, 0],
  }),
  L('Lazer & Duman', {
    id: 'hazer', name: 'Hazer (Sis Makinesi) 700W', short: 'Hazer',
    desc: 'İnce, eşit dağılan sis üretir; ışın ve lazerlerin havada görünmesini sağlar (tipik değerler).',
    lightType: 'hazer', params: ['output', 'speed'], beam: 0, lumens: 0,
    power: 700, weight: 13, body: { shape: 'hazer', size: [0.3, 0.3, 0.55] }, defaultHeight: 0.15,
  }),
  L('Lazer & Duman', {
    id: 'fog-machine', name: 'Duman Makinesi 1500W', short: 'Duman',
    desc: 'Yoğun duman püskürtür; kısa süreli efekt ve atmosfer için (tipik değerler).',
    lightType: 'hazer', params: ['output'], beam: 0, lumens: 0,
    power: 1500, weight: 10, body: { shape: 'hazer', size: [0.3, 0.25, 0.55] }, defaultHeight: 0.13,
  }),
  L('Lazer & Duman', {
    id: 'fog-low', name: 'Yer Dumanı Makinesi (Ağır Duman) 1500W', short: 'Yer Dumanı',
    desc: 'Zeminde kalan yoğun beyaz duman; ilk dans ve gelin girişlerinde "bulutta dans" efekti (tipik değerler).',
    lightType: 'hazer', params: ['output'], beam: 0, lumens: 0,
    power: 1500, weight: 30, body: { shape: 'hazer', size: [0.45, 0.45, 0.6] }, defaultHeight: 0.23,
  }),

  // --- Mimari Aydınlatma ---
  L('Mimari Aydınlatma', {
    id: 'downlight-3000', name: 'LED Downlight 15W 3000K', short: 'Downlight',
    desc: 'Tavana gömme sıcak beyaz LED downlight; genel salon aydınlatması (tipik değerler).',
    lightType: 'downlight', params: ['dim'], defaults: { dim: 255 }, beam: 60, lumens: 1300, cct: 3000,
    power: 15, weight: 0.6, body: { shape: 'downlight', size: [0.17, 0.08, 0.17] }, defaultHeight: 3,
  }),
  L('Mimari Aydınlatma', {
    id: 'track-spot', name: 'Ray Spot LED 30W 3000K', short: 'Ray Spot',
    desc: 'Raya takılan yönlendirilebilir spot; bar, tablo ve vitrin vurgusu (tipik değerler).',
    lightType: 'downlight', params: ['dim'], defaults: { dim: 255 }, beam: 24, lumens: 2800, cct: 3000,
    power: 30, weight: 1.2, body: { shape: 'cylinder', size: [0.09, 0.18, 0.09] }, defaultHeight: 2.8,
  }),
  L('Mimari Aydınlatma', {
    id: 'wallwash-rgbw', name: 'LED Duvar Boyayıcı (Wall Washer) 1 m 24×3W RGBW', short: 'Wall Washer',
    desc: 'Duvar ve cepheleri eşit renkle boyayan 1 metrelik lineer armatür (tipik değerler).',
    lightType: 'wallwash', params: ['dim', 'r', 'g', 'b', 'w', 'strobe'], defaults: { dim: 200, r: 255, g: 140, b: 40, w: 0 },
    beam: 30, lumens: 2500, cct: 4000, segments: 8,
    power: 75, weight: 3.5, body: { shape: 'bar', size: [1, 0.08, 0.1] }, defaultHeight: 0.1, defaultRot: UP,
  }),
  L('Mimari Aydınlatma', {
    id: 'flood-arch', name: 'Mimari LED Projektör 100W RGBW IP66', short: 'Projektör RGBW',
    desc: 'Cephe, ağaç ve kolon aydınlatması için dış mekân RGBW projektör (tipik değerler).',
    lightType: 'wash', params: ['dim', 'r', 'g', 'b', 'w'], beam: 40, lumens: 5500, cct: 4000,
    power: 110, weight: 6, body: { shape: 'box', size: [0.3, 0.1, 0.25] }, defaultHeight: 0.2, defaultRot: UP,
  }),
  L('Mimari Aydınlatma', {
    id: 'flood-white', name: 'LED Projektör 200W 4000K IP65', short: 'Projektör',
    desc: 'Geniş açılı beyaz projektör; açık alan genel aydınlatma ve çalışma ışığı (tipik değerler).',
    lightType: 'wash', params: ['dim'], defaults: { dim: 255 }, beam: 100, lumens: 22000, cct: 4000,
    power: 200, weight: 4.5, body: { shape: 'box', size: [0.33, 0.07, 0.27] }, defaultHeight: 4, defaultRot: [-45, 0, 0],
  }),
  L('Mimari Aydınlatma', {
    id: 'festoon', name: 'Dekoratif Ampul Zincir 10 m (20 ampul) 2700K', short: 'Ampul Zincir',
    desc: 'Bahçe ve teras düğünlerinin klasik sıcak ampul zinciri; direk veya ağaçlar arasına gerilir (tipik değerler).',
    lightType: 'strip', params: ['dim'], defaults: { dim: 255 }, beam: 160, lumens: 2000, cct: 2700, segments: 20,
    power: 40, weight: 2.5, body: { shape: 'strip', size: [10, 0.06, 0.06] }, defaultHeight: 3.4,
  }),

  // --- Tiyatro & Spot ---
  L('Tiyatro & Spot', {
    id: 'dimmer-spot', name: 'Halojen Spot PAR56 500W (dimmerli)', short: 'Halojen',
    desc: 'Dimmer ile kısılan klasik halojen spot; sıcak, akkor ışık karakteri (tipik değerler).',
    lightType: 'par', params: ['dim'], beam: 24, lumens: 8000, cct: 3000,
    power: 500, weight: 3, body: { shape: 'par', size: [0.25, 0.32, 0.25] }, defaultHeight: 4,
  }),
  L('Tiyatro & Spot', {
    id: 'fresnel-led', name: 'LED Fresnel 200W 3200K (zoom 15–60°)', short: 'Fresnel',
    desc: 'Yumuşak kenarlı sahne yıkaması yapan zoom\'lu LED fresnel (tipik değerler).',
    lightType: 'fresnel', params: ['dim', 'zoom'], zoom: [15, 60], beam: 30, lumens: 7000, cct: 3200,
    power: 220, weight: 8, body: { shape: 'fresnel', size: [0.3, 0.38, 0.3] }, defaultHeight: 4, defaultRot: [40, 0, 0],
  }),
  L('Tiyatro & Spot', {
    id: 'profile-led', name: 'LED Profil (Elipsoidal) 300W 3200K (zoom 15–30°)', short: 'Profil',
    desc: 'Keskin kenarlı, bıçaklarla şekillendirilebilen profil spot; konuşmacı ve kürsü ışığı (tipik değerler).',
    lightType: 'profile', params: ['dim', 'zoom'], zoom: [15, 30], beam: 22, lumens: 9000, cct: 3200,
    power: 320, weight: 11, body: { shape: 'profile', size: [0.28, 0.7, 0.32] }, defaultHeight: 4, defaultRot: [40, 0, 0],
  }),
  L('Tiyatro & Spot', {
    id: 'followspot', name: 'Takip Spotu LED 440W (zoom 3–12°)', short: 'Takip Spotu',
    desc: 'Operatörle sanatçıyı takip eden uzun atışlı spot; tripod üzerinde (tipik değerler).',
    lightType: 'profile', params: ['dim', 'zoom'], zoom: [3, 12], beam: 8, lumens: 16000, cct: 6000,
    power: 480, weight: 25, body: { shape: 'profile', size: [0.35, 1.2, 0.4] }, defaultHeight: 1.8, defaultRot: [85, 0, 0],
  }),
  L('Tiyatro & Spot', {
    id: 'cyc-rgbw', name: 'LED Fon (Cyc) Aydınlatma RGBW 4×50W', short: 'Cyc',
    desc: 'Fon perdesi ve siklorama yüzeylerini alttan/üstten eşit boyayan asimetrik armatür (tipik değerler).',
    lightType: 'wash', params: ['dim', 'r', 'g', 'b', 'w'], beam: 100, lumens: 6000, cct: 5600,
    power: 220, weight: 9, body: { shape: 'box', size: [0.6, 0.2, 0.3] }, defaultHeight: 0.15, defaultRot: [170, 0, 0],
  }),
];

// ---------------------------------------------------------------------
// HOPARLÖRLER (power = şebeke tüketimi W; aktif kabinlerde dahili amfi)
// ---------------------------------------------------------------------
const SPEAKERS = [
  // --- Line Array ---
  S('Line Array', {
    id: 'spk-la-208', name: 'Line Array 2×8" (kompakt, aktif)', short: 'LA 2×8',
    desc: 'Küçük ve orta salonlar için hafif line array kabini; 4–8 kabin asılır (tipik değerler).',
    spl: 128, hDisp: 100, vDisp: 15, freq: [75, 20000], sub: false, active: true, lineArray: true, defaultBoxes: 4, defaultSplay: 5,
    power: 300, weight: 14, body: { shape: 'linearray', size: [0.5, 0.24, 0.38] }, defaultHeight: 4.5,
  }),
  S('Line Array', {
    id: 'spk-la-210', name: 'Line Array 2×10" (aktif)', short: 'LA 2×10',
    desc: 'Düğün salonu ve orta ölçekli konserler için 2×10" line array kabini (tipik değerler).',
    spl: 133, hDisp: 100, vDisp: 10, freq: [65, 20000], sub: false, active: true, lineArray: true, defaultBoxes: 4, defaultSplay: 5,
    power: 400, weight: 23, body: { shape: 'linearray', size: [0.62, 0.3, 0.45] }, defaultHeight: 5,
  }),
  S('Line Array', {
    id: 'spk-la-212', name: 'Line Array 2×12" (aktif)', short: 'LA 2×12',
    desc: 'Büyük konser ve açık hava etkinlikleri için uzun atışlı 2×12" line array kabini (tipik değerler).',
    spl: 138, hDisp: 90, vDisp: 10, freq: [55, 19000], sub: false, active: true, lineArray: true, defaultBoxes: 6, defaultSplay: 4,
    power: 600, weight: 38, body: { shape: 'linearray', size: [0.75, 0.36, 0.5] }, defaultHeight: 8,
  }),
  // --- Hoparlör (Top) ---
  S('Hoparlör (Top)', {
    id: 'spk-8-top', name: 'Aktif Hoparlör 8" 2 Yollu', short: 'Top 8"',
    desc: 'Konuşma, fon müziği ve ön dolgu (front fill) için kompakt kabin (tipik değerler).',
    spl: 121, hDisp: 90, vDisp: 60, freq: [65, 20000], sub: false, active: true,
    power: 250, weight: 9, body: { shape: 'box', size: [0.26, 0.42, 0.25] }, defaultHeight: 1.8,
  }),
  S('Hoparlör (Top)', {
    id: 'spk-10-top', name: 'Aktif Hoparlör 10" 2 Yollu', short: 'Top 10"',
    desc: 'Restoran, toplantı ve küçük canlı müzik için çok yönlü kabin (tipik değerler).',
    spl: 126, hDisp: 90, vDisp: 60, freq: [60, 20000], sub: false, active: true,
    power: 300, weight: 12, body: { shape: 'box', size: [0.31, 0.5, 0.3] }, defaultHeight: 1.85,
  }),
  S('Hoparlör (Top)', {
    id: 'spk-12-top', name: 'Aktif Hoparlör 12" 2 Yollu', short: 'Top 12"',
    desc: 'Düğün ve organizasyonların standart sehpa üstü hoparlörü (tipik değerler).',
    spl: 130, hDisp: 90, vDisp: 60, freq: [55, 20000], sub: false, active: true,
    power: 400, weight: 17, body: { shape: 'box', size: [0.37, 0.6, 0.36] }, defaultHeight: 1.85,
  }),
  S('Hoparlör (Top)', {
    id: 'spk-15-top', name: 'Aktif Hoparlör 15" 2 Yollu', short: 'Top 15"',
    desc: 'Güçlü bas ve uzun atışlı, sehpa üstü veya asılı kullanılan 15" kabin (tipik değerler).',
    spl: 132, hDisp: 90, vDisp: 50, freq: [50, 20000], sub: false, active: true,
    power: 450, weight: 22, body: { shape: 'box', size: [0.45, 0.72, 0.42] }, defaultHeight: 1.9,
  }),
  // --- Subwoofer ---
  S('Subwoofer', {
    id: 'spk-sub-15', name: 'Aktif Subwoofer 15"', short: 'Sub 15"',
    desc: 'Küçük ve orta mekânlar için kompakt bas kabini (tipik değerler).',
    spl: 128, hDisp: 360, vDisp: 360, freq: [42, 150], sub: true, active: true,
    power: 500, weight: 30, body: { shape: 'sub', size: [0.48, 0.55, 0.6] }, defaultHeight: 0.275,
  }),
  S('Subwoofer', {
    id: 'spk-sub-18', name: 'Aktif Subwoofer 18"', short: 'Sub 18"',
    desc: 'Düğün ve kulüplerin standart 18" bas kabini (tipik değerler).',
    spl: 133, hDisp: 360, vDisp: 360, freq: [35, 150], sub: true, active: true,
    power: 700, weight: 45, body: { shape: 'sub', size: [0.55, 0.65, 0.75] }, defaultHeight: 0.325,
  }),
  S('Subwoofer', {
    id: 'spk-sub-2x18', name: 'Aktif Subwoofer 2×18"', short: 'Sub 2×18"',
    desc: 'Konser ve kulüpler için çift 18" yüksek basınçlı bas kabini (tipik değerler).',
    spl: 138, hDisp: 360, vDisp: 360, freq: [32, 150], sub: true, active: true,
    power: 1200, weight: 95, body: { shape: 'sub', size: [1.15, 0.6, 0.8] }, defaultHeight: 0.3,
  }),
  // --- Monitör ---
  S('Monitör', {
    id: 'spk-monitor-12', name: 'Sahne Monitörü 12" (wedge)', short: 'Monitör 12"',
    desc: 'Sahnedeki sanatçıya dönük, yukarı eğimli kama tipi monitör (tipik değerler).',
    spl: 128, hDisp: 70, vDisp: 50, freq: [60, 20000], sub: false, active: true,
    power: 350, weight: 16, body: { shape: 'monitor', size: [0.55, 0.32, 0.45] }, defaultHeight: 0.2, defaultRot: [-40, 180, 0],
  }),
  S('Monitör', {
    id: 'spk-monitor-15', name: 'Sahne Monitörü 15" (wedge)', short: 'Monitör 15"',
    desc: 'Konser sahneleri için yüksek seviyeli kama tipi monitör (tipik değerler).',
    spl: 131, hDisp: 70, vDisp: 50, freq: [50, 20000], sub: false, active: true,
    power: 450, weight: 23, body: { shape: 'monitor', size: [0.65, 0.38, 0.52] }, defaultHeight: 0.23, defaultRot: [-40, 180, 0],
  }),
  // --- Tavan & Duvar & Kolon ---
  S('Tavan & Duvar & Kolon', {
    id: 'spk-column', name: 'Kolon Hoparlör (8×3" dizi, aktif)', short: 'Kolon',
    desc: 'Geniş yatay, dar düşey yayılımlı kolon dizisi; konferans ve yankılı salonlarda net konuşma (tipik değerler).',
    spl: 120, hDisp: 120, vDisp: 25, freq: [80, 20000], sub: false, active: true,
    power: 300, weight: 12, body: { shape: 'column', size: [0.12, 1.2, 0.14] }, defaultHeight: 2.15,
  }),
  S('Tavan & Duvar & Kolon', {
    id: 'spk-ceiling-6', name: 'Tavan Hoparlörü 6" 100 V (6 W)', short: 'Tavan Hop.',
    desc: 'Asma tavana gömme 100 V hat hoparlörü; fon müziği ve anons için (tipik değerler).',
    spl: 98, hDisp: 140, vDisp: 140, freq: [70, 20000], sub: false, active: false, line100v: true,
    power: 6, weight: 1.2, body: { shape: 'ceiling', size: [0.2, 0.2, 0.1] }, defaultHeight: 3, defaultRot: [90, 0, 0],
  }),
  S('Tavan & Duvar & Kolon', {
    id: 'spk-wall-5', name: 'Duvar Hoparlörü 5" 100 V (10 W)', short: 'Duvar Hop.',
    desc: 'Duvara monte 100 V hat hoparlörü; mağaza, restoran ve koridorlar için (tipik değerler).',
    spl: 99, hDisp: 110, vDisp: 90, freq: [80, 18000], sub: false, active: false, line100v: true,
    power: 10, weight: 1.8, body: { shape: 'box', size: [0.17, 0.26, 0.15] }, defaultHeight: 2.4, defaultRot: [10, 0, 0],
  }),
  S('Tavan & Duvar & Kolon', {
    id: 'spk-horn', name: 'Horn Hoparlör 100 V (30 W, IP66)', short: 'Horn',
    desc: 'Açık alan anons ve uyarı için uzun atışlı, suya dayanıklı horn (tipik değerler).',
    spl: 121, hDisp: 60, vDisp: 60, freq: [300, 8000], sub: false, active: false, line100v: true,
    power: 30, weight: 2.5, body: { shape: 'box', size: [0.25, 0.25, 0.3] }, defaultHeight: 3.5, defaultRot: [15, 0, 0],
  }),
];

// ---------------------------------------------------------------------
// DEKOR / SAHNE / RIGGING
// ---------------------------------------------------------------------
const ALU = '#c3c7cd';
const PROPS = [
  // --- Truss & Rigging ---
  P('Truss & Rigging', { id: 'truss-1m', name: 'Truss 1 m (30×30 kutu)', short: 'Truss 1m', desc: '30×30 cm alüminyum kutu truss, 1 metre.', weight: 5, color: ALU, body: { shape: 'truss', size: [1, 0.3, 0.3] } }),
  P('Truss & Rigging', { id: 'truss-2m', name: 'Truss 2 m (30×30 kutu)', short: 'Truss 2m', desc: '30×30 cm alüminyum kutu truss, 2 metre.', weight: 9, color: ALU, body: { shape: 'truss', size: [2, 0.3, 0.3] } }),
  P('Truss & Rigging', { id: 'truss-3m', name: 'Truss 3 m (30×30 kutu)', short: 'Truss 3m', desc: '30×30 cm alüminyum kutu truss, 3 metre.', weight: 13, color: ALU, body: { shape: 'truss', size: [3, 0.3, 0.3] } }),
  P('Truss & Rigging', { id: 'truss-corner', name: 'Truss Köşe Bloğu (6 yönlü)', short: 'Köşe', desc: 'Truss hatlarını 90° birleştiren köşe küpü.', weight: 3, color: ALU, body: { shape: 'truss', size: [0.3, 0.3, 0.3] } }),
  P('Truss & Rigging', { id: 'truss-tower', name: 'Truss Kule (taban plakalı)', short: 'Kule', desc: 'Taban plakalı dikey truss kule; yüksekliği boyut alanından ayarlanır (varsayılan 4 m).', weight: 40, color: ALU, scalable: true, body: { shape: 'tower', size: [0.3, 4, 0.3] } }),
  P('Truss & Rigging', { id: 'light-stand', name: 'Işık Standı T-Bar (3,5 m)', short: 'Işık Standı', desc: 'Tripod ayaklı, T başlıklı ışık standı; 4 armatüre kadar.', weight: 9, color: '#2a2b30', body: { shape: 'cylinder', size: [0.06, 3.5, 0.06] } }),
  P('Truss & Rigging', { id: 'speaker-stand', name: 'Hoparlör Standı (tripod)', short: 'Hop. Standı', desc: '35 mm soketli tripod hoparlör sehpası (1,55 m).', weight: 4, color: '#2a2b30', body: { shape: 'cylinder', size: [0.05, 1.55, 0.05] } }),

  // --- Sahne & Podyum ---
  P('Sahne & Podyum', { id: 'stage-2x1', name: 'Sahne Platformu 2×1 m (modüler)', short: 'Sahne', desc: 'Ayarlanabilir ayaklı 2×1 m sahne modülü; boyutu büyütünce malzeme listesinde modül sayısı hesaplanır.', weight: 32, color: '#26262b', scalable: true, module: [2, 0, 1], body: { shape: 'stage', size: [2, 0.6, 1] } }),
  P('Sahne & Podyum', { id: 'dancefloor', name: 'Dans Pisti (1×1 m modüler, parlak)', short: 'Dans Pisti', desc: 'Parlak yüzeyli modüler dans pisti; boyutu alanına göre ayarlanır.', weight: 14, color: '#ece9e2', scalable: true, module: [1, 0, 1], body: { shape: 'dancefloor', size: [6, 0.03, 6] } }),
  P('Sahne & Podyum', { id: 'dancefloor-led', name: 'LED Dans Pisti (1×1 m panel)', short: 'LED Pist', desc: 'Işıklı panellerden oluşan dans pisti; her panel ayrı güç çeker.', power: 40, weight: 28, color: '#1a1a26', scalable: true, module: [1, 0, 1], body: { shape: 'dancefloor', size: [6, 0.05, 6] } }),
  P('Sahne & Podyum', { id: 'podium', name: 'Kürsü', short: 'Kürsü', desc: 'Konuşmacı kürsüsü (mikrofon yuvalı).', weight: 25, color: '#5a4632', body: { shape: 'box', size: [0.6, 1.15, 0.5] } }),
  P('Sahne & Podyum', { id: 'stage-stairs', name: 'Sahne Merdiveni', short: 'Merdiven', desc: 'Sahne yüksekliğine göre ayarlanan basamaklı merdiven.', weight: 30, color: '#26262b', scalable: true, body: { shape: 'box', size: [1, 0.6, 0.9] } }),

  // --- Mobilya ---
  P('Mobilya', { id: 'table-round', name: 'Yuvarlak Masa Ø180 (örtülü, 10 kişilik)', short: 'Masa', desc: 'Düğün ve gala yemekleri için örtülü 10 kişilik yuvarlak masa.', seats: 10, weight: 25, color: '#f3f0ea', body: { shape: 'table-round', size: [1.8, 0.76, 1.8] } }),
  P('Mobilya', { id: 'table-rect', name: 'Dikdörtgen Masa 180×80', short: 'Masa', desc: 'Dikdörtgen masa; boyutu ayarlanabilir (restoran, panel, FOH).', seats: 6, weight: 20, color: '#e9e2d6', scalable: true, body: { shape: 'table-rect', size: [1.8, 0.75, 0.8] } }),
  P('Mobilya', { id: 'table-cocktail', name: 'Kokteyl Masası Ø60 (bistro)', short: 'Kokteyl', desc: 'Ayakta kokteyl için yüksek bistro masa.', weight: 8, color: '#f5f5f5', body: { shape: 'table-round', size: [0.6, 1.1, 0.6] } }),
  P('Mobilya', { id: 'chair', name: 'Sandalye', short: 'Sandalye', desc: 'Standart sandalye (ön yüzü +z yönüne bakar).', weight: 4.5, color: '#b88a52', body: { shape: 'chair', size: [0.45, 0.9, 0.5] } }),
  P('Mobilya', { id: 'banquet-chair', name: 'Banket Sandalyesi (giydirilmiş)', short: 'Banket', desc: 'Beyaz kılıflı düğün / gala sandalyesi.', weight: 5.5, color: '#f4f1ea', body: { shape: 'chair', size: [0.45, 1, 0.5] } }),
  P('Mobilya', { id: 'sofa', name: 'Kanepe (3 kişilik)', short: 'Kanepe', desc: 'Lounge ve lobi alanları için kanepe.', weight: 45, color: '#4f5d7a', body: { shape: 'sofa', size: [2, 0.85, 0.9] } }),
  P('Mobilya', { id: 'bar-counter', name: 'Bar Tezgâhı (3 m)', short: 'Bar', desc: 'İçecek servis tezgâhı; uzunluğu ayarlanabilir.', weight: 120, color: '#3b2e26', scalable: true, body: { shape: 'bar', size: [3, 1.1, 0.7] } }),

  // --- Mimari ---
  P('Mimari', { id: 'column', name: 'Kolon (Ø50)', short: 'Kolon', desc: 'Bina taşıyıcı kolonu; yüksekliği ayarlanabilir.', bom: false, weight: 0, color: '#d8d4cc', scalable: true, body: { shape: 'column', size: [0.5, 4, 0.5] } }),
  P('Mimari', { id: 'wall', name: 'Duvar / Bölme', short: 'Duvar', desc: 'Ölçeklenebilir duvar veya bölme paneli.', bom: false, weight: 0, color: '#8a8f99', scalable: true, body: { shape: 'wall', size: [4, 3, 0.15] } }),
  P('Mimari', { id: 'door', name: 'Kapı (çift kanat)', short: 'Kapı', desc: 'Giriş kapısı; ölçeklenebilir.', bom: false, weight: 0, color: '#6b4a32', scalable: true, body: { shape: 'door', size: [1.8, 2.4, 0.1] } }),
  P('Mimari', { id: 'curtain', name: 'Fon Perdesi (kadife)', short: 'Fon Perdesi', desc: 'Sahne arkası kadife fon perdesi; boyutu ve rengi ayarlanabilir.', weight: 25, color: '#1d1a24', scalable: true, body: { shape: 'wall', size: [6, 4, 0.05] } }),

  // --- İnsan & Bitki ---
  P('İnsan & Bitki', { id: 'person', name: 'İnsan (1,75 m)', short: 'Kişi', desc: 'Ölçek ve görüş kontrolü için ayakta insan figürü.', bom: false, weight: 0, color: '#8a99ad', body: { shape: 'person', size: [0.5, 1.75, 0.3] } }),
  P('İnsan & Bitki', { id: 'plant', name: 'Saksı Bitkisi', short: 'Bitki', desc: 'Dekoratif saksı bitkisi (1,4 m).', weight: 15, color: '#3f7d3a', body: { shape: 'plant', size: [0.6, 1.4, 0.6] } }),
  P('İnsan & Bitki', { id: 'tree', name: 'Ağaç (4,5 m)', short: 'Ağaç', desc: 'Bahçe ağacı; boyutu ayarlanabilir.', bom: false, weight: 0, color: '#2f6b2c', scalable: true, body: { shape: 'plant', size: [2.5, 4.5, 2.5] } }),

  // --- Ekran & DJ ---
  P('Ekran & DJ', { id: 'led-screen', name: 'LED Video Ekran (P3.9, 50×50 cm panel)', short: 'LED Ekran', desc: 'Modüler LED ekran; boyutu ayarlanır, malzeme listesinde panel sayısı ve gücü hesaplanır.', power: 130, weight: 8, color: '#0d0e12', scalable: true, module: [0.5, 0.5, 0], body: { shape: 'screen', size: [4, 2.5, 0.1] } }),
  P('Ekran & DJ', { id: 'projector-screen', name: 'Projeksiyon Perdesi 16:9', short: 'Perde', desc: 'Ön projeksiyon perdesi; boyutu ayarlanabilir.', weight: 15, color: '#f2f2f2', scalable: true, body: { shape: 'screen', size: [3, 1.7, 0.05] } }),
  P('Ekran & DJ', { id: 'projector', name: 'Projeksiyon Cihazı 6000 ANSI', short: 'Projeksiyon', desc: 'Salon tipi projeksiyon cihazı (lensi +z yönünde).', power: 450, weight: 8, color: '#26272b', body: { shape: 'box', size: [0.45, 0.17, 0.4] } }),
  P('Ekran & DJ', { id: 'tv-screen', name: 'LED TV 65"', short: 'TV', desc: 'Bilgi ve görüntü ekranı (65 inç).', power: 200, weight: 25, color: '#0b0b0d', body: { shape: 'screen', size: [1.45, 0.84, 0.06] } }),
  P('Ekran & DJ', { id: 'dj-booth', name: 'DJ Kabini (ekipmanlı)', short: 'DJ', desc: 'Ön paneli olan DJ kabini; kontrolcü, mikser ve monitörler dahil (DJ arka tarafta, +z\'ye bakar).', power: 300, weight: 60, color: '#16161a', body: { shape: 'djbooth', size: [2, 1.05, 0.8] } }),

  // --- Kontrol & Güç ---
  P('Kontrol & Güç', { id: 'mixer-console', name: 'Dijital Ses Mikseri (32 kanal)', short: 'Mikser', desc: 'FOH ses mikseri (masa üstüne yerleştirin).', power: 150, weight: 18, color: '#2b2d33', body: { shape: 'box', size: [0.85, 0.2, 0.55] } }),
  P('Kontrol & Güç', { id: 'dmx-controller', name: 'DMX Işık Kontrol Masası (2 evren)', short: 'DMX Masa', desc: 'Işık programlama ve kontrol masası.', power: 40, weight: 6, color: '#202226', body: { shape: 'box', size: [0.6, 0.12, 0.4] } }),
  P('Kontrol & Güç', { id: 'amp-rack', name: 'Amfi Rack\'i (4×2000 W, 12U)', short: 'Amfi Rack', desc: 'Pasif hoparlörler için güç amfisi rack\'i.', power: 2400, ampPower: 8000, weight: 75, color: '#1d1f24', body: { shape: 'box', size: [0.6, 0.8, 0.7] } }),
  P('Kontrol & Güç', { id: 'amp-100v', name: '100 V Hat Amfisi 240 W', short: '100V Amfi', desc: 'Tavan / duvar hoparlörleri için 100 V hat amfisi.', power: 350, ampPower: 240, weight: 9, color: '#1d1f24', body: { shape: 'box', size: [0.48, 0.09, 0.4] } }),
  P('Kontrol & Güç', { id: 'power-distro', name: 'Güç Dağıtım Kutusu 63 A (3 faz)', short: 'Dağıtım', desc: 'CEE 63 A girişli, sigortalı priz çıkışlı dağıtım kutusu.', capacityA: 63, weight: 25, color: '#c99a1b', body: { shape: 'box', size: [0.5, 0.45, 0.3] } }),
  P('Kontrol & Güç', { id: 'power-distro-125', name: 'Güç Dağıtım Panosu 125 A (3 faz)', short: 'Dağıtım 125', desc: 'Büyük sahneler için 125 A ana dağıtım panosu.', capacityA: 125, weight: 60, color: '#c99a1b', body: { shape: 'box', size: [0.7, 0.9, 0.4] } }),
  P('Kontrol & Güç', { id: 'generator', name: 'Jeneratör 60 kVA (dizel, sessiz)', short: 'Jeneratör', desc: 'Açık alan etkinlikleri için kabinli dizel jeneratör.', capacityKVA: 60, weight: 1500, color: '#3c6e47', body: { shape: 'box', size: [2.6, 1.6, 1.1] } }),
];

export const BUILTIN_MODELS = [...LIGHTS, ...SPEAKERS, ...PROPS];

const MODEL_MAP = new Map(BUILTIN_MODELS.map(m => [m.id, m]));

/** Kategori sırasına göre gruplanmış yerleşik modeller: [{kind, name, models:[...]}] */
export function modelsByCategory(models = BUILTIN_MODELS) {
  const groups = CATEGORIES.map(c => ({ ...c, models: [] }));
  const other = { kind: 'prop', name: 'Diğer', models: [] };
  for (const m of models) {
    const g = groups.find(x => x.name === m.category && x.kind === m.kind) || groups.find(x => x.name === m.category);
    (g || other).models.push(m);
  }
  if (other.models.length) groups.push(other);
  return groups;
}

// =====================================================================
// ALAN ŞABLONLARI
// Koordinatlar: metre; alan merkezi orijin; +z = salonun önü (seyirci),
// arka duvar −z. Işık/hoparlör pos = gövde merkezi; dekor pos = alt merkez.
// =====================================================================
const r3 = (v) => Math.round(v * 1000) / 1000;
const normDeg = (d) => { d = ((d + 180) % 360 + 360) % 360 - 180; return r3(d === -180 ? 180 : d); };

/** Döndürülmüş gövdenin düşey yarı yüksekliği. */
function halfY(modelId, rot) {
  const m = MODEL_MAP.get(modelId);
  const [w, h, d] = m?.body?.size || [0.3, 0.3, 0.3];
  const M = rotMatrix(rot || m?.defaultRot || [0, 0, 0]);
  return (Math.abs(M[3]) * w + Math.abs(M[4]) * h + Math.abs(M[5]) * d) / 2;
}
/** Truss / tavan altından asılı armatür: üst yüzeyi `topY − 0.02` olacak şekilde. */
function hang(model, x, topY, z, rot = [0, 0, 0], extra = {}) {
  return { model, pos: [r3(x), r3(topY - 0.02 - halfY(model, rot)), r3(z)], rot, ...extra };
}
/** Zemin / sahne üstüne konan armatür veya hoparlör. */
function standOn(model, x, floorY, z, rot, extra = {}) {
  const m = MODEL_MAP.get(model);
  rot = rot || (m?.defaultRot ? m.defaultRot.slice() : [0, 0, 0]);
  return { model, pos: [r3(x), r3(floorY + 0.005 + halfY(model, rot)), r3(z)], rot, ...extra };
}
/** x ekseni boyunca [x0,x1] (veya z boyunca) truss hattı; 3/2/1 m parçalardan. */
function trussRun(a0, a1, y, c, axis = 'x') {
  const out = [];
  let len = Math.round(Math.abs(a1 - a0));
  let a = Math.min(a0, a1);
  while (len > 0) {
    const piece = len >= 3 ? 3 : len >= 2 ? 2 : 1;
    const mid = a + piece / 2;
    out.push(axis === 'x'
      ? { model: `truss-${piece}m`, pos: [r3(mid), y, r3(c)], rot: [0, 0, 0] }
      : { model: `truss-${piece}m`, pos: [r3(c), y, r3(mid)], rot: [0, 90, 0] });
    a += piece; len -= piece;
  }
  return out;
}
/** Yuvarlak masa + çevresinde masaya dönük n sandalye. */
function roundTable(cx, cz, { n = 10, r = 1.15, chair = 'banquet-chair', table = 'table-round', y = 0, color } = {}) {
  const out = [{ model: table, pos: [r3(cx), y, r3(cz)], ...(color ? { color } : {}) }];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.PI / n;
    out.push({ model: chair, pos: [r3(cx + Math.sin(a) * r), y, r3(cz + Math.cos(a) * r)], rot: [0, normDeg(a * 180 / Math.PI + 180), 0] });
  }
  return out;
}
/** Dikdörtgen masa (w×d) + uzun kenarlarında karşılıklı sandalyeler. */
function rectTable(cx, cz, { w = 1.2, d = 0.8, perSide = 2, chair = 'chair', y = 0 } = {}) {
  const out = [{ model: 'table-rect', pos: [r3(cx), y, r3(cz)], size: [w, 0.75, d] }];
  for (let i = 0; i < perSide; i++) {
    const x = cx - w / 2 + (i + 0.5) * (w / perSide);
    out.push({ model: chair, pos: [r3(x), y, r3(cz + d / 2 + 0.22)], rot: [0, 180, 0] });
    out.push({ model: chair, pos: [r3(x), y, r3(cz - d / 2 - 0.22)], rot: [0, 0, 0] });
  }
  return out;
}
/** Hedef noktaya bakan hoparlör dönüşü (+Z ekseni → hedef). */
function aimSpeaker(from, to) {
  const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
  const yaw = Math.atan2(dx, dz) * 180 / Math.PI;
  const tilt = -Math.atan2(dy, Math.hypot(dx, dz)) * 180 / Math.PI;
  return [r3(tilt), r3(yaw), 0];
}

// ---------------------------------------------------------------------
function tplDugun() {
  const o = [];
  const TRUSS_Y = 4.5, TZ = -5.3;
  // Sahne bölgesi (arka duvar z = −8)
  o.push({ model: 'curtain', name: 'Fon Perdesi', pos: [0, 0, -7.93], size: [12, 5.6, 0.05], color: '#2b1d33' });
  o.push({ model: 'stage-2x1', name: 'Sahne', pos: [0, 0, -6.4], size: [8, 0.6, 3] });
  o.push({ model: 'led-screen', name: 'LED Ekran', pos: [0, 0.6, -7.7], size: [5, 3, 0.1] });
  o.push({ model: 'dancefloor', name: 'Dans Pisti', pos: [0, 0, -1.2], size: [8, 0.03, 6] });
  // Truss: iki kule üzerinde 12 m hat
  o.push({ model: 'truss-tower', name: 'Kule Sol', pos: [-6, 0, TZ], size: [0.3, 4.8, 0.3] });
  o.push({ model: 'truss-tower', name: 'Kule Sağ', pos: [6, 0, TZ], size: [0.3, 4.8, 0.3] });
  o.push(...trussRun(-6, 6, TRUSS_Y, TZ));
  // Hareketli kafalar (4 wash + 4 beam) ve wash parlar
  const heads = [[-5.0, 'mh-wash'], [-3.6, 'mh-beam'], [-2.2, 'mh-wash'], [-0.8, 'mh-beam'], [0.8, 'mh-beam'], [2.2, 'mh-wash'], [3.6, 'mh-beam'], [5.0, 'mh-wash']];
  for (const [x, m] of heads) o.push(hang(m, x, TRUSS_Y, TZ));
  for (const x of [-4.3, -2.9, -1.5, 1.5, 2.9, 4.3]) o.push(hang('par-led-6in1', x, TRUSS_Y, TZ, [-35, 0, 0]));
  o.push(hang('laser-rgb', 0, TRUSS_Y, TZ, [-90, 0, 0]));
  o.push(hang('blinder-2', -5.55, TRUSS_Y, TZ, [-70, 0, 0]));
  o.push(hang('blinder-2', 5.55, TRUSS_Y, TZ, [-70, 0, 0]));
  // Sahne önü LED barlar (sanatçılara doğru yukarı)
  for (const x of [-3, -1, 1, 3]) o.push(standOn('led-bar-rgbw', x, 0.6, -5.05, [150, 0, 0]));
  // Hazer (sahne arkası köşe)
  o.push(standOn('hazer', 3.4, 0.6, -7.45, [0, 0, 0]));
  // Duvar uplight'ları (akülü)
  for (const z of [-6.2, -0.85, 2.65, 6.3]) {
    o.push(standOn('uplight-battery', -11.65, 0, z, [180, 0, -10]));
    o.push(standOn('uplight-battery', 11.65, 0, z, [180, 0, 10]));
  }
  for (const x of [-9, -3.2, 3.2, 9]) o.push(standOn('uplight-battery', x, 0, 7.6, [-170, 0, 0]));
  // Ses: L/R line array (4 kabin), 2 sub, 2 monitör
  o.push({ model: 'spk-la-210', name: 'Line Array Sol', pos: [-7, 5.4, -4.6], rot: [5, 8, 0], boxes: 4, splay: 6, level: 0 });
  o.push({ model: 'spk-la-210', name: 'Line Array Sağ', pos: [7, 5.4, -4.6], rot: [5, -8, 0], boxes: 4, splay: 6, level: 0 });
  o.push(standOn('spk-sub-18', -7, 0, -4.6, [0, 0, 0], { name: 'Sub Sol' }));
  o.push(standOn('spk-sub-18', 7, 0, -4.6, [0, 0, 0], { name: 'Sub Sağ' }));
  o.push(standOn('spk-monitor-12', -2, 0.6, -5.55, [-40, 180, 0], { name: 'Monitör Sol' }));
  o.push(standOn('spk-monitor-12', 2, 0.6, -5.55, [-40, 180, 0], { name: 'Monitör Sağ' }));
  // Masalar (12 × 10 kişi) — ortada gelin-damat giriş koridoru
  for (const x of [-9.8, -6.4, 6.4, 9.8]) for (const z of [-2.6, 0.9, 4.4]) o.push(...roundTable(x, z));
  // DJ, kişiler, dekor
  o.push({ model: 'dj-booth', name: 'DJ Kabini', pos: [-9.2, 0, -6.6], rot: [0, 25, 0] });
  o.push({ model: 'person', name: 'DJ', pos: [-9.55, 0, -7.35], rot: [0, 25, 0] });
  o.push({ model: 'person', name: 'Gelin', pos: [-0.35, 0, -1.2], rot: [0, 90, 0], color: '#f4f1ec' });
  o.push({ model: 'person', name: 'Damat', pos: [0.35, 0, -1.2], rot: [0, -90, 0], color: '#23252b' });
  o.push({ model: 'person', name: 'Sunucu', pos: [1.6, 0.6, -6.2] });
  for (const p of [[-4.6, -7.4], [4.6, -7.4], [-1.6, 7.4], [1.6, 7.4]]) o.push({ model: 'plant', pos: [p[0], 0, p[1]] });
  o.push({ model: 'door', name: 'Giriş Kapısı', pos: [0, 0, 7.9], size: [2, 2.6, 0.1] });
  o.push({ model: 'power-distro', name: 'Dağıtım Kutusu', pos: [10.8, 0, -7.6] });
  o.push({ model: 'dmx-controller', name: 'DMX Masa', pos: [-8.61, 1.05, -6.875], rot: [0, 25, 0] });
  return o;
}

function tplRestoran() {
  const o = [], H = 3.2;
  // Bar ve ray spotlar
  o.push({ model: 'bar-counter', name: 'Bar', pos: [-3, 0, -5.2], size: [5, 1.1, 0.7] });
  for (const x of [-4.6, -3, -1.4]) o.push(hang('track-spot', x, H, -4.5, [17, 0, 0]));
  for (const x of [-5, -4, -3, -2, -1]) o.push(standOn('led-strip-rgbw', x, 0, -4.8, [160, 0, 0])); // bar önü gizli ışık
  // Canlı müzik köşesi
  o.push({ model: 'stage-2x1', name: 'Müzik Köşesi', pos: [6, 0, -4.9], size: [4, 0.3, 2] });
  o.push({ model: 'speaker-stand', pos: [4.4, 0.3, -4.3] });
  o.push({ model: 'speaker-stand', pos: [7.6, 0.3, -4.3] });
  o.push(standOn('spk-10-top', 4.4, 1.85, -4.3, [0, 12, 0], { name: 'Hoparlör Sol' }));
  o.push(standOn('spk-10-top', 7.6, 1.85, -4.3, [0, -12, 0], { name: 'Hoparlör Sağ' }));
  o.push(hang('par-led-rgbw', 5, H, -2.6, [35, 0, 0]));
  o.push(hang('par-led-rgbw', 7, H, -2.6, [35, 0, 0]));
  o.push({ model: 'person', name: 'Müzisyen 1', pos: [5.4, 0.3, -5.2] });
  o.push({ model: 'person', name: 'Müzisyen 2', pos: [6.7, 0.3, -5.3] });
  // Masalar
  const rect = [];
  for (const x of [-6, -2.4, 1.2]) for (const z of [-1.6, 1.2, 4.0]) rect.push([x, z]);
  for (const [x, z] of rect) o.push(...rectTable(x, z));
  for (const z of [0.0, 3.6]) o.push(...roundTable(5.6, z, { n: 8, chair: 'chair' }));
  // Tavan: downlight ve 100 V hoparlörler
  for (const [x, z] of [...rect, [5.6, 0.0], [5.6, 3.6], [-1.2, 5.4], [3.2, 5.4]]) o.push(hang('downlight-3000', x, H, z));
  for (const x of [-4.2, -0.6, 3.4]) for (const z of [-0.2, 2.6]) o.push(hang('spk-ceiling-6', x, H, z, [90, 0, 0], { level: -4 }));
  o.push(hang('spk-ceiling-6', -3, H, -3.4, [90, 0, 0], { level: -4 }));
  // Duvar boyayıcılar (zeminde, duvara doğru)
  for (const z of [-3.5, -0.5, 2.5, 4.9]) o.push(standOn('wallwash-rgbw', -8.85, 0, z, [170, 90, 0]));
  for (const z of [-0.5, 2.5, 4.9]) o.push(standOn('wallwash-rgbw', 8.85, 0, z, [-170, 90, 0]));
  // Dekor
  for (const p of [[-8.4, 5.4], [8.4, 5.4], [8.4, -2.4], [-8.4, -5.4]]) o.push({ model: 'plant', pos: [p[0], 0, p[1]] });
  o.push({ model: 'door', name: 'Giriş', pos: [0, 0, 5.95], size: [2, 2.4, 0.1] });
  o.push({ model: 'amp-100v', name: '100V Amfi', pos: [-7.4, 0, -5.6] });
  o.push({ model: 'person', name: 'Garson', pos: [-0.6, 0, 2.6], rot: [0, -60, 0] });
  return o;
}

function tplKulup() {
  const o = [], TY = 4.1;
  o.push({ model: 'stage-2x1', name: 'DJ Platformu', pos: [0, 0, -5.9], size: [4, 0.5, 2] });
  o.push({ model: 'led-screen', name: 'LED Ekran', pos: [0, 0.5, -6.9], size: [4, 2.5, 0.1] });
  o.push({ model: 'dj-booth', name: 'DJ Kabini', pos: [0, 0.5, -5.6] });
  o.push({ model: 'person', name: 'DJ', pos: [0, 0.5, -6.35] });
  o.push({ model: 'dancefloor-led', name: 'LED Pist', pos: [0, 0, 0.6], size: [8, 0.05, 6] });
  // Pist üstü truss karesi (tavandan askılı)
  o.push(...trussRun(-4, 4, TY, -2.4), ...trussRun(-4, 4, TY, 3.6));
  o.push(...trussRun(-2.4, 3.6, TY, -4, 'z'), ...trussRun(-2.4, 3.6, TY, 4, 'z'));
  for (const x of [-3.3, -1.1, 1.1, 3.3]) { o.push(hang('mh-beam', x, TY, -2.4)); o.push(hang('mh-beam', x, TY, 3.6)); }
  for (const z of [-1.2, 0.6, 2.4]) { o.push(hang('mh-wash', -4, TY, z)); o.push(hang('mh-wash', 4, TY, z)); }
  o.push(hang('laser-rgb', -2.2, TY, -2.4, [-90, 0, 0]));
  o.push(hang('laser-rgb', 2.2, TY, -2.4, [-90, 0, 0]));
  o.push(hang('laser-show', 0, TY, -2.4, [-90, 0, 0]));
  for (const x of [-2.2, 0, 2.2]) o.push(hang('strobe-rgb', x, TY, 3.6));
  // Arka duvar dikey piksel barlar, yan duvarlarda UV
  for (const x of [-4.4, -3.6, -2.8, 2.8, 3.6, 4.4]) o.push({ model: 'pixel-bar', pos: [x, 1.4, -6.9], rot: [0, -90, 90] });
  for (const z of [-1, 2]) {
    o.push({ model: 'uv-bar', pos: [-7.9, 3.5, z], rot: [-70, 90, 0] });
    o.push({ model: 'uv-bar', pos: [7.9, 3.5, z], rot: [-70, -90, 0] });
  }
  o.push(standOn('hazer', -7.4, 0, -6.4, [0, 0, 0]));
  o.push(standOn('fog-machine', 6.4, 0, -6.4, [0, 0, 0]));
  // Ses: 2×18 sub + truss köşelerinde 12" tepeler
  o.push(standOn('spk-sub-2x18', -3.5, 0, -5.5, [0, 0, 0], { name: 'Sub Sol' }));
  o.push(standOn('spk-sub-2x18', 3.5, 0, -5.5, [0, 0, 0], { name: 'Sub Sağ' }));
  const target = [0, 1.4, 0.6];
  for (const [x, z, n] of [[-4, -2.4, 'Arka Sol'], [4, -2.4, 'Arka Sağ'], [-4, 3.6, 'Ön Sol'], [4, 3.6, 'Ön Sağ']]) {
    const y0 = 3.75;
    const rot = aimSpeaker([x, y0, z], target);
    o.push({ ...hang('spk-12-top', x, TY, z, rot), name: 'Tepe ' + n });
  }
  // Bar ve lounge
  o.push({ model: 'bar-counter', name: 'Bar', pos: [6.9, 0, 2.2], rot: [0, 90, 0], size: [5, 1.1, 0.7] });
  for (const z of [0, 2.4, 4.8]) o.push({ model: 'sofa', pos: [-7.15, 0, z], rot: [0, 90, 0] });
  o.push({ model: 'power-distro', name: 'Dağıtım Kutusu', pos: [7.5, 0, -5.6] });
  // Dans eden kalabalık
  const crowd = [[-2.6, -1.4], [-1.2, -0.6], [0.4, -1.6], [1.9, -0.9], [3.0, 0.4], [-3.1, 0.9], [-1.6, 1.6], [0.2, 0.7], [1.5, 2.1], [-0.6, 2.9]];
  crowd.forEach(([x, z], i) => o.push({ model: 'person', pos: [x, 0.05, z], rot: [0, normDeg(205 - (i * 23 % 50)), 0] }));
  return o;
}

function tplKonferans() {
  const o = [], H = 4.5, TY = 3.7, TZ = -2.6;
  o.push({ model: 'stage-2x1', name: 'Sahne', pos: [0, 0, -5.95], size: [8, 0.4, 2] });
  o.push({ model: 'projector-screen', name: 'Perde', pos: [0, 1.0, -6.9], size: [4.5, 2.55, 0.05] });
  o.push({ model: 'projector', name: 'Projeksiyon', pos: [0, 3.9, 1.5], rot: [0, 180, 0] });
  o.push({ model: 'podium', name: 'Kürsü', pos: [3.0, 0.4, -5.5], rot: [0, -10, 0] });
  o.push({ model: 'person', name: 'Konuşmacı', pos: [3.1, 0.4, -6.05], rot: [0, -10, 0] });
  o.push({ model: 'table-rect', name: 'Panel Masası', pos: [-1.6, 0.4, -5.7], size: [3, 0.75, 0.7], color: '#2d3a55' });
  for (const x of [-2.6, -1.6, -0.6]) o.push({ model: 'chair', pos: [x, 0.4, -6.3], color: '#2b2f38' });
  // Seyirci sıraları (sahneye dönük), ortada koridor
  for (let row = 0; row < 7; row++) {
    const z = -3.2 + row * 1.0;
    for (let i = 0; i < 6; i++) {
      const x = 1.0 + i * 0.55;
      o.push({ model: 'chair', pos: [r3(-x), 0, r3(z)], rot: [0, 180, 0], color: '#2b2f38' });
      o.push({ model: 'chair', pos: [r3(x), 0, r3(z)], rot: [0, 180, 0], color: '#2b2f38' });
    }
  }
  // Ön truss: profil + fresnel
  o.push(...trussRun(-4.5, 4.5, TY, TZ));
  for (const x of [-3.6, -1.2, 1.2, 3.6]) o.push(hang('profile-led', x, TY, TZ, [62, 0, 0]));
  for (const x of [-2.4, 0, 2.4]) o.push(hang('fresnel-led', x, TY, TZ, [55, 0, 0]));
  // Arka duvar renk boyama
  for (const x of [-7, -5, 5, 7]) o.push(standOn('par-led-rgbw', x, 0, -6.6, [170, 0, 0]));
  // Tavan downlight + tavan hoparlörü
  for (const x of [-6, -2, 2, 6]) for (const z of [-2, 1.5, 5]) o.push(hang('downlight-3000', x, H, z));
  for (const x of [-4, 0, 4]) for (const z of [-1, 3]) o.push(hang('spk-ceiling-6', x, H, z, [90, 0, 0], { level: -3 }));
  // Kolon hoparlörler (sehpada)
  for (const [x, n, yaw] of [[-4.8, 'Sol', 8], [4.8, 'Sağ', -8]]) {
    o.push({ model: 'speaker-stand', pos: [x, 0, -4.6] });
    o.push({ model: 'spk-column', name: 'Kolon ' + n, pos: [x, 2.15, -4.6], rot: [0, yaw, 0] });
  }
  // FOH (arka)
  o.push({ model: 'table-rect', name: 'Reji Masası', pos: [6.5, 0, 5.8] });
  o.push({ model: 'mixer-console', pos: [6.2, 0.75, 5.8] });
  o.push({ model: 'dmx-controller', pos: [7.0, 0.75, 5.8] });
  o.push({ model: 'chair', pos: [6.5, 0, 6.5], rot: [0, 180, 0], color: '#2b2f38' });
  o.push({ model: 'amp-100v', name: '100V Amfi', pos: [8.6, 0, 6.6] });
  for (const x of [-5.9, 5.9]) o.push({ model: 'plant', pos: [x, 0, -5.5] });
  o.push({ model: 'door', name: 'Giriş', pos: [-7, 0, 6.95], size: [1.8, 2.4, 0.1] });
  return o;
}

function tplAcikAlan() {
  const o = [], TY = 5.2;
  o.push({ model: 'stage-2x1', name: 'Sahne', pos: [0, 0, -9.5], size: [8, 0.8, 4] });
  for (const [x, z] of [[-4.5, -7.4], [4.5, -7.4], [-4.5, -11.4], [4.5, -11.4]]) o.push({ model: 'truss-tower', pos: [x, 0, z], size: [0.3, 5.5, 0.3] });
  o.push(...trussRun(-4.5, 4.5, TY, -7.4), ...trussRun(-4.5, 4.5, TY, -11.4));
  o.push(...trussRun(-11.4, -7.4, TY, -4.5, 'z'), ...trussRun(-11.4, -7.4, TY, 4.5, 'z'));
  for (const x of [-3.3, -1.1, 1.1, 3.3]) o.push(hang('mh-wash', x, TY, -7.4));
  for (const x of [-2.2, 2.2]) o.push(hang('blinder-2', x, TY, -7.4, [-70, 0, 0]));
  for (const x of [-3.3, -1.1, 1.1, 3.3]) o.push(hang('mh-beam', x, TY, -11.4));
  for (const x of [-2.2, 0, 2.2]) o.push(hang('par-ip65-rgbw', x, TY, -11.4, [-25, 0, 0]));
  o.push(standOn('hazer', -3.2, 0.8, -11.1, [0, 0, 0]));
  o.push({ model: 'dancefloor', name: 'Dans Pisti', pos: [0, 0, -4.6], size: [8, 0.03, 5] });
  // Ses: sehpada 15" tepeler + 18" sub + gecikme hoparlörleri
  for (const [x, n, yaw] of [[-6, 'Sol', 10], [6, 'Sağ', -10]]) {
    o.push(standOn('spk-sub-18', x, 0, -7.4, [0, 0, 0], { name: 'Sub ' + n }));
    o.push({ model: 'speaker-stand', pos: [x, 0, -6.3] });
    o.push(standOn('spk-15-top', x, 1.55, -6.3, [0, yaw, 0], { name: 'Hoparlör ' + n }));
  }
  for (const [x, n, yaw] of [[-10.5, 'Sol', 6], [10.5, 'Sağ', -6]]) {
    o.push({ model: 'speaker-stand', pos: [x, 0, 3.0] });
    o.push(standOn('spk-12-top', x, 1.55, 3.0, [0, yaw, 0], { name: 'Gecikme ' + n, level: -4 }));
  }
  // Masalar
  for (const x of [-7.6, -3.6, 3.6, 7.6]) for (const z of [0.6, 4.6]) o.push(...roundTable(x, z));
  // Ağaçlar ve ağaç uplight'ları
  for (const z of [-6, 1, 7]) {
    o.push({ model: 'tree', pos: [-13, 0, z] });
    o.push({ model: 'tree', pos: [13, 0, z] });
    o.push(standOn('par-ip65-rgbw', -11.55, 0, z, [180, 0, -15]));
    o.push(standOn('par-ip65-rgbw', 11.55, 0, z, [180, 0, 15]));
  }
  // Ampul zincirleri ve direkleri
  for (const z of [-1.4, 2.6, 6.6]) {
    o.push({ model: 'festoon', pos: [0, 3.4, z] });
    o.push({ model: 'light-stand', pos: [-5.05, 0, z] });
    o.push({ model: 'light-stand', pos: [5.05, 0, z] });
  }
  // FOH, enerji, dekor
  o.push({ model: 'table-rect', name: 'Reji Masası', pos: [0, 0, 9.5] });
  o.push({ model: 'mixer-console', pos: [-0.3, 0.75, 9.5] });
  o.push({ model: 'dmx-controller', pos: [0.55, 0.75, 9.5] });
  o.push({ model: 'generator', name: 'Jeneratör', pos: [12.3, 0, 10.6] });
  o.push({ model: 'power-distro', name: 'Dağıtım Kutusu', pos: [5.5, 0, -11.6] });
  for (const x of [-1.2, 1.2]) o.push({ model: 'plant', pos: [x, 0, 7.8] });
  o.push({ model: 'person', name: 'Gelin', pos: [-0.35, 0, -4.6], rot: [0, 90, 0], color: '#f4f1ec' });
  o.push({ model: 'person', name: 'Damat', pos: [0.35, 0, -4.6], rot: [0, -90, 0], color: '#23252b' });
  o.push({ model: 'person', name: 'Sanatçı', pos: [0, 0.8, -9.0] });
  return o;
}

function tplKonser() {
  const o = [], TY = 9.7, SH = 1.5;
  const FRONT = -8.5, MID = -11.5, BACK = -14.5;
  o.push({ model: 'stage-2x1', name: 'Sahne', pos: [0, 0, -11.45], size: [16, SH, 7] });
  o.push({ model: 'led-screen', name: 'LED Ekran', pos: [0, SH + 0.5, -14.85], size: [10, 5, 0.1] });
  o.push({ model: 'stage-stairs', name: 'Merdiven', pos: [8.5, 0, -12.5], rot: [0, 90, 0], size: [1.6, SH, 1] });
  // Zemin destekli truss gridi (4 kule, 3 hat, 2 yan)
  for (const [x, z] of [[-9, FRONT], [9, FRONT], [-9, BACK], [9, BACK]]) o.push({ model: 'truss-tower', pos: [x, 0, z], size: [0.3, 10, 0.3] });
  for (const z of [FRONT, MID, BACK]) o.push(...trussRun(-9, 9, TY, z));
  o.push(...trussRun(BACK, FRONT, TY, -9, 'z'), ...trussRun(BACK, FRONT, TY, 9, 'z'));
  // Ön hat: spot + blinder + lazer
  for (const x of [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5]) o.push(hang('mh-spot', x, TY, FRONT));
  for (const x of [-6, -3, 3, 6]) o.push(hang('blinder-4', x, TY, FRONT, [-60, 0, 0]));
  o.push(hang('laser-show', 0, TY, FRONT, [-80, 0, 0]));
  // Orta hat: büyük wash
  for (let i = 0; i < 8; i++) o.push(hang('mh-wash-37', -7.7 + i * 2.2, TY, MID));
  // Arka hat: beam + RGB flaş + lazer
  for (let i = 0; i < 10; i++) o.push(hang('mh-beam', -7.65 + i * 1.7, TY, BACK));
  for (const x of [-6.8, -3.4, 3.4, 6.8]) o.push(hang('strobe-rgb', x, TY, BACK, [-45, 0, 0]));
  for (const x of [-8.4, 8.4]) o.push(hang('laser-rgb', x, TY, BACK, [-80, 0, 0]));
  // Sahne zemini: hibritler, sahne önü piksel barlar, hazer
  for (const x of [-7, -4.2, -1.4, 1.4, 4.2, 7]) o.push(standOn('mh-hybrid', x, SH, -13.6, [180, 0, 0]));
  for (let i = 0; i < 8; i++) o.push(standOn('pixel-bar', -7 + i * 2, SH, -8.15, [150, 0, 0]));
  for (const x of [-6.5, 6.5]) o.push(standOn('hazer', x, SH, -14.4, [0, 0, 0]));
  // Ses: ana line array'ler, yan (out-fill) diziler, sub hattı, ön dolgu, monitörler
  o.push({ model: 'spk-la-212', name: 'Ana Dizi Sol', pos: [-11, 10.5, FRONT], rot: [2, 5, 0], boxes: 12, splay: 3, level: 0 });
  o.push({ model: 'spk-la-212', name: 'Ana Dizi Sağ', pos: [11, 10.5, FRONT], rot: [2, -5, 0], boxes: 12, splay: 3, level: 0 });
  o.push({ model: 'spk-la-210', name: 'Yan Dizi Sol', pos: [-14.5, 10, -7.5], rot: [3, -15, 0], boxes: 8, splay: 4, level: -3 });
  o.push({ model: 'spk-la-210', name: 'Yan Dizi Sağ', pos: [14.5, 10, -7.5], rot: [3, 15, 0], boxes: 8, splay: 4, level: -3 });
  for (let i = 0; i < 8; i++) o.push(standOn('spk-sub-2x18', -10.5 + i * 3, 0, -7.2, [0, 0, 0]));
  for (const x of [-7.5, -1.5, 1.5, 7.5]) o.push(standOn('spk-8-top', x, 0.6, -7.2, [-5, 0, 0], { level: -10 }));
  for (const x of [-6, -3.5, -1, 1, 3.5, 6]) o.push(standOn('spk-monitor-15', x, SH, -9.0, [-40, 180, 0], { level: -6 }));
  // Sahnedeki grup
  for (const [x, z, n] of [[-3, -11, 'Gitar'], [0, -10, 'Vokal'], [3, -11, 'Bas'], [0, -12.6, 'Davul']]) o.push({ model: 'person', name: n, pos: [x, SH, z] });
  // Seyirci
  for (let i = 0; i < 12; i++) {
    const x = -8 + (i % 6) * 3.2 + (i > 5 ? 1.6 : 0), z = -4.5 + Math.floor(i / 6) * 2.5 + (i % 2) * 0.6;
    o.push({ model: 'person', pos: [r3(x), 0, r3(z)], rot: [0, 180, 0] });
  }
  // FOH
  o.push({ model: 'stage-2x1', name: 'FOH Platformu', pos: [0, 0, 8.5], size: [6, 0.3, 4] });
  o.push({ model: 'table-rect', name: 'FOH Masası', pos: [0, 0.3, 8.0], size: [3, 0.75, 0.8] });
  o.push({ model: 'mixer-console', pos: [-0.7, 1.05, 8.0] });
  o.push({ model: 'dmx-controller', pos: [0.65, 1.05, 8.0] });
  o.push({ model: 'followspot', pos: [-2.4, 1.8, 9.6], rot: [93, -6, 0] });
  o.push({ model: 'followspot', pos: [2.4, 1.8, 9.6], rot: [93, 6, 0] });
  o.push({ model: 'power-distro-125', name: 'Ana Pano Sol', pos: [-16.5, 0, -14] });
  o.push({ model: 'power-distro-125', name: 'Ana Pano Sağ', pos: [16.5, 0, -14] });
  return o;
}

export const AREA_TEMPLATES = [
  {
    id: 'bos', name: 'Boş salon',
    desc: 'Boş bir salon (20 × 14 × 6 m); kendi tasarımınızı sıfırdan kurun.',
    area: { width: 20, depth: 14, height: 6, floor: 'parke', wallColor: '#3a3d45', walls: true, ceiling: false, outdoor: false },
    objects: [],
  },
  {
    id: 'dugun-salonu', name: 'Düğün salonu',
    desc: '24 × 16 × 6 m salon: sahne + LED ekran, truss üzerinde 8 hareketli kafa ve wash parlar, 12 duvar uplight, lazer, blinder, line array ses sistemi ve 12 yuvarlak masa.',
    area: { width: 24, depth: 16, height: 6, floor: 'parke', wallColor: '#4a3f3a', walls: true, ceiling: false, outdoor: false },
    objects: tplDugun(),
  },
  {
    id: 'restoran', name: 'Restoran',
    desc: '18 × 12 × 3,2 m restoran: tavan downlight ve 100 V tavan hoparlörleri, duvar boyayıcılar, bar ve canlı müzik köşesi.',
    area: { width: 18, depth: 12, height: 3.2, floor: 'parke', wallColor: '#6e5a4a', walls: true, ceiling: true, outdoor: false },
    objects: tplRestoran(),
  },
  {
    id: 'kulup', name: 'Kulüp / Disko',
    desc: '16 × 14 × 5 m kulüp: LED pist üstünde truss karesi, beam ve wash kafalar, lazerler, flaşlar, piksel barlar ve güçlü sub sistemi.',
    area: { width: 16, depth: 14, height: 5, floor: 'siyah', wallColor: '#15151b', walls: true, ceiling: false, outdoor: false },
    objects: tplKulup(),
  },
  {
    id: 'konferans', name: 'Konferans salonu',
    desc: '20 × 14 × 4,5 m toplantı salonu: kürsü ve panel masası, projeksiyon, ön truss\'ta profil ve fresnel, kolon ve tavan hoparlörleri.',
    area: { width: 20, depth: 14, height: 4.5, floor: 'hali', wallColor: '#cfc8bc', walls: true, ceiling: true, outdoor: false },
    objects: tplKonferans(),
  },
  {
    id: 'acik-alan', name: 'Açık alan / Bahçe',
    desc: '30 × 24 m bahçe düğünü: kuleli truss sahne, sehpada hoparlörler ve gecikme hatları, ağaç uplight\'ları, ampul zincirleri, jeneratör.',
    area: { width: 30, depth: 24, height: 10, floor: 'cim', wallColor: '#3a3d45', walls: false, ceiling: false, outdoor: true },
    objects: tplAcikAlan(),
  },
  {
    id: 'konser-sahne', name: 'Konser sahnesi',
    desc: '36 × 30 m arena: 16 × 7 m sahne, truss gridi, 12\'şer kabin ana line array, 8 sub, 30+ hareketli kafa, blinder, lazer ve FOH.',
    area: { width: 36, depth: 30, height: 14, floor: 'beton', wallColor: '#1b1d23', walls: true, ceiling: false, outdoor: false },
    objects: tplKonser(),
  },
];
