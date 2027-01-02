import { EventEmitter } from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import { randomInt, randomUUID } from "node:crypto";
import { asc, count, eq, sql } from "drizzle-orm";
import { config } from "./config.js";
import { openDb, schema, type Db } from "./db/index.js";
import { sameAuthor, sameTitle } from "./books.js";
import { ITEM_KINDS, type Cover, type ItemPatch, type NewItem } from "./items.js";

export { ITEM_KINDS, itemLabel, type Cover, type ItemKind, type ItemPatch, type NewItem } from "./items.js";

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

/** Stand der Übernahme aus state.json für die Web-Oberfläche */
export type MigrationStatus = { pending: false } | { pending: true; covers: number; groups: number; displays: number };

export interface MigrationResult {
  covers: number;
  groups: number;
  displays: number;
  /** state.json wurde nach der Übernahme gelöscht */
  removedFile: boolean;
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
/** Speicher bis 0.2: wird beim ersten Start mit Datenbank übernommen und danach in `state.json.bak` umbenannt. */
export const stateFile = path.join(config.dataDir, "state.json");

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
 * Zustand im Speicher, jede Änderung sofort und synchron in SQLite (`db/`). Lesen läuft ohne Datenbank,
 * und Gruppen, Displays und Cover bleiben dieselben Objekte, solange der Store geladen ist.
 *
 * Liegt beim Start noch eine `state.json` (bis 0.2) neben einer leeren Datenbank, läuft der Store aus der
 * Datei im Speicher, schreibt aber nichts, bis jemand die Übernahme in der Web-Oberfläche bestätigt
 * (`migrateStateFile()`). Displays bekommen in der Zeit weiter ihre Bilder.
 *
 * Events: "change" (Cover, Gruppen, Displays oder Einstellungen), "display" (Abruf eines Displays, id als Argument).
 */
class Store extends EventEmitter {
  private state: State = { covers: [], groups: [], displays: [] };
  private db: Db | undefined;
  private importPending = false;

  /** Öffnet die Datenbank (bei Bedarf neu) und liest alles ein, bei ausstehender Übernahme aus `state.json`. */
  async load(): Promise<void> {
    await fs.mkdir(coversDir, { recursive: true });
    this.close();
    const db = openDb();
    this.db = db;
    const legacy = db.select({ n: count() }).from(schema.groups).get()!.n === 0 ? await readStateFile() : undefined;
    this.importPending = !!legacy;
    this.state = legacy ?? readState(db);
    if (legacy) {
      console.log("[store] state.json gefunden: Datenübernahme in der Web-Oberfläche bestätigen. Bis dahin wird nichts gespeichert.");
    }
    this.transaction(() => {
      if (!this.getGroup(DEFAULT_GROUP_ID)) {
        const group: Group = { id: DEFAULT_GROUP_ID, name: "Standard", coverIds: null, settings: { ...defaultSettings } };
        this.state.groups.unshift(group);
        this.saveGroup(group);
      }
      for (const g of this.state.groups) if (this.ensureCurrent(g)) this.saveGroup(g);
    });
  }

  /** Schließt die Datenbank, z. B. vor dem Löschen der Datei in Tests. */
  close(): void {
    this.db?.$client.close();
    this.db = undefined;
  }

  // ---- Übernahme aus state.json --------------------------------------------

  get migrationPending(): boolean {
    return this.importPending;
  }

  migrationStatus(): MigrationStatus {
    if (!this.importPending) return { pending: false };
    const { covers, groups, displays } = this.state;
    return { pending: true, covers: covers.length, groups: groups.length, displays: displays.length };
  }

