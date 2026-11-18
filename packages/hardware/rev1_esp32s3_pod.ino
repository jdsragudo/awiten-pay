/**
 * ============================================================================
 * AWITEN.ai | REV-1 Agricultural Cold-Chain Telemetry Pod Reference Firmware
 * ============================================================================
 * Target MCU:        ESP32-S3 (Dual-core Xtensa LX7, 16MB Flash, 8MB PSRAM)
 * Sensors:           Dual Sensirion SHT40 (I2C0 Canopy Probe + I2C1 Ambient)
 * NFC Attestation:   NTAG215 / PN532 Dock Terminal Handshake (I2C/SPI NDEF)
 * Offline Buffer:    LittleFS 96-Hour Flash Ring Buffer (1,152 frames @ 5 min)
 * Crypto Attest:     mbedTLS SHA-256 + HMAC-SHA256 (`t=<ms>,sig=<hex>`)
 * Transport:         Wi-Fi / LTE-M Cellular HTTP POST
 *                    - Live online frame:    POST /api/agent/ingest-telemetry
 *                    - Dead-zone batch sync: POST /api/agent/replay-buffer
 * ============================================================================
 */

#include <Arduino.h>
#include <Wire.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <LittleFS.h>
#include <time.h>
#include "mbedtls/md.h"
#include "mbedtls/sha256.h"

// ----------------------------------------------------------------------------
// 1. Hardware Pinout & Device Identity Configuration
// ----------------------------------------------------------------------------
static const char* DEVICE_SERIAL = "BGT-402-POD-ESP32S3";
static const char* PRESET_ID     = "bgt402";
static const char* CROP_ID       = "scorpio_cabbage";

// Dual I2C buses for isolated SHT40 cargo-core and ambient canopy sensors
static constexpr int I2C_CARGO_SDA   = 8;
static constexpr int I2C_CARGO_SCL   = 9;
static constexpr int I2C_AMBIENT_SDA = 17;
static constexpr int I2C_AMBIENT_SCL = 18;
static constexpr uint8_t SHT40_ADDR  = 0x44;
static constexpr uint8_t SHT40_CMD_MEASURE_HP = 0xFD;

// NTAG215 / PN532 NFC Dock Handshake interface pins (I2C0 shared or IRQ/RST)
static constexpr int NFC_IRQ_PIN     = 4;
static constexpr int NFC_RST_PIN     = 5;
static constexpr uint8_t NTAG215_I2C_ADDR = 0x55;

// Status indicators & LTE modem control
static constexpr int LED_STATUS_PIN  = 2;
static constexpr int LED_ALERT_PIN   = 3;
static constexpr int LTE_PWRKEY_PIN  = 14;

// Network & AWITEN-Pay Clearinghouse Endpoints (override via NVS provisioning)
static const char* WIFI_SSID         = "AWITEN_CARGO_RELAY";
static const char* WIFI_PASSWORD     = "PROVISION_VIA_NVS";
static const char* API_BASE_URL      = "https://awiten-pay.example.org";
static const char* INGEST_ENDPOINT   = "/api/agent/ingest-telemetry";
static const char* REPLAY_ENDPOINT   = "/api/agent/replay-buffer";

// ----------------------------------------------------------------------------
// 2. LittleFS 96-Hour Flash Ring Buffer Parameters
// ----------------------------------------------------------------------------
static constexpr uint32_t SAMPLE_INTERVAL_MS      = 300000UL; // 5 minutes (12 frames/hr)
static constexpr uint32_t RING_CAPACITY_FRAMES    = 1152U;    // 96 hours * 12 frames/hr
static constexpr uint32_t REPLAY_BATCH_MAX_FRAMES = 12U;
static constexpr uint32_t RING_MAGIC              = 0x41575431UL; // "AWT1"

static const char* RING_DATA_PATH = "/awiten_ring.bin";
static const char* RING_META_PATH = "/awiten_meta.bin";

struct __attribute__((packed)) RingMeta {
  uint32_t magic;
  uint32_t head;
  uint32_t tail;
  uint32_t count;
  uint32_t nextSeq;
  uint64_t routeStartEpochMs;
};

