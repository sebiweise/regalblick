import { createHash } from "node:crypto";
import mqtt, { type MqttClient } from "mqtt";
import { config } from "./config.js";
import { renderCurrent } from "./render.js";
import { store } from "./store.js";

const { baseTopic: base, discoveryPrefix, deviceId } = config.mqtt;

const T = {
  availability: `${base}/status`,
  state: `${base}/state`,
  imageUrl: `${base}/image_url`,
  cmd: (name: string) => `${base}/cmd/${name}`,
};

const NONE_OPTION = "–";

/** Eindeutige Anzeigenamen für die Select-Entität (HA braucht eindeutige Optionen). */
function coverOptions(): { label: string; id: string }[] {
  const seen = new Map<string, number>();
  return store.covers.map((c) => {
    let label = c.author ? `${c.title} – ${c.author}` : c.title;
    label = label.slice(0, 200);
    const n = (seen.get(label) ?? 0) + 1;
    seen.set(label, n);
    return { label: n > 1 ? `${label} (${n})` : label, id: c.id };
  });
}

function device() {
  return {
    identifiers: [deviceId],
    name: config.mqtt.deviceName,
    manufacturer: "Regalblick",
    model: "Kindle Cover-Display",
    ...(config.publicUrl ? { configuration_url: config.publicUrl } : {}),
  };
}

function entityConfigs(): [component: string, objectId: string, payload: Record<string, unknown>][] {
  const common = {
    device: device(),
    availability_topic: T.availability,
  };
  const options = coverOptions().map((o) => o.label);
  const json = (field: string) => `{{ value_json.${field} }}`;

  const list: [string, string, Record<string, unknown>][] = [
    [
      "select",
      "cover",
      {
        name: "Aktuelles Cover",
        icon: "mdi:book-open-page-variant",
        state_topic: T.state,
        value_template: json("current_label"),
        command_topic: T.cmd("select"),
        options: options.length ? options : [NONE_OPTION],
      },
    ],
    ["button", "next", { name: "Nächstes Cover", icon: "mdi:skip-next", command_topic: T.cmd("next") }],
    ["button", "previous", { name: "Vorheriges Cover", icon: "mdi:skip-previous", command_topic: T.cmd("previous") }],
    [
      "switch",
      "paused",
      {
        name: "Rotation pausiert",
        icon: "mdi:pause-circle-outline",
        state_topic: T.state,
        value_template: json("paused"),
        command_topic: T.cmd("paused"),
      },
    ],
    [
      "switch",
      "shuffle",
      {
        name: "Zufällige Reihenfolge",
        icon: "mdi:shuffle-variant",
        entity_category: "config",
        state_topic: T.state,
        value_template: json("shuffle"),
        command_topic: T.cmd("shuffle"),
      },
    ],
    [
      "switch",
      "caption",
      {
        name: "Titel einblenden",
        icon: "mdi:format-title",
        entity_category: "config",
        state_topic: T.state,
        value_template: json("caption"),
        command_topic: T.cmd("caption"),
      },
    ],
    [
      "number",
      "interval",
      {
        name: "Wechselintervall",
        icon: "mdi:timer-outline",
        entity_category: "config",
        state_topic: T.state,
        value_template: json("interval"),
        command_topic: T.cmd("interval"),
        min: 1,
        max: 1440,
        step: 1,
        mode: "box",
        unit_of_measurement: "min",
      },
    ],
    [
      "sensor",
      "next_change",
      {
        name: "Nächster Wechsel",
        device_class: "timestamp",
        state_topic: T.state,
        value_template: "{{ value_json.next_change if value_json.next_change else none }}",
      },
    ],
    [
      "sensor",
      "cover_count",
      {
        name: "Anzahl Cover",
        icon: "mdi:bookshelf",
        state_topic: T.state,
        value_template: json("cover_count"),
      },
    ],
    [
      "sensor",
      "kindle_battery",
      {
        name: "Kindle Akku",
        device_class: "battery",
        unit_of_measurement: "%",
        state_class: "measurement",
        state_topic: T.state,
        value_template: "{{ value_json.battery if value_json.battery is not none else none }}",
      },
    ],
    [
      "sensor",
      "kindle_last_seen",
      {
        name: "Kindle zuletzt gesehen",
        device_class: "timestamp",
        state_topic: T.state,
        value_template: "{{ value_json.last_seen if value_json.last_seen else none }}",
      },
    ],
  ];

  if (config.publicUrl) {
    list.push([
      "image",
      "preview",
      { name: "Vorschau", url_topic: T.imageUrl, content_type: "image/png" },
    ]);
  }

  return list.map(([component, objectId, payload]) => [
    component,
    objectId,
    {
      ...common,
      ...payload,
      unique_id: `${deviceId}_${objectId}`,
      // Stabile Entity-IDs, z. B. select.regalblick_cover
      default_entity_id: `${component}.${deviceId}_${objectId}`,
    },
  ]);
}

