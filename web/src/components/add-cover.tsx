import { useRef, useState, type DragEvent } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";
import type { z } from "zod";
import { ImageUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ImportBooks } from "@/components/import-books";
import { SearchCover } from "@/components/search-cover";
import { api, json, type AppState } from "@/lib/api";
import { parseProgress, quoteForm, readingForm, uploadForm } from "@/lib/schemas";
import { itemLabel } from "@shared/items";
import { MAX_QUOTE } from "@shared/schemas";
import { cn } from "@/lib/utils";

interface Props {
  /** Aktion ausführen; liefert null bei Erfolg, sonst die Fehlermeldung fürs Formular. */
  submit: (fn: () => Promise<unknown>, msg: string) => Promise<string | null>;
}

interface AddCoverProps extends Props {
  act: (fn: () => Promise<unknown>, msg?: string) => Promise<boolean>;
  state: AppState;
}

function UploadForm({ submit }: Props) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const form = useForm<z.input<typeof uploadForm>, unknown, z.output<typeof uploadForm>>({
    resolver: zodResolver(uploadForm),
    defaultValues: { file: undefined, kind: "cover", title: "", author: "" },
  });
  const file = useWatch({ control: form.control, name: "file" });
  const fileError = form.formState.errors.file;
  const kind = useWatch({ control: form.control, name: "kind" });

  function pick(f: File | undefined) {
    if (!f) return;
    form.setValue("file", f, { shouldValidate: true });
    if (!form.getValues("title")) form.setValue("title", f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    pick(e.dataTransfer.files[0]);
  }

  async function upload({ file, kind, title, author }: z.output<typeof uploadForm>) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("kind", kind);
    fd.append("title", title);
    fd.append("author", author);
    const err = await submit(() => api("/covers", { method: "POST", body: fd }), kind === "image" ? "Bild hinzugefügt." : "Cover hinzugefügt.");
    if (err) return form.setError("root", { message: err });
    form.reset({ file: undefined, kind, title: "", author: "" });
    if (input.current) input.current.value = "";
  }

  return (
    <form onSubmit={(e) => void form.handleSubmit(upload)(e)} noValidate className="grid grid-cols-1 gap-3">
      <Controller
        name="kind"
        control={form.control}
        render={({ field }) => (
          <ToggleGroup
            type="single"
            value={field.value}
            onValueChange={(v) => v && field.onChange(v)}
            aria-label="Was wird hochgeladen?"
            className="w-fit"
          >
            <ToggleGroupItem value="cover">Buchcover</ToggleGroupItem>
            <ToggleGroupItem value="image">Eigenes Bild</ToggleGroupItem>
          </ToggleGroup>
        )}
      />
      <Field data-invalid={!!fileError}>
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={drop}
          aria-describedby={fileError ? "file-error" : undefined}
          className={cn(
            "grid cursor-pointer grid-cols-1 place-items-center gap-1 rounded-lg border-2 border-dashed border-input p-5 text-sm text-muted-foreground transition-colors outline-none",
            "hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50",
            fileError && "border-destructive",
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
          {file && <span className="text-center text-foreground">{file.name}</span>}
        </button>
        <label htmlFor="file" className="sr-only">
          Bilddatei
        </label>
        <input ref={input} id="file" type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <FieldError id="file-error" errors={[fileError]} />
      </Field>
      <div className="grid grid-cols-1 gap-2 @lg:grid-cols-2">
        {(kind === "image" ? (["title"] as const) : (["title", "author"] as const)).map((name) => (
          <Controller
            key={name}
            name={name}
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="content-start">
                <Input
                  {...field}
                  aria-label={name === "author" ? "Autor:in" : kind === "image" ? "Beschriftung" : "Titel"}
                  placeholder={name === "author" ? "Autor:in (optional)" : kind === "image" ? "Beschriftung (optional)" : "Titel (optional)"}
                  aria-invalid={fieldState.invalid}
                />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
        ))}
      </div>
      <FieldError errors={[form.formState.errors.root]} />
      <Button type="submit" disabled={form.formState.isSubmitting} className="w-fit">
        Hochladen
      </Button>
    </form>
  );
}

export function AddCover({ submit, act, state }: AddCoverProps) {
  const [mode, setMode] = useState("search");
  return (
    <Card>
      <CardTitle>Inhalt hinzufügen</CardTitle>
      <ToggleGroup type="single" value={mode} onValueChange={(v) => v && setMode(v)} aria-label="Art des Inhalts" className="grid w-full grid-cols-2 @md:flex @md:w-fit">
        <ToggleGroupItem value="search">Buch suchen</ToggleGroupItem>
        <ToggleGroupItem value="upload">Hochladen</ToggleGroupItem>
        <ToggleGroupItem value="quote">Zitat</ToggleGroupItem>
        <ToggleGroupItem value="reading">Gerade gelesen</ToggleGroupItem>
        <ToggleGroupItem value="import" className="col-span-2">
          Import
        </ToggleGroupItem>
      </ToggleGroup>
      {mode === "search" && <SearchCover act={act} />}
      {mode === "upload" && <UploadForm submit={submit} />}
      {mode === "quote" && <QuoteForm submit={submit} />}
      {mode === "import" && <ImportBooks act={act} />}
      {mode === "reading" && <ReadingForm submit={submit} state={state} />}
    </Card>
  );
}

/** Zitat oder kurzer Text; der Server rendert ihn als Schrift, die Größe passt sich der Länge an. */
function QuoteForm({ submit }: Props) {
  const form = useForm<z.input<typeof quoteForm>, unknown, z.output<typeof quoteForm>>({
    resolver: zodResolver(quoteForm),
    defaultValues: { text: "", author: "", title: "" },
    mode: "onTouched",
  });
  const text = useWatch({ control: form.control, name: "text" });

  async function save(values: z.output<typeof quoteForm>) {
    const err = await submit(() => api("/covers/quote", json("POST", values)), "Zitat hinzugefügt.");
    if (err) return form.setError("root", { message: err });
    form.reset();
  }

  return (
    <form onSubmit={(e) => void form.handleSubmit(save)(e)} noValidate className="grid grid-cols-1 gap-3">
      <Controller
        name="text"
        control={form.control}
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor="quote-text">Text</FieldLabel>
            <Textarea
              {...field}
              id="quote-text"
              rows={4}
              placeholder="Ein Buch muss die Axt sein für das gefrorene Meer in uns."
              aria-invalid={fieldState.invalid}
              aria-describedby="quote-hint quote-error"
            />
            <FieldDescription id="quote-hint">
              {text.length} von {MAX_QUOTE} Zeichen. Kürzere Texte erscheinen größer. Zeilenumbrüche bleiben erhalten.
            </FieldDescription>
            <FieldError id="quote-error" errors={[fieldState.error]} />
          </Field>
        )}
      />
      <div className="grid grid-cols-1 gap-2 @lg:grid-cols-2">
        {(
          [
            ["author", "Autor:in (optional)"],
            ["title", "Quelle, z. B. Buchtitel (optional)"],
          ] as const
        ).map(([name, placeholder]) => (
          <Controller
            key={name}
            name={name}
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="content-start">
                <Input {...field} aria-label={name === "author" ? "Autor:in" : "Quelle"} placeholder={placeholder} aria-invalid={fieldState.invalid} />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
        ))}
      </div>
      <FieldError errors={[form.formState.errors.root]} />
      <Button type="submit" disabled={form.formState.isSubmitting} className="w-fit">
        Zitat hinzufügen
      </Button>
    </form>
  );
}