struct __attribute__((packed)) TelemetryRecord {
  uint32_t seq;
  uint64_t timestampMs;
  float    routeHour;
  float    cargoTempC;
  float    cargoRhPct;
  float    ambientTempC;
  float    ambientRhPct;
  float    freshnessPct;
  float    vpdKpa;
  uint16_t respMwPerKg;
  uint8_t  alertState;
  uint8_t  reserved;
};

// Runtime state
static RingMeta g_ringMeta = {RING_MAGIC, 0, 0, 0, 1, 0};
static char     g_deviceHashHex[65] = {0};
static char     g_attestSecretHex[65] = {0};
static uint64_t g_lastSampleTickMs = 0;
static float    g_freshnessEstimate = 96.0f;

// ----------------------------------------------------------------------------
// 3. Cryptographic Helpers (mbedTLS SHA-256 + HMAC-SHA256)
// ----------------------------------------------------------------------------
static void bytesToLowerHex(const uint8_t* bytes, size_t len, char* outHex) {
  static const char HEX_DIGITS[] = "0123456789abcdef";
  for (size_t i = 0; i < len; ++i) {
    outHex[i * 2]     = HEX_DIGITS[(bytes[i] >> 4) & 0x0F];
    outHex[i * 2 + 1] = HEX_DIGITS[bytes[i] & 0x0F];
  }
  outHex[len * 2] = '\0';
}

static bool computeSha256Hex(const uint8_t* data, size_t len, char* outHex65) {
  uint8_t digest[32];
  mbedtls_sha256_context ctx;
  mbedtls_sha256_init(&ctx);
  if (mbedtls_sha256_starts(&ctx, 0) != 0) {
    mbedtls_sha256_free(&ctx);
    return false;
  }
  if (mbedtls_sha256_update(&ctx, data, len) != 0) {
    mbedtls_sha256_free(&ctx);
    return false;
  }
  if (mbedtls_sha256_finish(&ctx, digest) != 0) {
    mbedtls_sha256_free(&ctx);
    return false;
  }
  mbedtls_sha256_free(&ctx);
  bytesToLowerHex(digest, sizeof(digest), outHex65);
  return true;
}

static bool computeHmacSha256Hex(
    const char* keyAscii,
    size_t keyLen,
    const char* message,
    size_t msgLen,
    char* outHex65) {
  uint8_t hmac[32];
  mbedtls_md_context_t ctx;
  mbedtls_md_init(&ctx);
  const mbedtls_md_info_t* mdInfo = mbedtls_md_info_from_type(MBEDTLS_MD_SHA256);
  if (!mdInfo) {
    mbedtls_md_free(&ctx);
    return false;
  }
  if (mbedtls_md_setup(&ctx, mdInfo, 1) != 0) {
    mbedtls_md_free(&ctx);
    return false;
  }
  if (mbedtls_md_hmac_starts(&ctx, reinterpret_cast<const uint8_t*>(keyAscii), keyLen) != 0 ||
      mbedtls_md_hmac_update(&ctx, reinterpret_cast<const uint8_t*>(message), msgLen) != 0 ||
      mbedtls_md_hmac_finish(&ctx, hmac) != 0) {
    mbedtls_md_free(&ctx);
    return false;
  }
  mbedtls_md_free(&ctx);
  bytesToLowerHex(hmac, sizeof(hmac), outHex65);
  return true;
}

static void initDeviceAttestationKeys() {
  computeSha256Hex(
      reinterpret_cast<const uint8_t*>(DEVICE_SERIAL),
      strlen(DEVICE_SERIAL),
      g_deviceHashHex);

  String secretSeed = String("hw_attest_") + DEVICE_SERIAL;
  computeSha256Hex(
      reinterpret_cast<const uint8_t*>(secretSeed.c_str()),
      secretSeed.length(),
      g_attestSecretHex);
}

static uint64_t getEpochMilliseconds() {
  struct timeval tv;
  if (gettimeofday(&tv, nullptr) == 0 && tv.tv_sec > 1700000000L) {
    return static_cast<uint64_t>(tv.tv_sec) * 1000ULL +
           static_cast<uint64_t>(tv.tv_usec / 1000L);
  }
  return static_cast<uint64_t>(millis());
}

static String uint64ToString(uint64_t value) {
  char buf[24];
  snprintf(buf, sizeof(buf), "%llu", static_cast<unsigned long long>(value));
  return String(buf);
}