  /**
   * Schreibt den Zustand aus `state.json` (mit allem, was seit dem Start dazukam, etwa Akkustände) in die
   * Datenbank, prüft das Ergebnis und löscht danach die Datei. Schlägt etwas fehl, bleibt alles wie vorher.
   */
  async migrateStateFile(): Promise<MigrationResult> {
    if (!this.importPending) throw new Error("Es gibt keine Daten zu übernehmen.");
    const db = this.database;
    const { covers, groups, displays } = this.state;
    db.$client.transaction(() => {
      // „Gerade gelesen“ darf vor seinem Buch stehen: Fremdschlüssel erst am Ende prüfen
      db.$client.pragma("defer_foreign_keys = ON");
      covers.forEach((c, i) => db.insert(schema.covers).values(coverRow(c, i)).run());
      for (const g of groups) {
        db.insert(schema.groups).values(groupRow(g)).run();
        if (g.coverIds?.length) {
          db.insert(schema.groupCovers)
            .values(g.coverIds.map((coverId) => ({ groupId: g.id, coverId })))
            .run();
        }
      }
      for (const d of displays) db.insert(schema.displays).values(displayRow(d)).run();
      // Gegenprobe vor dem Abschluss: weicht etwas ab, wird alles zurückgerollt
      if (fingerprint(readState(db)) !== fingerprint(this.state)) {
        throw new Error("Die Gegenprobe nach dem Schreiben stimmt nicht. Es wurde nichts übernommen.");
      }
    })();
    this.importPending = false;
    await fs.rm(stateFile, { force: true });
    console.log(`[store] ${covers.length} Inhalte, ${groups.length} Gruppen und ${displays.length} Displays aus state.json übernommen, Datei gelöscht`);
    await this.changed();
    return { covers: covers.length, groups: groups.length, displays: displays.length, removedFile: true };
  }

  // ---- Schreiben in die Datenbank ----------------------------------------

  private get database(): Db {
    if (!this.db) throw new Error("Store ist nicht geladen (store.load())");
    return this.db;
  }

  /** Schreibt in die Datenbank, als Transaktion; bei ausstehender Übernahme gar nicht. */
  private write(fn: (db: Db) => void): void {
    if (this.importPending) return;
    const db = this.database;
    db.$client.transaction(() => fn(db))();
  }

  /**
   * Mehrere Schreibvorgänge ganz oder gar nicht. `fn` läuft immer, auch wenn es den Zustand im Speicher
   * ändert; bei ausstehender Übernahme entfallen nur die Schreibvorgänge darin.
   */
  private transaction(fn: () => void): void {
    if (this.importPending) return fn();
    this.database.$client.transaction(fn)();
  }

  private async changed(): Promise<void> {
    this.emit("change");
  }

  /** Setzt das aktuelle Cover auf eines der Gruppe; true, wenn sich etwas geändert hat. */
  private ensureCurrent(group: Group): boolean {
    const list = this.groupCovers(group);
    if (list.length === 0) {
      if (group.currentId === undefined && group.currentSince === undefined) return false;
      group.currentId = undefined;
      group.currentSince = undefined;
      return true;
    }
    if (list.some((c) => c.id === group.currentId)) return false;
    group.currentId = list[0]!.id;
    group.currentSince = new Date().toISOString();
    return true;
  }

  private saveCover(cover: Cover): void {
    const row = coverRow(cover, this.state.covers.indexOf(cover));
    this.write((db) => db.insert(schema.covers).values(row).onConflictDoUpdate({ target: schema.covers.id, set: row }).run());
  }

  /** Reihenfolge der Bibliothek: Positionen sind immer 0 … n-1 */
  private saveOrder(): void {
    this.write((db) => {
      this.state.covers.forEach((c, i) => db.update(schema.covers).set({ position: i }).where(eq(schema.covers.id, c.id)).run());
    });
  }

  /** Speichert eine Gruppe; mit `selection` auch ihre Cover-Auswahl. */
  private saveGroup(group: Group, selection = false): void {
    const row = groupRow(group);
    this.write((db) => {
      db.insert(schema.groups).values(row).onConflictDoUpdate({ target: schema.groups.id, set: row }).run();
      if (!selection) return;
      db.delete(schema.groupCovers).where(eq(schema.groupCovers.groupId, group.id)).run();
      if (group.coverIds?.length) {
        db.insert(schema.groupCovers)
          .values(group.coverIds.map((coverId) => ({ groupId: group.id, coverId })))
          .run();
      }
    });
  }

  private saveDisplay(display: Display): void {
    const row = displayRow(display);
    this.write((db) => db.insert(schema.displays).values(row).onConflictDoUpdate({ target: schema.displays.id, set: row }).run());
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
      isbn: input.isbn,
      source: input.source,
      addedAt: new Date().toISOString(),
    };
    this.state.covers.push(cover);
    this.transaction(() => {
      this.saveCover(cover);
      for (const g of this.state.groups) if (this.ensureCurrent(g)) this.saveGroup(g);
    });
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
    this.saveCover(cover);
    await this.changed();
    return cover;
  }