let client: MqttClient | undefined;
let lastOptionsKey = "";

function publishDiscovery(): void {
  if (!client) return;
  for (const [component, objectId, payload] of entityConfigs()) {
    client.publish(`${discoveryPrefix}/${component}/${deviceId}/${objectId}/config`, JSON.stringify(payload), {
      retain: true,
    });
  }
  lastOptionsKey = coverOptions().map((o) => o.label).join("\n");
}

async function publishState(): Promise<void> {
  if (!client) return;
  // Optionen geändert (Cover hinzugefügt/umbenannt/gelöscht) → Select-Config neu senden
  const optionsKey = coverOptions().map((o) => o.label).join("\n");
  if (optionsKey !== lastOptionsKey) publishDiscovery();

  const current = coverOptions().find((o) => o.id === store.current?.id);
  const { settings, kindle } = store;
  const payload = {
    current_label: current?.label ?? NONE_OPTION,
    current_id: store.current?.id ?? null,
    paused: settings.paused ? "ON" : "OFF",
    shuffle: settings.shuffle ? "ON" : "OFF",
    caption: settings.showCaption ? "ON" : "OFF",
    interval: settings.intervalMinutes,
    next_change: store.nextChangeAt?.toISOString() ?? null,
    cover_count: store.covers.length,
    battery: kindle.battery ?? null,
    last_seen: kindle.lastSeen ?? null,
  };
  client.publish(T.state, JSON.stringify(payload), { retain: true });

  if (config.publicUrl) {
    // Neuer Query-Parameter → HA lädt die Vorschau neu
    const { key } = await renderCurrent();
    const v = createHash("sha1").update(key).digest("hex").slice(0, 12);
    client.publish(T.imageUrl, `${config.publicUrl}/kindle.png?preview=1&v=${v}`, { retain: true });
  }
}

const onOff = (payload: string) => payload.trim().toUpperCase() === "ON";

async function handleCommand(topic: string, message: Buffer): Promise<void> {
  const name = topic.slice(T.cmd("").length);
  const payload = message.toString();
  switch (name) {
    case "next":
      return store.step(1);
    case "previous":
      return store.step(-1);
    case "select": {
      const match = coverOptions().find((o) => o.label === payload);
      if (match) await store.setCurrent(match.id);
      return;
    }
    case "paused":
      await store.updateSettings({ paused: onOff(payload) });
      return;
    case "shuffle":
      await store.updateSettings({ shuffle: onOff(payload) });
      return;
    case "caption":
      await store.updateSettings({ showCaption: onOff(payload) });
      return;
    case "interval":
      await store.updateSettings({ intervalMinutes: Number(payload) });
      return;
    default:
      console.warn(`[mqtt] Unbekannter Befehl: ${name}`);
  }
}

export function startMqtt(): void {
  if (!config.mqtt.url) {
    console.log("[mqtt] MQTT_URL nicht gesetzt – Home-Assistant-Anbindung deaktiviert.");
    return;
  }

  client = mqtt.connect(config.mqtt.url, {
    username: config.mqtt.username,
    password: config.mqtt.password,
    clientId: `${deviceId}-${Math.random().toString(16).slice(2, 8)}`,
    will: { topic: T.availability, payload: Buffer.from("offline"), retain: true, qos: 1 },
    reconnectPeriod: 5000,
  });

  client.on("connect", () => {
    console.log(`[mqtt] Verbunden mit ${config.mqtt.url}`);
    client!.publish(T.availability, "online", { retain: true, qos: 1 });
    client!.subscribe(`${T.cmd("")}#`);
    // HA neu gestartet → Discovery erneut senden
    client!.subscribe(`${discoveryPrefix}/status`);
    publishDiscovery();
    void publishState();
  });

  client.on("message", (topic, message) => {
    if (topic === `${discoveryPrefix}/status`) {
      if (message.toString() === "online") {
        publishDiscovery();
        void publishState();
      }
      return;
    }
    handleCommand(topic, message).catch((err) => console.error("[mqtt] Fehler bei Befehl", topic, err));
  });

  client.on("error", (err) => console.error("[mqtt]", err.message));

  store.on("change", () => void publishState().catch((err) => console.error("[mqtt]", err)));
  store.on("kindle", () => void publishState().catch((err) => console.error("[mqtt]", err)));
}

export async function stopMqtt(): Promise<void> {
  if (!client) return;
  client.publish(T.availability, "offline", { retain: true, qos: 1 });
  await client.endAsync();
}