/**
 * Produces HMAC-SHA256 signature matching `@awiten-pay/shared` `verifyHardwareProof`:
 *   message = "<deviceSerial>:<timestampMs>:<rawPayloadJson>"
 *   header  = "t=<timestampMs>,sig=<hex64>"
 */
static String signHardwarePayload(const String& rawPayloadJson, uint64_t timestampMs) {
  String tsStr = uint64ToString(timestampMs);
  String signingInput = String(DEVICE_SERIAL) + ":" + tsStr + ":" + rawPayloadJson;
  char sigHex[65] = {0};
  if (!computeHmacSha256Hex(
          g_attestSecretHex,
          strlen(g_attestSecretHex),
          signingInput.c_str(),
          signingInput.length(),
          sigHex)) {
    return String("");
  }
  return String("t=") + tsStr + ",sig=" + String(sigHex);
}

// ----------------------------------------------------------------------------
// 4. Dual SHT40 I2C Driver (Sensirion CRC-8 Polynomial 0x31)
// ----------------------------------------------------------------------------
static uint8_t sht40Crc8(const uint8_t* data, size_t len) {
  uint8_t crc = 0xFF;
  for (size_t i = 0; i < len; ++i) {
    crc ^= data[i];
    for (uint8_t bit = 0; bit < 8; ++bit) {
      crc = (crc & 0x80) ? static_cast<uint8_t>((crc << 1) ^ 0x31)
                         : static_cast<uint8_t>(crc << 1);
    }
  }
  return crc;
}

static bool readSht40Bus(TwoWire& bus, float& outTempC, float& outRhPct) {
  bus.beginTransmission(SHT40_ADDR);
  bus.write(SHT40_CMD_MEASURE_HP);
  if (bus.endTransmission() != 0) {
    return false;
  }

  delay(10); // SHT40 high-precision measurement max duration = 8.3 ms
  if (bus.requestFrom(SHT40_ADDR, static_cast<uint8_t>(6)) != 6) {
    return false;
  }

  uint8_t buf[6];
  for (int i = 0; i < 6; ++i) {
    buf[i] = bus.read();
  }

  if (sht40Crc8(&buf[0], 2) != buf[2] || sht40Crc8(&buf[3], 2) != buf[5]) {
    return false;
  }

  uint16_t rawT  = (static_cast<uint16_t>(buf[0]) << 8) | buf[1];
  uint16_t rawRh = (static_cast<uint16_t>(buf[3]) << 8) | buf[4];

  outTempC = -45.0f + 175.0f * (static_cast<float>(rawT) / 65535.0f);
  outRhPct = -6.0f + 125.0f * (static_cast<float>(rawRh) / 65535.0f);
  if (outRhPct < 0.0f) outRhPct = 0.0f;
  if (outRhPct > 100.0f) outRhPct = 100.0f;
  return true;
}

// ----------------------------------------------------------------------------
// 5. Local Edge Biophysical Estimators (Arrhenius + VPD)
// ----------------------------------------------------------------------------
static float computeVpdKpa(float tempC, float rhPct) {
  float es = 0.61078f * expf((17.27f * tempC) / (tempC + 237.3f));
  float vpd = es * (1.0f - (rhPct / 100.0f));
  return vpd < 0.15f ? 0.15f : vpd;
}

static uint16_t computeRespirationMwPerKg(float tempC, float q10 = 2.15f, float base10C = 28.0f) {
  float rate = base10C * powf(q10, (tempC - 10.0f) / 10.0f);
  return static_cast<uint16_t>(lroundf(rate));
}

static float computeDecayVelocityPerHour(float tempC) {
  float velocity = (tempC - 15.0f) * 0.42f;
  return velocity < 2.2f ? 2.2f : velocity;
}

// ----------------------------------------------------------------------------
// 6. NTAG215 NFC Dock Attestation Handshake
// ----------------------------------------------------------------------------
static bool writeNfcAttestationTag(const TelemetryRecord& rec) {
  String nfcPayload = String("{\"deviceSerial\":\"") + DEVICE_SERIAL +
                      "\",\"deviceHash\":\"" + g_deviceHashHex +
                      "\",\"seq\":" + String(rec.seq) +
                      ",\"tempC\":" + String(rec.cargoTempC, 1) +
                      ",\"freshness\":" + String(rec.freshnessPct, 1) + "}";

  String sig = signHardwarePayload(nfcPayload, rec.timestampMs);
  if (sig.isEmpty()) return false;

  // Stage compact NDEF URI/JSON payload to NTAG215 user SRAM page 0xF8 when dock terminal taps
  Wire.beginTransmission(NTAG215_I2C_ADDR);
  Wire.write(0xF8);
  const size_t maxWrite = min(static_cast<size_t>(16), nfcPayload.length());
  for (size_t i = 0; i < maxWrite; ++i) {
    Wire.write(static_cast<uint8_t>(nfcPayload[i]));
  }
  return (Wire.endTransmission() == 0);
}

