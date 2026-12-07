/**
 * Start als Home-Assistant-App: Optionen aus /data/options.json und MQTT-Zugang vom Supervisor
 * werden zu Umgebungsvariablen, bevor config.ts sie liest. Außerhalb von Home Assistant
 * (kein SUPERVISOR_TOKEN) passiert nichts.
 */
import { readFile } from "node:fs/promises";

/** Optionen der App, wie in homeassistant/regalblick/config.yaml beschrieben */
export interface AddonOptions {
  admin_password?: string;
  public_url?: string;
  mqtt_url?: string;
  mqtt_username?: string;
  mqtt_password?: string;
  display_width?: number;
  display_height?: number;
  /** kommt aus einer Liste, daher als Text */
  display_rotate?: number | string;
}

/** Antwort von http://supervisor/services/mqtt (data) */
export interface MqttService {
  host: string;
  port: number;
  ssl?: boolean;
  username?: string;
  password?: string;
}

/** Adresse des Ingress-Proxys von Home Assistant; nur er darf ohne Passwort an die Oberfläche. */
export const INGRESS_PROXY_IP = "172.30.32.2";
const OPTIONS_FILE = "/data/options.json";
const SUPERVISOR = "http://supervisor";

/**
 * Umgebungsvariablen aus Optionen und MQTT-Dienst. Eigene MQTT-Angaben in den Optionen
 * gehen vor dem Broker, den Home Assistant kennt (meist das Mosquitto-Add-on).
 */
export function addonEnv(options: AddonOptions, mqtt?: MqttService, detectedPublicUrl?: string): Record<string, string> {
  const env: Record<string, string> = { DATA_DIR: "/data", PORT: "8080", INGRESS_PROXY_IP };
  const set = (key: string, value: string | number | undefined) => {
    if (value !== undefined && value !== "") env[key] = String(value);
  };
  set("ADMIN_PASSWORD", options.admin_password);
  set("PUBLIC_URL", options.public_url || detectedPublicUrl);
  set("DISPLAY_WIDTH", options.display_width);
  set("DISPLAY_HEIGHT", options.display_height);
  set("DISPLAY_ROTATE", options.display_rotate);
  if (options.mqtt_url) {
    set("MQTT_URL", options.mqtt_url);
    set("MQTT_USERNAME", options.mqtt_username);
    set("MQTT_PASSWORD", options.mqtt_password);
  } else if (mqtt?.host) {
    set("MQTT_URL", `${mqtt.ssl ? "mqtts" : "mqtt"}://${mqtt.host}:${mqtt.port}`);
    set("MQTT_USERNAME", mqtt.username);
    set("MQTT_PASSWORD", mqtt.password);
  }
  return env;
}

/** Fragt den Supervisor; Fehler sind kein Abbruch, die App läuft dann ohne die Angabe. */
async function supervisor<T>(path: string, token: string): Promise<T | undefined> {
  try {
    const res = await fetch(`${SUPERVISOR}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return undefined;
    return ((await res.json()) as { data?: T }).data;
  } catch {
    return undefined;
  }
}

interface NetworkInfo {
  interfaces?: { primary?: boolean; ipv4?: { address?: string[] } }[];
}

interface AddonInfo {
  network?: Record<string, number | null> | null;
}

/** Adresse, unter der Displays den Server im Heimnetz erreichen: IP des Hosts und freigegebener Port. */
async function detectPublicUrl(token: string): Promise<string | undefined> {
  const [network, self] = await Promise.all([
    supervisor<NetworkInfo>("/network/info", token),
    supervisor<AddonInfo>("/addons/self/info", token),
  ]);
  const iface = network?.interfaces?.find((i) => i.primary && i.ipv4?.address?.length) ?? network?.interfaces?.find((i) => i.ipv4?.address?.length);
  const ip = iface?.ipv4?.address?.[0]?.split("/")[0];
  const port = self?.network?.["8080/tcp"];
  return ip && port ? `http://${ip}:${port}` : undefined;
}

/** Setzt die Umgebung für den Start als App; liefert false außerhalb von Home Assistant. */
export async function loadAddonEnv(env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const token = env.SUPERVISOR_TOKEN;
  if (!token) return false;
  let options: AddonOptions;
  try {
    options = JSON.parse(await readFile(OPTIONS_FILE, "utf8")) as AddonOptions;
  } catch {
    return false;
  }
  const mqtt = options.mqtt_url ? undefined : await supervisor<MqttService>("/services/mqtt", token);
  const publicUrl = options.public_url ? undefined : await detectPublicUrl(token);
  Object.assign(env, addonEnv(options, mqtt, publicUrl));
  console.log(
    `[app] Home Assistant: MQTT ${env.MQTT_URL ? "über " + (options.mqtt_url ? "eigene Angabe" : "den Broker von Home Assistant") : "aus"}, ` +
      `Adresse für Displays ${env.PUBLIC_URL ?? "unbekannt (Option public_url setzen)"}`,
  );
  return true;
}