  /** Kann ein Inhalt als Buch für „Gerade gelesen“ dienen? Nur Cover und Bilder haben ein Bild. */
  isBook(item: Cover | undefined): item is Cover & { file: string } {
    return !!item && (item.kind === "cover" || item.kind === "image") && !!item.file;
  }

  /**
   * Buch der Bibliothek zu einem Import: erst nach ISBN/ASIN, sonst nach Titel und Autor:in. Bücher mit
   * anderer Kennung gelten trotz gleichem Titel als andere Ausgabe.
   */
  findBook(book: { isbn?: string; title: string; author?: string }): Cover | undefined {
    const covers = this.state.covers.filter((c) => c.kind === "cover");
    const byIsbn = book.isbn && covers.find((c) => c.isbn === book.isbn);
    if (byIsbn) return byIsbn;
    return covers.find(
      (c) =>
        !(c.isbn && book.isbn) &&
        sameTitle(c.title, book.title) &&
        (!c.author || !book.author || sameAuthor(c.author, book.author) || sameAuthor(book.author, c.author)),
    );
  }

  /** Merkt sich die Kennung eines Buchs, das bisher keine hatte. */
  async setIsbn(id: string, isbn: string): Promise<void> {
    const cover = this.getCover(id);
    if (!cover || cover.isbn) return;
    cover.isbn = isbn;
    this.saveCover(cover);
    await this.changed();
  }

  /**
   * Gleicht „Gerade gelesen“ mit dem Import ab: legt fehlende Einträge an und entfernt vom Import angelegte,
   * die nicht mehr dabei sind. Von Hand angelegte Einträge und ihr Fortschritt bleiben.
   */
  async syncImportedReadings(bookIds: string[]): Promise<{ added: number; removed: number }> {
    const wanted = new Set(bookIds.filter((id) => this.isBook(this.getCover(id))));
    const outdated = this.state.covers.filter((c) => c.kind === "reading" && c.source === "bookie" && !wanted.has(c.bookId ?? ""));
    for (const reading of outdated) await this.removeCover(reading.id);
    let added = 0;
    for (const bookId of wanted) {
      if (this.readingsOf(bookId).length) continue;
      await this.addCover({ kind: "reading", bookId, source: "bookie" });
      added++;
    }
    return { added, removed: outdated.length };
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
    this.transaction(() => {
      this.write((db) => {
        for (const item of removed) db.delete(schema.covers).where(eq(schema.covers.id, item.id)).run();
      });
      this.saveOrder();
      // Auswahl der Gruppen räumt die Datenbank selbst auf (Kaskade), das aktuelle Cover nicht
      for (const g of this.state.groups) this.saveGroup(g);
    });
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
    this.transaction(() => this.saveOrder());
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
    this.saveGroup(group);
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
    this.saveGroup(group);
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
    this.saveGroup(group);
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
    this.transaction(() => this.saveGroup(group, patch.coverIds !== undefined));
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
    // Displays fallen in der Datenbank per Spalten-Standard in die Standardgruppe
    this.write((db) => db.delete(schema.groups).where(eq(schema.groups.id, id)).run());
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
    this.saveDisplay(display);
    if (created) await this.changed();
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
    this.saveDisplay(display);
    await this.changed();
    return display;
  }