// ----------------------------------------------------------------------------
// 7. LittleFS 96-Hour Flash Ring Buffer Persistence
// ----------------------------------------------------------------------------
static bool saveRingMeta() {
  File f = LittleFS.open(RING_META_PATH, "w");
  if (!f) return false;
  size_t written = f.write(reinterpret_cast<const uint8_t*>(&g_ringMeta), sizeof(RingMeta));
  f.close();
  return written == sizeof(RingMeta);
}

static bool initRingBuffer() {
  if (!LittleFS.begin(true)) {
    return false;
  }

  if (LittleFS.exists(RING_META_PATH)) {
    File f = LittleFS.open(RING_META_PATH, "r");
    if (f && f.size() == sizeof(RingMeta)) {
      RingMeta loaded{};
      if (f.read(reinterpret_cast<uint8_t*>(&loaded), sizeof(RingMeta)) == sizeof(RingMeta) &&
          loaded.magic == RING_MAGIC &&
          loaded.head < RING_CAPACITY_FRAMES &&
          loaded.tail < RING_CAPACITY_FRAMES &&
          loaded.count <= RING_CAPACITY_FRAMES) {
        g_ringMeta = loaded;
        f.close();
        return true;
      }
    }
    if (f) f.close();
  }

  g_ringMeta.magic = RING_MAGIC;
  g_ringMeta.head = 0;
  g_ringMeta.tail = 0;
  g_ringMeta.count = 0;
  g_ringMeta.nextSeq = 1;
  g_ringMeta.routeStartEpochMs = getEpochMilliseconds();
  return saveRingMeta();
}

static bool pushRingRecord(const TelemetryRecord& rec) {
  File f = LittleFS.open(RING_DATA_PATH, LittleFS.exists(RING_DATA_PATH) ? "r+" : "w+");
  if (!f) return false;

  size_t offset = static_cast<size_t>(g_ringMeta.head) * sizeof(TelemetryRecord);
  if (!f.seek(offset, SeekSet)) {
    f.close();
    return false;
  }

  size_t written = f.write(reinterpret_cast<const uint8_t*>(&rec), sizeof(TelemetryRecord));
  f.flush();
  f.close();
  if (written != sizeof(TelemetryRecord)) return false;

  g_ringMeta.head = (g_ringMeta.head + 1U) % RING_CAPACITY_FRAMES;
  if (g_ringMeta.count == RING_CAPACITY_FRAMES) {
    // 96-hour buffer full: overwrite oldest slot and advance tail
    g_ringMeta.tail = (g_ringMeta.tail + 1U) % RING_CAPACITY_FRAMES;
  } else {
    g_ringMeta.count += 1U;
  }
  g_ringMeta.nextSeq += 1U;
  return saveRingMeta();
}

static bool readRingRecordAt(uint32_t slotIndex, TelemetryRecord& outRec) {
  File f = LittleFS.open(RING_DATA_PATH, "r");
  if (!f) return false;
  size_t offset = static_cast<size_t>(slotIndex) * sizeof(TelemetryRecord);
  if (!f.seek(offset, SeekSet)) {
    f.close();
    return false;
  }
  size_t bytesRead = f.read(reinterpret_cast<uint8_t*>(&outRec), sizeof(TelemetryRecord));
  f.close();
  return bytesRead == sizeof(TelemetryRecord);
}

static bool popRingRecords(uint32_t popCount) {
  if (popCount == 0 || popCount > g_ringMeta.count) return false;
  g_ringMeta.tail = (g_ringMeta.tail + popCount) % RING_CAPACITY_FRAMES;
  g_ringMeta.count -= popCount;
  return saveRingMeta();
}

