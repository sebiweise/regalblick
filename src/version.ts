/** Version und Installationsart für Fußzeile und Fehlermeldungen. */
import { existsSync, readFileSync } from "node:fs";
import { config } from "./config.js";

/** Aus package.json; liegt im Image unter /app, neben dist/ wie neben src/. */
export const version: string = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version;

export type Installation = "Home-Assistant-App" | "Docker" | "Node.js";

/** Die App setzt INGRESS_PROXY_IP (src/addon.ts); Docker legt /.dockerenv an. */
export const installation: Installation = config.ingressProxyIp ? "Home-Assistant-App" : existsSync("/.dockerenv") ? "Docker" : "Node.js";