/** „Gerade gelesen“: ein Cover der Bibliothek mit optionalem Fortschritt. */
function ReadingForm({ submit, state }: Props & { state: AppState }) {
  const books = state.covers.filter((c) => c.kind === "cover" || c.kind === "image");
  const form = useForm<z.input<typeof readingForm>, unknown, z.output<typeof readingForm>>({
    resolver: zodResolver(readingForm),
    defaultValues: { bookId: "", progress: "" },
    mode: "onTouched",
  });

  async function save({ bookId, progress }: z.output<typeof readingForm>) {
    const err = await submit(
      () => api("/covers/reading", json("POST", { bookId, progress: parseProgress(progress) })),
      "„Gerade gelesen“ hinzugefügt.",
    );
    if (err) return form.setError("root", { message: err });
    form.reset();
  }

  if (!books.length) {
    return <p className="text-sm text-muted-foreground">Füge zuerst ein Buch hinzu, über „Buch suchen“ oder „Hochladen“.</p>;
  }

  return (
    <form onSubmit={(e) => void form.handleSubmit(save)(e)} noValidate className="grid grid-cols-1 gap-3">
      <div className="grid grid-cols-1 gap-3 @md:grid-cols-[minmax(0,1fr)_9rem]">
        <Controller
          name="bookId"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid} className="content-start">
              <FieldLabel htmlFor="reading-book">Buch</FieldLabel>
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="reading-book" className="w-full" aria-invalid={fieldState.invalid} onBlur={field.onBlur}>
                  <SelectValue placeholder="Buch auswählen" />
                </SelectTrigger>
                <SelectContent>
                  {books.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {itemLabel(b)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />
        <Controller
          name="progress"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid} className="content-start">
              <FieldLabel htmlFor="reading-progress">Fortschritt in %</FieldLabel>
              <Input {...field} id="reading-progress" inputMode="numeric" placeholder="optional" aria-invalid={fieldState.invalid} />
              <FieldError errors={[fieldState.error]} />
            </Field>
          )}
        />
      </div>
      <FieldDescription>Das Display zeigt das Cover mit „Gerade gelesen“, Titel, Autor:in und, falls angegeben, einem Fortschrittsbalken.</FieldDescription>
      <FieldError errors={[form.formState.errors.root]} />
      <Button type="submit" disabled={form.formState.isSubmitting} className="w-fit">
        Hinzufügen
      </Button>
    </form>
  );
}
