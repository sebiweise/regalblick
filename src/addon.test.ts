import { describe, expect, it } from "vitest";
import { addonEnv, INGRESS_PROXY_IP, loadAddonEnv } from "./addon.js";

describe("addonEnv", () => {
  it("nimmt den MQTT-Broker von Home Assistant, wenn keiner eingetragen ist", () => {
    expect(addonEnv({}, { host: "core-mosquitto", port: 1883, username: "addons", password: "geheim" })).toEqual({
      DATA_DIR: "/data",
      PORT: "8080",
      INGRESS_PROXY_IP,
      MQTT_URL: "mqtt://core-mosquitto:1883",
      MQTT_USERNAME: "addons",
      MQTT_PASSWORD: "geheim",
    });
    expect(addonEnv({}, { host: "broker", port: 8883, ssl: true }).MQTT_URL).toBe("mqtts://broker:8883");
  });

  it("bevorzugt eigene MQTT-Angaben und übernimmt die übrigen Optionen", () => {
    const env = addonEnv(
      { mqtt_url: "mqtt://example.test:1883", mqtt_username: "rb", admin_password: "pw", display_width: 758, display_rotate: 90 },
      { host: "core-mosquitto", port: 1883 },
      "http://192.0.2.10:8080",
    );
    expect(env).toMatchObject({
      MQTT_URL: "mqtt://example.test:1883",
      MQTT_USERNAME: "rb",
      ADMIN_PASSWORD: "pw",
      DISPLAY_WIDTH: "758",
      DISPLAY_ROTATE: "90",
      PUBLIC_URL: "http://192.0.2.10:8080",
    });
    expect(env.MQTT_PASSWORD).toBeUndefined();
  });

  it("lässt leere Optionen weg und nimmt public_url vor der erkannten Adresse", () => {
    const env = addonEnv({ admin_password: "", public_url: "http://regal.example:8080" }, undefined, "http://192.0.2.10:8080");
    expect(env.ADMIN_PASSWORD).toBeUndefined();
    expect(env.MQTT_URL).toBeUndefined();
    expect(env.PUBLIC_URL).toBe("http://regal.example:8080");
  });
});

describe("loadAddonEnv", () => {
  it("tut außerhalb von Home Assistant nichts", async () => {
    const env: NodeJS.ProcessEnv = { PORT: "9000" };
    expect(await loadAddonEnv(env)).toBe(false);
    expect(env).toEqual({ PORT: "9000" });
  });
});

describe("dropPrivileges", () => {
  it("tut nichts, wenn der Prozess nicht als root läuft", async () => {
    const { dropPrivileges } = await import("./addon.js");
    if (process.getuid?.() === 0) return;
    expect(await dropPrivileges()).toBe(false);
  });
});
