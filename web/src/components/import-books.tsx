import { useEffect, useRef, useState } from "react";
import { ExternalLink, FileUp, ImageUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardDescription } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Pagination } from "@/components/ui/pagination";
import { api, json, type Cover } from "@/lib/api";
import { BOOKIE_LISTS, BOOKIE_READING_LIST, BOOKIE_WISHLIST, coverSearchUrl, parseBookieExport, type BookieExport, type ImportBook } from "@shared/books";
import { paginate } from "@shared/paging";

interface Props {
  act: (fn: () => Promise<unknown>, msg?: string) => Promise<boolean>;
}

type ImportResult = { status: "added" | "existing"; cover: Cover } | { status: "missing" };

interface Progress {
  done: number;
  total: number;
  added: number;
  existing: number;
  missing: ImportBook[];
}

const MISSING_PAGE_SIZE = 10;
const listLabel = (name: string) => BOOKIE_LISTS[name] ?? name;
const isReading = (book: ImportBook) => book.lists.includes(BOOKIE_READING_LIST);

/** Bibliotheks-Export von Bookie: Datei lesen, Listen auswählen, Bücher einzeln übernehmen. */
export function ImportBooks({ act }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [data, setData] = useState<BookieExport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<Progress | null>(null);
  const [missingPage, setMissingPage] = useState(1);
  const [running, setRunning] = useState(false);
  const cancelled = useRef(false);
  /** Bibliotheks-IDs der Bücher, die gerade gelesen werden */
  const reading = useRef<Set<string>>(new Set());

  // Wer den Bereich verlässt, bricht den Import ab; schon übernommene Bücher bleiben
  useEffect(() => {
    cancelled.current = false;
    return () => {
      cancelled.current = true;
    };
  }, []);

  const books = data?.books.filter((b) => !b.lists.length || b.lists.some((l) => selected.has(l))) ?? [];
  // Fehlt die Liste im Export, wird gerade nichts gelesen; ist sie abgewählt, bleibt „Gerade gelesen“ unberührt
  const syncReading = selected.has(BOOKIE_READING_LIST) || !data?.lists.some((l) => l.name === BOOKIE_READING_LIST);
  const saveReading = () => api("/import/reading", json("POST", { bookIds: [...reading.current] }));

  async function pick(file: File | undefined) {
    if (!file) return;
    setProgress(null);
    setError(null);
    try {
      const parsed = parseBookieExport(await file.text());
      if (!parsed.books.length) throw new Error("In der Datei stehen keine Bücher.");
      setData(parsed);
      setSelected(new Set(parsed.lists.map((l) => l.name).filter((name) => name !== BOOKIE_WISHLIST)));
    } catch (e) {
      setData(null);
      setError((e as Error).message);
    }
  }

  async function run() {
    cancelled.current = false;
    reading.current = new Set();
    setMissingPage(1);
    setRunning(true);
    const state: Progress = { done: 0, total: books.length, added: 0, existing: 0, missing: [] };
    setProgress({ ...state });
    await act(async () => {
      // Nacheinander, damit Open Library nicht mit Anfragen überhäuft wird
      for (const book of books) {
        if (cancelled.current) return;
        const { isbn, title, author } = book;
        const result = await api<ImportResult>("/import/book", json("POST", { isbn, title: title.slice(0, 200), author: author?.slice(0, 200) }));
        if (result.status === "missing") state.missing = [...state.missing, book];
        else {
          state[result.status]++;
          if (isReading(book)) reading.current.add(result.cover.id);
        }
        state.done++;
        setProgress({ ...state });
      }
      // Nur nach einem vollständigen Lauf: sonst fehlten Bücher, die noch gar nicht dran waren
      if (syncReading) await saveReading();
    });
    setRunning(false);
  }

  async function uploadMissing(book: ImportBook, file: File) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("title", book.title.slice(0, 200));
    fd.append("author", (book.author ?? "").slice(0, 200));
    if (book.isbn) fd.append("isbn", book.isbn);
    await act(async () => {
      const cover = await api<Cover>("/covers", { method: "POST", body: fd });
      setProgress((p) => p && { ...p, added: p.added + 1, missing: p.missing.filter((b) => b !== book) });
      if (syncReading && isReading(book)) {
        reading.current.add(cover.id);
        await saveReading();
      }
    }, `„${book.title}“ hinzugefügt.`);
  }

  const missing = paginate(progress?.missing ?? [], missingPage, MISSING_PAGE_SIZE);
  const complete = !!progress && progress.done === progress.total;

  return (
    <div className="grid grid-cols-1 gap-3">
      <Field data-invalid={!!error}>
        <Button type="button" variant="outline" className="w-fit" disabled={running} onClick={() => input.current?.click()}>
          <FileUp /> CSV-Datei auswählen
        </Button>
        <input
          ref={input}
          type="file"
          accept=".csv,text/csv"
          aria-label="Export von Bookie"
          hidden
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <FieldError errors={[error ? { message: error } : undefined]} />
      </Field>

      {data && (
        <>
          {data.lists.length > 0 && (
            <fieldset disabled={running} className="grid grid-cols-1 gap-2">
              <legend className="mb-2 text-sm font-medium">Listen übernehmen</legend>
              {data.lists.map(({ name, count }) => (
                <Label key={name} className="flex min-w-0 items-center gap-2 font-normal">
                  <Checkbox
                    checked={selected.has(name)}
                    onCheckedChange={(on) =>
                      setSelected((s) => {
                        const next = new Set(s);
                        if (on === true) next.add(name);
                        else next.delete(name);
                        return next;
                      })
                    }
                  />
                  <span className="min-w-0 break-words">
                    {listLabel(name)} ({count})
                  </span>
                </Label>
              ))}
            </fieldset>
          )}
          {running ? (
            <Button type="button" variant="outline" className="w-fit" onClick={() => (cancelled.current = true)}>
              Abbrechen
            </Button>
          ) : (
            <Button type="button" className="w-fit" disabled={!books.length} onClick={() => void run()}>
              {books.length === 1 ? "1 Buch importieren" : `${books.length} Bücher importieren`}
            </Button>
          )}
        </>
      )}

      {progress && (
        <p role="status" className="text-sm text-muted-foreground">
          {complete ? "Fertig" : running ? `Buch ${progress.done + 1} von ${progress.total}` : `Angehalten nach ${progress.done} von ${progress.total}`}: {progress.added}{" "}
          neu, {progress.existing} schon vorhanden, {progress.missing.length} ohne Cover
        </p>
      )}

      {!running && missing.total > 0 && (
        <div className="grid grid-cols-1 gap-2">
          <p className="text-sm">Für diese Bücher hat Open Library kein Cover. Such im Web nach einem Bild und lade es hier hoch, dann kommen sie in die Bibliothek:</p>
          <ul data-poll-guard className="grid grid-cols-1 gap-2">
            {missing.items.map((book) => (
              <MissingBook key={book.isbn ?? `${book.title}|${book.author}`} book={book} onPick={(file) => uploadMissing(book, file)} />
            ))}
          </ul>
          <Pagination page={missing.page} pages={missing.pages} onPageChange={setMissingPage} label="Bücher ohne Cover" />
        </div>
      )}

      <CardDescription>
        In Bookie unter Einstellungen › Mein Account die Bibliothek exportieren und die Datei hier auswählen. Ein neuer Export ergänzt nur, was fehlt, und
        aktualisiert „Gerade gelesen“.
      </CardDescription>
    </div>
  );
}

function MissingBook({ book, onPick }: { book: ImportBook; onPick: (file: File) => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border bg-background p-2">
      <div className="min-w-0">
        <div className="text-sm leading-snug font-semibold break-words">{book.title}</div>
        {book.author && <div className="text-sm break-words text-muted-foreground">{book.author}</div>}
        <a
          href={coverSearchUrl(book)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Cover für „${book.title}“ im Web suchen`}
          className="inline-flex items-center gap-1 rounded-sm text-sm underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:min-h-11"
        >
          Im Web suchen <ExternalLink className="size-3.5 shrink-0" aria-hidden />
        </a>
      </div>
      <Button type="button" variant="outline" disabled={busy} aria-label={`Cover für „${book.title}“ hochladen`} onClick={() => input.current?.click()}>
        <ImageUp /> Cover
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        aria-label={`Bilddatei für „${book.title}“`}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          setBusy(true);
          void onPick(file).finally(() => setBusy(false));
        }}
      />
    </li>
  );
}
