// Einstieg des Docker-Images: erst die Umgebung der Home-Assistant-App laden (falls vorhanden),
// dann den Server. config.ts liest die Umgebung beim Import, deshalb der dynamische Import.
import { loadAddonEnv } from "./addon.js";

await loadAddonEnv();
await import("./index.js");
