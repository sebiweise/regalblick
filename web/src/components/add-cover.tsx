import { useRef, useState, type DragEvent, type FormEvent } from "react";
import { ImageUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api, json } from "@/lib/api";
import { cn } from "@/lib/utils";

interface Props {
  /** Aktion ausführen; liefert null bei Erfolg, sonst die Fehlermeldung fürs Formular. */
  submit: (fn: () => Promise<unknown>, msg: string) => Promise<string | null>;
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

function IsbnForm({ submit }: Props) {
  const [isbn, setIsbn] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const err = await submit(() => api("/covers/isbn", json("POST", { isbn })), "Cover hinzugefügt.");
    setBusy(false);
    setError(err);
    if (!err) setIsbn("");
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3">
      <Label htmlFor="isbn" className="sr-only">
        ISBN
      </Label>
      <div className="flex gap-2">
        <Input id="isbn" inputMode="numeric" placeholder="ISBN, z. B. 978-3-446-26897-0" value={isbn} onChange={(e) => setIsbn(e.target.value)} />
        <Button type="submit" disabled={busy}>
          Hinzufügen
        </Button>
      </div>
      <FormError msg={error} />
      <CardDescription>Cover, Titel und Autor:in kommen von Open Library. Nicht jedes deutsche Buch ist dort vorhanden.</CardDescription>
    </form>
  );
}

export function AddCover({ submit }: Props) {
  const [mode, setMode] = useState("upload");
  return (
    <Card>
      <CardTitle>Cover hinzufügen</CardTitle>
      <ToggleGroup type="single" value={mode} onValueChange={(v) => v && setMode(v)} aria-label="Art des Hinzufügens">
        <ToggleGroupItem value="upload">Bild hochladen</ToggleGroupItem>
        <ToggleGroupItem value="isbn">Per ISBN</ToggleGroupItem>
      </ToggleGroup>
      {mode === "upload" ? <UploadForm submit={submit} /> : <IsbnForm submit={submit} />}
    </Card>
  );
}