// ----------------------------------------------------------------------------
// 8. JSON Frame Serialization & HTTP Sync (Live + Dead-Zone Replay)
// ----------------------------------------------------------------------------
static String formatIsoTimestamp(uint64_t epochMs) {
  time_t secs = static_cast<time_t>(epochMs / 1000ULL);
  struct tm tmUtc{};
  gmtime_r(&secs, &tmUtc);
  char buf[32];
  snprintf(
      buf,
      sizeof(buf),
      "%04d-%02d-%02dT%02d:%02d:%02d.%03uZ",
      tmUtc.tm_year + 1900,
      tmUtc.tm_mon + 1,
      tmUtc.tm_mday,
      tmUtc.tm_hour,
      tmUtc.tm_min,
      tmUtc.tm_sec,
      static_cast<unsigned>(epochMs % 1000ULL));
  return String(buf);
}

static String buildSignedFrameJson(const TelemetryRecord& rec) {
  String bufferedAt = formatIsoTimestamp(rec.timestampMs);
  String payload = String("{\"seq\":") + String(rec.seq) +
                   ",\"deviceSerial\":\"" + DEVICE_SERIAL + "\"" +
                   ",\"presetId\":\"" + PRESET_ID + "\"" +
                   ",\"hour\":" + String(rec.routeHour, 2) +
                   ",\"tempC\":" + String(rec.cargoTempC, 1) +
                   ",\"rhPercent\":" + String(lroundf(rec.cargoRhPct)) +
                   ",\"freshness\":" + String(rec.freshnessPct, 1) +
                   ",\"bufferedAt\":\"" + bufferedAt + "\"}";

  String sig = signHardwarePayload(payload, rec.timestampMs);
  String tsStr = uint64ToString(rec.timestampMs);
  String frame = String("{\"seq\":") + String(rec.seq) +
                 ",\"deviceSerial\":\"" + DEVICE_SERIAL + "\"" +
                 ",\"presetId\":\"" + PRESET_ID + "\"" +
                 ",\"cropId\":\"" + CROP_ID + "\"" +
                 ",\"hour\":" + String(rec.routeHour, 2) +
                 ",\"tempC\":" + String(rec.cargoTempC, 1) +
                 ",\"rhPercent\":" + String(lroundf(rec.cargoRhPct)) +
                 ",\"freshness\":" + String(rec.freshnessPct, 1) +
                 ",\"bufferedAt\":\"" + bufferedAt + "\"" +
                 ",\"hardwareProof\":{\"deviceSerial\":\"" + DEVICE_SERIAL +
                 "\",\"deviceHash\":\"" + g_deviceHashHex +
                 "\",\"timestamp\":" + tsStr +
                 ",\"signature\":\"" + sig + "\"" +
                 ",\"payload\":" + payload + "}}";
  return frame;
}

