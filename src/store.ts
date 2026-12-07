import { EventEmitter } from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { config } from "./config.js";

export interface Cover {
  id: string;
  title: string;
  author?: string;
  /** Dateiname im covers-Ordner */
  file: string;
  addedAt: string;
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

export interface KindleStatus {
  lastSeen?: string;
  battery?: number;
}

interface State {
  covers: Cover[];
  currentId?: string;
  /** Zeitpunkt, zu dem das aktuelle Cover gesetzt wurde (ISO) */
  currentSince?: string;
  settings: Settings;
  kindle: KindleStatus;
}

const defaultState: State = {
  covers: [],
  settings: { intervalMinutes: 60, paused: false, showCaption: false, shuffle: false },
  kindle: {},
};

export const coversDir = path.join(config.dataDir, "covers");
const stateFile = path.join(config.dataDir, "state.json");

/**
 * Einfacher persistenter Zustand als JSON-Datei. Für eine Handvoll Cover völlig ausreichend.
 * Events: "change" (Cover-Liste, aktuelles Cover oder Einstellungen), "kindle" (Status vom Gerät).
 */
class Store extends EventEmitter {
  private state: State = structuredClone(defaultState);
  private writeChain: Promise<void> = Promise.resolve();

  async load(): Promise<void> {
    await fs.mkdir(coversDir, { recursive: true });
    try {
      const raw = JSON.parse(await fs.readFile(stateFile, "utf8")) as Partial<State>;
      this.state = {
        ...structuredClone(defaultState),
        ...raw,
        settings: { ...defaultState.settings, ...raw.settings },
        kindle: { ...raw.kindle },
      };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
    this.ensureCurrent();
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

  private ensureCurrent(): void {
    const { covers } = this.state;
    if (covers.length === 0) {
      this.state.currentId = undefined;
      this.state.currentSince = undefined;
    } else if (!covers.some((c) => c.id === this.state.currentId)) {
      this.state.currentId = covers[0]!.id;
      this.state.currentSince = new Date().toISOString();
    }
  }

  // ---- Lesen -------------------------------------------------------------

  get covers(): readonly Cover[] {
    return this.state.covers;
  }
  get settings(): Readonly<Settings> {
    return this.state.settings;
  }
  get kindle(): Readonly<KindleStatus> {
    return this.state.kindle;
  }
  get current(): Cover | undefined {
    return this.state.covers.find((c) => c.id === this.state.currentId);
  }
  get currentSince(): Date | undefined {
    return this.state.currentSince ? new Date(this.state.currentSince) : undefined;
  }
  getCover(id: string): Cover | undefined {
    return this.state.covers.find((c) => c.id === id);
  }

  /** Zeitpunkt des nächsten automatischen Wechsels (oder undefined, wenn pausiert/leer). */
  get nextChangeAt(): Date | undefined {
    const since = this.currentSince;
    if (!since || this.state.settings.paused || this.state.covers.length < 2) return undefined;
    return new Date(since.getTime() + this.state.settings.intervalMinutes * 60_000);
  }

  snapshot() {
    return {
      covers: this.state.covers,
      currentId: this.state.currentId,
      currentSince: this.state.currentSince,
      nextChangeAt: this.nextChangeAt?.toISOString(),
      settings: this.state.settings,
      kindle: this.state.kindle,
    };
  }

  // ---- Schreiben ---------------------------------------------------------

  async addCover(input: { title: string; author?: string; file: string; id?: string }): Promise<Cover> {
    const cover: Cover = {
      id: input.id ?? randomUUID(),
      title: input.title.trim() || "Ohne Titel",
      author: input.author?.trim() || undefined,
      file: input.file,
      addedAt: new Date().toISOString(),
    };
    this.state.covers.push(cover);
    this.ensureCurrent();
    await this.changed();
    return cover;
  }

  async updateCover(id: string, patch: { title?: string; author?: string }): Promise<Cover | undefined> {
    const cover = this.getCover(id);
    if (!cover) return undefined;
    if (patch.title !== undefined) cover.title = patch.title.trim() || cover.title;
    if (patch.author !== undefined) cover.author = patch.author.trim() || undefined;
    await this.changed();
    return cover;
  }

  async removeCover(id: string): Promise<Cover | undefined> {
    const idx = this.state.covers.findIndex((c) => c.id === id);
    if (idx < 0) return undefined;
    const [removed] = this.state.covers.splice(idx, 1);
    if (this.state.currentId === id) {
      const next = this.state.covers[idx % Math.max(this.state.covers.length, 1)];
      this.state.currentId = next?.id;
      this.state.currentSince = next ? new Date().toISOString() : undefined;
    }
    this.ensureCurrent();
    await this.changed();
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

  async setCurrent(id: string): Promise<boolean> {
    if (!this.getCover(id)) return false;
    this.state.currentId = id;
    this.state.currentSince = new Date().toISOString();
    await this.changed();
    return true;
  }

  async step(delta: 1 | -1): Promise<void> {
    const list = this.state.covers;
    if (list.length === 0) return;
    const idx = Math.max(0, list.findIndex((c) => c.id === this.state.currentId));
    let nextIdx: number;
    if (this.state.settings.shuffle && delta === 1 && list.length > 1) {
      do nextIdx = Math.floor(Math.random() * list.length);
      while (nextIdx === idx);
    } else {
      nextIdx = (idx + delta + list.length) % list.length;
    }
    this.state.currentId = list[nextIdx]!.id;
    this.state.currentSince = new Date().toISOString();
    await this.changed();
  }

  async updateSettings(patch: Partial<Settings>): Promise<Settings> {
    const s = this.state.settings;
    if (patch.intervalMinutes !== undefined) {
      const n = Math.round(Number(patch.intervalMinutes));
      if (Number.isFinite(n)) s.intervalMinutes = Math.min(Math.max(n, 1), 7 * 24 * 60);
    }
    if (patch.paused !== undefined) {
      const wasPaused = s.paused;
      s.paused = Boolean(patch.paused);
      // Beim Fortsetzen das Intervall neu starten, statt sofort umzuschalten
      if (wasPaused && !s.paused) this.state.currentSince = new Date().toISOString();
    }
    if (patch.showCaption !== undefined) s.showCaption = Boolean(patch.showCaption);
    if (patch.shuffle !== undefined) s.shuffle = Boolean(patch.shuffle);
    await this.changed();
    return s;
  }

  async reportKindle(status: KindleStatus): Promise<void> {
    this.state.kindle = { ...this.state.kindle, ...status };
    await this.persist();
    this.emit("kindle");
  }
}

export const store = new Store();
