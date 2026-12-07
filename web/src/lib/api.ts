// Typen und Aufrufe der Server-API (/api, siehe src/index.ts). Die Typen spiegeln store.snapshot().

export type Rotation = 0 | 90 | 180 | 270;
export type RotationSetting = "device" | Rotation;

export type ItemKind = "cover" | "image" | "quote" | "reading";

/** Ein Inhalt der Bibliothek (Name aus Kompatibilität: Cover) */
export interface Cover {
  id: string;
  kind: ItemKind;
  title: string;
  author?: string;
  /** Zitat */
  text?: string;
  /** „Gerade gelesen“: Cover der Bibliothek und Fortschritt in Prozent */
  bookId?: string;
  progress?: number;
  addedAt: string;
}

export interface Settings {
  intervalMinutes: number;
  paused: boolean;
  showCaption: boolean;
  shuffle: boolean;
}

export interface Group {
  id: string;
  name: string;
  coverIds: string[] | null;
  settings: Settings;
  currentId?: string;
  coverCount: number;
  nextChangeAt?: string;
}

export interface Display {
  id: string;
  name: string;
  groupId: string;
  rotation: RotationSetting;
  reportedRotation?: Rotation;
  width?: number;
  height?: number;
  lastSeen?: string;
  battery?: number;
}

export interface AppState {
  covers: Cover[];
  groups: Group[];
  displays: Display[];
}

export const DEFAULT_GROUP_ID = "standard";

export async function api<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api${path}`, options);
  if (!res.ok) {
    let msg = `Fehler ${res.status}`;
    try {
      msg = ((await res.json()) as { error?: string }).error || msg;
    } catch {
      // Antwort ohne JSON: Statuscode genügt
    }
    throw new Error(msg);
  }
  return (res.status === 204 ? null : await res.json()) as T;
}

export const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/** Antwortet ein Aufruf mit dem ganzen Zustand, kann die Oberfläche ihn direkt übernehmen. */
export function isAppState(value: unknown): value is AppState {
  return !!value && typeof value === "object" && "covers" in value && "groups" in value;
}

export function fmtTime(iso?: string): string {
  if (!iso) return "–";
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" });
}