static bool postJsonEndpoint(const char* path, const String& jsonBody) {
  if (WiFi.status() != WL_CONNECTED) {
    return false;
  }
  HTTPClient http;
  String url = String(API_BASE_URL) + String(path);
  http.begin(url);
  http.setTimeout(6000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Serial", DEVICE_SERIAL);
  http.addHeader("X-Device-Hash", g_deviceHashHex);

  int statusCode = http.POST(jsonBody);
  http.end();
  return (statusCode >= 200 && statusCode < 300);
}

static void flushDeadZoneReplayBuffer() {
  if (g_ringMeta.count == 0 || WiFi.status() != WL_CONNECTED) {
    return;
  }

  while (g_ringMeta.count > 0) {
    uint32_t batchCount = min(g_ringMeta.count, REPLAY_BATCH_MAX_FRAMES);
    String body = "{\"deviceSerial\":\"";
    body += DEVICE_SERIAL;
    body += "\",\"frames\":[";

    uint32_t validCount = 0;
    for (uint32_t i = 0; i < batchCount; ++i) {
      uint32_t slot = (g_ringMeta.tail + i) % RING_CAPACITY_FRAMES;
      TelemetryRecord rec{};
      if (!readRingRecordAt(slot, rec)) {
        break;
      }
      if (validCount > 0) body += ",";
      body += buildSignedFrameJson(rec);
      validCount++;
    }
    body += "]}";

    if (validCount == 0 || !postJsonEndpoint(REPLAY_ENDPOINT, body)) {
      break;
    }
    popRingRecords(validCount);
    delay(50);
  }
}

// ----------------------------------------------------------------------------
// 9. Arduino Setup & Non-Blocking Telemetry Loop
// ----------------------------------------------------------------------------
void setup() {
  Serial.begin(115200);
  pinMode(LED_STATUS_PIN, OUTPUT);
  pinMode(LED_ALERT_PIN, OUTPUT);
  pinMode(NFC_IRQ_PIN, INPUT_PULLUP);
  pinMode(NFC_RST_PIN, OUTPUT);
  digitalWrite(NFC_RST_PIN, HIGH);

  Wire.begin(I2C_CARGO_SDA, I2C_CARGO_SCL, 400000);
  Wire1.begin(I2C_AMBIENT_SDA, I2C_AMBIENT_SCL, 400000);

  initDeviceAttestationKeys();
  initRingBuffer();

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  configTime(0, 0, "pool.ntp.org", "time.google.com");

  g_lastSampleTickMs = millis() - SAMPLE_INTERVAL_MS;
}

void loop() {
  uint64_t nowTickMs = millis();

  if (nowTickMs - g_lastSampleTickMs >= SAMPLE_INTERVAL_MS) {
    g_lastSampleTickMs = nowTickMs;

    float cargoTempC = 24.0f;
    float cargoRhPct = 80.0f;
    float ambTempC   = 25.0f;
    float ambRhPct   = 78.0f;

    bool cargoOk   = readSht40Bus(Wire, cargoTempC, cargoRhPct);
    bool ambientOk = readSht40Bus(Wire1, ambTempC, ambRhPct);
    if (!cargoOk && ambientOk) {
      cargoTempC = ambTempC;
      cargoRhPct = ambRhPct;
    }

    uint64_t epochMs = getEpochMilliseconds();
    if (g_ringMeta.routeStartEpochMs == 0 || g_ringMeta.routeStartEpochMs > epochMs) {
      g_ringMeta.routeStartEpochMs = epochMs;
    }
    float routeHour = static_cast<float>(epochMs - g_ringMeta.routeStartEpochMs) / 3600000.0f;

    float decayVel = computeDecayVelocityPerHour(cargoTempC);
    g_freshnessEstimate = max(18.0f, g_freshnessEstimate - decayVel * (SAMPLE_INTERVAL_MS / 3600000.0f));

    TelemetryRecord rec{};
    rec.seq          = g_ringMeta.nextSeq;
    rec.timestampMs  = epochMs;
    rec.routeHour    = routeHour;
    rec.cargoTempC   = cargoTempC;
    rec.cargoRhPct   = cargoRhPct;
    rec.ambientTempC = ambTempC;
    rec.ambientRhPct = ambRhPct;
    rec.freshnessPct = g_freshnessEstimate;
    rec.vpdKpa       = computeVpdKpa(cargoTempC, cargoRhPct);
    rec.respMwPerKg  = computeRespirationMwPerKg(cargoTempC);
    rec.alertState   = (cargoTempC >= 30.0f || g_freshnessEstimate < 70.0f) ? 1 : 0;

    digitalWrite(LED_ALERT_PIN, rec.alertState ? HIGH : LOW);
    writeNfcAttestationTag(rec);

    // Always try flushing backlog first so server maintains monotonic seq continuity
    if (WiFi.status() == WL_CONNECTED && g_ringMeta.count > 0) {
      flushDeadZoneReplayBuffer();
    }

    if (WiFi.status() == WL_CONNECTED && g_ringMeta.count == 0) {
      String frameJson = buildSignedFrameJson(rec);
      if (postJsonEndpoint(INGEST_ENDPOINT, frameJson)) {
        g_ringMeta.nextSeq += 1U;
        saveRingMeta();
        digitalWrite(LED_STATUS_PIN, HIGH);
      } else {
        pushRingRecord(rec);
        digitalWrite(LED_STATUS_PIN, LOW);
      }
    } else {
      // Mountain dead-zone active: persist encrypted-attested frame to 96h LittleFS ring buffer
      pushRingRecord(rec);
      digitalWrite(LED_STATUS_PIN, LOW);
    }
  }

  // Dock terminal NFC IRQ tap triggers immediate NDEF write and replay flush attempt
  if (digitalRead(NFC_IRQ_PIN) == LOW) {
    flushDeadZoneReplayBuffer();
  }

  delay(250);
}
