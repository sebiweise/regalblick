import { useState } from "react";
import { ArrowDown, ArrowUp, Pencil, Search, Trash2 } from "lucide-react";
import { useDialogs } from "@/components/dialogs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { api, json, type AppState, type Cover, type Group } from "@/lib/api";
import { matchesQuery, paginate } from "@shared/paging";
import { authorField, requiredTitle } from "@shared/schemas";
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
  const label = `„${c.title}“`;

  const move = (direction: "up" | "down") => act(() => api(`/covers/${c.id}/move`, json("POST", { direction })));

  async function edit() {
    const v = await ask("Cover bearbeiten", [
      { name: "title", label: "Titel", value: c.title, schema: requiredTitle },
      { name: "author", label: "Autor:in", value: c.author ?? "", schema: authorField },
    ]);
    if (v) await act(() => api(`/covers/${c.id}`, json("PATCH", v)), "Gespeichert.");
  }

  async function remove() {
    if (await confirm(`${label} löschen?`, "Es verschwindet aus allen Gruppen.", "Löschen")) {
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
      src={`/api/covers/${c.id}/thumb`}
      loading="lazy"
      alt=""
      className={cn("block aspect-[2/3] w-full rounded-md bg-white object-contain", !member && "opacity-35")}
    />
  );

  return (
    <li className={cn("relative grid content-start gap-2 rounded-lg border bg-background p-2", isCurrent && "outline-2 outline-offset-1 outline-primary")}>
      {isCurrent && <Badge className="absolute top-3 left-3 z-10">Aktuell</Badge>}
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
        <div className="text-sm leading-snug font-semibold break-words">{c.title}</div>
        {c.author && <div className="text-sm text-muted-foreground">{c.author}</div>}
      </div>
      {g.coverIds && (
        <label className="flex cursor-pointer items-center gap-2 px-0.5 text-sm">
          <Checkbox checked={member} onCheckedChange={(v) => toggleMember(v === true)} aria-label={`${label} in dieser Gruppe`} />
          In dieser Gruppe
        </label>
      )}
      <div className="flex gap-1">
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
        <Button variant="ghost" size="icon-sm" onClick={edit} title="Titel/Autor:in ändern" aria-label={`${label} bearbeiten`}>
          <Pencil />
        </Button>
        <Button variant="ghost" size="icon-sm" className="ml-auto text-destructive" onClick={remove} title="Löschen" aria-label={`${label} löschen`}>
          <Trash2 />
        </Button>
      </div>
    </li>
  );
}

export function CoverList(props: Props) {
  const { state } = props;
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const filtered = filter.trim() !== "";
  // Index in der ganzen Bibliothek, damit Sortieren und Grenzen stimmen
  const matching = state.covers.map((c, index) => ({ c, index })).filter(({ c }) => matchesQuery(filter, c.title, c.author));
  // paginate() rückt auf die letzte Seite, wenn die aktuelle durch Löschen wegfällt
  const current = paginate(matching, page, PAGE_SIZE);
  const shown = current.items;

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>Cover ({filtered ? `${matching.length} von ${state.covers.length}` : state.covers.length})</CardTitle>
        {state.covers.length > 0 && (
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label="Bibliothek nach Titel oder Autor:in filtern"
              placeholder="Titel oder Autor:in filtern"
              className="pl-9"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setPage(1);
              }}
            />
          </div>
        )}
      </div>
      {state.covers.length > 0 && shown.length === 0 && (
        <p className="p-6 text-center text-muted-foreground">Kein Cover passt zu „{filter.trim()}“.</p>
      )}
      {shown.length > 0 ? (
        <ul id="list" data-poll-guard className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3.5">
          {shown.map(({ c, index }) => (
            <CoverCard key={c.id} cover={c} index={index} filtered={filtered} {...props} />
          ))}
        </ul>
      ) : state.covers.length > 0 ? null : (
        <p className="p-6 text-center text-muted-foreground">Noch keine Cover. Such oben nach einem Buch oder lade ein Bild hoch.</p>
      )}
      <Pagination page={current.page} pages={current.pages} onPageChange={setPage} label="Cover der Bibliothek" />
    </Card>
  );
}
