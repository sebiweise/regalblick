import path from "node:path";
import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

const port = z.coerce
  .number({ error: "muss eine Zahl sein" })
  .int("muss eine ganze Zahl sein")
  .min(1, "mindestens 1")
  .max(65535, "höchstens 65535");
const size = z.coerce
  .number({ error: "muss eine Zahl sein" })
  .int("muss eine ganze Zahl sein")
  .min(64, "mindestens 64")
  .max(4096, "höchstens 4096");

/**
 * Alle Umgebungsvariablen, beim Start mit zod geprüft (t3-env). Fehlt etwas oder passt ein Wert nicht,
 * bricht der Server mit einer Liste der falschen Variablen ab, statt still mit Standardwerten zu laufen.
 * Leere Werte (`MQTT_URL=`) gelten als nicht gesetzt.
 */
export const env = createEnv({
  server: {
    PORT: port.default(8080),
    DATA_DIR: z.string().default("./data"),
    /** Öffentliche Basis-URL, unter der HA den Server erreicht (für die Bildvorschau). */
    PUBLIC_URL: z.url({ protocol: /^https?$/, error: "muss eine http(s)-Adresse sein" }).optional(),
    /** Optionales Passwort für Web-UI und API (Basic Auth, Benutzer beliebig). Bild-Endpunkte für Displays bleiben offen. */
    ADMIN_PASSWORD: z.string().optional(),
    /** IP eines Proxys, der selbst anmeldet (Ingress von Home Assistant); Anfragen von dort brauchen kein Passwort. */
    INGRESS_PROXY_IP: z.ipv4({ error: "muss eine IPv4-Adresse sein" }).optional(),

    // Kindle Paperwhite 11. Gen (6,8"): 1236 × 1648
    DISPLAY_WIDTH: size.default(1236),
    DISPLAY_HEIGHT: size.default(1648),
    /** Standard-Drehung für Displays, die keine melden und keine fest eingestellt haben. */
    DISPLAY_ROTATE: z.coerce
      .number()
      .pipe(z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)], { error: "muss 0, 90, 180 oder 270 sein" }))
      .default(0),

    MQTT_URL: z.url({ protocol: /^(mqtts?|wss?)$/, error: "braucht ein Schema: mqtt, mqtts, ws oder wss (z. B. mqtt://192.168.1.20:1883)" }).optional(),
    MQTT_USERNAME: z.string().optional(),
    MQTT_PASSWORD: z.string().optional(),
    MQTT_DISCOVERY_PREFIX: z.string().default("homeassistant"),
    MQTT_BASE_TOPIC: z.string().regex(/^[^#+]+$/, "darf kein # oder + enthalten").default("regalblick"),
    MQTT_DEVICE_ID: z.string().regex(/^[a-zA-Z0-9_-]+$/, "nur Buchstaben, Ziffern, _ und -").default("regalblick"),
    MQTT_DEVICE_NAME: z.string().default("Regalblick"),
  },
  runtimeEnv: process.env,
  emptyStringAsUndefined: true,
  onValidationError: (issues) => {
    const lines = issues.map((i) => `  ${i.path?.map(String).join(".") ?? "?"}: ${i.message}`);
    console.error(`Ungültige Umgebungsvariablen:\n${lines.join("\n")}\nSiehe .env.example und README.`);
    // Sauber beenden statt Stacktrace; Docker und HA zeigen die Meldung oben im Log
    process.exit(1);
  },
});

export const config = {
  port: env.PORT,
  dataDir: path.resolve(env.DATA_DIR),
  publicUrl: (env.PUBLIC_URL ?? "").replace(/\/$/, ""),
  adminPassword: env.ADMIN_PASSWORD ?? "",
  ingressProxyIp: env.INGRESS_PROXY_IP,

  display: {
    width: env.DISPLAY_WIDTH,
    height: env.DISPLAY_HEIGHT,
    rotate: env.DISPLAY_ROTATE,
  },

  mqtt: {
    url: env.MQTT_URL ?? "",
    username: env.MQTT_USERNAME,
    password: env.MQTT_PASSWORD,
    discoveryPrefix: env.MQTT_DISCOVERY_PREFIX,
    baseTopic: env.MQTT_BASE_TOPIC,
    deviceId: env.MQTT_DEVICE_ID,
    deviceName: env.MQTT_DEVICE_NAME,
  },
} as const;
