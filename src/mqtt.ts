import { createHash, randomBytes } from "node:crypto";
import mqtt, { type MqttClient } from "mqtt";
import { config } from "./config.js";
import { defaultTarget, imageKey, targetFor } from "./render.js";
import { DEFAULT_GROUP_ID, itemLabel, parseRotation, store, type Display, type Group } from "./store.js";

const { baseTopic: base, discoveryPrefix, deviceId, deviceName } = config.mqtt;

const AVAILABILITY = `${base}/status`;
const NONE_OPTION = "–";
const ROTATION_OPTIONS: [label: string, value: Display["rotation"]][] = [
  ["Vom Gerät", "device"],
  ["0°", 0],
  ["90°", 90],
  ["180°", 180],
  ["270°", 270],
];

/**
 * Ein HA-Gerät: eine Gruppe oder ein Display.
 * Die Standardgruppe behält die Topics und IDs aus Version 0.0.0 (regalblick/state, select.regalblick_cover …).
 */
interface Scope {
  /** identifiers des HA-Geräts und Knoten im Discovery-Topic */
  node: string;
  name: string;
  /** Basis für state, cmd/… und image_url */
  topic: string;
  /** Präfix für unique_id */
  unique: string;
  /** Präfix für default_entity_id, nur a–z, 0–9 und _ */
  entity: string;
  viaDevice?: string;
}

const entityPart = (id: string) => id.replace(/-/g, "_");

function groupScope(g: Group): Scope {
  if (g.id === DEFAULT_GROUP_ID) {
    return { node: deviceId, name: deviceName, topic: base, unique: deviceId, entity: deviceId };
  }
  const node = `${deviceId}_group_${g.id}`;
  return {
    node,
    name: `${deviceName} ${g.name}`,
    topic: `${base}/group/${g.id}`,
    unique: node,
    entity: `${deviceId}_${entityPart(g.id)}`,
    viaDevice: deviceId,
  };
}

function displayScope(d: Display): Scope {
  const node = `${deviceId}_display_${d.id}`;
  return {
    node,
    name: `${deviceName} ${d.name}`,
    topic: `${base}/display/${d.id}`,
    unique: node,
    entity: `${deviceId}_${entityPart(d.id)}`,
    viaDevice: deviceId,
  };
}

/** Eindeutige Anzeigenamen für Select-Entitäten (HA braucht eindeutige Optionen). */
function uniqueLabels<T>(items: readonly T[], label: (item: T) => string): { label: string; item: T }[] {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const base = label(item).slice(0, 200);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { label: n > 1 ? `${base} (${n})` : base, item };
  });
}

// Cover behalten ihre bisherigen Namen (Titel – Autor:in); Zitate und „Gerade gelesen“ bekommen eigene
const coverOptions = (g: Group) => uniqueLabels(store.groupCovers(g), (c) => itemLabel(c, store.getCover(c.bookId ?? "")));
const groupOptions = () => uniqueLabels(store.groups, (g) => g.name);

type EntityList = [component: string, objectId: string, payload: Record<string, unknown>][];

const json = (field: string) => `{{ value_json.${field} }}`;
const orNone = (field: string) => `{{ value_json.${field} if value_json.${field} is not none else none }}`;

