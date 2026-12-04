/*
  SahneKontrol — ESP32 Işık / Röle / DMX Alıcısı
  ------------------------------------------------
  Bilgisayardaki SahneKontrol paneli (kontrol-paneli/index.html) 512 kanallık
  DMX evrenini WebSocket (port 81) üzerinden saniyede ~30 kez gönderir.
  Bu yazılım gelen kanalları şunlara çevirir:
    - PWM çıkışları   (LED / MOSFET sürücü ile dimmer)
    - RGB PWM çıkışları (RGB LED şerit, parlaklık x renk)
    - Röle çıkışları  (kanal >= 128 ise AÇIK)
    - RS485 DMX512 hattı (MAX485 modülü ile gerçek DMX cihazlarına)

  Gerekli kütüphane (Arduino Kütüphane Yöneticisi):
    - "WebSockets" — Markus Sattler (links2004/arduinoWebSockets)
  Kart: ESP32 Dev Module (Arduino-ESP32 çekirdeği 2.x veya 3.x)
*/

#include <WiFi.h>
#include <ESPmDNS.h>
#include <WebSocketsServer.h>

// ===================== AYARLAR =====================
const char* WIFI_AG     = "WIFI_ADINIZ";     // Bağlanılacak Wi-Fi
const char* WIFI_SIFRE  = "WIFI_SIFRENIZ";
const char* AP_ADI      = "SahneKontrol";    // Wi-Fi bulunamazsa açılacak erişim noktası
const char* AP_SIFRE    = "12345678";        // en az 8 karakter (AP IP: 192.168.4.1)
const char* MDNS_ADI    = "sahne";           // panelde "sahne.local" yazılabilir

// --- DMX512 çıkışı (MAX485 / RS485 modülü) ---
#define DMX_AKTIF        1     // 0 = kapalı
#define DMX_TX_PIN       22    // MAX485 DI
#define DMX_YON_PIN      21    // MAX485 DE + RE (birlikte) — gönderim için HIGH
#define DMX_PERIYOT_MS   25    // ~40 Hz yenileme

// --- Bağlantı koparsa ---
#define ZAMAN_ASIMI_MS   5000  // bu süre veri gelmezse...
#define KOPUNCA_KARART   1     // 1 = tüm çıkışları kapat, 0 = son durumda kal

// --- PWM ---
#define PWM_FREKANS      5000
#define PWM_BIT          12    // 0..4095

// --- Çıkış tablosu ---
// Panelde verilen DMX adresleri ile aynı olmalı. Örnek tablo, paneldeki
// "Örnek" show'un patch'ine göre hazırlanmıştır.
enum Tur : uint8_t { PWM_KANAL, RGB_PWM, ROLE };

struct Cikis {
  Tur      tur;
  uint16_t kanal;      // DMX kanalı (1..512). RGB_PWM için armatürün başlangıç adresi (dim,r,g,b)
  int8_t   pin[3];     // PWM_KANAL/ROLE: pin[0]; RGB_PWM: R,G,B pinleri
  bool     tersMantik; // ROLE: düşük seviyede tetiklenen röle kartları için true
};

Cikis cikislar[] = {
  // tur      kanal  pinler          ters
  { RGB_PWM,  1,     {25, 26, 27},   false },  // Par 1  (kanal 1-4)
  { RGB_PWM,  5,     {32, 33, 14},   false },  // Par 2  (kanal 5-8)
  { ROLE,     34,    {18, -1, -1},   true  },  // Duman Makinesi
  { ROLE,     35,    {19, -1, -1},   true  },  // Kapı Işığı
  { PWM_KANAL,36,    { 4, -1, -1},   false },  // Salon Lamba (MOSFET/dimmer)
};
const int CIKIS_SAYISI = sizeof(cikislar) / sizeof(cikislar[0]);
// ===================================================

#define SURUM "1.0"

WebSocketsServer ws(81);
uint8_t  dmx[512];
uint32_t sonVeri = 0;
bool     yeniVeri = false;
bool     karartildi = false;
uint16_t gama[256];

#if ESP_ARDUINO_VERSION_MAJOR >= 3
  #define PWM_BAGLA(pin, kanal) ledcAttach((pin), PWM_FREKANS, PWM_BIT)
  #define PWM_YAZ(pin, kanal, d) ledcWrite((pin), (d))
#else
  #define PWM_BAGLA(pin, kanal) do { ledcSetup((kanal), PWM_FREKANS, PWM_BIT); ledcAttachPin((pin), (kanal)); } while (0)
  #define PWM_YAZ(pin, kanal, d) ledcWrite((kanal), (d))
#endif

// Her PWM pini için LEDC kanal numarası (çekirdek 2.x için)
int8_t ledcKanal[CIKIS_SAYISI][3];

void cikislariHazirla() {
  // Algılanan parlaklık doğrusal olsun diye gama tablosu (2.2)
  const float maks = (1 << PWM_BIT) - 1;
  for (int i = 0; i < 256; i++) gama[i] = (uint16_t)(powf(i / 255.0f, 2.2f) * maks + 0.5f);

  int sonraki = 0;
  for (int i = 0; i < CIKIS_SAYISI; i++) {
    Cikis& c = cikislar[i];
    for (int j = 0; j < 3; j++) ledcKanal[i][j] = -1;
    if (c.tur == ROLE) {
      pinMode(c.pin[0], OUTPUT);
      digitalWrite(c.pin[0], c.tersMantik ? HIGH : LOW);   // kapalı başla
    } else {
      int n = (c.tur == RGB_PWM) ? 3 : 1;
      for (int j = 0; j < n; j++) {
        if (c.pin[j] < 0) continue;
        if (sonraki >= 16) { Serial.println("UYARI: 16'dan fazla PWM pini kullanılamaz"); continue; }
        ledcKanal[i][j] = sonraki++;
        PWM_BAGLA(c.pin[j], ledcKanal[i][j]);
        PWM_YAZ(c.pin[j], ledcKanal[i][j], 0);
      }
    }
  }
}

