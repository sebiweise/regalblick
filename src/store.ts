import { EventEmitter } from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import { randomInt, randomUUID } from "node:crypto";
import { config } from "./config.js";

/**
 * Art eines Inhalts:
 * - cover: Buchcover (Upload, Suche, ISBN)
 * - image: eigenes Bild, z. B. Foto oder Zeichnung
 * - quote: Zitat oder kurzer Text, als Schrift gerendert
 * - reading: „Gerade gelesen“, zeigt ein Cover der Bibliothek mit Fortschritt
 */
export type ItemKind = "cover" | "image" | "quote" | "reading";
export const ITEM_KINDS: readonly ItemKind[] = ["cover", "image", "quote", "reading"];

/** Ein Inhalt der Bibliothek. Heißt aus Kompatibilität weiter Cover (state.json, API /api/covers). */
export interface Cover {
  id: string;
  /** Fehlt in Daten vor 0.2.0 und gilt dann als "cover" */
  kind: ItemKind;
  /** Buchtitel; bei Bildern die Beschriftung, bei Zitaten die Quelle (darf leer sein) */
  title: string;
  author?: string;
  /** Dateiname im covers-Ordner; nur bei cover und image */
  file?: string;
  /** Text eines Zitats */
  text?: string;
  /** reading: ID des Covers, das gerade gelesen wird */
  bookId?: string;
  /** reading: Fortschritt in Prozent (0–100), optional */
  progress?: number;
  addedAt: string;
}

export interface NewItem {
  kind?: ItemKind;
  title?: string;
  author?: string;
  file?: string;
  text?: string;
  bookId?: string;
  progress?: number;
  id?: string;
}

export interface ItemPatch {
  title?: string;
  author?: string;
  text?: string;
  bookId?: string;
  /** null entfernt den Fortschritt */
  progress?: number | null;
}

/** Lesbarer Name eines Inhalts für Listen, HA-Auswahl und Meldungen. */
export function itemLabel(item: Cover, book?: Cover): string {
  switch (item.kind) {
    case "quote": {
      const text = item.text ?? "";
      const short = text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text;
      return item.author ? `„${short}“ – ${item.author}` : `„${short}“`;
    }
    case "reading":
      return `Gerade gelesen: ${book?.title ?? item.title}`;
    default:
      return item.author ? `${item.title} – ${item.author}` : item.title;
  }
}

export interface Settings {
  /** Minuten bis zum nächsten Cover */
  intervalMinutes: number;
  paused: boolean;
  /** Titel/Autor unten auf dem Bild einblenden */
  showCaption: boolean;
  /** Zufällige statt fester Reihenfolge */
  shuffle: boolean;
}

/** Drehung des Bildes im Uhrzeigersinn, damit es auf einem gedreht aufgestellten Display aufrecht steht. */
export type Rotation = 0 | 90 | 180 | 270;
/** "device" = das Display bestimmt die Drehung selbst (Query `rotate`), sonst fest eingestellt. */
export type RotationSetting = "device" | Rotation;

/** Gruppe: gemeinsame Cover-Auswahl, Rotation und Einstellungen für alle Displays darin. */
export interface Group {
  id: string;
  name: string;
  /** Cover der Gruppe in Bibliotheksreihenfolge; null = alle Cover, auch künftig hinzugefügte. */
  coverIds: string[] | null;
  settings: Settings;
  currentId?: string;
  /** Zeitpunkt, zu dem das aktuelle Cover gesetzt wurde (ISO) */
  currentSince?: string;
}

/** Ein Gerät, das Bilder abholt. Meldet sich beim ersten Abruf selbst an. */
export interface Display {
  id: string;
  name: string;
  groupId: string;
  rotation: RotationSetting;
  /** Zuletzt gemeldete Drehung, gilt bei rotation = "device" */
  reportedRotation?: Rotation;
  /** Displaygröße im nativen Hochformat des Geräts; fehlt sie, gilt DISPLAY_WIDTH/HEIGHT */
  width?: number;
  height?: number;
  lastSeen?: string;
  battery?: number;
}

/** Was ein Display beim Abruf über sich meldet. */
export interface DisplayReport {
  battery?: number;
  width?: number;
  height?: number;
  rotation?: Rotation;
}

interface State {
  covers: Cover[];
  groups: Group[];
  displays: Display[];
}

/** Aufbau bis Version 0.0.0: eine einzige Rotation und ein Kindle. */
interface LegacyState {
  settings?: Partial<Settings>;
  currentId?: string;
  currentSince?: string;
  kindle?: { lastSeen?: string; battery?: number };
}