function groupEntities(g: Group, s: Scope): EntityList {
  const state = `${s.topic}/state`;
  const cmd = (name: string) => `${s.topic}/cmd/${name}`;
  const options = coverOptions(g).map((o) => o.label);
  const list: EntityList = [
    [
      "select",
      "cover",
      {
        name: "Aktuelles Cover",
        icon: "mdi:book-open-page-variant",
        state_topic: state,
        value_template: json("current_label"),
        command_topic: cmd("select"),
        options: options.length ? options : [NONE_OPTION],
      },
    ],
    ["button", "next", { name: "Nächstes Cover", icon: "mdi:skip-next", command_topic: cmd("next") }],
    ["button", "previous", { name: "Vorheriges Cover", icon: "mdi:skip-previous", command_topic: cmd("previous") }],
    [
      "switch",
      "paused",
      {
        name: "Rotation pausiert",
        icon: "mdi:pause-circle-outline",
        state_topic: state,
        value_template: json("paused"),
        command_topic: cmd("paused"),
      },
    ],
    [
      "switch",
      "shuffle",
      {
        name: "Zufällige Reihenfolge",
        icon: "mdi:shuffle-variant",
        entity_category: "config",
        state_topic: state,
        value_template: json("shuffle"),
        command_topic: cmd("shuffle"),
      },
    ],
    [
      "switch",
      "caption",
      {
        name: "Titel einblenden",
        icon: "mdi:format-title",
        entity_category: "config",
        state_topic: state,
        value_template: json("caption"),
        command_topic: cmd("caption"),
      },
    ],
    [
      "number",
      "interval",
      {
        name: "Wechselintervall",
        icon: "mdi:timer-outline",
        entity_category: "config",
        state_topic: state,
        value_template: json("interval"),
        command_topic: cmd("interval"),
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
        state_topic: state,
        value_template: "{{ value_json.next_change if value_json.next_change else none }}",
      },
    ],
    [
      "sensor",
      "cover_count",
      { name: "Anzahl Cover", icon: "mdi:bookshelf", state_topic: state, value_template: json("cover_count") },
    ],
  ];
  if (config.publicUrl) {
    list.push(["image", "preview", { name: "Vorschau", url_topic: `${s.topic}/image_url`, content_type: "image/png" }]);
  }
  return list;
}

function displayEntities(_d: Display, s: Scope): EntityList {
  const state = `${s.topic}/state`;
  const cmd = (name: string) => `${s.topic}/cmd/${name}`;
  const list: EntityList = [
    [
      "sensor",
      "battery",
      {
        name: "Akku",
        device_class: "battery",
        unit_of_measurement: "%",
        state_class: "measurement",
        state_topic: state,
        value_template: orNone("battery"),
      },
    ],
    [
      "sensor",
      "last_seen",
      {
        name: "Zuletzt gesehen",
        device_class: "timestamp",
        state_topic: state,
        value_template: "{{ value_json.last_seen if value_json.last_seen else none }}",
      },
    ],
    [
      "select",
      "group",
      {
        name: "Gruppe",
        icon: "mdi:bookshelf",
        state_topic: state,
        value_template: json("group_label"),
        command_topic: cmd("group"),
        options: groupOptions().map((o) => o.label),
      },
    ],
    [
      "select",
      "rotation",
      {
        name: "Drehung",
        icon: "mdi:phone-rotate-landscape",
        entity_category: "config",
        state_topic: state,
        value_template: json("rotation_label"),
        command_topic: cmd("rotation"),
        options: ROTATION_OPTIONS.map(([label]) => label),
      },
    ],
  ];
  if (config.publicUrl) {
    list.push(["image", "screen", { name: "Bild", url_topic: `${s.topic}/image_url`, content_type: "image/png" }]);
  }
  return list;
}

/** Alle Discovery-Konfigurationen: Topic → Payload */
function discoveryConfigs(): Map<string, string> {
  const out = new Map<string, string>();
  const add = (s: Scope, entities: EntityList) => {
    const device = {
      identifiers: [s.node],
      name: s.name,
      manufacturer: "Regalblick",
      model: s.viaDevice ? (s.topic.includes("/display/") ? "Display" : "Cover-Gruppe") : "Cover-Display",
      ...(s.viaDevice ? { via_device: s.viaDevice } : {}),
      ...(config.publicUrl ? { configuration_url: config.publicUrl } : {}),
    };
    for (const [component, objectId, payload] of entities) {
      out.set(
        `${discoveryPrefix}/${component}/${s.node}/${objectId}/config`,
        JSON.stringify({
          ...payload,
          device,
          availability_topic: AVAILABILITY,
          unique_id: `${s.unique}_${objectId}`,
          // Stabile Entity-IDs, z. B. select.regalblick_cover oder sensor.regalblick_wohnzimmer_battery
          default_entity_id: `${component}.${s.entity}_${objectId}`,
        }),
      );
    }
  };
  for (const g of store.groups) add(groupScope(g), groupEntities(g, groupScope(g)));
  for (const d of store.displays) add(displayScope(d), displayEntities(d, displayScope(d)));
  return out;
}

