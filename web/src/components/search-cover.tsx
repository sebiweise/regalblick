import { useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Plus, Search } from "lucide-react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { CardDescription } from "@/components/ui/card";
import { Field, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { api, json } from "@/lib/api";
import { searchForm } from "@/lib/schemas";
import { parseIsbn } from "@shared/schemas";

interface SearchResult {
  coverId: number;
  title: string;
  author?: string;
  year?: number;
}

interface SearchPage {
  results: SearchResult[];
  page: number;
  pages: number;
  total: number;
}

interface Props {
  act: (fn: () => Promise<unknown>, msg?: string) => Promise<boolean>;
}

/** Bücher bei Open Library suchen (Titel, Autor:in oder ISBN) und mit einem Klick hinzufügen. */
export function SearchCover({ act }: Props) {
  const [searched, setSearched] = useState("");
  const [result, setResult] = useState<SearchPage | null>(null);
  const results = result?.results ?? null;
  const [busy, setBusy] = useState(false);
  const [loadingPage, setLoadingPage] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const [added, setAdded] = useState<Set<number>>(new Set());
  const [adding, setAdding] = useState<number | null>(null);
  const form = useForm<z.input<typeof searchForm>, unknown, z.output<typeof searchForm>>({
    resolver: zodResolver(searchForm),
    defaultValues: { q: "" },
    // Fehler erst nach dem ersten Absenden, dann bei jeder Eingabe neu prüfen
    reValidateMode: "onChange",
  });
  const error = form.formState.errors.q;

  const fetchPage = (q: string, page: number) => api<SearchPage>(`/search?q=${encodeURIComponent(q)}&page=${page}`);

  const onSubmit = form.handleSubmit(async ({ q }) => {
    try {
      setResult(await fetchPage(q, 1));
      setSearched(q);
    } catch (err) {
      setResult(null);
      form.setError("q", { message: (err as Error).message });
    }
  });

  /** Andere Seite derselben Suche; danach zum Anfang der Treffer, damit man nicht unten landet. */
  async function goToPage(page: number) {
    setLoadingPage(true);
    try {
      setResult(await fetchPage(searched, page));
      top.current?.scrollIntoView({ block: "nearest" });
    } catch (err) {
      form.setError("q", { message: (err as Error).message });
    } finally {
      setLoadingPage(false);
    }
  }

  async function add(r: SearchResult) {
    setAdding(r.coverId);
    const ok = await act(
      () => api("/covers/openlibrary", json("POST", { coverId: r.coverId, title: r.title, author: r.author })),
      `„${r.title}“ hinzugefügt.`,
    );
    setAdding(null);
    if (ok) setAdded((s) => new Set(s).add(r.coverId));
  }

  /** Manche Cover findet Open Library nur über die ISBN direkt, nicht über die Suche. */
  async function addByIsbn() {
    setBusy(true);
    const ok = await act(() => api("/covers/isbn", json("POST", { isbn: searched })), "Cover hinzugefügt.");
    setBusy(false);
    if (ok) setResult(null);
  }

  return (
    <div className="grid grid-cols-1 gap-3">
      <form onSubmit={onSubmit} role="search" noValidate className="grid grid-cols-1 gap-2">
        <Field data-invalid={!!error} className="flex gap-2">
          <Input
            {...form.register("q")}
            aria-label="Titel, Autor:in oder ISBN"
            placeholder="Titel, Autor:in oder ISBN"
            aria-invalid={!!error}
            aria-describedby={error ? "search-error" : undefined}
          />
          <Button type="submit" disabled={form.formState.isSubmitting}>
            <Search /> Suchen
          </Button>
        </Field>
        <FieldError id="search-error" errors={[error]} />
      </form>

      {result && results && (
        <div ref={top} aria-live="polite" aria-busy={loadingPage} className="grid scroll-mt-4 grid-cols-1 gap-3">
          <p className="text-sm text-muted-foreground">
            {result.total === 0 || (result.pages === 1 && !results.length)
              ? `Keine Treffer mit Cover für „${searched}“.`
              : result.pages > 1
                ? `${result.total} Treffer für „${searched}“ · Seite ${result.page} von ${result.pages}, ${results.length ? `${results.length} davon mit Cover` : "hier keiner mit Cover"}`
                : `${results.length} Treffer mit Cover für „${searched}“`}
          </p>
          {!results.length && result.page === 1 && parseIsbn(searched) && (
            <Button variant="outline" className="w-fit" onClick={addByIsbn} disabled={busy}>
              Cover direkt per ISBN holen
            </Button>
          )}
          {results.length > 0 && (
            <ul data-poll-guard className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-3">
              {results.map((r) => {
                const done = added.has(r.coverId);
                return (
                  <li key={r.coverId} className="grid grid-cols-1 content-start gap-2 rounded-lg border bg-background p-2">
                    <img
                      src={`api/search/cover/${r.coverId}`}
                      alt=""
                      loading="lazy"
                      className="block aspect-[2/3] w-full rounded-md bg-white object-contain"
                    />
                    <div className="min-w-0 px-0.5">
                      <div className="text-sm leading-snug font-semibold break-words">{r.title}</div>
                      <div className="text-sm text-muted-foreground">{[r.author, r.year].filter(Boolean).join(" · ")}</div>
                    </div>
                    <Button
                      size="sm"
                      variant={done ? "secondary" : "outline"}
                      disabled={done || adding === r.coverId}
                      onClick={() => add(r)}
                      aria-label={done ? `„${r.title}“ hinzugefügt` : `„${r.title}“ hinzufügen`}
                    >
                      {done ? <Check /> : <Plus />} {done ? "Hinzugefügt" : "Hinzufügen"}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
          <Pagination page={result.page} pages={result.pages} onPageChange={goToPage} disabled={loadingPage} label="Suchergebnisse" />
        </div>
      )}
      <CardDescription>Cover, Titel und Autor:in kommen von Open Library. Nicht jedes deutsche Buch ist dort vorhanden.</CardDescription>
    </div>
  );
}