inline uint8_t kanalOku(uint16_t k) { return (k >= 1 && k <= 512) ? dmx[k - 1] : 0; }

void cikislariGuncelle() {
  for (int i = 0; i < CIKIS_SAYISI; i++) {
    Cikis& c = cikislar[i];
    switch (c.tur) {
      case ROLE: {
        bool acik = kanalOku(c.kanal) >= 128;
        digitalWrite(c.pin[0], (acik ^ c.tersMantik) ? HIGH : LOW);
        break;
      }
      case PWM_KANAL:
        if (ledcKanal[i][0] >= 0) PWM_YAZ(c.pin[0], ledcKanal[i][0], gama[kanalOku(c.kanal)]);
        break;
      case RGB_PWM: {
        uint16_t dim = kanalOku(c.kanal);
        for (int j = 0; j < 3; j++) {
          if (ledcKanal[i][j] < 0) continue;
          uint8_t v = (uint8_t)((kanalOku(c.kanal + 1 + j) * dim + 127) / 255);
          PWM_YAZ(c.pin[j], ledcKanal[i][j], gama[v]);
        }
        break;
      }
    }
  }
}

#if DMX_AKTIF
void dmxHazirla() {
  pinMode(DMX_YON_PIN, OUTPUT);
  digitalWrite(DMX_YON_PIN, HIGH);
  Serial2.setTxBufferSize(1024);
  Serial2.begin(250000, SERIAL_8N2, -1, DMX_TX_PIN);
}
// BREAK + MAB: 90000 baud'da gönderilen 0 baytı ~100 µs düşük seviye (BREAK)
// ve ardından ~22 µs yüksek seviye (MAB) üretir.
void dmxGonder() {
  Serial2.flush();
  Serial2.updateBaudRate(90000);
  Serial2.write((uint8_t)0);
  Serial2.flush();
  Serial2.updateBaudRate(250000);
  Serial2.write((uint8_t)0);   // başlangıç kodu
  Serial2.write(dmx, 512);     // tampona yazılır, arka planda gönderilir
}
#endif

void bilgiGonder(uint8_t no) {
  char json[160];
  snprintf(json, sizeof(json),
           "{\"cihaz\":\"SahneKontrol ESP32\",\"surum\":\"%s\",\"cikis\":%d,\"dmx\":%d,\"ip\":\"%s\"}",
           SURUM, CIKIS_SAYISI, DMX_AKTIF,
           (WiFi.getMode() == WIFI_AP ? WiFi.softAPIP() : WiFi.localIP()).toString().c_str());
  ws.sendTXT(no, json);
}

void wsOlay(uint8_t no, WStype_t tip, uint8_t* veri, size_t uzunluk) {
  switch (tip) {
    case WStype_CONNECTED:
      Serial.printf("[%u] Panel bağlandı: %s\n", no, ws.remoteIP(no).toString().c_str());
      bilgiGonder(no);
      break;
    case WStype_DISCONNECTED:
      Serial.printf("[%u] Panel ayrıldı\n", no);
      break;
    case WStype_BIN:
      memcpy(dmx, veri, uzunluk > 512 ? 512 : uzunluk);
      sonVeri = millis();
      yeniVeri = true;
      break;
    case WStype_TEXT:
      if (uzunluk >= 4 && strncmp((const char*)veri, "info", 4) == 0) bilgiGonder(no);
      break;
    default: break;
  }
}

void wifiBaslat() {
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);   // düşük gecikme
  WiFi.begin(WIFI_AG, WIFI_SIFRE);
  Serial.printf("Wi-Fi'ye bağlanılıyor: %s ", WIFI_AG);
  uint32_t t = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t < 15000) { delay(300); Serial.print('.'); }
  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("\nBağlandı. IP: %s\n", WiFi.localIP().toString().c_str());
  } else {
    WiFi.disconnect(true);
    WiFi.mode(WIFI_AP);
    WiFi.softAP(AP_ADI, AP_SIFRE);
    Serial.printf("\nWi-Fi bulunamadı. Erişim noktası açıldı: %s  IP: %s\n",
                  AP_ADI, WiFi.softAPIP().toString().c_str());
  }
  if (MDNS.begin(MDNS_ADI)) {
    MDNS.addService("ws", "tcp", 81);
    Serial.printf("mDNS: %s.local\n", MDNS_ADI);
  }
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n=== SahneKontrol ESP32 v" SURUM " ===");
  memset(dmx, 0, sizeof(dmx));
  cikislariHazirla();
#if DMX_AKTIF
  dmxHazirla();
#endif
  wifiBaslat();
  ws.begin();
  ws.onEvent(wsOlay);
  Serial.println("WebSocket sunucusu port 81'de hazır.");
}

void loop() {
  ws.loop();
  uint32_t simdi = millis();

  if (yeniVeri) {
    yeniVeri = false;
    karartildi = false;
    cikislariGuncelle();
  }

#if KOPUNCA_KARART
  if (!karartildi && sonVeri != 0 && simdi - sonVeri > ZAMAN_ASIMI_MS) {
    memset(dmx, 0, sizeof(dmx));
    cikislariGuncelle();
    karartildi = true;
    Serial.println("Panelden veri gelmiyor — çıkışlar karartıldı.");
  }
#endif

#if DMX_AKTIF
  static uint32_t sonDmx = 0;
  if (simdi - sonDmx >= DMX_PERIYOT_MS) { sonDmx = simdi; dmxGonder(); }
#endif
}