const shortHash = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 12);

/** Alle Status-Topics (retained): Topic → Payload */
function stateMessages(): Map<string, string> {
  const out = new Map<string, string>();
  for (const g of store.groups) {
    const s = groupScope(g);
    const current = store.current(g);
    out.set(
      `${s.topic}/state`,
      JSON.stringify({
        current_label: coverOptions(g).find((o) => o.item.id === current?.id)?.label ?? NONE_OPTION,
        current_id: current?.id ?? null,
        paused: g.settings.paused ? "ON" : "OFF",
        shuffle: g.settings.shuffle ? "ON" : "OFF",
        caption: g.settings.showCaption ? "ON" : "OFF",
        interval: g.settings.intervalMinutes,
        next_change: store.nextChangeAt(g)?.toISOString() ?? null,
        cover_count: store.groupCovers(g).length,
      }),
    );
    if (config.publicUrl) {
      // Neuer Query-Parameter → HA lädt die Vorschau neu
      out.set(`${s.topic}/image_url`, `${config.publicUrl}/group/${g.id}/preview.png?v=${shortHash(imageKey(g, defaultTarget))}`);
    }
  }
  const groupLabels = groupOptions();
  for (const d of store.displays) {
    const s = displayScope(d);
    const group = store.groupOf(d.id);
    out.set(
      `${s.topic}/state`,
      JSON.stringify({
        battery: d.battery ?? null,
        last_seen: d.lastSeen ?? null,
        group_id: group.id,
        group_label: groupLabels.find((o) => o.item.id === group.id)?.label ?? group.name,
        rotation: d.rotation,
        rotation_label: ROTATION_OPTIONS.find(([, v]) => v === d.rotation)?.[0] ?? "Vom Gerät",
      }),
    );
    if (config.publicUrl) {
      const key = imageKey(group, targetFor(d, "png"));
      out.set(`${s.topic}/image_url`, `${config.publicUrl}/display/${d.id}/image.png?preview=1&v=${shortHash(key)}`);
    }
  }
  return out;
}

let client: MqttClient | undefined;
let sentDiscovery = new Map<string, string>();
let sentState = new Map<string, string>();

/**
 * Sendet geänderte Nachrichten (retained) und leert Topics, die es nicht mehr gibt –
 * so verschwinden gelöschte Gruppen und Displays auch aus HA.
 */
function sync(previous: Map<string, string>, next: Map<string, string>, force: boolean): void {
  for (const [topic, payload] of next) {
    if (force || previous.get(topic) !== payload) client!.publish(topic, payload, { retain: true });
  }
  for (const topic of previous.keys()) {
    if (!next.has(topic)) client!.publish(topic, "", { retain: true });
  }
}

function publishAll(force = false): void {
  if (!client) return;
  const discovery = discoveryConfigs();
  sync(sentDiscovery, discovery, force);
  sentDiscovery = discovery;
  const state = stateMessages();
  sync(sentState, state, force);
  sentState = state;
}

const onOff = (payload: string) => payload.trim().toUpperCase() === "ON";

