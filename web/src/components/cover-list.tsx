import { useState } from "react";
import { ArrowDown, ArrowUp, Pencil, Search, Trash2 } from "lucide-react";
import { useDialogs } from "@/components/dialogs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, json, type AppState, type Cover, type Group, type ItemKind } from "@/lib/api";
import { parseProgress, progressText } from "@/lib/schemas";
import { itemLabel, KIND_LABELS } from "@shared/items";
import { matchesQuery, paginate } from "@shared/paging";
import { authorField, quoteTextField, requiredTitle, sourceField, titleField } from "@shared/schemas";
import { cn } from "@/lib/utils";

interface Props {
  state: AppState;
  group: Group;
  act: (fn: () => Promise<unknown>, msg?: string) => Promise<boolean>;
}

/** Cover je Seite; ein Vielfaches von 2, 3 und 4, damit die letzte Zeile in jeder Spaltenzahl voll ist */
const PAGE_SIZE = 24;

function CoverCard({ cover: c, index, state, group: g, act, filtered }: Props & { cover: Cover; index: number; filtered: boolean }) {
  const { ask, confirm } = useDialogs();
  const member = !g.coverIds || g.coverIds.includes(c.id);
  const isCurrent = c.id === g.currentId;
  const book = c.bookId ? state.covers.find((b) => b.id === c.bookId) : undefined;
  const name = itemLabel(c, book);
  // Für Vorleser: Cover mit Titel in Anführungszeichen, andere Arten mit ihrem Namen
  const label = c.kind === "cover" ? `„${c.title}“` : name;
  const readings = c.kind === "cover" || c.kind === "image" ? state.covers.filter((r) => r.kind === "reading" && r.bookId === c.id).length : 0;

  const move = (direction: "up" | "down") => act(() => api(`/covers/${c.id}/move`, json("POST", { direction })));

  /** Bearbeiten je Art: Zitate mit Text und Quelle, „Gerade gelesen“ mit Fortschritt */
  async function edit() {
    if (c.kind === "reading") {
      const v = await ask(`„Gerade gelesen“: ${book?.title ?? "Buch"}`, [
        {
          name: "progress",
          label: "Fortschritt in %",
          value: c.progress === undefined ? "" : String(c.progress),
          schema: progressText,
          numeric: true,
          description: "Leer lassen, wenn kein Balken erscheinen soll.",
        },
      ]);
      if (v) await act(() => api(`/covers/${c.id}`, json("PATCH", { progress: parseProgress(v.progress!) ?? null })), "Gespeichert.");
      return;
    }
    const fields =
      c.kind === "quote"
        ? [
            { name: "text", label: "Text", value: c.text ?? "", schema: quoteTextField, multiline: true },
            { name: "author", label: "Autor:in", value: c.author ?? "", schema: authorField },
            { name: "title", label: "Quelle", value: c.title, schema: sourceField },
          ]
        : c.kind === "image"
          ? [{ name: "title", label: "Beschriftung", value: c.title, schema: titleField }]
          : [
              { name: "title", label: "Titel", value: c.title, schema: requiredTitle },
              { name: "author", label: "Autor:in", value: c.author ?? "", schema: authorField },
            ];
    const v = await ask(`${KIND_LABELS[c.kind]} bearbeiten`, fields);
    if (v) await act(() => api(`/covers/${c.id}`, json("PATCH", v)), "Gespeichert.");
  }

  async function remove() {
    const description = readings
      ? `Es verschwindet aus allen Gruppen, zusammen mit ${readings === 1 ? "seinem „Gerade gelesen“" : `${readings} „Gerade gelesen“-Einträgen`}.`
      : "Es verschwindet aus allen Gruppen.";
    if (await confirm(`${label} löschen?`, description, "Löschen")) {
      await act(() => api(`/covers/${c.id}`, { method: "DELETE" }), "Gelöscht.");
    }
  }

  function toggleMember(checked: boolean) {
    const ids = new Set(g.coverIds);
    if (checked) ids.add(c.id);
    else ids.delete(c.id);
    void act(() => api(`/groups/${g.id}`, json("PATCH", { coverIds: [...ids] })));
  }

  const img = (
    <img
      src={`api/covers/${c.id}/thumb`}
      loading="lazy"
      alt=""
      className={cn("block aspect-[2/3] w-full rounded-md bg-white object-contain", !member && "opacity-35")}
    />
  );

  return (
    <li className={cn("relative grid grid-cols-1 content-start gap-2 rounded-lg border bg-background p-2", isCurrent && "outline-2 outline-offset-1 outline-primary")}>
      {/* Gemeinsame Zeile: Auf schmalen Karten rutscht das zweite Schild nach unten, statt das erste zu überdecken. */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-wrap gap-1">
        {isCurrent && <Badge>Aktuell</Badge>}
        {c.kind !== "cover" && (
          <Badge variant="secondary" className="ml-auto">
            {KIND_LABELS[c.kind]}
          </Badge>
        )}
      </div>
      {member ? (
        // Ein Knopf statt eines klickbaren Bildes, damit es auch per Tastatur und Screenreader geht.
        <button
          type="button"
          className="cursor-pointer rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          title="Jetzt in dieser Gruppe anzeigen"
          aria-label={`${label} jetzt anzeigen`}
          onClick={() => act(() => api(`/covers/${c.id}/show`, json("POST", { groupId: g.id })), "Wird beim nächsten Abruf angezeigt.")}
        >
          {img}
        </button>
      ) : (
        <div title="Gehört nicht zu dieser Gruppe">{img}</div>
      )}
      <div className="min-w-0 px-0.5">
        {c.kind === "quote" ? (
          <div className="line-clamp-3 font-serif text-sm leading-snug">„{c.text}“</div>
        ) : (
          <div className="text-sm leading-snug font-semibold">
            {c.kind === "reading" ? (book?.title ?? "Buch fehlt") : c.title || <span className="font-normal text-muted-foreground">Ohne Beschriftung</span>}
          </div>
        )}
        {(c.kind === "reading" ? book?.author : c.author) && (
          <div className="text-sm text-muted-foreground">{c.kind === "reading" ? book?.author : c.author}</div>
        )}
        {c.kind === "reading" && c.progress !== undefined && <div className="text-sm text-muted-foreground">{c.progress} % gelesen</div>}
      </div>
      {g.coverIds && (
        <label className="flex cursor-pointer items-center gap-2 px-0.5 text-sm">
          <Checkbox checked={member} onCheckedChange={(v) => toggleMember(v === true)} aria-label={`${label} in dieser Gruppe`} />
          In dieser Gruppe
        </label>
      )}
      {/* Vier Touch-Knöpfe passen erst ab 188 px nebeneinander, darunter stehen sie zu zweit. */}
      <div className="@container">
        <div className="flex @min-[140px]:gap-1 pointer-coarse:grid pointer-coarse:grid-cols-2 pointer-coarse:justify-items-center pointer-coarse:@min-[188px]:flex">
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={filtered || index === 0}
            onClick={() => move("up")}
            title={filtered ? "Sortieren geht nur ohne Filter" : "Nach vorne"}
            aria-label={`${label} nach vorne`}
          >
            <ArrowUp />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={filtered || index === state.covers.length - 1}
            onClick={() => move("down")}
            title={filtered ? "Sortieren geht nur ohne Filter" : "Nach hinten"}
            aria-label={`${label} nach hinten`}
          >
            <ArrowDown />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={edit} title="Bearbeiten" aria-label={`${label} bearbeiten`}>
            <Pencil />
          </Button>
          <Button variant="ghost" size="icon-sm" className="ml-auto text-destructive pointer-coarse:ml-0 pointer-coarse:@min-[188px]:ml-auto" onClick={remove} title="Löschen" aria-label={`${label} löschen`}>
            <Trash2 />
          </Button>
        </div>
      </div>
    </li>
  );
}

export function CoverList(props: Props) {
  const { state } = props;
  const [filter, setFilter] = useState("");
  const [kind, setKind] = useState<ItemKind | "all">("all");
  const [page, setPage] = useState(1);
  const filtered = filter.trim() !== "" || kind !== "all";
  const byId = new Map(state.covers.map((c) => [c.id, c]));
  // Index in der ganzen Bibliothek, damit Sortieren und Grenzen stimmen
  const matching = state.covers
    .map((c, index) => ({ c, index }))
    .filter(({ c }) => (kind === "all" || c.kind === kind) && matchesQuery(filter, c.title, c.author, c.text, itemLabel(c, byId.get(c.bookId ?? ""))));
  // paginate() rückt auf die letzte Seite, wenn die aktuelle durch Löschen wegfällt
  const current = paginate(matching, page, PAGE_SIZE);
  const shown = current.items;

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>Bibliothek ({filtered ? `${matching.length} von ${state.covers.length}` : state.covers.length})</CardTitle>
        {state.covers.length > 0 && (
          <div className="flex w-full flex-wrap gap-2 @xl:w-auto">
            <Select
              value={kind}
              onValueChange={(v) => {
                setKind(v as ItemKind | "all");
                setPage(1);
              }}
            >
              <SelectTrigger className="w-40 shrink-0" aria-label="Nach Art filtern">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Alle Arten</SelectItem>
                {(Object.keys(KIND_LABELS) as ItemKind[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    {KIND_LABELS[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="relative min-w-28 flex-1 @xl:w-56 @xl:flex-none">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                aria-label="Bibliothek nach Titel, Autor:in oder Text filtern"
                placeholder="Filtern"
                className="pl-9"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setPage(1);
                }}
              />
            </div>
          </div>
        )}
      </div>
      {state.covers.length > 0 && shown.length === 0 && (
        <p className="p-6 text-center text-muted-foreground">Nichts passt zu diesem Filter.</p>
      )}
      {shown.length > 0 ? (
        <ul id="list" data-poll-guard className="grid grid-cols-1 gap-3 @min-[270px]:grid-cols-2 @md:grid-cols-[repeat(auto-fill,minmax(150px,1fr))] @md:gap-3.5">
          {shown.map(({ c, index }) => (
            <CoverCard key={c.id} cover={c} index={index} filtered={filtered} {...props} />
          ))}
        </ul>
      ) : state.covers.length > 0 ? null : (
        <p className="p-6 text-center text-muted-foreground">Noch nichts in der Bibliothek. Such oben nach einem Buch, lade ein Bild hoch oder leg ein Zitat an.</p>
      )}
      <Pagination page={current.page} pages={current.pages} onPageChange={setPage} label="Bibliothek" />
    </Card>
  );
}
