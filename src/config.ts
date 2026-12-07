import path from "node:path";

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
}

export const config = {
  port: int("PORT", 8080),
  dataDir: path.resolve(process.env.DATA_DIR ?? "./data"),
  /** Öffentliche Basis-URL, unter der HA den Server erreicht (für die Bildvorschau). */
  publicUrl: (process.env.PUBLIC_URL ?? "").replace(/\/$/, ""),
  /** Optionales Passwort für Web-UI und API (Basic Auth, Benutzer beliebig). Bild-Endpunkte für Displays bleiben offen. */
  adminPassword: process.env.ADMIN_PASSWORD ?? "",

  display: {
    // Kindle Paperwhite 11. Gen (6,8"): 1236 × 1648
    width: int("DISPLAY_WIDTH", 1236),
    height: int("DISPLAY_HEIGHT", 1648),
    /** Standard-Drehung (0, 90, 180, 270) für Displays, die keine melden und keine fest eingestellt haben. */
    rotate: int("DISPLAY_ROTATE", 0),
  },

  mqtt: {
    url: process.env.MQTT_URL ?? "",
    username: process.env.MQTT_USERNAME,
    password: process.env.MQTT_PASSWORD,
    discoveryPrefix: process.env.MQTT_DISCOVERY_PREFIX ?? "homeassistant",
    baseTopic: process.env.MQTT_BASE_TOPIC ?? "regalblick",
    deviceId: process.env.MQTT_DEVICE_ID ?? "regalblick",
    deviceName: process.env.MQTT_DEVICE_NAME ?? "Regalblick",
  },
} as const;