export const DEFAULT_GROUP_ID = "standard";
/** Display-ID für Abrufe ohne `id`, z. B. ältere Kindle-Skripte über /kindle.png */
export const DEFAULT_DISPLAY_ID = "kindle";
/** Schutz gegen Müll: Displays melden sich ohne Anmeldung an. */
export const MAX_DISPLAYS = 50;
export const MAX_GROUPS = 50;
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;

export const ROTATIONS: readonly Rotation[] = [0, 90, 180, 270];

const defaultSettings: Settings = { intervalMinutes: 60, paused: false, showCaption: false, shuffle: false };

export const coversDir = path.join(config.dataDir, "covers");
const stateFile = path.join(config.dataDir, "state.json");

export function isValidId(id: string): boolean {
  return ID_PATTERN.test(id);
}

export function parseRotation(value: unknown): Rotation | undefined {
  const n = Number(value);
  return ROTATIONS.includes(n as Rotation) ? (n as Rotation) : undefined;
}

/** Aus einem Namen eine stabile ID machen, z. B. „Wohnzimmer links“ → wohnzimmer-links */
function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 24)
    // Läufe sind schon zu einem Bindestrich zusammengefasst; nur Anfang und Ende kappen
    .replace(/^-|-$/g, "");
  return slug || "gruppe";
}

function cleanSettings(raw: Partial<Settings> | undefined): Settings {
  return { ...defaultSettings, ...raw };
}

/**
 * Persistenter Zustand als JSON-Datei. Für eine Handvoll Cover und Displays völlig ausreichend.
 * Events: "change" (Cover, Gruppen, Displays oder Einstellungen), "display" (Abruf eines Displays, id als Argument).
 */
class Store extends EventEmitter {
  private state: State = { covers: [], groups: [], displays: [] };
  private writeChain: Promise<void> = Promise.resolve();

