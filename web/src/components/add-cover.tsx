import { useRef, useState, type DragEvent, type FormEvent } from "react";
import { ImageUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SearchCover } from "@/components/search-cover";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

interface Props {
  /** Aktion ausführen; liefert null bei Erfolg, sonst die Fehlermeldung fürs Formular. */
  submit: (fn: () => Promise<unknown>, msg: string) => Promise<string | null>;
}

interface AddCoverProps extends Props {
  act: (fn: () => Promise<unknown>, msg?: string) => Promise<boolean>;
}

function FormError({ msg }: { msg: string | null }) {
  return msg ? (
    <p role="alert" className="text-sm text-destructive">
      {msg}
    </p>
  ) : null;
}

function UploadForm({ submit }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  function pick(f: File | undefined) {
    if (!f) return;
    setFile(f);
    setError(null);
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    pick(e.dataTransfer.files[0]);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!file) return setError("Bitte zuerst ein Bild auswählen.");
    const fd = new FormData();
    fd.append("file", file);
    fd.append("title", title);
    fd.append("author", author);
    setBusy(true);
    const err = await submit(() => api("/covers", { method: "POST", body: fd }), "Cover hinzugefügt.");
    setBusy(false);
    setError(err);
    if (!err) {
      setFile(null);
      setTitle("");
      setAuthor("");
      if (input.current) input.current.value = "";
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3">
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={cn(
          "grid cursor-pointer place-items-center gap-1 rounded-lg border-2 border-dashed border-input p-5 text-sm text-muted-foreground transition-colors outline-none",
          "hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50",
          over && "border-primary text-primary",
        )}
      >
        <ImageUp className="size-5" />
        <span className="pointer-coarse:hidden">
          Bild hierher ziehen oder <u>auswählen</u>
        </span>
        <span className="hidden pointer-coarse:inline">
          <u>Bild auswählen</u>
        </span>
        {file && <span className="text-foreground">{file.name}</span>}
      </button>
      <label htmlFor="file" className="sr-only">
        Bilddatei
      </label>
      <input ref={input} id="file" type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
      <div className="grid gap-2 sm:grid-cols-2">
        <Input aria-label="Titel" placeholder="Titel (optional)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <Input aria-label="Autor:in" placeholder="Autor:in (optional)" value={author} onChange={(e) => setAuthor(e.target.value)} />
      </div>
      <FormError msg={error} />
      <Button type="submit" disabled={busy} className="w-fit">
        Hochladen
      </Button>
    </form>
  );
}

export function AddCover({ submit, act }: AddCoverProps) {
  const [mode, setMode] = useState("search");
  return (
    <Card>
      <CardTitle>Cover hinzufügen</CardTitle>
      <ToggleGroup type="single" value={mode} onValueChange={(v) => v && setMode(v)} aria-label="Art des Hinzufügens">
        <ToggleGroupItem value="search">Suchen</ToggleGroupItem>
        <ToggleGroupItem value="upload">Bild hochladen</ToggleGroupItem>
      </ToggleGroup>
      {mode === "search" ? <SearchCover act={act} /> : <UploadForm submit={submit} />}
    </Card>
  );
}
