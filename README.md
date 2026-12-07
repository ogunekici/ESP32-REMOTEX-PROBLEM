# SahneKontrol 3D — Işık ve Ses Sistemi Tasarım Programı

**Kullanım:** `SahneKontrol3D/SahneKontrol3D.html` dosyasını bilgisayarınıza indirip **çift tıklayın** (Chrome / Edge).
Kurulum ve internet gerekmez; her şey tek dosyanın içindedir. Hiçbir cihaza (ESP32 vb.) bağlanmaz.

Ne yapar?
- **Alan:** düğün salonu, restoran, kulüp, konferans, açık alan / bahçe, konser sahnesi veya boş oda — ölçü, zemin, duvar, tavan ayarlı.
- **Model kütüphanesi (91 model):** LED par, hareketli kafa (beam / spot / wash), LED bar ve şerit, akülü uplight, blinder,
  strobe, lazer, hazer, mimari aydınlatma; line array, top, subwoofer, monitör, tavan / duvar / kolon hoparlörleri;
  truss, sahne, masa, sandalye, LED ekran, DJ kabini, mikser, amfi, dağıtım panosu… Kendi modellerinizi de ekleyebilirsiniz.
- **3D izleme:** ışınlar ve sis, zemindeki ışık havuzları, hareketli kafa hareketleri; hoparlör **kapsama alanları** ve
  zeminde **dB (SPL) ısı haritası**; perspektif / üst / ön / yan / **yürüyerek gezme** görünümleri; görüntü kaydetme.
- **Show programlama:** zaman çizelgesi, anahtar (keyframe) düzenleme, 10 efektli sihirbaz, **müzik senkronu**.
- **Malzeme & Güç:** malzeme listesi, toplam kW, 230 V tek faz / 400 V üç faz akım, önerilen sigorta, ağırlık,
  DMX adres tablosu, uyarılar; CSV (Excel) ve yazdırma.

Kısayollar ve ayrıntılı kılavuz programın içinde: **?** düğmesi veya `F1`.

Geliştiriciler için: kaynak kod `SahneKontrol3D/src/`, mimari `SahneKontrol3D/ARCHITECTURE.md`.
Derleme: `cd SahneKontrol3D && npm install && npm run build`.

---

## (Eski) SahneKontrol 2D + ESP32 sürümü

Aşağıdaki bölüm ilk 2D sürüm (`kontrol-paneli/`) ve ESP32 alıcı yazılımı (`esp32-firmware/`) içindir.


Elektrik/elektronik sektörü için hazırlanmış, zaman çizelgeli bir ışık ve röle show programı.
Bilgisayarda show'u programlarsınız, ESP32 bunu gerçek çıkışlara (LED, röle, DMX) uygular.

```
┌──────────────────────────┐   Wi-Fi / WebSocket   ┌──────────────────┐
│  kontrol-paneli          │  512 kanal, ~30 Hz    │  ESP32           │──► PWM LED / RGB şerit (MOSFET)
│  (tarayıcıda çalışır)    │ ───────────────────►  │  SahneKontrol.ino│──► Röleler (duman, kapı ışığı, kontaktör)
│  sahne önizleme + zaman  │                       │                  │──► MAX485 → DMX512 cihazlar
└──────────────────────────┘                       └──────────────────┘
```

## 1. Kontrol paneli (`kontrol-paneli/index.html`)

Kurulum gerektirmez: dosyayı Chrome / Edge / Firefox ile **çift tıklayarak açın**.

- **Patch:** RGB LED Par, RGBW LED şerit, dimmer (lamba), röle, hareketli kafa ekleyin. DMX adresleri otomatik verilir, çakışmalar kırmızı gösterilir.
- **Sahne önizleme:** Armatürleri üstten görünümde sürükleyip yerleştirin; ışık rengi, parlaklık ve hareketli kafa ışınları canlı görünür.
- **Zaman çizelgesi:** Oynatma kafasını istediğiniz saniyeye getirip kaydırıcıları oynatın → otomatik anahtar (keyframe) oluşur. Anahtarlar sürüklenebilir, geçişler *yumuşak* veya *anlık* olabilir.
- **Müzik senkronu:** MP3/WAV yükleyin, dalga formu görünür. BPM girerek vuruşlara yakalama yapın.
- **Efekt sihirbazı:** Kovalamaca, gökkuşağı, flaş, nefes, hareketli kafa taraması — tek tıkla.
- **Master / Karartma**, geri al (Ctrl+Z), dosyaya kaydet/aç, otomatik kayıt (tarayıcıda).

Kısayollar: `Boşluk` oynat · `K` anahtar ekle · `Del` anahtar sil · `B` karartma · `←/→` zamanda gezin.

## 2. ESP32 yazılımı (`esp32-firmware/SahneKontrol/SahneKontrol.ino`)

1. Arduino IDE → Kart: **ESP32 Dev Module**. Kütüphane Yöneticisi'nden **"WebSockets" (Markus Sattler)** kurun.
2. Dosyanın başındaki `WIFI_AG` / `WIFI_SIFRE` alanlarını doldurun.
3. `cikislar[]` tablosunu kendi bağlantınıza göre düzenleyin (DMX adresleri paneldekilerle aynı olmalı).
4. Yükleyin, Seri Monitör'de (115200) IP adresini görün. Panelde IP'yi (veya `sahne.local`) yazıp **Bağlan**'a basın.

Wi-Fi bulunamazsa ESP32 kendi ağını açar: **SahneKontrol / 12345678**, IP `192.168.4.1`.
Panelden 5 sn veri gelmezse tüm çıkışlar güvenlik için kapatılır (`KOPUNCA_KARART`).

### Çıkış türleri

| Tür         | Açıklama                                                     |
|-------------|--------------------------------------------------------------|
| `PWM_KANAL` | Tek kanal → tek pin, 12 bit PWM, gama düzeltmeli (dimmer)    |
| `RGB_PWM`   | Armatürün (parlaklık, R, G, B) kanalları → 3 pin             |
| `ROLE`      | Kanal ≥ 128 ise röle çeker. Düşük tetikli kartlar için `tersMantik = true` |

### Örnek bağlantı (paneldeki "Örnek" show ile uyumlu)

| Çıkış            | DMX kanal | ESP32 pin       |
|------------------|-----------|-----------------|
| Par 1 R/G/B      | 1–4       | GPIO 25 / 26 / 27 |
| Par 2 R/G/B      | 5–8       | GPIO 32 / 33 / 14 |
| Duman makinesi   | 34        | GPIO 18 (röle)  |
| Kapı ışığı       | 35        | GPIO 19 (röle)  |
| Salon lambası    | 36        | GPIO 4 (MOSFET) |
| DMX hattı        | 1–512     | GPIO 22 → MAX485 DI, GPIO 21 → DE+RE |

**Donanım notları**
- LED şeritleri **doğrudan pine bağlamayın**: logic-level N-MOSFET (ör. IRLZ44N) veya LED sürücü kullanın; ortak GND şart.
- 220 V yükler için optokuplörlü röle kartı kullanın, şebeke tarafını yalıtın, sigorta koyun.
- DMX hattının sonuna 120 Ω sonlandırma direnci takın; XLR: 1 = GND, 2 = Data−(B), 3 = Data+(A).
- Hareketli kafa, RGBW şerit gibi armatürleri DMX hattı üzerinden sürün (ESP32 tüm 512 kanalı DMX'e de basar).
