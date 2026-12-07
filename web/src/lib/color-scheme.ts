/** Darstellung: wie das System, hell oder dunkel. Gespeichert im Browser, nicht auf dem Server. */
import { useSyncExternalStore } from "react";

export type ColorScheme = "system" | "light" | "dark";
export const COLOR_SCHEMES: readonly ColorScheme[] = ["system", "light", "dark"];
export const COLOR_SCHEME_LABELS: Record<ColorScheme, string> = { system: "System", light: "Hell", dark: "Dunkel" };

const KEY = "regalblick.color-scheme";
const listeners = new Set<() => void>();

function stored(): ColorScheme {
  const value = localStorage.getItem(KEY);
  return value === "light" || value === "dark" ? value : "system";
}

/** Klasse an <html> setzen; index.css färbt danach. Vor dem ersten Rendern aufrufen (main.tsx). */
export function applyColorScheme(scheme: ColorScheme = stored()): void {
  const root = document.documentElement;
  root.classList.toggle("light", scheme === "light");
  root.classList.toggle("dark", scheme === "dark");
}

export function setColorScheme(scheme: ColorScheme): void {
  if (scheme === "system") localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, scheme);
  applyColorScheme(scheme);
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Wahl aus einem anderen Tab übernehmen
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    applyColorScheme();
    listener();
  };
  addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    removeEventListener("storage", onStorage);
  };
}

export function useColorScheme(): ColorScheme {
  return useSyncExternalStore(subscribe, stored);
}