async function groupCommand(g: Group, name: string, payload: string): Promise<void> {
  switch (name) {
    case "next":
      return store.step(g.id, 1);
    case "previous":
      return store.step(g.id, -1);
    case "select": {
      const match = coverOptions(g).find((o) => o.label === payload);
      if (match) await store.setCurrent(g.id, match.item.id);
      return;
    }
    case "paused":
      await store.updateGroup(g.id, { paused: onOff(payload) });
      return;
    case "shuffle":
      await store.updateGroup(g.id, { shuffle: onOff(payload) });
      return;
    case "caption":
      await store.updateGroup(g.id, { showCaption: onOff(payload) });
      return;
    case "interval":
      await store.updateGroup(g.id, { intervalMinutes: Number(payload) });
      return;
    default:
      console.warn(`[mqtt] Unbekannter Befehl für Gruppe ${g.id}: ${name}`);
  }
}

async function displayCommand(d: Display, name: string, payload: string): Promise<void> {
  switch (name) {
    case "group": {
      const match = groupOptions().find((o) => o.label === payload);
      if (match) await store.updateDisplay(d.id, { groupId: match.item.id });
      return;
    }
    case "rotation": {
      const match = ROTATION_OPTIONS.find(([label]) => label === payload);
      const value = match ? match[1] : parseRotation(payload.replace("°", ""));
      if (value !== undefined) await store.updateDisplay(d.id, { rotation: value });
      return;
    }
    default:
      console.warn(`[mqtt] Unbekannter Befehl für Display ${d.id}: ${name}`);
  }
}

async function handleCommand(topic: string, message: Buffer): Promise<void> {
  const payload = message.toString();
  const parts = topic.slice(base.length + 1).split("/");
  // cmd/<name> | group/<id>/cmd/<name> | display/<id>/cmd/<name>
  if (parts.length === 2 && parts[0] === "cmd") return groupCommand(store.defaultGroup, parts[1]!, payload);
  if (parts.length === 4 && parts[2] === "cmd") {
    if (parts[0] === "group") {
      const g = store.getGroup(parts[1]!);
      if (g) return groupCommand(g, parts[3]!, payload);
    } else if (parts[0] === "display") {
      const d = store.getDisplay(parts[1]!);
      if (d) return displayCommand(d, parts[3]!, payload);
    }
  }
  console.warn(`[mqtt] Unbekanntes Topic: ${topic}`);
}

export function startMqtt(): void {
  if (!config.mqtt.url) {
    console.log("[mqtt] MQTT_URL nicht gesetzt – Home-Assistant-Anbindung deaktiviert.");
    return;
  }

  client = mqtt.connect(config.mqtt.url, {
    username: config.mqtt.username,
    password: config.mqtt.password,
    clientId: `${deviceId}-${randomBytes(3).toString("hex")}`,
    will: { topic: AVAILABILITY, payload: Buffer.from("offline"), retain: true, qos: 1 },
    reconnectPeriod: 5000,
  });

  client.on("connect", () => {
    console.log(`[mqtt] Verbunden mit ${config.mqtt.url}`);
    client!.publish(AVAILABILITY, "online", { retain: true, qos: 1 });
    client!.subscribe([`${base}/cmd/#`, `${base}/group/+/cmd/#`, `${base}/display/+/cmd/#`]);
    // HA neu gestartet → Discovery erneut senden
    client!.subscribe(`${discoveryPrefix}/status`);
    publishAll(true);
  });

  client.on("message", (topic, message) => {
    if (topic === `${discoveryPrefix}/status`) {
      if (message.toString() === "online") publishAll(true);
      return;
    }
    handleCommand(topic, message).catch((err) => console.error("[mqtt] Fehler bei Befehl", topic, err));
  });

  client.on("error", (err) => console.error("[mqtt]", err.message));

  const update = () => {
    try {
      publishAll();
    } catch (err) {
      console.error("[mqtt]", err);
    }
  };
  store.on("change", update);
  store.on("display", update);
}

export async function stopMqtt(): Promise<void> {
  if (!client) return;
  client.publish(AVAILABILITY, "offline", { retain: true, qos: 1 });
  await client.endAsync();
}
