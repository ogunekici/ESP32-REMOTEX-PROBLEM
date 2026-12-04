# SahneKontrol — ESP32 ile Işık Show Programlayıcı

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