  async load(): Promise<void> {
    await fs.mkdir(coversDir, { recursive: true });
    let raw: Partial<State> & LegacyState = {};
    try {
      raw = JSON.parse(await fs.readFile(stateFile, "utf8")) as Partial<State> & LegacyState;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
    this.state = migrate(raw);
    for (const g of this.state.groups) this.ensureCurrent(g);
  }

  private persist(): Promise<void> {
    const snapshot = JSON.stringify(this.state, null, 2);
    this.writeChain = this.writeChain.then(async () => {
      const tmp = `${stateFile}.tmp`;
      await fs.writeFile(tmp, snapshot);
      await fs.rename(tmp, stateFile);
    });
    return this.writeChain;
  }

  private async changed(): Promise<void> {
    await this.persist();
    this.emit("change");
  }

  private ensureCurrent(group: Group): void {
    const list = this.groupCovers(group);
    if (list.length === 0) {
      group.currentId = undefined;
      group.currentSince = undefined;
    } else if (!list.some((c) => c.id === group.currentId)) {
      group.currentId = list[0]!.id;
      group.currentSince = new Date().toISOString();
    }
  }

  // ---- Lesen -------------------------------------------------------------

  get covers(): readonly Cover[] {
    return this.state.covers;
  }
  get groups(): readonly Group[] {
    return this.state.groups;
  }
  get displays(): readonly Display[] {
    return this.state.displays;
  }
  getCover(id: string): Cover | undefined {
    return this.state.covers.find((c) => c.id === id);
  }
  getGroup(id: string): Group | undefined {
    return this.state.groups.find((g) => g.id === id);
  }
  get defaultGroup(): Group {
    return this.getGroup(DEFAULT_GROUP_ID)!;
  }
  getDisplay(id: string): Display | undefined {
    return this.state.displays.find((d) => d.id === id);
  }
  /** Gruppe eines Displays; unbekannte Displays zeigen die Standardgruppe. */
  groupOf(displayId: string): Group {
    const display = this.getDisplay(displayId);
    return (display && this.getGroup(display.groupId)) ?? this.defaultGroup;
  }

  /** Cover einer Gruppe in Bibliotheksreihenfolge */
  groupCovers(group: Group): Cover[] {
    if (!group.coverIds) return [...this.state.covers];
    const ids = new Set(group.coverIds);
    return this.state.covers.filter((c) => ids.has(c.id));
  }

  current(group: Group): Cover | undefined {
    return group.currentId ? this.getCover(group.currentId) : undefined;
  }

  /** Zeitpunkt des nächsten automatischen Wechsels (oder undefined, wenn pausiert/zu wenige Cover). */
  nextChangeAt(group: Group): Date | undefined {
    if (!group.currentSince || group.settings.paused || this.groupCovers(group).length < 2) return undefined;
    return new Date(new Date(group.currentSince).getTime() + group.settings.intervalMinutes * 60_000);
  }

  snapshot() {
    return {
      covers: this.state.covers,
      groups: this.state.groups.map((g) => ({
        ...g,
        coverCount: this.groupCovers(g).length,
        nextChangeAt: this.nextChangeAt(g)?.toISOString(),
      })),
      displays: this.state.displays,
    };
  }

  // ---- Cover -------------------------------------------------------------

  async addCover(input: NewItem): Promise<Cover> {
    const kind = input.kind ?? "cover";
    const cover: Cover = {
      id: input.id ?? randomUUID(),
      kind,
      // Zitate dürfen ohne Quelle sein, alles andere braucht einen Namen
      title: input.title?.trim() || (kind === "quote" || kind === "reading" ? "" : "Ohne Titel"),
      author: input.author?.trim() || undefined,
      file: input.file,
      text: input.text?.trim() || undefined,
      bookId: input.bookId,
      progress: input.progress,
      addedAt: new Date().toISOString(),
    };
    this.state.covers.push(cover);
    for (const g of this.state.groups) this.ensureCurrent(g);
    await this.changed();
    return cover;
  }

  async updateCover(id: string, patch: ItemPatch): Promise<Cover | undefined> {
    const cover = this.getCover(id);
    if (!cover) return undefined;
    if (patch.title !== undefined) {
      const title = String(patch.title).trim();
      // Cover und Bilder behalten ihren Titel, wenn der neue leer ist; die Quelle eines Zitats darf weg
      cover.title = title || (cover.kind === "quote" ? "" : cover.title);
    }
    if (patch.author !== undefined) cover.author = String(patch.author).trim() || undefined;
    if (patch.text !== undefined && cover.kind === "quote") cover.text = String(patch.text).trim() || cover.text;
    if (cover.kind === "reading") {
      if (patch.bookId !== undefined && this.isBook(this.getCover(patch.bookId))) cover.bookId = patch.bookId;
      if (patch.progress !== undefined) cover.progress = patch.progress ?? undefined;
    }
    await this.changed();
    return cover;
  }

  /** Kann ein Inhalt als Buch für „Gerade gelesen“ dienen? Nur Cover und Bilder haben ein Bild. */
  isBook(item: Cover | undefined): item is Cover & { file: string } {
    return !!item && (item.kind === "cover" || item.kind === "image") && !!item.file;
  }

  /** „Gerade gelesen“-Einträge, die auf dieses Cover zeigen */
  readingsOf(bookId: string): Cover[] {
    return this.state.covers.filter((c) => c.kind === "reading" && c.bookId === bookId);
  }

  /**
   * Entfernt einen Inhalt und alle „Gerade gelesen“-Einträge, die auf ihn zeigen.
   * Liefert die entfernten Inhalte (zuerst den angefragten), leer wenn es ihn nicht gibt.
   */
  async removeCover(id: string): Promise<Cover[]> {
    if (!this.getCover(id)) return [];
    const ids = [id, ...this.readingsOf(id).map((r) => r.id)];
    const removed: Cover[] = [];
    for (const rid of ids) {
      const item = this.detach(rid);
      if (item) removed.push(item);
    }
    await this.changed();
    return removed;
  }

  /** Nimmt einen Inhalt aus Bibliothek und Gruppen, ohne zu speichern. */
  private detach(id: string): Cover | undefined {
    const idx = this.state.covers.findIndex((c) => c.id === id);
    if (idx < 0) return undefined;
    // Gruppen, die das Cover gerade zeigen, rücken auf das folgende Cover ihrer Auswahl
    const successors = new Map<Group, string | undefined>();
    for (const g of this.state.groups) {
      if (g.currentId !== id) continue;
      const list = this.groupCovers(g);
      const pos = list.findIndex((c) => c.id === id);
      const rest = list.filter((c) => c.id !== id);
      successors.set(g, rest[pos % Math.max(rest.length, 1)]?.id);
    }
    const [removed] = this.state.covers.splice(idx, 1);
    for (const g of this.state.groups) {
      if (g.coverIds) g.coverIds = g.coverIds.filter((c) => c !== id);
      if (successors.has(g)) {
        g.currentId = successors.get(g);
        g.currentSince = g.currentId ? new Date().toISOString() : undefined;
      }
      this.ensureCurrent(g);
    }
    return removed;
  }

  async moveCover(id: string, direction: "up" | "down"): Promise<boolean> {
    const list = this.state.covers;
    const idx = list.findIndex((c) => c.id === id);
    const target = direction === "up" ? idx - 1 : idx + 1;
    if (idx < 0 || target < 0 || target >= list.length) return false;
    [list[idx], list[target]] = [list[target]!, list[idx]!];
    await this.changed();
    return true;
  }

  // ---- Rotation einer Gruppe ---------------------------------------------

  /** Cover in einer Gruppe sofort anzeigen. Das Cover muss zur Gruppe gehören. */
  async setCurrent(groupId: string, coverId: string): Promise<boolean> {
    const group = this.getGroup(groupId);
    if (!group || !this.groupCovers(group).some((c) => c.id === coverId)) return false;
    group.currentId = coverId;
    group.currentSince = new Date().toISOString();
    await this.changed();
    return true;
  }

  async step(groupId: string, delta: 1 | -1): Promise<void> {
    const group = this.getGroup(groupId);
    if (!group) return;
    const list = this.groupCovers(group);
    if (list.length === 0) return;
    const idx = Math.max(0, list.findIndex((c) => c.id === group.currentId));
    let nextIdx: number;
    if (group.settings.shuffle && delta === 1 && list.length > 1) {
      do nextIdx = randomInt(list.length);
      while (nextIdx === idx);
    } else {
      nextIdx = (idx + delta + list.length) % list.length;
    }
    group.currentId = list[nextIdx]!.id;
    group.currentSince = new Date().toISOString();
    await this.changed();
  }

  // ---- Gruppen -----------------------------------------------------------

  async createGroup(name: string): Promise<Group | undefined> {
    if (this.state.groups.length >= MAX_GROUPS) return undefined;
    const clean = String(name ?? "").trim().slice(0, 60) || "Neue Gruppe";
    const base = slugify(clean);
    let id = base;
    for (let n = 2; this.getGroup(id) || id === DEFAULT_GROUP_ID; n++) id = `${base}-${n}`;
    const group: Group = { id, name: clean, coverIds: null, settings: { ...defaultSettings } };
    this.ensureCurrent(group);
    this.state.groups.push(group);
    await this.changed();
    return group;
  }

  async updateGroup(
    id: string,
    patch: Partial<Settings> & { name?: string; coverIds?: string[] | null },
  ): Promise<Group | undefined> {
    const group = this.getGroup(id);
    if (!group) return undefined;
    const s = group.settings;
    if (patch.name !== undefined) group.name = String(patch.name).trim().slice(0, 60) || group.name;
    if (patch.coverIds !== undefined) {
      if (patch.coverIds === null) {
        group.coverIds = null;
      } else if (Array.isArray(patch.coverIds)) {
        const wanted = new Set(patch.coverIds.map(String));
        group.coverIds = this.state.covers.filter((c) => wanted.has(c.id)).map((c) => c.id);
      }
      this.ensureCurrent(group);
    }
    if (patch.intervalMinutes !== undefined) {
      const n = Math.round(Number(patch.intervalMinutes));
      if (Number.isFinite(n)) s.intervalMinutes = Math.min(Math.max(n, 1), 7 * 24 * 60);
    }
    if (patch.paused !== undefined) {
      const wasPaused = s.paused;
      s.paused = Boolean(patch.paused);
      // Beim Fortsetzen das Intervall neu starten, statt sofort umzuschalten
      if (wasPaused && !s.paused && group.currentId) group.currentSince = new Date().toISOString();
    }
    if (patch.showCaption !== undefined) s.showCaption = Boolean(patch.showCaption);
    if (patch.shuffle !== undefined) s.shuffle = Boolean(patch.shuffle);
    await this.changed();
    return group;
  }

  /** Gruppe löschen; ihre Displays wechseln in die Standardgruppe. Die Standardgruppe bleibt immer. */
  async deleteGroup(id: string): Promise<boolean> {
    if (id === DEFAULT_GROUP_ID) return false;
    const idx = this.state.groups.findIndex((g) => g.id === id);
    if (idx < 0) return false;
    this.state.groups.splice(idx, 1);
    for (const d of this.state.displays) if (d.groupId === id) d.groupId = DEFAULT_GROUP_ID;
    await this.changed();
    return true;
  }

  // ---- Displays ----------------------------------------------------------

  /**
   * Abruf eines Displays vermerken. Unbekannte Displays werden angelegt (Standardgruppe).
   * Gibt das Display zurück, oder undefined bei ungültiger ID bzw. erreichter Höchstzahl.
   */
  async reportDisplay(id: string, report: DisplayReport): Promise<Display | undefined> {
    let display = this.getDisplay(id);
    let created = false;
    if (!display) {
      if (!isValidId(id) || this.state.displays.length >= MAX_DISPLAYS) return undefined;
      display = {
        id,
        name: id === DEFAULT_DISPLAY_ID ? "Kindle" : id,
        groupId: DEFAULT_GROUP_ID,
        rotation: "device",
      };
      this.state.displays.push(display);
      created = true;
    }
    display.lastSeen = new Date().toISOString();
    if (report.battery !== undefined) display.battery = report.battery;
    if (report.width !== undefined && report.height !== undefined) {
      display.width = report.width;
      display.height = report.height;
    }
    if (report.rotation !== undefined) display.reportedRotation = report.rotation;
    if (created) {
      await this.changed();
    } else {
      await this.persist();
    }
    this.emit("display", id);
    return display;
  }

  async updateDisplay(
    id: string,
    patch: { name?: string; groupId?: string; rotation?: RotationSetting | string | number; width?: number | null; height?: number | null },
  ): Promise<Display | undefined> {
    const display = this.getDisplay(id);
    if (!display) return undefined;
    if (patch.name !== undefined) display.name = String(patch.name).trim().slice(0, 60) || display.name;
    if (patch.groupId !== undefined && this.getGroup(String(patch.groupId))) display.groupId = String(patch.groupId);
    if (patch.rotation !== undefined) {
      const r = patch.rotation === "device" ? "device" : parseRotation(patch.rotation);
      if (r !== undefined) display.rotation = r;
    }
    if (patch.width === null || patch.height === null) {
      display.width = undefined;
      display.height = undefined;
    } else if (patch.width !== undefined && patch.height !== undefined) {
      const w = clampSize(patch.width);
      const h = clampSize(patch.height);
      if (w && h) {
        display.width = w;
        display.height = h;
      }
    }
    await this.changed();
    return display;
  }

  async deleteDisplay(id: string): Promise<boolean> {
    const idx = this.state.displays.findIndex((d) => d.id === id);
    if (idx < 0) return false;
    this.state.displays.splice(idx, 1);
    await this.changed();
    return true;
  }
}

/** Zulässige Displaygröße in Pixeln; schützt den offenen Bild-Endpunkt vor Riesen-Renderings. */
export function clampSize(value: unknown): number | undefined {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 64 && n <= 4096 ? n : undefined;
}

/** state.json einlesen, fehlende Felder auffüllen, alten Aufbau (eine Rotation, ein Kindle) übernehmen. */
function migrate(raw: Partial<State> & LegacyState): State {
  // Vor 0.2.0 gab es nur Buchcover: ohne kind ist es eins
  const covers = (Array.isArray(raw.covers) ? raw.covers : []).map((c) => ({ ...c, kind: ITEM_KINDS.includes(c.kind) ? c.kind : "cover" }));

  let groups: Group[];
  if (Array.isArray(raw.groups)) {
    groups = raw.groups.map((g) => ({
      ...g,
      name: g.name || g.id,
      coverIds: Array.isArray(g.coverIds) ? g.coverIds : null,
      settings: cleanSettings(g.settings),
    }));
  } else {
    // Alter Aufbau: Einstellungen und aktuelles Cover werden zur Standardgruppe
    groups = [
      {
        id: DEFAULT_GROUP_ID,
        name: "Standard",
        coverIds: null,
        settings: cleanSettings(raw.settings),
        currentId: raw.currentId,
        currentSince: raw.currentSince,
      },
    ];
  }
  if (!groups.some((g) => g.id === DEFAULT_GROUP_ID)) {
    groups.unshift({ id: DEFAULT_GROUP_ID, name: "Standard", coverIds: null, settings: { ...defaultSettings } });
  }

  let displays: Display[];
  if (Array.isArray(raw.displays)) {
    displays = raw.displays.map((d) => ({ ...d, rotation: d.rotation ?? "device" }));
  } else if (raw.kindle?.lastSeen || raw.kindle?.battery !== undefined) {
    // Alter Aufbau: der eine Kindle wird zum Display "kindle"
    displays = [
      { id: DEFAULT_DISPLAY_ID, name: "Kindle", groupId: DEFAULT_GROUP_ID, rotation: "device", ...raw.kindle },
    ];
  } else {
    displays = [];
  }
  const groupIds = new Set(groups.map((g) => g.id));
  for (const d of displays) if (!groupIds.has(d.groupId)) d.groupId = DEFAULT_GROUP_ID;

  return { covers, groups, displays };
}

export const store = new Store();