  async deleteDisplay(id: string): Promise<boolean> {
    const idx = this.state.displays.findIndex((d) => d.id === id);
    if (idx < 0) return false;
    this.state.displays.splice(idx, 1);
    this.write((db) => db.delete(schema.displays).where(eq(schema.displays.id, id)).run());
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

// ---- Datenbank ↔ Objekte ---------------------------------------------------

/** null aus der Datenbank wird zu einem fehlenden Feld, wie in der API und bisher in state.json */
function compact<T extends object>(row: { [K in keyof T]: T[K] | null }): T {
  return Object.fromEntries(Object.entries(row).filter(([, v]) => v !== null && v !== undefined)) as T;
}

function coverRow(c: Cover, position: number): typeof schema.covers.$inferInsert {
  return {
    id: c.id,
    kind: c.kind,
    title: c.title,
    author: c.author ?? null,
    file: c.file ?? null,
    text: c.text ?? null,
    bookId: c.bookId ?? null,
    progress: c.progress ?? null,
    isbn: c.isbn ?? null,
    source: c.source ?? null,
    position,
    addedAt: c.addedAt,
  };
}

function groupRow(g: Group): typeof schema.groups.$inferInsert {
  return {
    id: g.id,
    name: g.name,
    allCovers: g.coverIds === null,
    intervalMinutes: g.settings.intervalMinutes,
    paused: g.settings.paused,
    showCaption: g.settings.showCaption,
    shuffle: g.settings.shuffle,
    currentId: g.currentId ?? null,
    currentSince: g.currentSince ?? null,
  };
}

function displayRow(d: Display): typeof schema.displays.$inferInsert {
  return {
    id: d.id,
    name: d.name,
    groupId: d.groupId,
    rotation: d.rotation === "device" ? "device" : (String(d.rotation) as "0" | "90" | "180" | "270"),
    reportedRotation: d.reportedRotation ?? null,
    width: d.width ?? null,
    height: d.height ?? null,
    lastSeen: d.lastSeen ?? null,
    battery: d.battery ?? null,
  };
}

function readState(db: Db): State {
  const covers = db
    .select()
    .from(schema.covers)
    .orderBy(asc(schema.covers.position))
    .all()
    .map((row) => {
      // Die Position steckt in der Reihenfolge der Liste
      const cover = compact<Cover & { position?: number }>(row);
      delete cover.position;
      return cover as Cover;
    });

  const selection = new Map<string, Set<string>>();
  for (const { groupId, coverId } of db.select().from(schema.groupCovers).all()) {
    if (!selection.has(groupId)) selection.set(groupId, new Set());
    selection.get(groupId)!.add(coverId);
  }

  // Gruppen und Displays in der Reihenfolge des Anlegens
  const groups = db
    .select()
    .from(schema.groups)
    .orderBy(sql`rowid`)
    .all()
    .map(({ allCovers, intervalMinutes, paused, showCaption, shuffle, currentId, currentSince, ...row }): Group => {
      const ids = selection.get(row.id);
      return {
        ...row,
        coverIds: allCovers ? null : covers.filter((c) => ids?.has(c.id)).map((c) => c.id),
        settings: { intervalMinutes, paused, showCaption, shuffle },
        ...compact<Pick<Group, "currentId" | "currentSince">>({ currentId, currentSince }),
      };
    });

  const displays = db
    .select()
    .from(schema.displays)
    .orderBy(sql`rowid`)
    .all()
    .map(({ rotation, ...row }): Display => ({
      ...compact<Omit<Display, "rotation">>(row),
      rotation: rotation === "device" ? "device" : parseRotation(rotation) ?? "device",
    }));

  return { covers, groups, displays };
}

/**
 * `state.json` (bis 0.2) lesen, wie bisher auffüllen (`migrate()`) und Verweise auf nicht mehr vorhandene
 * Cover lösen, damit die Übernahme nicht an einem Fremdschlüssel scheitert. undefined, wenn es keine Datei gibt.
 */
async function readStateFile(): Promise<State | undefined> {
  let raw: Partial<State> & LegacyState;
  try {
    raw = JSON.parse(await fs.readFile(stateFile, "utf8")) as Partial<State> & LegacyState;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw err;
  }
  const state = migrate(raw);
  const seen = new Set<string>();
  const covers = state.covers.filter((c) => !seen.has(c.id) && seen.add(c.id));
  for (const c of covers) if (c.bookId && !seen.has(c.bookId)) delete c.bookId;
  for (const g of state.groups) {
    // Auswahl in Bibliotheksreihenfolge wie bei updateGroup(); doppelte und unbekannte IDs fallen weg
    if (g.coverIds) {
      const wanted = new Set(g.coverIds);
      g.coverIds = covers.filter((c) => wanted.has(c.id)).map((c) => c.id);
    }
    if (g.currentId && !seen.has(g.currentId)) {
      delete g.currentId;
      delete g.currentSince;
    }
  }
  return { ...state, covers };
}

/** Was nach einer Übernahme in der Datenbank genau so stehen muss: IDs, Reihenfolge, Auswahl, Zuordnungen */
function fingerprint(s: State): string {
  return JSON.stringify([
    s.covers.map((c) => [c.id, c.kind, c.bookId ?? null]),
    s.groups.map((g) => [g.id, g.coverIds, g.currentId ?? null, g.settings.intervalMinutes, g.settings.paused, g.settings.showCaption, g.settings.shuffle]),
    s.displays.map((d) => [d.id, d.groupId, d.rotation]),
  ]);
}

export const store = new Store();
